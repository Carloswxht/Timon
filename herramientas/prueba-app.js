// Prueba de punta a punta de la app única (v0.9), sin Supabase: un Supabase de mentira (entrar, correos y funciones)
// que ejecuta las funciones *_turnos de verdad en un Postgres local, como la cuenta que ha entrado (rol authenticated).
// Dueño, Administración, Encargado y Conserje entran en la misma dirección y cada uno ve lo suyo.
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<carpeta con pg y playwright> CAP=<capturas> node herramientas/prueba-app.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8767);

const VOZ_SIMULADA = () => {
  class Rec { start() { window.__rec = this; } stop() { setTimeout(() => { if (this.__pend && this.onresult) this.onresult({ resultIndex: 0, results: [{ 0: { transcript: this.__pend }, isFinal: true, length: 1 }] }); this.onend && this.onend(); }, 50); } abort() {} }
  window.webkitSpeechRecognition = Rec; window.SpeechRecognition = Rec;
  window.__decir = (txt) => { const r = window.__rec; r.__pend = txt; r.onresult({ resultIndex: 0, results: [{ 0: { transcript: txt }, isFinal: false, length: 1 }] }); };
  window.speechSynthesis.speak = (u) => setTimeout(() => u.onend && u.onend(), 20);
};

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };

(async () => {
  execSync('dropdb --if-exists turnos_app && createdb turnos_app');
  for (const f of ['pruebas/base-simulada.sql', 'datos/cambios/2026-12-12-turnos-base.sql', 'datos/cambios/2026-12-13-turnos-plataforma.sql',
    'datos/cambios/2026-12-13-turnos-enlaces.sql', 'datos/cambios/2026-12-13-turnos-roles.sql', 'datos/cambios/2026-12-13-turnos-cuatro-roles.sql', 'datos/cambios/2026-12-14-turnos-cuadrante-mes.sql', 'datos/cambios/2026-12-18-turnos-borrador.sql', 'datos/cambios/2026-12-18-turnos-novedades.sql', 'datos/cambios/2026-12-19-turnos-manifiesto.sql', 'datos/cambios/2026-12-19-turnos-icono.sql']) execSync(`psql -q -X -v ON_ERROR_STOP=1 -d turnos_app -f ${f}`, { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_app' }); await db.connect();
  await db.query(`select privado.alta_empresa_turnos('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  const clave = (email, c) => db.query(`update comun.usuarios set password_hash = crypt($2, gen_salt('bf', 4)) where email = $1`, [email, c]);
  await clave('dueno@prueba.es', 'clave-dueno-1');
  const llamadas = [], correos = [], subidas = [], almacen = {};

  async function supabaseFalso(route) {
    const req = route.request(), url = new URL(req.url()), cuerpo = (() => { try { return req.postDataJSON(); } catch (e) { return null; } })();
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    if (url.pathname === '/auth/v1/token') {
      const r = await db.query(`select auth_id, email from comun.usuarios where lower(email) = lower($1) and password_hash = crypt($2, password_hash)`, [cuerpo.email, cuerpo.password]);
      if (!r.rows.length) return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' });
      const u = { id: r.rows[0].auth_id, email: r.rows[0].email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
      return json(200, { access_token: jwt(u.id, u.email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: u });
    }
    if (url.pathname === '/auth/v1/recover') { correos.push({ email: cuerpo.email, vuelta: url.searchParams.get('redirect_to') }); return json(200, {}); }
    if (url.pathname === '/auth/v1/user') return json(200, { id: subDe(req.headers().authorization), aud: 'authenticated', role: 'authenticated' });
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
    // v0.18: la Edge Function «archivos-turnos» y el almacén, como los de verdad: PNG de 512 px y permiso de la base.
    if (url.pathname === '/functions/v1/archivos-turnos') {
      const buf = req.postDataBuffer() || Buffer.alloc(0), quien = subDe(req.headers().authorization);
      subidas.push({ tipo: req.headers()['x-tipo'], mime: req.headers()['content-type'], bytes: buf.length });
      if (req.headers()['x-tipo'] !== 'icono' || req.headers()['content-type'] !== 'image/png') return json(400, { codigo: 'ARCHIVO_NO_VALIDO' });
      if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(16) !== 512 || buf.readUInt32BE(20) !== 512) return json(400, { codigo: 'ARCHIVO_NO_VALIDO' });
      if (!quien) return json(401, { codigo: 'SESION_CADUCADA' });
      try {
        await db.query('begin'); await db.query('set local role service_role');
        const n = (await db.query('select public.archivo_permiso_turnos($1, $2) n', [quien, 'icono'])).rows[0].n;
        await db.query('commit');
        const ruta = 'iconos/' + n + '-' + Math.random().toString(16).slice(2) + '.png'; almacen[ruta] = buf;
        return json(200, { url: 'https://dorunbacwnkwdatfscri.supabase.co/storage/v1/object/public/turnos/' + ruta });
      } catch (e) { await db.query('rollback'); return json(403, { codigo: e.message }); }
    }
    const pub = url.pathname.match(/^\/storage\/v1\/object\/public\/turnos\/(.+)$/);
    if (pub) return almacen[pub[1]] ? route.fulfill({ status: 200, contentType: 'image/png', body: almacen[pub[1]] }) : route.fulfill({ status: 404 });
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (m) {
      const args = cuerpo || Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'apikey')), nombres = Object.keys(args);
      const valores = nombres.map((k) => args[k] === null ? null : Array.isArray(args[k]) && args[k].every((x) => typeof x !== 'object') ? args[k] : typeof args[k] === 'object' ? JSON.stringify(args[k]) : String(args[k]));
      const sql = `select to_jsonb(public.${m[1]}(${nombres.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as r`;
      llamadas.push(m[1]);
      try {
        await db.query('begin');
        await db.query(`select set_config('prueba.uid', $1, true)`, [subDe(req.headers().authorization) || '']);
        await db.query(`set local role ${subDe(req.headers().authorization) ? 'authenticated' : 'anon'}`);
        const r = await db.query(sql, valores);
        await db.query('commit');
        return json(200, r.rows[0].r);
      } catch (e) {
        await db.query('rollback');
        return json(400, { code: 'P0001', message: e.message, details: null, hint: null });
      }
    }
    return json(404, { message: 'no simulado: ' + url.pathname });
  }

  const b = await chromium.launch();
  const errores = [];
  async function pagina(url, conVoz) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid',
      geolocation: { latitude: 37.37601, longitude: -5.99852 }, permissions: ['geolocation'] });
    await ctx.route('https://dorunbacwnkwdatfscri.supabase.co/**', supabaseFalso);
    await ctx.addInitScript(() => { window.open = (u) => { window.__abierto = u; }; window.TURNOS_SEMANA_COMPLETA = true; window.TURNOS_VOZ_ENCARGADO = true; window.TURNOS_PESTANA_PREGUNTAR = true; window.TURNOS_PESTANAS_VIEJAS = true; });
    if (conVoz) await ctx.addInitScript(VOZ_SIMULADA);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(url + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(url + ': ' + m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:8767' + url); await p.waitForSelector('.entrar h1, .cab:not([hidden])');
    return p;
  }
  async function entrar(p, correo, c) {
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', c); await p.click('#entrar-boton'); await p.waitForTimeout(900);
  }
  const texto = (p) => p.locator('#vista').innerText();
  // v0.13.1: sin pestañas abajo, se va por el «Menú» de la silueta.
  const pestana = async (p, n) => {
    if (await p.locator(`#tabs:not([hidden]) [data-p="${n}"]`).count()) { await p.click(`#tabs [data-p="${n}"]`); await p.waitForTimeout(400); return; }
    if (!(await p.locator('#menu-cuadros').count())) { await p.click(await p.locator('#tabs [data-p="menu"]').count() ? '#tabs [data-p="menu"]' : '#yo'); await p.waitForTimeout(300); }
    await p.click(`#menu-cuadros [data-m="${n}"]`); await p.waitForTimeout(400);
  };
  // v0.14: el perfil despliega Ajustes y Cerrar sesión; Equipo, Aspecto y Ver como están en Ajustes.
  const menu = async (p, n) => {
    if (!(await p.locator('#perfil-menu').count())) { await p.click('#yo'); await p.waitForTimeout(200); }
    if (n === 'salir') { await p.click('#perfil-menu [data-m="salir"]'); await p.waitForTimeout(500); return; }
    await p.click('#perfil-menu [data-m="ajustes"]'); await p.waitForTimeout(300);
    await p.click(`#ajustes-lista [data-m="${n}"]`); await p.waitForTimeout(500);
  };
  const corta = (p) => p.evaluate(() => [...document.querySelectorAll('.cuerpo, .tabs, .cab')].some((e) => e.scrollWidth > e.clientWidth + 1));
  const res = {};

  // 1) El dueño entra por /panel/ (lleva a la app), con la contraseña mal y bien, y carga el ejemplo.
  const d = await pagina('/panel/');
  res.panelLleva = new URL(d.url()).pathname;
  await d.fill('#entrar-correo', 'dueno@prueba.es. '); await d.fill('#entrar-clave', 'mala'); await d.click('#entrar-boton'); await d.waitForTimeout(400);
  res.claveMala = await d.locator('.entrar .error').innerText();
  await d.fill('#entrar-clave', 'clave-dueno-1'); await d.click('#entrar-boton'); await d.waitForTimeout(900);
  res.dueno = { cabecera: await d.locator('#quien').innerText(), pestanas: await d.$$eval('#tabs button', (bs) => bs.map((x) => x.innerText.trim())), vacio: (await texto(d)).includes('Empiece por aquí') };
  await d.click('text=Cargar el cuadrante de ejemplo'); await d.waitForTimeout(900);
  await pestana(d, 'semana'); // v0.14: la app abre en Inicio
  await d.screenshot({ path: CAP + '/g1-semana.png' });
  res.semana = (await texto(d)).slice(0, 200).replace(/\n+/g, ' | ');
  if (!(await d.locator('#por-cubrir').count())) { await d.click('[aria-label="Semana siguiente"]'); await d.waitForTimeout(500); }
  await d.screenshot({ path: CAP + '/g1b-semana-huecos.png' });
  const huecosAntes = await d.locator('#por-cubrir .f').count();
  // Cubrir el primer hueco desde «Por cubrir»
  await d.click('#por-cubrir .mini >> nth=0'); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/g2-cubrir.png' });
  await d.selectOption('#hoja select[name=persona]', { label: 'Lola Gil' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(800);
  res.huecos = { antes: huecosAntes, despues: await d.locator('#por-cubrir .f').count() };
  await d.click('text=Volver a esta semana').catch(() => {}); await d.waitForTimeout(300);
  await d.click('#vista .dias button >> nth=0'); await d.waitForTimeout(200);
  await d.click('#vista .card.lst >> nth=-1 >> .f >> nth=0'); await d.waitForTimeout(200);
  res.detalleDia = (await d.locator('#hoja').innerText()).replace(/\n+/g, ' | ').slice(0, 160);
  await d.click('#hoja button:has-text("Cerrar")');

  await pestana(d, 'cuadrante'); await d.click('text=/^Ver el horario semanal/'); await d.waitForSelector('.rejilla'); await d.screenshot({ path: CAP + '/g3-horario.png' });
  res.horario = await d.$$eval('.rejilla td button', (bs) => bs.map((x) => x.textContent).join(' '));
  await d.click('.rejilla tbody tr >> nth=0 >> td >> nth=0 >> button'); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/g4-turno-fijo.png' });
  res.fijoHoja = await d.locator('#hoja h3').innerText();
  await d.click('.velo', { position: { x: 10, y: 10 } });

  // Cambios: Rafael de vacaciones hoy.
  await pestana(d, 'cambios');
  await d.click('#fab'); await d.waitForTimeout(200);
  await d.selectOption('#hoja select[name=persona]', { label: 'Rafael Ortiz' });
  await d.screenshot({ path: CAP + '/g5-nuevo-cambio.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  res.cambios = (await texto(d)).replace(/\n+/g, ' | ').slice(0, 260);
  await d.screenshot({ path: CAP + '/g6-cambios.png' });

  // Clientes: dirección y ubicación de Los Remedios.
  await pestana(d, 'clientes'); await d.screenshot({ path: CAP + '/g7-clientes.png' });
  await d.click('#vista .cl:has-text("Los Remedios") button.t'); await d.waitForTimeout(200);
  await d.fill('#hoja input[name=direccion]', 'Calle Asunción 45, 41011 Sevilla');
  await d.click('#hoja button:has-text("Usar mi ubicación")'); await d.waitForTimeout(600);
  await d.screenshot({ path: CAP + '/g8-ficha-cliente.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  res.cliente = (await db.query(`select direccion, lat::text, lng::text from turnos.comunidades_turnos where nombre = 'Los Remedios'`)).rows[0];
  // v0.10.32: la lista de Clientes ya no lleva dirección ni «Mapa» (la ficha sí guarda la dirección).
  res.clientesSinMapa = (await d.locator('#vista .cl a.mapa').count()) === 0;
  res.clientesSinDireccion = !(await d.locator('#vista .cl:has-text("Los Remedios")').innerText()).includes('Asunción');

  // Equipo (desde el círculo de arriba): encargado, administración y un conserje.
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  res.inicioDueno = await d.$$eval('#menu-cuadros [data-m]', (bs) => bs.map((x) => x.dataset.m));
  await d.screenshot({ path: CAP + '/g9-inicio.png' });
  await d.click('#yo'); await d.waitForTimeout(200);
  res.perfilDueno = await d.$$eval('#perfil-menu [data-m]', (bs) => bs.map((x) => x.dataset.m));
  await d.screenshot({ path: CAP + '/g9b-perfil.png' });
  // v0.14: tocar fuera cierra el desplegable; tocar otra vez la silueta también.
  await d.mouse.click(30, 600); await d.waitForTimeout(200);
  res.perfilCierraFuera = !(await d.locator('#perfil-menu').count());
  await menu(d, 'equipo');
  async function darAcceso(rol, persona, nombre, correo) {
    await d.click('#dar-acceso'); await d.waitForTimeout(200);
    await d.click(`#hoja .opcion:has-text("${rol}")`);
    if (persona) await d.selectOption('#hoja select[name=persona]', { label: persona });
    if (nombre) await d.fill('#hoja input[name=nombre]', nombre);
    await d.fill('#hoja input[name=correo]', correo);
    if (rol === 'Conserje') await d.screenshot({ path: CAP + '/g11-dar-acceso.png' });
    await d.click('#hoja button[type=submit]'); await d.waitForTimeout(800);
  }
  // Un conserje sin persona del cuadrante: la base lo impide.
  await d.click('#dar-acceso'); await d.waitForTimeout(200);
  await d.click('#hoja .opcion:has-text("Conserje")'); await d.fill('#hoja input[name=correo]', 'sin@prueba.es');
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(500);
  res.conserjeSinPersona = await d.locator('#hoja .error').innerText();
  await d.click('.velo', { position: { x: 10, y: 10 } });
  await darAcceso('Encargado', null, 'Paco Encargado', 'Encargado@Prueba.es. ');
  await darAcceso('Administración', null, 'Pilar Gómez', 'pilar@prueba.es');
  await darAcceso('Conserje', 'Luis Moreno', null, 'luis@prueba.es');
  await d.screenshot({ path: CAP + '/g10-equipo.png', fullPage: true });
  res.equipo = (await d.locator('#miembros').innerText()).replace(/\n+/g, ' | ');
  res.correos = correos.slice();
  await clave('encargado@prueba.es', 'clave-paco-1'); await clave('pilar@prueba.es', 'clave-pilar-1'); await clave('luis@prueba.es', 'clave-luis-1');

  // 2) El encargado entra una vez y pregunta (solo voz, sin pestañas).
  const a = await pagina('/', true);
  await entrar(a, 'encargado@prueba.es', 'clave-paco-1');
  // v0.10.14: abre en sus turnos (Hoy, Mañana, Elegir fecha); la voz, en el micrófono de arriba.
  await a.waitForSelector('#enc-dias button'); await a.waitForTimeout(300);
  res.encargadoTurnos = { abajo: (await a.locator('#enc-dias').innerText()).replace(/\n+/g, ' | '), titulo: await a.locator('.hoyl-cab h2').innerText(),
    panel: (await a.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ').slice(0, 160), pestanas: await a.locator('#tabs').isVisible(), voz: await a.locator('#preguntar').isVisible() };
  await a.screenshot({ path: CAP + '/e0-encargado-hoy.png' });
  await a.click('#enc-dias button >> nth=1'); await a.waitForTimeout(300);
  res.encargadoManana = await a.locator('.hoyl-cab h2').innerText();
  await a.click('#enc-dias button >> nth=0'); await a.waitForTimeout(300);
  res.encargadoFechas = (await a.locator('.enc-cal-caja').innerText()).replace(/\n+/g, ' | ').slice(0, 200);
  await a.screenshot({ path: CAP + '/e0-encargado-fechas.png' });
  await a.click('.enc-rej button >> nth=4'); await a.waitForTimeout(300);
  res.encargadoOtro = { titulo: await a.locator('.hoyl-cab h2').innerText(), boton: await a.locator('#enc-dias button >> nth=0').innerText() };
  await a.screenshot({ path: CAP + '/e0-encargado-otro.png' });
  // v0.10.22: el encargado no tiene botón de salir (Carlos: «no lo añadas al encargado»).
  res.encargadoSinSalir = !(await a.locator('#yo').isVisible());
  // v0.10.26: un toque corto en el logo no hace nada; manteniendo el dedo, pregunta si quiere salir («No» sigue dentro).
  await a.locator('#logo').click(); await a.waitForTimeout(400);
  res.logoToqueNoSale = !(await a.locator('#salir-si').isVisible());
  const lb = await a.locator('#logo').boundingBox();
  await a.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2); await a.mouse.down(); await a.waitForTimeout(1000); await a.mouse.up();
  await a.waitForSelector('#salir-si'); res.logoMantenerPregunta = true;
  if (process.env.CAP) await a.screenshot({ path: process.env.CAP + '/encargado-salir.png' });
  await a.click('#salir-no'); await a.waitForTimeout(400);
  res.logoNoSigueDentro = await a.locator('#enc-dias').isVisible();
  await a.click('#hablar'); await a.waitForTimeout(400);
  res.encargado = { cabecera: await a.locator('#quien').innerText(), pestanas: await a.locator('#tabs').isVisible(), circulo: await a.locator('#yo').isVisible(),
    titulo: await a.locator('#preguntar-titulo').innerText() };
  async function preguntar(q) {
    await a.click('#microfono'); await a.evaluate((t) => window.__decir(t), q); await a.click('#microfono'); await a.waitForTimeout(700);
    return a.$$eval('.burbuja.turnos .texto', (bs) => bs[bs.length - 1].textContent);
  }
  res.antes = await preguntar('quién está hoy en los remedios por la mañana');
  await a.screenshot({ path: CAP + '/e1-encargado.png' });

  // 3) El dueño apunta que Manuel cubre ese turno; el encargado vuelve a preguntar sin recargar.
  await pestana(d, 'cambios');
  await d.click('#fab'); await d.waitForTimeout(200);
  await d.click('#hoja .opcion:has-text("Alguien cubre")'); await d.waitForTimeout(100);
  await d.selectOption('#hoja select[name=persona]', { label: 'Manuel Díaz' });
  await d.selectOption('#hoja select[name=comunidad]', { label: 'Los Remedios' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  res.despues = await preguntar('quién está hoy en los remedios por la mañana');

  // 3b) Aspecto: el dueño pone nombre y color; el encargado lo ve en su siguiente pregunta.
  await menu(d, 'aspecto');
  await d.fill('#vista input[name=nombre]', 'Conserjería Pérez'); await d.click('.colores button[aria-label="Granate"]');
  await d.fill('#vista input[name=logo]', 'http://mal.es/logo.png'); await d.click('#vista button[type=submit]'); await d.waitForTimeout(400);
  res.logoMal = await d.locator('#vista .error').innerText();
  await d.fill('#vista input[name=logo]', ''); await d.click('#vista button[type=submit]'); await d.waitForTimeout(500);
  await d.screenshot({ path: CAP + '/g12-aspecto.png', fullPage: true });

  // 3c) v0.18: Icono de la app. Una imagen ancha se encaja en un cuadrado de 512 px, se sube y se guarda; luego se quita.
  await menu(d, 'icono');
  res.icono = { antes: await d.locator('#icono-estado').innerText(), quitarAntes: await d.locator('#icono-quitar').isVisible() };
  await d.screenshot({ path: CAP + '/g13-icono-sin.png', fullPage: true });
  await d.setInputFiles('#icono-archivo', { name: 'mal.png', mimeType: 'image/png', buffer: Buffer.from('esto no es una imagen') }); await d.waitForTimeout(400);
  res.icono.malo = await d.locator('#icono-error').innerText();
  const ancho = Buffer.from(await d.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 300; const g = c.getContext('2d');
    g.fillStyle = '#7A1F2B'; g.fillRect(0, 0, 900, 300); g.fillStyle = '#fff'; g.font = 'bold 150px sans-serif'; g.fillText('PÉREZ', 70, 210);
    return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await d.setInputFiles('#icono-archivo', { name: 'logo.png', mimeType: 'image/png', buffer: ancho }); await d.waitForTimeout(600);
  res.icono.vista = { estado: await d.locator('#icono-estado').innerText(), guardar: await d.locator('#icono-guardar').isVisible(), error: await d.locator('#icono-error').isVisible() };
  await d.screenshot({ path: CAP + '/g14-icono-vista.png', fullPage: true });
  await d.click('#icono-guardar'); await d.waitForTimeout(900);
  res.icono.subida = subidas[subidas.length - 1];
  res.icono.base = (await db.query(`select a.icono from turnos.ajustes_turnos a join comun.negocios n on n.id = a.negocio_id where n.slug = 'prueba'`)).rows[0].icono;
  res.icono.manifiesto = (await db.query(`select public.manifiesto_turnos('prueba')->'icons'->0->>'src' s`)).rows[0].s;
  res.icono.despues = { estado: await d.locator('#icono-estado').innerText(), quitar: await d.locator('#icono-quitar').isVisible(),
    img: await d.evaluate(() => { const i = document.getElementById('icono-img'); return { src: i.src, ancho: i.naturalWidth }; }) };
  await d.screenshot({ path: CAP + '/g15-icono-guardado.png', fullPage: true });
  await d.click('#icono-quitar'); await d.waitForTimeout(600);
  res.icono.quitado = { base: (await db.query(`select a.icono from turnos.ajustes_turnos a join comun.negocios n on n.id = a.negocio_id where n.slug = 'prueba'`)).rows[0].icono,
    estado: await d.locator('#icono-estado').innerText() };
  await d.setInputFiles('#icono-archivo', { name: 'logo.png', mimeType: 'image/png', buffer: ancho }); await d.waitForTimeout(600);
  await d.click('#icono-guardar'); await d.waitForTimeout(900);
  res.icono.otraVez = (await db.query(`select a.icono from turnos.ajustes_turnos a join comun.negocios n on n.id = a.negocio_id where n.slug = 'prueba'`)).rows[0].icono !== res.icono.base;
  await preguntar('qué huecos hay');
  res.marcaEncargado = { titulo: await a.locator('#empresa').innerText(), color: await a.evaluate(() => getComputedStyle(document.getElementById('logo')).backgroundColor) };
  await a.screenshot({ path: CAP + '/e2-con-marca.png' });
  await a.reload(); await a.waitForTimeout(1000);
  res.sigueDentro = await a.locator('#enc-dias').isVisible();   // v0.10.14: al volver, sus turnos
  await a.click('#hablar'); await a.waitForTimeout(300);

  // 4) El conserje: solo sus turnos, sin nombres de compañeros.
  const c = await pagina('/', false);
  await entrar(c, 'luis@prueba.es', 'clave-luis-1');
  await c.screenshot({ path: CAP + '/c1-conserje.png', fullPage: true });
  res.conserje = await c.evaluate(() => ({
    titulo: document.querySelector('.conserje h1') && document.querySelector('.conserje h1').textContent,
    cabecera: document.getElementById('quien').textContent,
    pestanas: !document.getElementById('tabs').hidden, circulo: !document.getElementById('yo').hidden, micro: !document.getElementById('preguntar').hidden,
    hoy: (document.querySelector('#cons-tabla .ctab-t, .hero') || {}).innerText, mapa: ((document.querySelector('.enlace-mapa, .hero .ir, .mapa') || {}).href || null),
    otros: ['Pepa', 'Antonio', 'Rafael', 'Manuel', 'Lola', 'Carmen', 'Rocío', 'Javier', 'Paco'].filter((n) => document.body.innerText.includes(n)) }));
  // El dueño le pone un permiso mañana: el conserje lo ve al volver a abrir.
  const manana = (await db.query(`select to_char((now() at time zone 'Europe/Madrid')::date + 1, 'YYYY-MM-DD') d`)).rows[0].d;
  await pestana(d, 'cambios');
  await d.click('#fab'); await d.waitForTimeout(200);
  await d.selectOption('#hoja select[name=persona]', { label: 'Luis Moreno' }); await d.selectOption('#hoja select[name=motivo]', 'permiso');
  await d.fill('#hoja input[name=desde]', manana);
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  await c.reload(); await c.waitForTimeout(1200);
  res.conserjeManana = (await c.locator(await c.$('#cons-tabla') ? '#cons-tabla' : '.hero >> nth=1').innerText()).replace(/\n+/g, ' | ');
  await c.screenshot({ path: CAP + '/c2-conserje-permiso.png', fullPage: true });

  // 5) Administración: todo menos el equipo y el aspecto.
  const ad = await pagina('/', true);
  await entrar(ad, 'pilar@prueba.es', 'clave-pilar-1');
  await pestana(ad, 'cambios');
  const nuevoCambioAd = await ad.locator('#fab').isVisible();
  await ad.click('#yo'); await ad.waitForTimeout(200);
  const perfilAd = await ad.$$eval('#perfil-menu [data-m]', (bs) => bs.map((x) => x.dataset.m));
  await ad.click('#perfil-fondo', { position: { x: 20, y: 500 } }); await ad.waitForTimeout(200);
  await ad.click('#tabs [data-p="menu"]'); await ad.waitForTimeout(300);
  res.administracion = { cabecera: await ad.locator('#quien').innerText(), pestanas: await ad.$$eval('#tabs button', (bs) => bs.map((x) => x.innerText.trim())),
    menu: await ad.$$eval('#menu-cuadros [data-m]', (bs) => bs.map((x) => x.dataset.m)), perfil: perfilAd, nuevoCambio: nuevoCambioAd };
  await ad.screenshot({ path: CAP + '/d0-administracion-menu.png' });
  await ad.screenshot({ path: CAP + '/d1-administracion-cambios.png' });
  await pestana(ad, 'preguntar'); await ad.screenshot({ path: CAP + '/d2-administracion-preguntar.png' });

  // 5b) «Ver como» (solo el dueño): Administración, Encargado y Conserje, y volver a su vista.
  async function verComo(vista, persona) {
    await menu(d, 'vercomo'); await d.waitForTimeout(200);
    await d.click(`#hoja [data-vista="${vista}"]`); await d.waitForTimeout(300);
    if (persona) { await d.click(`#hoja [data-persona="${persona}"]`); }
    await d.waitForTimeout(900);
  }
  await verComo('administracion');
  res.verAdministracion = { banda: await d.locator('#vercomo').innerText(), pestanas: await d.$$eval('#tabs button', (bs) => bs.map((x) => x.innerText.trim())) };
  await d.click('#yo'); await d.waitForTimeout(200);
  res.verAdministracion.menu = await d.$$eval('#perfil-menu [data-m]', (bs) => bs.map((x) => x.dataset.m));
  await d.screenshot({ path: CAP + '/e1-ver-como-menu.png' });
  await d.click('#perfil-menu [data-m="ajustes"]'); await d.waitForTimeout(300); await d.click('#ajustes-lista [data-m="vercomo"]'); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/e2-ver-como-elegir.png' });
  await d.click('#hoja [data-vista="encargado"]'); await d.waitForTimeout(800);
  res.verEncargado = { banda: await d.locator('#vercomo').innerText(), voz: await d.locator('#preguntar').isVisible(), pestanas: await d.locator('#tabs').isVisible(), circulo: await d.locator('#yo').isVisible() };
  await d.screenshot({ path: CAP + '/e3-ver-como-encargado.png' });
  await d.click('#vercomo-volver'); await d.waitForTimeout(700);
  await verComo('conserje', 'Luis Moreno');
  res.verConserje = { banda: await d.locator('#vercomo').innerText(), titulo: await d.locator('.conserje h1').innerText(),
    hoy: await d.locator('#cons-tabla .ctab-t >> nth=0').innerText().catch(() => null), igualQueLuis: (await d.locator('#vista').innerText().catch(() => 'a')) === (await c.locator('#vista').innerText().catch(() => 'b')),
    manana: (await d.locator('#cons-tabla').innerText()).replace(/\n+/g, ' | ') };
  await d.screenshot({ path: CAP + '/e4-ver-como-conserje.png', fullPage: true });
  await d.click('#vercomo-volver'); await d.waitForTimeout(900);
  res.vueltaDueno = { banda: await d.locator('#vercomo').isVisible(), pestanas: await d.$$eval('#tabs button', (bs) => bs.map((x) => x.innerText.trim())) };

  // 6) El dueño le quita el acceso al encargado: a la siguiente pregunta, la app le pide entrar.
  await menu(d, 'equipo');
  await d.click('#miembros .f:has-text("Paco Encargado")'); await d.waitForTimeout(200);
  await d.uncheck('#hoja input[name=activo]'); await d.click('#hoja button[type=submit]'); await d.waitForTimeout(600);
  await preguntar('qué huecos hay'); await a.waitForTimeout(500);
  res.sinAcceso = await a.locator('.entrar .error').innerText().catch(() => '');

  res.seCorta = { dueno: await corta(d), encargado: await corta(a), conserje: await corta(c), administracion: await corta(ad) };
  console.log(JSON.stringify(Object.assign(res, { llamadas: [...new Set(llamadas)], errores }), null, 1));
  await b.close(); await db.end(); srv.close();
})();

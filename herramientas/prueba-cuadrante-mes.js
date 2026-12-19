// Prueba de punta a punta del cuadrante del mes (v0.10), con el mismo Supabase de mentira que herramientas/prueba-app.js.
// Antes: prueba de punta a punta de la app única (v0.9), sin Supabase: un Supabase de mentira (entrar, correos y funciones)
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
}).listen(8768);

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
  execSync('dropdb --if-exists turnos_cmes && createdb turnos_cmes');
  for (const f of ['pruebas/base-simulada.sql', 'datos/cambios/2026-12-12-turnos-base.sql', 'datos/cambios/2026-12-13-turnos-plataforma.sql',
    'datos/cambios/2026-12-13-turnos-enlaces.sql', 'datos/cambios/2026-12-13-turnos-roles.sql', 'datos/cambios/2026-12-13-turnos-cuatro-roles.sql', 'datos/cambios/2026-12-14-turnos-cuadrante-mes.sql', 'datos/cambios/2026-12-18-turnos-borrador.sql', 'datos/cambios/2026-12-18-turnos-novedades.sql']) execSync(`psql -q -X -v ON_ERROR_STOP=1 -d turnos_cmes -f ${f}`, { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_cmes' }); await db.connect();
  await db.query(`select privado.alta_empresa_turnos('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  const clave = (email, c) => db.query(`update comun.usuarios set password_hash = crypt($2, gen_salt('bf', 4)) where email = $1`, [email, c]);
  await clave('dueno@prueba.es', 'clave-dueno-1');
  const llamadas = [], correos = [];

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
  async function pagina(url, conVoz, viejas) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid',
      geolocation: { latitude: 37.37601, longitude: -5.99852 }, permissions: ['geolocation'] });
    await ctx.route('https://dorunbacwnkwdatfscri.supabase.co/**', supabaseFalso);
    await ctx.addInitScript(() => { window.open = (u) => { window.__abierto = u; }; });
    if (conVoz) await ctx.addInitScript(VOZ_SIMULADA);
    if (viejas) await ctx.addInitScript(() => { window.TURNOS_PESTANAS_VIEJAS = true; });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(url + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(url + ': ' + m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:8768' + url); await p.waitForSelector('.entrar h1, .cab:not([hidden])');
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
  // Datos inventados: dos comunidades y cinco personas.
  const neg = (await db.query("select id from comun.negocios where slug = 'prueba'")).rows[0].id;
  await db.query(`insert into turnos.comunidades_turnos (negocio_id, nombre, direccion) values ($1, 'Residencial Norte', 'Calle Uno, 1'), ($1, 'Edificio Sur', 'Calle Dos, 2')`, [neg]);
  for (const n of ['Ana Uno', 'Bea Dos', 'Ciro Tres', 'Dani Cuatro', 'Eloy Cinco']) await db.query(`insert into turnos.trabajadores_turnos (negocio_id, nombre) values ($1, $2)`, [neg, n]);

  const d = await pagina('/?e=prueba', true);
  // v0.19: los botones de la comunidad están en el panel «Comunidad» de la barra si no están en la tarjeta.
  const accion = async (id) => {
    if (await d.locator('#' + id + ':visible').count()) { await d.click('#' + id); return; }
    await d.click('#tabs [data-p="elegir-com"]'); await d.waitForTimeout(250); await d.click('#dp-' + (id === 'puestos' ? 'puestos' : id));
  };
  await entrar(d, 'dueno@prueba.es', 'clave-dueno-1');
  res.pestanas = await d.$$eval('#tabs button', (bs) => bs.map((x) => x.innerText.trim()).join(','));
  await pestana(d, 'cuadrante');
  await d.screenshot({ path: CAP + '/m1-vacio.png' });
  res.vacio = (await texto(d)).includes('Añadir un turno');
  // Turno 19–23 de lunes a viernes: Ana L–X, Bea J–V.
  await d.click('#vista button:has-text("Añadir un turno")'); await d.waitForTimeout(200);
  await d.fill('#hoja input[name=desde]', '19:00'); await d.fill('#hoja input[name=hasta]', '23:00');
  await d.selectOption('#hoja select[name=todos]', { label: 'Ana Uno' });
  await d.selectOption('#hoja select[name=p4]', { label: 'Bea Dos' }); await d.selectOption('#hoja select[name=p5]', { label: 'Bea Dos' });
  await d.screenshot({ path: CAP + '/m2-turno.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  // Turno 23–7 de lunes a viernes: Ciro. Y 7–19 fin de semana y festivos: Dani.
  if (await d.locator('#vista button:has-text("Turnos de")').count()) await d.click('#vista button:has-text("Turnos de")'); else await accion('puestos');
  await d.waitForTimeout(200);
  await d.click('#hoja button:has-text("Añadir un turno")'); await d.waitForTimeout(200);
  await d.fill('#hoja input[name=desde]', '23:00'); await d.fill('#hoja input[name=hasta]', '07:00');
  await d.selectOption('#hoja select[name=todos]', { label: 'Ciro Tres' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  await d.click('#vista button:has-text("Turnos de")'); await d.waitForTimeout(200);
  await d.click('#hoja button:has-text("Añadir un turno")'); await d.waitForTimeout(200);
  await d.fill('#hoja input[name=desde]', '07:00'); await d.fill('#hoja input[name=hasta]', '19:00');
  await d.click('#hoja .atajos button:has-text("Fin de semana")'); await d.waitForTimeout(100);
  await d.selectOption('#hoja select[name=todos]', { label: 'Dani Cuatro' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  await d.click('#vista button:has-text("Turnos de")'); await d.waitForTimeout(200);
  res.puestos = (await d.locator('#hoja').innerText()).replace(/\n+/g, ' | ');
  await d.screenshot({ path: CAP + '/m3-puestos.png' });
  await d.click('#velo', { position: { x: 10, y: 10 } }); await d.waitForTimeout(200);
  // «Usar el horario habitual»
  await accion('usar-habitual'); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/m4-preparar.png' });
  res.festivos = (await d.locator('#hoja .cm-fest').innerText()).replace(/\n+/g, ' | ');
  await d.click('#preparar-mes'); await d.waitForTimeout(900);
  res.aviso = await d.locator('#aviso').innerText();
  await d.screenshot({ path: CAP + '/m5-mes.png' });
  res.kpis = await d.locator('.kpis').count();
  res.dia8 = (await d.locator('#dia-2026-12-08').innerText()).replace(/\n+/g, ' | ');
  // Cambiar quién hace un turno: el jueves 17 de 19 a 23, y todos los jueves, a Eloy.
  await d.click('#dia-2026-12-17 .cm-p >> nth=0'); await d.waitForTimeout(200);
  if (await d.locator('#hoja .op:has-text("Otra persona")').count()) await d.click('#hoja .op:has-text("Otra persona")'); await d.waitForTimeout(100);
  await d.click('#hoja .op:has-text("Eloy Cinco")');
  await d.click('#hoja .seg button >> nth=1');
  await d.screenshot({ path: CAP + '/m6-cambiar.png' });
  await d.click('#hoja button:has-text("Guardar")'); await d.waitForTimeout(800);
  res.errorHoja = await d.locator('#velo').isVisible() ? await d.locator('#hoja').innerText() : '';
  res.cambiados = await d.locator('#aviso').innerText();
  res.jueves = (await d.locator('#dia-2026-12-03').innerText()).replace(/\n+/g, ' | ') + ' // ' + (await d.locator('#dia-2026-12-31').innerText()).replace(/\n+/g, ' | ');
  // Dejar uno sin cubrir y quitar otro.
  if (res.errorHoja) { console.log(JSON.stringify(res, null, 1)); process.exit(1); }
  await d.click('#dia-2026-12-15 .cm-p >> nth=1'); await d.waitForTimeout(200);
  await d.click('#hoja .op:has-text("Sin cubrir")'); await d.click('#hoja button:has-text("Guardar")'); await d.waitForTimeout(800);
  await d.click('#dia-2026-12-16 .cm-p >> nth=0'); await d.waitForTimeout(200);
  await d.click('#hoja button:has-text("Quitar este turno")'); await d.waitForTimeout(800);
  res.dia15y16 = (await d.locator('#dia-2026-12-15').innerText()).replace(/\n+/g, ' | ') + ' // ' + (await d.locator('#dia-2026-12-16').innerText()).replace(/\n+/g, ' | ');
  res.kpis2 = await d.locator('.kpis').count(); res.barraMes = await d.$$eval('.mesl-bloque .hoyl-barra button', (bs) => bs.map((x) => x.innerText + (x.classList.contains('on') ? '*' : '')).join(','));
  await d.screenshot({ path: CAP + '/m7-mes-cambiado.png', fullPage: true });
  // Vacaciones de Ciro el 18: su turno queda sin cubrir.
  // v0.11: las vacaciones, desde Personas → «Vacaciones y ausencias».
  await pestana(d, 'personas'); await d.screenshot({ path: CAP + '/m16-personas.png' });
  // v0.12: las vacaciones, en la pestaña Novedades; avisa de los turnos que deja sin cubrir.
  await d.click((await d.locator('#ir-ausencias').count()) ? '#ir-ausencias' : '#tabs [data-p="novedades"]'); await d.waitForTimeout(500);
  res.pestanaNovedades = await d.$eval('#vista .tit h1', (x) => x.innerText.trim());
  await d.click('#nueva-novedad'); await d.waitForTimeout(200);
  await d.selectOption('#hoja select[name=persona]', { label: 'Ciro Tres' });
  await d.fill('#hoja input[name=desde]', '2026-12-18');
  await d.screenshot({ path: CAP + '/m23-nueva-novedad.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(900);
  res.avisoNovedad = (await d.locator('#hoja').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m24-novedad-aviso.png' });
  await d.click('#velo', { position: { x: 10, y: 10 } }); await d.waitForTimeout(200);
  // Baja de Dani sin fecha de vuelta, desde el 2 de enero.
  await d.click('#nueva-novedad'); await d.waitForTimeout(200);
  await d.selectOption('#hoja select[name=persona]', { label: 'Dani Cuatro' });
  await d.click('#hoja [data-t="baja"]'); await d.fill('#hoja input[name=desde]', '2027-01-02'); await d.check('#hoja input[name=sin_fin]');
  await d.screenshot({ path: CAP + '/m25-baja.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(900);
  res.avisoBaja = await d.locator('#aviso').innerText();
  res.novedades = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m26-novedades.png' });
  await pestana(d, 'cuadrante'); await d.waitForSelector('#dia-2026-12-18');
  res.dia18 = (await d.locator('#dia-2026-12-18').innerText()).replace(/\n+/g, ' | ');
  // v0.11: al tocar el turno sin cubrir, primero los libres a esa hora; los ocupados, plegados y con el motivo.
  await d.click('#dia-2026-12-18 .cm-p.x'); await d.waitForTimeout(300);
  res.libres = await d.$$eval('#hoja .opciones .op', (bs) => bs.map((x) => x.innerText.replace(/\n/g, ' · ')).join(' | '));
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m19-libres.png' });
  await d.click('#ver-ocupados'); await d.waitForTimeout(150);
  res.ocupados = await d.$$eval('#hoja .op[data-id]', (bs) => bs.filter((x) => x.closest('[hidden]') === null && !x.closest('.opciones')).map((x) => x.innerText.replace(/\n/g, ' · ')).join(' | '));
  await d.screenshot({ path: CAP + '/m20-ocupados.png' });
  await d.click('#velo', { position: { x: 10, y: 10 } }); await d.waitForTimeout(200);
  // v0.10.5: el cuadrante tradicional (tabla por semanas).
  await accion('ver-tradicional'); await d.waitForSelector('.ct');
  res.tradicional = { semanas: await d.locator('.ct .ct-tabla').count(), filas: await d.locator('.ct .ct-tabla').first().locator('tbody tr').count(),
    sin: await d.locator('.ct td.sin').count(), rojo: await d.locator('.ct td.rojo').count(),
    cab: (await d.locator('.ct .ct-tabla').nth(2).locator('thead').innerText()).replace(/\s+/g, ' ') };
  await d.screenshot({ path: CAP + '/m11-tradicional.png' });
  await d.setViewportSize({ width: 844, height: 390 }); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/m12-tradicional-girado.png' });
  await d.setViewportSize({ width: 390, height: 844 });
  await d.click('.ct-cerrar'); res.tradicionalCerrado = !(await d.locator('.ct').count());
  // v0.11 · Borrador: diciembre se preparó después del cambio, así que los conserjes aún no lo ven.
  await pestana(d, 'cuadrante'); await d.waitForSelector('#estado-mes');
  res.estadoAntes = (await d.locator('#estado-mes').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m17-borrador.png' });
  await pestana(d, 'cuadrante'); await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m29-inicio.png' });
  // v0.15 · en Inicio solo la casita; dentro de Turnos, «Inicio · Mes · Novedades · Comunidades».
  const barra = () => d.$$eval('#tabs button', (b) => b.map((x) => x.dataset.p + (x.classList.contains('on') ? '*' : '')).join(','));
  res.barraInicio = await barra();
  await d.click('#menu-cuadros [data-m="cuadrante"]'); await d.waitForTimeout(500); res.barraTurnos = await barra();
  // v0.15.2 · en Turnos: «Inicio · Comunidad · Mes · Novedades», sin la barra gris de la derecha ni flechas.
  res.turnosSinBarraGris = !(await d.locator('#vista .hoyl-barra').count()) && !(await d.locator('#vista button[aria-label="Mes siguiente"]').count());
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m32-barra-turnos.png' });
  await d.click('#tabs [data-p="elegir-com"]'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m33-elegir-comunidad.png' });
  res.listaComunidades = await d.$$eval('#elegir-lista .f:not([data-acc])', (b) => b.map((x) => x.innerText.trim() + (x.classList.contains('on') ? '*' : '')).join(','));
  res.accionesComunidad = await d.$$eval('#elegir-lista [data-acc] b', (b) => b.map((x) => x.innerText.trim()).join(','));
  await d.locator('#elegir-lista .f:not(.on):not([data-acc])').first().click(); await d.waitForTimeout(500);
  res.comunidadElegida = await d.$eval('#vista #mes-comunidad, #vista .hoyl-p h3', (x) => x.innerText.trim());
  res.tarjetaLimpia = { sinCabecera: !(await d.locator('#vista .mesl.limpia .hoyl-p h3').count()), bandas: await d.locator('#vista .banda-dia').count(),
    primera: await d.locator('#vista .banda-dia .mesl-f b').first().innerText().catch(() => ''), sinSabado: !(await d.locator('#vista .mesl-f .pill.g').count()),
    linea: await d.locator('#vista .mesl-t .linea').first().innerText().catch(() => '') };
  await d.click('#tabs [data-p="elegir-mes"]'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m34-elegir-mes.png' });
  res.listaMeses = await d.$$eval('#elegir-lista .f', (b) => b.map((x) => x.innerText.replace(/\n+/g, ' / ').trim() + (x.classList.contains('on') ? '*' : '')).join(' | '));
  await d.locator('#elegir-lista .f.on + .f').click(); await d.waitForTimeout(900);
  res.mesElegido = await d.$eval('#vista .tit h1', (x) => x.innerText.trim()); res.barraTurnosMes = await barra();
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m34b-mes-elegido.png' });
  // Se deja como estaba (la primera comunidad y el mes de antes) para lo que sigue.
  await d.click('#tabs [data-p="elegir-com"]'); await d.waitForTimeout(250); await d.locator('#elegir-lista .f').first().click(); await d.waitForTimeout(400);
  await d.click('#tabs [data-p="elegir-mes"]'); await d.waitForTimeout(250); await d.$eval('#elegir-lista .f.on', (x) => x.previousElementSibling.click()); await d.waitForTimeout(900);
  await d.click('#tabs [data-p="novedades"]'); await d.waitForTimeout(500); res.barraNovedades = await barra();
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  await d.click('#menu-cuadros [data-m="personas"]'); await d.waitForTimeout(300); res.barraPersonas = await barra(); await d.screenshot({ path: CAP + '/m35-barra-personas.png' });
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  await d.click('#menu-cuadros [data-m="novedades"]'); await d.waitForTimeout(500); res.barraSecNovedades = await barra(); await d.screenshot({ path: CAP + '/m36-barra-sec-novedades.png' });
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  await d.click('#menu-cuadros [data-m="clientes"]'); await d.waitForTimeout(400); res.barraSecComunidades = await barra(); await d.screenshot({ path: CAP + '/m37-barra-sec-comunidades.png' });
  await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(500); res.barraSecComunidadesMes = await barra();
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300); res.barraVuelta = await barra();
  await d.click('#yo'); await d.waitForTimeout(200); await d.screenshot({ path: CAP + '/m30-perfil.png' });
  await d.click('#perfil-menu [data-m="ajustes"]'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m31-ajustes.png' });
  await d.click('#ajustes-lista [data-m="vercomo"]'); await d.waitForTimeout(200);
  await d.click('#hoja [data-vista="conserje"]'); await d.waitForTimeout(300); await d.click('#hoja [data-persona]:has-text("Ciro Tres")'); await d.waitForTimeout(900);
  if (/Ver mis/.test(await d.locator('#cons-ver').innerText())) await d.click('#cons-ver'); await d.waitForTimeout(300);
  res.conserjeBorradorNoches = ((await d.locator('#vista').innerText()).match(/23:00/g) || []).length;
  await d.click('#vercomo-volver'); await d.waitForTimeout(800);
  res.pestanaInicial = await d.$eval('#vista .tit h1', (x) => x.innerText.trim());
  await pestana(d, 'cuadrante');
  await d.waitForSelector('#enviar-mes');
  await d.click('#enviar-mes'); await d.waitForTimeout(900);
  res.avisoEnviar = await d.locator('#aviso').innerText();
  res.estadoDespues = (await d.locator('#estado-mes').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
  await d.screenshot({ path: CAP + '/m18-enviado.png' });
  if (await d.locator('#ir-hoy').count()) await d.click('#ir-hoy'); await d.waitForTimeout(500);
  await d.screenshot({ path: CAP + '/m22-hoy.png' });
  res.hoyVisible = await d.$eval('#dia-' + new Date().toISOString().slice(0, 10), (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).catch(() => 'sin turnos hoy');
  // v0.12: preparar enero revisa las novedades: Dani (de baja) queda fuera y avisa.
  if (await d.locator('#vista button[aria-label="Mes siguiente"]').count()) await d.click('#vista button[aria-label="Mes siguiente"]');
  else { await d.click('#tabs [data-p="elegir-mes"]'); await d.waitForTimeout(250); await d.locator('#elegir-lista .f.on + .f').click(); }
  await d.waitForTimeout(900);
  await accion('usar-habitual'); await d.waitForTimeout(200);
  await d.click('#preparar-mes'); await d.waitForTimeout(1200);
  res.avisoPreparar = await d.locator('#aviso-novedades').innerText().catch(() => 'SIN AVISO');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m27-aviso-preparar.png' });
  await d.click('#aviso-novedades button:has-text("Entendido")'); await d.waitForTimeout(300);
  res.enero2 = (await d.locator('#dia-2027-01-02').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => document.getElementById('dia-2027-01-02').scrollIntoView({ block: 'start' })); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/m28-enero.png' });
  // La vista «Hoy» de antes (pestañas viejas), en otra página.
  const d2 = await pagina('/?e=prueba', true, true);
  await entrar(d2, 'dueno@prueba.es', 'clave-dueno-1');
  // Semana: «Por cubrir» con la hora.
  await pestana(d2, 'semana');
  // v0.10.2: Semana empieza por «Hoy en cada comunidad», sin título, días, cifras ni «Por cubrir».
  { const t = await d2.locator('#vista').innerText();
    res.semanaSolaHoy = /^Hoy/.test(t.trim()) && !/Esta semana|Por cubrir/.test(t) && !(await d2.locator('#vista .dias, #vista .kpis').count()); }
  // v0.10.9: barra de comunidades a la derecha; los turnos de la elegida a la izquierda.
  const sinAviso = () => d2.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
  await sinAviso();
  res.hoyBarra = await d2.$$eval('.hoyl-barra button', (bs) => bs.map((x) => x.innerText + (x.classList.contains('on') ? '*' : '')).join(','));
  res.hoyPanel1 = (await d2.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ');
  await d2.screenshot({ path: CAP + '/m10-semana.png' });
  await d2.locator('.hoyl-barra button').nth(1).click(); await d2.waitForTimeout(150);
  res.hoyPanel2 = (await d2.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ');
  await d2.screenshot({ path: CAP + '/m10b-semana-abierta.png' });
  // Muchas comunidades: la barra se desliza y la página no.
  await d2.evaluate(async () => { for (const n of ['Los Remedios', 'Nervión Plaza', 'Triana Río', 'Torre Sevilla', 'Parque Alcosa', 'Bellavista', 'Heliópolis', 'Santa Clara', 'Macarena Tres', 'Pino Montano']) await window.TurnosBase.llamar('guardar_comunidad_turnos', { p: { id: null, nombre: n, direccion: null, alias: '', lat: null, lng: null } }); });
  await pestana(d2, 'clientes'); await d2.click('text=Añadir un cliente'); await d2.waitForTimeout(200);
  await d2.fill('#hoja input[name=nombre]', 'Pino Montano Dos'); await d2.click('#hoja button[type=submit]'); await d2.waitForTimeout(700);
  await pestana(d2, 'semana');
  res.barraDesliza = await d2.$eval('.hoyl-barra', (b) => b.scrollHeight > b.clientHeight + 20);
  res.barraN = await d2.locator('.hoyl-barra button').count();
  await sinAviso();
  await d2.screenshot({ path: CAP + '/m10c-muchas.png' });
  await d2.$eval('.hoyl-barra', (b) => { b.scrollTop = b.scrollHeight; }); await d2.locator('.hoyl-barra button').last().click(); await d2.waitForTimeout(150);
  res.ultima = (await d2.locator('.hoyl-cab h2').innerText());
  await d2.screenshot({ path: CAP + '/m10d-muchas-abajo.png' });
  // Encargado (Ver como): preguntar por voz y «Todos los turnos».
  await menu(d, 'vercomo'); await d.waitForTimeout(200);
  await d.click('#hoja [data-vista="encargado"]'); await d.waitForTimeout(800);
  // v0.10.14: abre en sus turnos de hoy; Mañana; Elegir fecha (los días con turnos, de hoy en adelante).
  await d.waitForSelector('#enc-dias button'); await d.waitForTimeout(300);
  res.encHoy = (await d.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ');
  await d.screenshot({ path: CAP + '/m13-encargado-hoy.png' });
  await d.click('#enc-dias button >> nth=0'); await d.waitForTimeout(300);
  res.encFechas = (await d.locator('.enc-cal-caja').innerText()).replace(/\n+/g, ' | ').slice(0, 220);
  await d.screenshot({ path: CAP + '/m14-encargado-fechas.png' });
  await d.click('.enc-rej button[aria-label^="Martes 22"]'); await d.waitForTimeout(300);
  res.encDia22 = { titulo: await d.locator('.hoyl-cab h2').innerText(), panel: (await d.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | '), boton: await d.locator('#enc-dias button >> nth=0').innerText() };
  await d.screenshot({ path: CAP + '/m15-encargado-dia.png' });
  // v0.10.18: el encargado ya no tiene micrófono; se enciende solo para seguir probando la voz.
  res.encSinMicro = !(await d.isVisible('#hablar'));
  await d.evaluate(() => { window.TURNOS_VOZ_ENCARGADO = true; document.getElementById('hablar').hidden = false; });
  await d.click('#hablar'); await d.waitForTimeout(400);
  await d.fill('#pregunta', 'quién está el martes 22 en Norte').catch(() => {});
  const preguntar = async (t) => { await d.evaluate((x) => { const f = document.getElementById('escribir'); f.hidden = false; document.getElementById('pregunta').value = x; f.requestSubmit(); }, t); await d.waitForTimeout(500); return (await d.locator('.burbuja.turnos >> nth=-1').innerText()).split('\n')[0]; };
  res.voz1 = await preguntar('¿Quién está el martes 22 en el Sur?');
  res.voz2 = await preguntar('¿Quién está el sábado 19 en el Sur por la mañana?');
  res.voz3 = await preguntar('¿Dónde trabaja Ciro el lunes 21?');
  res.voz4 = await preguntar('¿Qué huecos hay en diciembre?');
  await d.click('#ver-todos'); await d.waitForTimeout(600);
  await d.click('#enc-dias button >> nth=1'); await d.waitForTimeout(300);
  res.todos = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ').slice(0, 300);
  await d.screenshot({ path: CAP + '/m8-todos.png', fullPage: true });
  await d.click('#vercomo-volver'); await d.waitForTimeout(800);
  // Conserje (Ver como Ciro): sus noches con su hora.
  await menu(d, 'vercomo'); await d.waitForTimeout(200);
  await d.click('#hoja [data-vista="conserje"]'); await d.waitForTimeout(300); await d.click('#hoja [data-persona]:has-text("Ciro Tres")'); await d.waitForTimeout(900);
  res.conserje = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ').slice(0, 260);
  if (/Ver mis/.test(await d.locator('#cons-ver').innerText())) await d.click('#cons-ver'); await d.waitForTimeout(300);
  res.conserjeEnviadoNoches = ((await d.locator('#vista').innerText()).match(/23:00/g) || []).length;
  res.conserjeProx = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ').slice(200, 600);
  await d.screenshot({ path: CAP + '/m21-conserje-prox.png', fullPage: true });
  await d.screenshot({ path: CAP + '/m9-conserje.png' });
  res.corta = await corta(d);
  res.errores = errores;
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close(); await db.end(); process.exit(0);
})();

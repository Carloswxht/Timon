// Prueba de punta a punta del panel y de la app con cuenta, sin Supabase:
// un Supabase de mentira (entrar y llamar a funciones) que ejecuta las funciones *_turnopro de verdad
// en un Postgres local, como el usuario que ha entrado (rol authenticated).
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<carpeta con pg> CAP=<capturas> node herramientas/prueba-panel.js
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
  execSync('dropdb --if-exists turnopro_panel && createdb turnopro_panel');
  for (const f of ['pruebas/base-simulada.sql', 'datos/cambios/2026-12-12-turnopro-base.sql']) execSync(`psql -q -X -v ON_ERROR_STOP=1 -d turnopro_panel -f ${f}`, { cwd: RAIZ });
  const db = new Client({ database: 'turnopro_panel' }); await db.connect();
  await db.query(`select privado.alta_empresa_turnopro('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  await db.query(`update comun.usuarios set password_hash = crypt('clave-dueno-1', gen_salt('bf', 4)) where email = 'dueno@prueba.es'`);
  const llamadas = [];

  async function supabaseFalso(route) {
    const req = route.request(), url = new URL(req.url()), cuerpo = req.postDataJSON ? (() => { try { return req.postDataJSON(); } catch (e) { return null; } })() : null;
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    if (url.pathname === '/auth/v1/token') {
      const r = await db.query(`select auth_id, email from comun.usuarios where lower(email) = lower($1) and password_hash = crypt($2, password_hash)`, [cuerpo.email, cuerpo.password]);
      if (!r.rows.length) return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' });
      const u = { id: r.rows[0].auth_id, email: r.rows[0].email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
      return json(200, { access_token: jwt(u.id, u.email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: u });
    }
    if (url.pathname === '/auth/v1/user') return json(200, { id: subDe(req.headers().authorization), aud: 'authenticated', role: 'authenticated' });
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (m) {
      const args = cuerpo || {}, nombres = Object.keys(args);
      const valores = nombres.map((k) => args[k] === null ? null : typeof args[k] === 'object' ? JSON.stringify(args[k]) : String(args[k]));
      const sql = `select to_jsonb(public.${m[1]}(${nombres.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as r`;
      llamadas.push(m[1]);
      try {
        await db.query('begin');
        await db.query(`select set_config('prueba.uid', $1, true)`, [subDe(req.headers().authorization) || '']);
        await db.query('set local role authenticated');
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
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    await ctx.route('https://dorunbacwnkwdatfscri.supabase.co/**', supabaseFalso);
    if (conVoz) await ctx.addInitScript(VOZ_SIMULADA);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(url + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(url + ': ' + m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:8767' + url); await p.waitForTimeout(500);
    return p;
  }
  const texto = (p) => p.locator('#contenido').innerText();
  const pestana = async (p, n) => { await p.click(`#pestanas [data-p="${n}"]`); await p.waitForTimeout(400); };
  const res = {};

  // 1) El dueño entra (con contraseña mal y bien) y carga el ejemplo.
  const d = await pagina('/panel/');
  await p0(d);
  async function p0(p) {
    await p.screenshot({ path: CAP + '/p1-entrar.png' });
    await p.fill('input[name=correo]', 'dueno@prueba.es. '); await p.fill('input[name=clave]', 'mala'); await p.click('button[type=submit]'); await p.waitForTimeout(400);
    res.claveMala = await p.locator('.error').innerText();
    await p.fill('input[name=clave]', 'clave-dueno-1'); await p.click('button[type=submit]'); await p.waitForTimeout(700);
    res.vacio = (await texto(p)).includes('Empiece por aquí');
    await p.click('text=Cargar el cuadrante de ejemplo'); await p.waitForTimeout(800);
    await p.screenshot({ path: CAP + '/p2-semana.png' });
    res.semana = (await texto(p)).slice(0, 160).replace(/\n+/g, ' | ');
    await pestana(p, 'fijos'); await p.screenshot({ path: CAP + '/p3-horario-fijo.png' });
    await p.click('text=Añadir turno fijo'); await p.waitForTimeout(200); await p.screenshot({ path: CAP + '/p4-anadir-fijo.png' });
    await p.click('#hoja button:has-text("Cancelar")');
    // Cambio: Rafael (sábados en Los Remedios por la mañana) de vacaciones hoy.
    await pestana(p, 'cambios');
    await p.click('text=Apuntar un cambio'); await p.waitForTimeout(200);
    await p.selectOption('#hoja select[name=persona]', { label: 'Rafael Ortiz' });
    await p.screenshot({ path: CAP + '/p5-apuntar-cambio.png' });
    await p.click('#hoja button[type=submit]'); await p.waitForTimeout(600);
    res.cambios = (await texto(p)).match(/Rafael Ortiz está de vacaciones[^.]*\./)?.[0];
    await p.screenshot({ path: CAP + '/p6-cambios.png' });
    // Equipo: dar acceso a un encargado.
    await pestana(p, 'equipo'); await p.waitForTimeout(300);
    await p.click('text=Dar acceso a alguien'); await p.waitForTimeout(200);
    await p.fill('#hoja input[name=nombre]', 'Paco Encargado'); await p.fill('#hoja input[name=correo]', 'Encargado@Prueba.es. ');
    await p.fill('#hoja input[name=clave]', 'clave-paco-1'); await p.click('#hoja button[type=submit]'); await p.waitForTimeout(700);
    await p.screenshot({ path: CAP + '/p7-equipo.png', fullPage: true });
    res.equipo = (await texto(p)).includes('encargado@prueba.es');
    await p.click('.fila:has-text("Encargado") >> nth=-1 >> button'); await p.waitForTimeout(200);
    await p.screenshot({ path: CAP + '/p8-rol.png' });
    await p.click('#hoja button:has-text("Cancelar")');
  }

  // 2) El encargado entra en TurnoPro una vez y pregunta: el hueco de hoy sale.
  const a = await pagina('/', true);
  await a.screenshot({ path: CAP + '/a1-entrar.png' });
  await a.fill('#entrar-correo', 'encargado@prueba.es'); await a.fill('#entrar-clave', 'clave-paco-1'); await a.click('#entrar-boton'); await a.waitForTimeout(900);
  res.saludo = (await a.locator('.burbuja.turnopro .texto').first().innerText());
  async function preguntar(q) {
    await a.click('#microfono'); await a.evaluate((t) => window.__decir(t), q); await a.click('#microfono'); await a.waitForTimeout(700);
    return a.$$eval('.burbuja.turnopro .texto', (bs) => bs[bs.length - 1].textContent);
  }
  res.antes = await preguntar('quién está hoy en los remedios por la mañana');
  await a.screenshot({ path: CAP + '/a2-respuesta.png' });

  // 3) El dueño apunta que Lola cubre ese turno; el encargado vuelve a preguntar sin recargar.
  await pestana(d, 'cambios');
  await d.click('text=Apuntar un cambio'); await d.waitForTimeout(200);
  await d.check('#hoja input[value=cubre]'); await d.waitForTimeout(100);
  await d.selectOption('#hoja select[name=persona]', { label: 'Lola Gil' });
  await d.selectOption('#hoja select[name=comunidad]', { label: 'Los Remedios' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(600);
  res.despues = await preguntar('quién está hoy en los remedios por la mañana');
  await a.screenshot({ path: CAP + '/a3-respuesta-cambio.png' });

  // 3b) El dueño pone el aspecto de su empresa; el encargado lo ve en su siguiente pregunta.
  res.cabeceraAntes = await a.locator('.cabecera .titulo').innerText();
  await pestana(d, 'aspecto'); await d.waitForTimeout(200);
  await d.fill('input[name=nombre]', 'Conserjería Pérez'); await d.click('.colores button[aria-label="Granate"]');
  await d.fill('input[name=logo]', 'http://mal.es/logo.png'); await d.click('#contenido button[type=submit]'); await d.waitForTimeout(400);
  res.logoMal = await d.locator('#contenido .error').innerText();
  await d.fill('input[name=logo]', ''); await d.click('#contenido button[type=submit]'); await d.waitForTimeout(500);
  await d.screenshot({ path: CAP + '/p9-aspecto.png', fullPage: true });
  res.barraPanel = await d.locator('.barra .marca strong').innerText();
  await d.click('.colores button[aria-label="Granate"]');
  await preguntar('qué huecos hay');
  res.cabeceraDespues = { titulo: await a.locator('.cabecera .titulo').innerText(), letra: await a.locator('.cabecera .avatar').innerText(),
    color: await a.evaluate(() => getComputedStyle(document.querySelector('.cabecera .avatar')).backgroundColor), version: await a.locator('#version').innerText() };
  await a.screenshot({ path: CAP + '/a4-con-marca.png' });

  // 4) Al recargar sigue dentro (no vuelve a pedir la contraseña).
  await a.reload(); await a.waitForTimeout(900);
  res.sigueDentro = await a.locator('#entrar').isHidden();
  res.marcaAlRecargar = await a.locator('.cabecera .titulo').innerText();

  // 5) El encargado en el panel: ve, pero no cambia ni ve el equipo.
  const e = await pagina('/panel/');
  await e.fill('input[name=correo]', 'encargado@prueba.es'); await e.fill('input[name=clave]', 'clave-paco-1'); await e.click('button[type=submit]'); await e.waitForTimeout(700);
  await pestana(e, 'cambios');
  res.encargadoPanel = { apuntar: await e.locator('text=Apuntar un cambio').count(), equipo: await e.locator('#pestanas [data-p=equipo]').isVisible(), aspecto: await e.locator('#pestanas [data-p=aspecto]').isVisible() };

  // 6) El dueño le quita el acceso: a la siguiente pregunta, TurnoPro le pide entrar.
  await pestana(d, 'equipo'); await d.waitForTimeout(300);
  await d.click('.fila:has-text("Paco Encargado") button'); await d.waitForTimeout(200);
  await d.uncheck('#hoja input[name=activo]'); await d.click('#hoja button[type=submit]'); await d.waitForTimeout(500);
  await preguntar('qué huecos hay');
  res.sinAcceso = await a.locator('#entrar-error').innerText().catch(() => '');

  const minLetra = await a.evaluate(() => Math.min(...[...document.querySelectorAll('.entrar-campo, .entrar-boton, .entrar-texto, .entrar-error')].map((x) => parseFloat(getComputedStyle(x).fontSize))));
  console.log(JSON.stringify(Object.assign(res, { minLetraEntrar: minLetra, llamadas: [...new Set(llamadas)], errores }), null, 1));
  await b.close(); await db.end(); srv.close();
})();

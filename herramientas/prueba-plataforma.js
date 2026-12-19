// Prueba de punta a punta del panel de plataforma (alta de empresas, aspecto, baja), sin Supabase:
// un Supabase de mentira (entrar y llamar a funciones) que ejecuta las funciones *_turnos de verdad
// en un Postgres local, como el usuario que ha entrado (rol authenticated).
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<carpeta con pg> CAP=<capturas> node herramientas/prueba-plataforma.js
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
  execSync('dropdb --if-exists turnos_plat && createdb turnos_plat');
  for (const f of ['pruebas/base-simulada.sql', 'datos/cambios/2026-12-12-turnos-base.sql', 'datos/cambios/2026-12-13-turnos-plataforma.sql']) execSync(`psql -q -X -v ON_ERROR_STOP=1 -d turnos_plat -f ${f}`, { cwd: RAIZ });
  const db = new Client({ database: 'turnos_plat' }); await db.connect();
  await db.query(`select privado.alta_empresa_turnos('Conserjería de prueba', 'conserjeria-prueba', 'dueno@prueba.es', 'Carlos')`);
  await db.query(`insert into comun.negocios (slug, nombre, tipo) values ('autonomialab', 'autonomIA Lab', 'plataforma')`);
  await db.query(`insert into comun.usuarios (negocio_id, email, name, password_hash) values ((select id from comun.negocios where slug = 'autonomialab'), 'plataforma@prueba.es', 'Carlos', 'x')`);
  await db.query(`update comun.usuarios set password_hash = crypt('clave-prueba-1', gen_salt('bf', 4))`);
  // Como en Supabase: la empresa de prueba pasa a ser Timón (se aplica el archivo otra vez con la empresa ya creada).
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_plat -f datos/cambios/2026-12-13-turnos-plataforma.sql', { cwd: RAIZ });
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_plat -f datos/cambios/2026-12-13-turnos-enlaces.sql', { cwd: RAIZ });
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_plat -f datos/cambios/2026-12-13-turnos-roles.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_plat -f datos/cambios/2026-12-19-turnos-manifiesto.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const llamadas = [], correos = [];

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
    if (url.pathname === '/auth/v1/recover') { correos.push({ email: cuerpo.email, vuelta: url.searchParams.get('redirect_to') }); return json(200, {}); }
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (m) {
      const args = cuerpo || Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'apikey')), nombres = Object.keys(args);
      const valores = nombres.map((k) => args[k] === null ? null : typeof args[k] === 'object' ? JSON.stringify(args[k]) : String(args[k]));
      const sql = `select to_jsonb(public.${m[1]}(${nombres.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as r`;
      llamadas.push(m[1]);
      try {
        await db.query('begin');
        await db.query(`select set_config('prueba.uid', $1, true)`, [subDe(req.headers().authorization) || '']);
        // Sin cuenta, como en Supabase: rol anon (solo puede lo que tiene permiso para anon).
        await db.query(subDe(req.headers().authorization) ? 'set local role authenticated' : 'set local role anon');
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
    await ctx.route('https://turnos.autonomialab.es/**', (r) => r.fulfill({ path: path.join(RAIZ, new URL(r.request().url()).pathname) }));
    if (conVoz) await ctx.addInitScript(VOZ_SIMULADA);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8768' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(url + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(url + ': ' + m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:8768' + url); await p.waitForTimeout(500);
    return p;
  }
  const res = {};
  const entrar = async (p, correo) => { await p.fill('input[name=correo]', correo); await p.fill('input[name=clave]', 'clave-prueba-1'); await p.click('button[type=submit]'); await p.waitForTimeout(700); };

  // 1) Un dueño no entra en la plataforma.
  const x = await pagina('/plataforma/');
  await x.screenshot({ path: CAP + '/pl1-entrar.png' });
  await entrar(x, 'dueno@prueba.es');
  res.duenoNoEntra = await x.locator('.error').innerText();

  // 2) La plataforma entra y ve Timón con su color y su logo.
  const p = await pagina('/plataforma/');
  await entrar(p, ' Plataforma@Prueba.es. ');
  await p.waitForTimeout(400);
  await p.screenshot({ path: CAP + '/pl2-lista.png', fullPage: true });
  res.lista = await p.$$eval('.empresa b', (bs) => bs.map((b) => b.textContent));
  res.timon = await p.evaluate(() => { const a = document.querySelector('.empresa .avatar'); return { fondo: getComputedStyle(a).backgroundColor, logo: a.querySelector('img') && a.querySelector('img').getAttribute('src') }; });

  // 3) Alta de una empresa nueva con su color: sale en la lista y al dueño le llega el correo de contraseña.
  await p.click('text=Dar de alta una empresa'); await p.waitForTimeout(200);
  await p.fill('#hoja input[name=nombre]', 'Limpiezas Sur, S.L.');
  res.slugSolo = await p.inputValue('#hoja input[name=slug]');
  await p.fill('#hoja input[name=dueno]', 'Marta Gil'); await p.fill('#hoja input[name=email]', 'Marta@Sur.es. ');
  await p.click('#hoja .color[aria-label="Granate"]');
  await p.screenshot({ path: CAP + '/pl3-alta.png' });
  await p.click('#hoja button[type=submit]'); await p.waitForTimeout(900);
  res.aviso = await p.locator('#hoja .nota').first().innerText();
  res.correos = correos.slice();
  await p.screenshot({ path: CAP + '/pl4-ficha-nueva.png' });
  res.fichaNueva = await p.locator('#hoja-titulo').innerText();
  await p.click('#hoja button:has-text("Cancelar")'); await p.waitForTimeout(200);
  res.lista2 = await p.$$eval('.empresa b', (bs) => bs.map((b) => b.textContent));

  // 3b) Repetir la dirección corta da un aviso claro.
  await p.click('text=Dar de alta una empresa'); await p.waitForTimeout(200);
  await p.fill('#hoja input[name=nombre]', 'Limpiezas Sur, S.L.'); await p.fill('#hoja input[name=dueno]', 'Otro'); await p.fill('#hoja input[name=email]', 'otro@sur.es');
  await p.click('#hoja button[type=submit]'); await p.waitForTimeout(500);
  res.slugRepetido = await p.locator('#hoja .error').innerText();
  await p.click('#hoja button:has-text("Cancelar")');

  // 4) Cambiar el aspecto de la nueva (nombre en la app y otro color) y darla de baja.
  await p.click('.empresa:has-text("Limpiezas Sur")'); await p.waitForTimeout(300);
  res.enlacesFicha = await p.$$eval('#hoja .enlace-empresa code', (cs) => cs.map((c) => c.textContent));
  await p.locator('#hoja .enlace-empresa').first().scrollIntoViewIfNeeded();
  await p.screenshot({ path: CAP + '/pl5b-enlaces.png' });
  await p.click('#hoja .enlace-empresa button:has-text("Copiar")'); await p.waitForTimeout(200);
  res.copiado = await p.evaluate(() => navigator.clipboard.readText());
  await p.click('#hoja button:has-text("Mandar al dueño el correo")'); await p.waitForTimeout(400);
  res.correoFicha = correos[correos.length - 1];
  await p.fill('#hoja input[name=nombre_app]', 'Sur Turnos'); await p.click('#hoja .color[aria-label="Verde"]');
  await p.screenshot({ path: CAP + '/pl5-ficha.png' });
  await p.click('#hoja button[type=submit]'); await p.waitForTimeout(600);
  res.lista3 = await p.$$eval('.empresa b', (bs) => bs.map((b) => b.textContent));
  await p.click('.empresa:has-text("Sur Turnos")'); await p.waitForTimeout(300);
  await p.click('#hoja button:has-text("Dar de baja")'); await p.waitForTimeout(600);
  res.estados = await p.$$eval('.empresa', (es) => es.map((e) => e.querySelector('b').textContent + ': ' + e.querySelector('.estado').textContent));
  await p.screenshot({ path: CAP + '/pl6-baja.png', fullPage: true });

  // 5) El dueño de Timón ve su app con nombre, color y logo de Timón (v0.9: app y panel son la misma).
  const a = await pagina('/');
  await a.waitForSelector('#entrar-correo');
  await a.fill('#entrar-correo', 'dueno@prueba.es'); await a.fill('#entrar-clave', 'clave-prueba-1'); await a.click('#entrar-boton'); await a.waitForTimeout(900);
  res.appTimon = { titulo: await a.locator('#empresa').innerText(), logo: await a.locator('#logo img').getAttribute('src').catch(() => null),
    version: await a.locator('#firma').innerText() };
  await a.screenshot({ path: CAP + '/pl7-app-timon.png' });
  // 6) Los enlaces de cada empresa, sin haber entrado: la entrada ya sale con su imagen.
  const enlace = async (url) => { const e = await pagina(url); await e.waitForSelector('.entrar h1'); await e.waitForTimeout(300); return e; };
  const e1 = await enlace('/?e=timon');
  res.enlaceApp = { titulo: await e1.locator('.entrar h1').innerText(), logo: await e1.locator('.entrar .logo img').getAttribute('src').catch(() => null),
    entrar: await e1.locator('#entrar-form').isVisible(), pestana: await e1.title() };
  await e1.screenshot({ path: CAP + '/pl8-enlace-app.png' });
  // v0.17 · El manifiesto lo sirve la base, con una dirección de verdad (no «data:»), y Chrome lo da por instalable.
  { // En su dirección de verdad (turnos.autonomialab.es servida desde el repositorio), como la abriría el móvil.
    const ctxM = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' });
    await ctxM.route('https://dorunbacwnkwdatfscri.supabase.co/**', supabaseFalso);
    await ctxM.route('https://turnos.autonomialab.es/**', (r) => { const pn = new URL(r.request().url()).pathname; return r.fulfill({ path: path.join(RAIZ, pn.endsWith('/') ? pn + 'index.html' : pn) }); });
    const pm = await ctxM.newPage();
    pm.on('pageerror', (e) => errores.push('manifiesto: ' + e.message));
    await pm.goto('https://turnos.autonomialab.es/?e=timon'); await pm.waitForSelector('.entrar h1'); await pm.waitForTimeout(1200);
    const cdp = await ctxM.newCDPSession(pm);
    const am = await cdp.send('Page.getAppManifest');
    let man = null; try { man = JSON.parse(am.data); } catch (x) { man = null; }
    const inst = await cdp.send('Page.getInstallabilityErrors').catch((x) => ({ installabilityErrors: [{ errorId: 'sin-dato: ' + x.message }] }));
    res.manifiestoTimon = { url: am.url.replace(/apikey=[^&]+/, 'apikey=…'), errores: (am.errors || []).map((x) => x.message), nombre: man && man.name,
      inicio: man && man.start_url, icono: man && man.icons && man.icons[0].src, color: man && man.theme_color,
      instalable: (inst.installabilityErrors || []).map((x) => x.errorId) };
    await ctxM.close(); }
  const e2 = await enlace('/panel/?e=timon');
  res.enlacePanel = { direccion: new URL(e2.url()).pathname + new URL(e2.url()).search, h1: await e2.locator('.entrar h1').innerText(), pestana: await e2.title() };
  await e2.screenshot({ path: CAP + '/pl9-enlace-panel.png' });
  await e2.fill('#entrar-correo', 'dueno@prueba.es'); await e2.click('text=He olvidado mi contraseña'); await e2.waitForTimeout(400);
  res.correoPanel = correos[correos.length - 1];
  const e3 = await enlace('/?e=no-existe');
  res.enlaceNoExiste = await e3.locator('.entrar h1').innerText();
  const e4 = await enlace('/?e=limpiezas-sur-sl');
  res.enlaceDeBaja = await e4.locator('.entrar h1').innerText();
  // Una cuenta de otra empresa que entra por el enlace de Timón: entra en la suya y ve lo suyo, nunca Timón.
  await db.query(`update comun.negocios set activo = true where slug = 'limpiezas-sur-sl'`);
  await db.query(`update comun.usuarios set password_hash = crypt('clave-prueba-1', gen_salt('bf', 4)) where email = 'marta@sur.es'`);
  const e5 = await enlace('/panel/?e=timon');
  await e5.fill('#entrar-correo', 'marta@sur.es'); await e5.fill('#entrar-clave', 'clave-prueba-1'); await e5.click('#entrar-boton'); await e5.waitForTimeout(1100);
  res.otraConEnlace = { titulo: await e5.locator('#empresa').innerText(), pestana: await e5.title() };
  const r = await db.query(`select public.marca_correo_turnos(id) m from comun.negocios where slug = 'timon'`);
  res.correoTimon = r.rows[0].m;

  console.log(JSON.stringify(Object.assign(res, { llamadas: [...new Set(llamadas)], errores }), null, 1));
  await b.close(); await db.end(); srv.close();
})();

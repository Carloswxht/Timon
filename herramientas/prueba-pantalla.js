// Prueba de la app (v0.9) sin base: preguntar por voz simulada, la pantalla del conserje y la de entrar.
// Uso: CAP=<carpeta de capturas> node herramientas/prueba-pantalla.js  (sirve el repositorio en :8765)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8765);

const VOZ_SIMULADA = () => {
  window.__oidos = []; window.__leido = [];
  class Rec { start() { window.__rec = this; window.__arranques = (window.__arranques || 0) + 1; } stop() { setTimeout(() => { if (this.__pend && this.onresult) this.onresult({ resultIndex: 0, results: [{ 0: { transcript: this.__pend }, isFinal: true, length: 1 }] }); this.onend && this.onend(); }, 300); } abort() {} }
  window.webkitSpeechRecognition = Rec; window.SpeechRecognition = Rec;
  window.__decir = (txt, final) => { const r = window.__rec; const res = [{ 0: { transcript: txt }, isFinal: !!final, length: 1 }];
    r.__pend = final ? null : txt; r.onresult({ resultIndex: 0, results: res }); };
  window.speechSynthesis.speak = (u) => { window.__leido.push(u.text); setTimeout(() => u.onend && u.onend(), 50); };
};
(async () => {
  const b = await chromium.launch();
  const errores = [];
  async function pagina(conVoz, hora, ruta) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    if (hora) await ctx.addInitScript(`{const F=${hora};const D=Date;window.Date=class extends D{constructor(...a){super(...(a.length?a:[F]))} static now(){return F}};}`);
    if (conVoz) await ctx.addInitScript(VOZ_SIMULADA); else await ctx.addInitScript(() => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; });
    await ctx.addInitScript(() => { window.TURNOS_VOZ_ENCARGADO = true; });   // v0.10.18: la voz del encargado, apagada; aquí se prueba
    const p = await ctx.newPage();
    p.on('pageerror', e => errores.push(e.message)); p.on('console', m => m.type() === 'error' && errores.push(m.text()));
    await p.goto('http://localhost:8765/' + (ruta == null ? '?ejemplo' : ruta)); await p.waitForTimeout(400);
    // v0.10.14: el encargado (y la demostración) abre en sus turnos; la voz está en el micrófono de arriba.
    if (await p.locator('#hablar').isVisible()) { await p.waitForTimeout(300); await p.click('#hablar'); await p.waitForTimeout(400); }
    return p;
  }
  const HORA = new Date(2026, 11, 12, 10, 30).getTime();
  const p = await pagina(true, HORA);
  await p.screenshot({ path: CAP + '/1-inicio.png' });
  await p.click('#microfono');
  await p.evaluate(() => window.__decir('quién está hoy en los remedios', false));
  await p.waitForTimeout(300);
  await p.screenshot({ path: CAP + '/2-escuchando.png' });
  await p.evaluate(() => { window.__decir('quién está hoy en los remedios por la tarde', true); window.__rec.onend(); }); // pausa: vuelve a escuchar solo
  const arranques = await p.evaluate(() => window.__arranques);
  await p.click('#microfono'); await p.waitForTimeout(700);
  await p.screenshot({ path: CAP + '/3-respuesta.png' });
  const textos = await p.$$eval('.burbuja', bs => bs.map(x => x.innerText.replace(/\n+/g, ' | ')));
  await p.locator('.burbuja.turnos .escuchar').last().click(); await p.waitForTimeout(20);
  const leido = await p.evaluate(() => window.__leido);
  await p.click('#microfono'); await p.evaluate(() => window.__decir('qué huecos hay', true)); await p.click('#microfono'); await p.waitForTimeout(700);
  await p.screenshot({ path: CAP + '/4-huecos.png' });
  // como en Android: solo llega lo parcial y la frase buena llega al parar
  await p.click('#microfono'); await p.evaluate(() => window.__decir('quién abre mañana', false)); await p.click('#microfono'); await p.waitForTimeout(700);
  const android = await p.$$eval('.burbuja.turnos .texto', bs => bs[bs.length - 1].textContent);
  // silencio: pulsa y vuelve a pulsar sin hablar
  await p.click('#microfono'); await p.waitForTimeout(50); await p.click('#microfono'); await p.waitForTimeout(400);
  const silencio = await p.$$eval('.burbuja.turnos .texto', bs => bs[bs.length - 1].textContent);
  const q = await pagina(false, HORA);
  await q.screenshot({ path: CAP + '/5-sin-voz.png' });
  await q.fill('#pregunta', '¿Dónde está Luis el lunes?'); await q.press('#pregunta', 'Enter'); await q.waitForTimeout(600);
  const sinVoz = await q.$$eval('.burbuja.turnos .texto', bs => bs[bs.length - 1].textContent);
  await q.screenshot({ path: CAP + '/6-escrito.png' });
  // tamaños mínimos de letra en la conversación
  const visibles = await p.evaluate(() => ({ estado: !!document.querySelector('#estado:not([hidden])'), pestanas: !document.getElementById('tabs').hidden }));
  const minLetra = await p.$$eval('.burbuja .texto', es => Math.min(...es.map(e => parseFloat(getComputedStyle(e).fontSize))));
  // Conserje (demostración con Luis Moreno): viernes trabajando, sábado de día libre
  const conserje = {};
  for (const [nombre, hora] of [['7-conserje', new Date(2026, 11, 11, 9, 0).getTime()], ['8-conserje-libre', HORA]]) {
    const c = await pagina(false, hora, '?ejemplo=conserje');
    await c.screenshot({ path: CAP + '/' + nombre + '.png' });
    conserje[nombre] = await c.evaluate(() => ({
      titulo: document.querySelector('.conserje h1').textContent,
      hoy: document.querySelector('.hero').innerText.replace(/\n+/g, ' | '),
      manana: document.querySelectorAll('.card.caja')[0].innerText.replace(/\n+/g, ' | '),
      proximos: document.querySelectorAll('.lista .fila').length,
      mapa: (document.querySelector('.hero .ir') || {}).href || null,
      otros: ['Pepa', 'Antonio', 'Rafael', 'Triana'].filter(n => document.body.innerText.includes(n)),
      pestanas: !document.getElementById('tabs').hidden,
      hayQueBajar: document.documentElement.scrollHeight > 844 }));
  }
  const e = await pagina(false, null, ''); await e.waitForSelector('.entrar h1');
  await e.screenshot({ path: CAP + '/9-entrar.png' });
  const entrar = await e.evaluate(() => ({ titulo: document.querySelector('.entrar h1').textContent, form: !!document.getElementById('entrar-form') }));
  console.log(JSON.stringify({ visibles, android, arranques, textos, leido, silencio, sinVoz, minLetra, conserje, entrar, errores }, null, 1));
  await b.close(); srv.close();
})();

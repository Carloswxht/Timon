// Genera los iconos de la app (PNG) desde un SVG. Uso: node herramientas/iconos.js
const { chromium } = require('playwright');
const path = require('path');
// v0.18 (Carlos, 19 dic: «haz el icono T de Turnos»): una «T» blanca sobre el azul de Turnos (#1F4E99),
// dibujada con formas (no depende de ninguna letra). El timón dorado de antes está en archivo/iconos-timon/ y en svgTimon.
const svg = (relleno) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#1F4E99"/>
<g transform="translate(256 256) scale(${relleno})" fill="#FFFFFF">
<rect x="-118" y="-128" width="236" height="58" rx="12"/><rect x="-31" y="-128" width="62" height="256" rx="12"/></g></svg>`;
const svgTimon = (relleno) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#141619"/>
<g transform="translate(256 256) scale(${relleno})" fill="none" stroke="#CDAE7A" stroke-linecap="round">
<circle r="96" stroke-width="22"/><circle r="26" fill="#CDAE7A" stroke="none"/>
<g stroke-width="22"><line y1="-160" y2="160"/><line x1="-160" x2="160"/>
<line x1="-113" y1="-113" x2="113" y2="113"/><line x1="113" y1="-113" x2="-113" y2="113"/></g></g></svg>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [nombre, tam, relleno] of [['icono-512', 512, 1.15], ['icono-192', 192, 1.15], ['icono-180', 180, 1.15], ['icono-maskable-512', 512, 0.85]]) {
    await p.setViewportSize({ width: tam, height: tam });
    await p.setContent(`<style>html,body{margin:0}svg{display:block;width:${tam}px;height:${tam}px}</style>${svg(relleno)}`);
    await p.screenshot({ path: path.join(__dirname, '..', 'icons', nombre + '.png') });
  }
  await b.close();
})();

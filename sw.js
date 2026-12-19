/* Turnos · funciona aunque falle la conexión (la voz sí necesita internet). */
var VERSION = 'turnos-v0.13.1';
var ARCHIVOS = ['./', 'index.html', 'css/turnos.css?v=0.13.1.1', 'js/vendor/supabase-2.120.0.js', 'js/conexion.js?v=0.13.1.1', 'js/marca.js?v=0.13.1.1', 'js/cuadrante.js?v=0.13.1.1',
  'js/datos-ejemplo.js?v=0.13.1.1', 'js/respuestas.js?v=0.13.1.1', 'js/ui.js?v=0.13.1.1', 'js/conserje.js?v=0.13.1.1', 'js/encargado.js?v=0.13.1.1', 'js/todos.js?v=0.13.1.1', 'js/gestion.js?v=0.13.1.1', 'js/app.js?v=0.13.1.1',
  'fuentes/inter.woff2', 'manifest.json', 'icons/icono-192.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ARCHIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Primero la red (siempre lo último); si no hay, la copia guardada.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    var copia = r.clone();
    caches.open(VERSION).then(function (c) { c.put(e.request, copia); });
    return r;
  }).catch(function () { return caches.match(e.request).then(function (r) { return r || caches.match('index.html'); }); }));
});

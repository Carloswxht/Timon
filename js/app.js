/* Timón · pantalla del encargado (Fase 1: datos de ejemplo, sin base ni IA).
   Pulsar una vez para hablar y otra para terminar. Nada se borra ni se rompe. */
(function () {
  'use strict';

  var ahora = new Date();
  var cuadrante = TimonDatos.crearCuadranteEjemplo(ahora);
  var conv = document.getElementById('conversacion');
  var boton = document.getElementById('microfono');
  var estado = document.getElementById('estado');
  var formulario = document.getElementById('escribir');
  var campo = document.getElementById('pregunta');

  // Carlos, 12 dic: en el panel del micrófono, solo el botón verde (sin pastillas ni texto).
  // Se dejan apagadas, no borradas, por si se quieren otra vez.
  var MOSTRAR_SUGERENCIAS = false;
  var MOSTRAR_ESTADO = false;
  var SUGERENCIAS = ['¿Quién trabaja hoy?', '¿Quién libra mañana?', '¿Qué huecos hay?', '¿Quién está ahora?', '¿Quién falta esta semana?'];
  var ICONO_MIC_PEQ = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  var ICONO_ALTAVOZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ICONO_PARAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>';
  var ICONO_AVISO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.5 20h19z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 10v4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.3" fill="currentColor"/></svg>';
  var ICONO_FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var partesFecha = TimonRespuestas.fechaCabecera(ahora).split(', ');
  document.getElementById('fecha').textContent = 'Hoy, ' + partesFecha[0].toLowerCase() + ' ' + partesFecha[1];

  // ---------- burbujas ----------
  function el(etiqueta, clase, texto) {
    var e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  function burbujaTimon(texto, opciones) {
    opciones = opciones || {};
    var b = el('div', 'burbuja timon' + (opciones.aviso ? ' aviso' : ''));
    if (opciones.aviso) {
      var quien = el('span', 'quien');
      quien.innerHTML = ICONO_AVISO;
      quien.appendChild(document.createTextNode('Atención'));
      b.appendChild(quien);
    }
    b.appendChild(el('p', 'texto', texto));
    var esc = el('button', 'escuchar');
    esc.type = 'button';
    pintarEscuchar(esc, false);
    esc.addEventListener('click', function () { leer(texto, esc); });
    b.appendChild(esc);
    conv.appendChild(b);
    return b;
  }

  function burbujaUsted(texto, porVoz) {
    var b = el('div', 'burbuja usted');
    var quien = el('span', 'quien');
    if (porVoz) quien.innerHTML = ICONO_MIC_PEQ;
    quien.appendChild(document.createTextNode(porVoz ? 'Usted dijo' : 'Usted preguntó'));
    b.appendChild(quien);
    b.appendChild(el('p', 'texto', texto));
    conv.appendChild(b);
    return b;
  }

  // Preguntas rápidas: pastillas fijas encima del micrófono.
  var cajaSugerencias = document.getElementById('sugerencias');
  cajaSugerencias.hidden = !MOSTRAR_SUGERENCIAS;
  estado.hidden = !MOSTRAR_ESTADO;
  if (MOSTRAR_SUGERENCIAS) SUGERENCIAS.forEach(function (txt) {
    var bt = el('button', 'sugerencia', txt);
    bt.type = 'button';
    bt.addEventListener('click', function () { if (escuchando) terminar(true); preguntar(txt, false); });
    cajaSugerencias.appendChild(bt);
  });
  function ponerSugerencias() { /* ya están siempre visibles en el pie */ }

  function preguntar(texto, porVoz) {
    callar();
    var u = burbujaUsted(texto, porVoz);
    var r = TimonRespuestas.responder(texto, cuadrante, new Date());
    burbujaTimon(r.texto);
    ponerSugerencias();
    u.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- leer en voz alta ----------
  var voz = null;
  function elegirVoz() {
    if (!('speechSynthesis' in window)) return;
    var vs = window.speechSynthesis.getVoices();
    voz = vs.filter(function (v) { return v.lang === 'es-ES'; })[0] ||
          vs.filter(function (v) { return /^es/i.test(v.lang); })[0] || null;
  }
  if ('speechSynthesis' in window) {
    elegirVoz();
    window.speechSynthesis.onvoiceschanged = elegirVoz;
  }

  var botonSonando = null;
  function pintarEscuchar(b, sonando) {
    b.classList.toggle('sonando', sonando);
    b.innerHTML = (sonando ? ICONO_PARAR : ICONO_ALTAVOZ) + '<span>' + (sonando ? 'Parar' : 'Escuchar') + '</span>';
  }
  function callar() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (botonSonando) { pintarEscuchar(botonSonando, false); botonSonando = null; }
  }
  function leer(texto, b) {
    if (!('speechSynthesis' in window)) { burbujaTimon('Este móvil no puede leer en voz alta.'); return; }
    if (botonSonando === b) { callar(); return; }
    callar();
    var u = new SpeechSynthesisUtterance(texto.replace(/«|»/g, ''));
    u.lang = 'es-ES';
    if (voz) u.voice = voz;
    u.rate = 0.92;
    u.onend = u.onerror = function () { if (botonSonando === b) { pintarEscuchar(b, false); botonSonando = null; } };
    botonSonando = b;
    pintarEscuchar(b, true);
    window.speechSynthesis.speak(u);
  }

  // ---------- escuchar (voz a texto) ----------
  var Reconocimiento = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, escuchando = false, oidoFinal = '', oidoParcial = '', burbujaEscucha = null, limite = null, errorGrave = null;

  function mostrarEscribir(motivo, decirlo) {
    if (decirlo && motivo && !formulario.hidden) decirlo = false; // ya se dijo
    if (decirlo && motivo) burbujaTimon(motivo);
    formulario.hidden = false;
    if (motivo) estado.textContent = motivo;
  }

  function pintarBoton() {
    boton.classList.toggle('escuchando', escuchando);
    boton.setAttribute('aria-label', escuchando ? 'Pulse para terminar' : 'Pulse y pregunte');
    if (!errorGrave) estado.textContent = escuchando ? 'Pulse para terminar' : 'Pulse y pregunte';
  }

  function actualizarOido() {
    if (!burbujaEscucha) return;
    var t = (oidoFinal + ' ' + oidoParcial).trim();
    burbujaEscucha.querySelector('.oido').textContent = t ? '«' + t + '»' : '';
  }

  function empezar() {
    callar();
    errorGrave = null;
    oidoFinal = ''; oidoParcial = '';
    escuchando = true;
    burbujaEscucha = el('div', 'burbuja escuchando');
    burbujaEscucha.appendChild(el('span', 'quien', 'Le escucho… Hable tranquilo.'));
    burbujaEscucha.appendChild(el('p', 'oido'));
    conv.appendChild(burbujaEscucha);
    burbujaEscucha.scrollIntoView({ behavior: 'smooth', block: 'end' });
    pintarBoton();
    arrancar();
    clearTimeout(limite);
    limite = setTimeout(function () { if (escuchando) terminar(); }, 60000); // como mucho, un minuto
  }

  function arrancar() {
    rec = new Reconocimiento();
    rec.lang = 'es-ES';
    rec.interimResults = true;
    rec.continuous = false; // en Android, una frase cada vez y volvemos a escuchar hasta que pulse
    rec.maxAlternatives = 1;
    rec.onresult = function (ev) {
      var parcial = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var txt = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) oidoFinal = (oidoFinal + ' ' + txt).trim();
        else parcial += txt;
      }
      oidoParcial = parcial;
      actualizarOido();
    };
    rec.onerror = function (ev) {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        errorGrave = 'Para hablar, el móvil tiene que dejar usar el micrófono. Mientras, puede escribir la pregunta.';
      } else if (ev.error === 'network') {
        errorGrave = 'Sin conexión no puedo entender la voz. Puede escribir la pregunta.';
      } else if (ev.error === 'audio-capture') {
        errorGrave = 'No encuentro el micrófono. Puede escribir la pregunta.';
      }
    };
    rec.onend = function () {
      if (oidoParcial) { oidoFinal = (oidoFinal + ' ' + oidoParcial).trim(); oidoParcial = ''; }
      if (cerrando) { contestar(); return; } // ya pulsó para terminar: ahora sí llega lo último que oyó
      if (escuchando && !errorGrave) { try { arrancar(); return; } catch (e) { /* sigue abajo */ } }
      if (escuchando) terminar();
    };
    try { rec.start(); } catch (e) { errorGrave = 'No he podido abrir el micrófono. Puede escribir la pregunta.'; terminar(); }
  }

  // Al pulsar para terminar no se corta en seco: en Android la frase entendida llega
  // justo al parar, así que se espera a que el móvil la dé (como mucho 2,5 s).
  var cerrando = false, esperaCierre = null;
  function terminar(sinPreguntar) {
    if (cerrando) return;
    escuchando = false;
    clearTimeout(limite);
    pintarBoton();
    var r = rec;
    if (sinPreguntar === true || !r) {
      rec = null;
      if (r) { r.onend = null; r.onresult = null; try { r.abort(); } catch (e) { /* ya parado */ } }
      if (sinPreguntar === true) { quitarEscucha(); return; }
      contestar();
      return;
    }
    cerrando = true;
    try { r.stop(); } catch (e) { contestar(); return; }
    esperaCierre = setTimeout(contestar, 2500);
  }

  function quitarEscucha() {
    if (burbujaEscucha) { burbujaEscucha.remove(); burbujaEscucha = null; }
  }

  function contestar() {
    clearTimeout(esperaCierre);
    cerrando = false;
    var r = rec; rec = null;
    if (r) { r.onend = null; r.onresult = null; r.onerror = null; try { r.abort(); } catch (e) { /* ya parado */ } }
    if (oidoParcial) { oidoFinal = (oidoFinal + ' ' + oidoParcial).trim(); oidoParcial = ''; }
    quitarEscucha();
    pintarBoton();
    if (errorGrave) {
      burbujaTimon(errorGrave);
      mostrarEscribir(errorGrave);
      ponerSugerencias();
      return;
    }
    var texto = oidoFinal.trim();
    oidoFinal = '';
    if (!texto) {
      burbujaTimon('No le he oído bien. Pulse el botón, hable cerca del móvil y vuelva a pulsar al terminar.');
      ponerSugerencias();
      conv.lastChild.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    preguntar(texto.charAt(0).toUpperCase() + texto.slice(1), true);
  }

  boton.addEventListener('click', function () {
    if (!Reconocimiento) { mostrarEscribir('Este móvil no entiende la voz. Escriba la pregunta abajo.', true); campo.focus(); return; }
    if (cerrando) return;
    if (escuchando) terminar(); else empezar();
  });

  formulario.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var t = campo.value.trim();
    if (!t) { campo.focus(); return; }
    campo.value = '';
    campo.blur();
    preguntar(t, false);
  });

  // ---------- al abrir: saludo y aviso de huecos ----------
  var aviso = TimonRespuestas.avisoAlAbrir(cuadrante, ahora);
  burbujaTimon(TimonRespuestas.saludo(ahora) + '. Pulse el botón verde y pregúnteme por los turnos. Por ejemplo: ¿quién está hoy en Los Remedios por la tarde?');
  if (aviso.huecos) burbujaTimon(aviso.texto, { aviso: true });
  ponerSugerencias();

  if (!Reconocimiento) {
    boton.hidden = true;
    mostrarEscribir('Este móvil no entiende la voz. Escriba la pregunta abajo.', true);
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* sin conexión no pasa nada */ });
  }
})();

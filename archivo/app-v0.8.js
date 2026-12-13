/* Turnos · pantalla del encargado.
   Con su cuenta, lee el cuadrante de la base en cada pregunta (horario fijo + cambios del panel).
   Sin cuenta, se puede ver la demostración con el cuadrante de ejemplo.
   Pulsar una vez para hablar y otra para terminar. Nada se borra ni se rompe. */
(function () {
  'use strict';

  var ahora = new Date();
  var cuadrante = null;      // lo último que se leyó
  var modo = null;           // 'cuenta' (datos de la base) o 'ejemplo'
  var B = window.TurnosBase, CU = window.TurnosCuadrante, M = window.TurnosMarca;
  var PRODUCTO = 'Turnos';   // «Turnos, de autonomIA Lab» (Carlos, 12 dic)
  var conv = document.getElementById('conversacion');
  var boton = document.getElementById('microfono');
  var estado = document.getElementById('estado');
  var formulario = document.getElementById('escribir');
  var campo = document.getElementById('pregunta');

  // Carlos, 12 dic: en el panel del micrófono, solo el botón verde (sin pastillas ni texto).
  // Se dejan apagadas, no borradas, por si se quieren otra vez.
  var VERSION = '0.8';
  var MOSTRAR_SUGERENCIAS = false;
  var MOSTRAR_ESTADO = false;
  var SUGERENCIAS = ['¿Quién trabaja hoy?', '¿Quién libra mañana?', '¿Qué huecos hay?', '¿Quién está ahora?', '¿Quién falta esta semana?'];
  var ICONO_MIC_PEQ = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  var ICONO_ALTAVOZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ICONO_PARAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>';
  var ICONO_AVISO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.5 20h19z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 10v4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.3" fill="currentColor"/></svg>';
  var ICONO_FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // ---------- aspecto de la empresa (nombre, color y logo) ----------
  var partesMarca = { avatar: document.querySelector('.cabecera .avatar'), titulo: document.querySelector('.cabecera .titulo') };
  var marcaDeCuenta = false;   // la de la cuenta (o la demostración) manda sobre la del enlace
  function ponerMarca(marca, guardarla) {
    if (!marca) return;
    M.aplicar(marca, partesMarca);
    document.title = marca.nombre || PRODUCTO;
    if (guardarla) M.guardar(marca);
  }
  function marcaProducto() {
    M.aplicar({ nombre: PRODUCTO, color: M.AZUL }, partesMarca);
    document.title = PRODUCTO;
  }
  // Con el enlace de la empresa (?e=SLUG), su imagen antes de entrar; sin él, la última que se usó en este móvil.
  if (M.enlace() && B) {
    M.delEnlace(B).then(function (m) { if (!marcaDeCuenta) ponerMarca(m || M.guardada(), !!m); });
  } else ponerMarca(M.guardada(), false);

  var partesFecha = TurnosRespuestas.fechaCabecera(ahora).split(', ');
  document.getElementById('fecha').textContent = 'Hoy, ' + partesFecha[0].toLowerCase() + ' ' + partesFecha[1];

  // ---------- burbujas ----------
  function el(etiqueta, clase, texto) {
    var e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  function burbujaTurnos(texto, opciones) {
    opciones = opciones || {};
    var b = el('div', 'burbuja turnos' + (opciones.aviso ? ' aviso' : ''));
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

  // Cada pregunta lee el cuadrante de ese momento: así cuenta el último cambio del panel.
  function preguntar(texto, porVoz) {
    callar();
    var u = burbujaUsted(texto, porVoz);
    u.scrollIntoView({ behavior: 'smooth', block: 'start' });
    refrescar().then(function () {
      if (!cuadrante) {
        burbujaTurnos('Ahora no puedo leer el cuadrante. Compruebe que el móvil tiene internet y vuelva a preguntar.');
        return;
      }
      var r = TurnosRespuestas.responder(texto, cuadrante, new Date());
      burbujaTurnos(r.texto);
      ponerSugerencias();
      u.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // ---------- el cuadrante: de la base o de ejemplo ----------
  function conPlazo(promesa, ms) {
    return Promise.race([promesa, new Promise(function (_, mal) { setTimeout(function () { mal(new Error('Failed: plazo')); }, ms); })]);
  }
  function refrescar() {
    var hoy = new Date();
    if (modo === 'ejemplo') { cuadrante = TurnosDatos.crearCuadranteEjemplo(hoy); return Promise.resolve(true); }
    var desde = CU.sumar(CU.clave(hoy), -7), hasta = CU.sumar(CU.clave(hoy), 21);
    return conPlazo(B.llamar('datos_turnos', { p_desde: desde, p_hasta: hasta }), 8000).then(function (d) {
      cuadrante = CU.construir(d, desde, hasta);
      if (d.marca) { marcaDeCuenta = true; ponerMarca(d.marca, true); }
      return true;
    }).catch(function (e) {
      // Sin conexión se contesta con lo último leído; si la cuenta ya no vale, a la entrada.
      if (/SESION_CADUCADA|CUENTA_DESACTIVADA|SIN_ROL|SIN_PERMISO/.test(e.message || '')) { cuadrante = null; pantallaEntrar(B.mensaje(e)); }
      return false;
    });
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
    if (!('speechSynthesis' in window)) { burbujaTurnos('Este móvil no puede leer en voz alta.'); return; }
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
    if (decirlo && motivo) burbujaTurnos(motivo);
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
      burbujaTurnos(errorGrave);
      mostrarEscribir(errorGrave);
      ponerSugerencias();
      return;
    }
    var texto = oidoFinal.trim();
    oidoFinal = '';
    if (!texto) {
      burbujaTurnos('No le he oído bien. Pulse el botón, hable cerca del móvil y vuelva a pulsar al terminar.');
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

  // ---------- entrar con la cuenta (una sola vez: luego se queda dentro) ----------
  var entrar = document.getElementById('entrar');
  var mando = document.querySelector('.mando');
  var version = document.getElementById('version');
  function pantallaEntrar(motivo) {
    callar();
    if (escuchando) terminar(true);
    conv.hidden = true; mando.hidden = true; entrar.hidden = false;
    version.textContent = PRODUCTO + ' de autonomIA Lab · v' + VERSION;
    var err = document.getElementById('entrar-error');
    err.textContent = motivo || ''; err.hidden = !motivo;
  }
  document.getElementById('entrar-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var err = document.getElementById('entrar-error');
    var bt = document.getElementById('entrar-boton');
    var correo = B.limpiarCorreo(document.getElementById('entrar-correo').value);
    var clave = document.getElementById('entrar-clave').value;
    if (!correo || !clave) { err.textContent = 'Escriba su correo y su contraseña.'; err.hidden = false; return; }
    bt.disabled = true; err.hidden = true;
    B.cliente.auth.signInWithPassword({ email: correo, password: clave }).then(function (r) {
      bt.disabled = false;
      if (r.error) { err.textContent = B.mensaje(r.error); err.hidden = false; return; }
      document.getElementById('entrar-clave').value = '';
      iniciar();
    });
  });
  document.getElementById('ver-ejemplo').addEventListener('click', function () { empezarConversacion('ejemplo'); });

  // ---------- al abrir: saludo y aviso de huecos ----------
  function empezarConversacion(m) {
    modo = m;
    entrar.hidden = true; conv.hidden = false; mando.hidden = false;
    conv.innerHTML = '';
    version.textContent = (modo === 'ejemplo' ? 'Ejemplo · ' : '') + PRODUCTO + ' de autonomIA Lab · v' + VERSION;
    if (modo === 'ejemplo') { marcaDeCuenta = true; marcaProducto(); }
    refrescar().then(function () {
      ahora = new Date();
      var primera = cuadrante && cuadrante.comunidades[0] ? cuadrante.comunidades[0].nombre : 'Los Remedios';
      burbujaTurnos(TurnosRespuestas.saludo(ahora) + '. Pulse el botón verde y pregúnteme por los turnos. Por ejemplo: ¿quién está hoy en ' + primera + ' por la tarde?');
      if (!cuadrante) burbujaTurnos('Ahora no puedo leer el cuadrante. Compruebe que el móvil tiene internet.');
      else {
        var aviso = TurnosRespuestas.avisoAlAbrir(cuadrante, ahora);
        if (aviso.huecos) burbujaTurnos(aviso.texto, { aviso: true });
      }
      ponerSugerencias();
      if (!Reconocimiento) {
        boton.hidden = true;
        mostrarEscribir('Este móvil no entiende la voz. Escriba la pregunta abajo.', true);
      }
    });
  }

  function iniciar() {
    if (/[?&]ejemplo\b/.test(location.search) || !B) return empezarConversacion('ejemplo');
    B.cliente.auth.getSession().then(function (s) {
      if (!s.data.session) return pantallaEntrar();
      return B.llamar('yo_turnos').then(function (yo) {
        if (!yo || yo.otra_cuenta) { M.olvidar(); marcaProducto(); return B.cliente.auth.signOut().then(function () { pantallaEntrar('Esta cuenta no es de esta app.'); }); }
        marcaDeCuenta = true; ponerMarca(yo.marca, true);
        if (!yo.activo) return pantallaEntrar(B.mensaje('CUENTA_DESACTIVADA'));
        if (!yo.es_dueno && (yo.permisos || []).indexOf('preguntar') < 0) return pantallaEntrar('Esta cuenta no tiene permiso para preguntar.');
        empezarConversacion('cuenta');
      });
    }).catch(function () {
      // Sin conexión al abrir: se entra igual y se vuelve a intentar en cada pregunta.
      empezarConversacion('cuenta');
    });
  }
  iniciar();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* sin conexión no pasa nada */ });
  }
})();

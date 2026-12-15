/* Turnos · primera pantalla del encargado (v0.10.14; Carlos, 15 dic: «Esta va a ser la primera pantalla del encargado.
   En vez de los iconos de abajo… hoy…, luego mañana y luego escoger fecha, y ahí se despliegan todas las fechas de los
   turnos que hay programados de hoy en adelante»).
   El mismo diseño que «Hoy» del dueño (panel blanco a la izquierda, barra gris de comunidades a la derecha), y abajo tres
   botones grandes: Calendario, Mañana y Hoy (Hoy a la derecha). Solo para mirar: nada se puede cambiar desde aquí. */
(function (raiz) {
  'use strict';
  var U = raiz.TurnosUI, CU = raiz.TurnosCuadrante, h = U.h, ic = U.ic;
  var ORDEN = { manana: 1, tarde: 2, noche: 3 };
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var sel = null, comSel = null;
  var ENC_FECHA_ARRIBA = true;   // v0.10.20: «Hoy · fecha» arriba y la comunidad sola debajo (en false, «Hoy en X»)   // el día y la comunidad elegidos (se recuerdan mientras la app está abierta)

  // v0.10.21 (Carlos, 15 dic: «al tocar algo, que se note»): una vibración muy corta donde el móvil la tenga (Android).
  var VIBRAR = true;
  // v0.10.24 (Carlos, 15 dic: «Hoy con ese apoyo para diferenciarlo me confunde… hazlos todos igual»): en false, «Hoy»
  // ya no se rellena al mirar otro día (en true vuelve lo de la v0.10.21).
  var HOY_RESALTADO = false;
  function toque() { if (VIBRAR && navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { /* nada */ } } }

  function porId(lista, id) { for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i]; return null; }
  function horas(c, t) { var x = CU.horasDe(t, c.franjas || {}); return x.desde ? x.desde + ' a ' + x.hasta : ''; }
  function porHora(a, b) { return (ORDEN[a.franja] - ORDEN[b.franja]) || CU.ordenHora(a.desde) - CU.ordenHora(b.desde); }
  function diaCorto(k) { return U.mayus(U.diaNombre(k)) + ' ' + U.deClave(k).getDate(); }

  // contenedor: donde se pinta; c: el cuadrante (como el de js/respuestas.js), de hoy en adelante.
  function pintar(contenedor, c) {
    var hoy = U.hoy(), manana = CU.sumar(hoy, 1);
    if (!sel || sel < hoy) sel = hoy;
    var fechas = {};
    c.turnos.forEach(function (t) { if (t.fecha >= hoy) fechas[t.fecha] = true; });
    var lista = Object.keys(fechas).sort();
    var coms = c.comunidades.filter(function (x) { return x.activo !== false; });

    cerrarCalendario();
    contenedor.innerHTML = '';
    document.body.classList.add('con-dias');
    var cu = h('div', { clase: 'cuerpo enc' });
    contenedor.appendChild(cu);
    // Abajo (primero, para que el bloque sepa hasta dónde llega): Calendario, Mañana y Hoy (en Calendario sale el día elegido si no es hoy ni mañana).
    var otro = sel !== hoy && sel !== manana;
    var dias = document.getElementById('enc-dias');
    dias.innerHTML = '';
    dias.hidden = false;
    // v0.10.15 (Carlos, 15 dic: «me gusta más así, como estaba inicialmente… las letras más pequeñas… icono a cada uno…
    // todo alineado a la derecha»): como las pestañas del dueño (barra blanca, icono con su pastilla y el nombre
    // pequeño debajo), con los tres botones juntos a la derecha.
    function boton(txt, on, fn, icono) {
      return h('button', { type: 'button', clase: on ? 'on' : '', 'aria-pressed': String(on), onclick: function () { toque(); fn(); } }, h('i', {}, ic(icono, 23)), h('span', { texto: txt }));
    }
    // Carlos, 15 dic: «Hoy es a la derecha, mañana, luego… y luego escoger fecha» (de derecha a izquierda);
    // el de escoger fecha se llama «Calendario».
    // v0.10.17 (Carlos, 15 dic: «que le dé clic y se vea la barra y se abra arriba un calendario con los números de hoy
    // hasta el último que está programado»): el calendario se abre encima de la barra, que sigue a la vista.
    var bCal = boton(otro ? diaCorto(sel).replace(/^(\S{3})\S*/, '$1') : 'Calendario', otro, function () {
      if (cerrarCalendario()) return;   // tocarlo otra vez lo cierra
      abrirCalendario(lista, hoy, bCal, function (k) { sel = k; cerrarCalendario(); pintar(contenedor, c); });
    }, 'cal');
    dias.appendChild(bCal);
    dias.appendChild(boton('Mañana', sel === manana, function () { sel = manana; pintar(contenedor, c); }, 'amanecer'));
    var bHoy = boton('Hoy', sel === hoy, function () { sel = hoy; pintar(contenedor, c); }, 'sol');
    // v0.10.21 (Carlos: «el botón Hoy más evidente»): si está mirando otro día, «Hoy» resalta en el color de la empresa.
    // v0.10.24 (Carlos: «hazlos todos igual»): apagado; los tres botones se ven iguales y solo resalta el elegido.
    if (HOY_RESALTADO && sel !== hoy) bHoy.classList.add('volver');
    dias.appendChild(bHoy);
    var titulo = sel === hoy ? 'Turnos de hoy' : sel === manana ? 'Turnos de mañana' : 'Turnos del ' + U.diaNombre(sel);
    // v0.10.16 (Carlos, 15 dic): arriba «Hoy en <comunidad>» («Mañana en…», «El martes en…»), no «Turnos de hoy».
    var tituloEl = h('h2', { texto: titulo });
    // v0.10.19 (Carlos, 15 dic): después de mañana, solo el nombre de la comunidad (la fecha va debajo).
    var prefijo = sel === hoy ? 'Hoy en ' : sel === manana ? 'Mañana en ' : '';
    // v0.10.20 (Carlos, 15 dic: «coloca hoy y mañana mejor arriba, y abajo solamente el nombre de la comunidad. Cuando es
    // hoy, le pones la fecha enfrente… mañana… De resto, solo pones la fecha arriba»): arriba «Hoy · martes 15 de
    // diciembre» (o «Mañana · …», o solo la fecha) y debajo, grande, el nombre de la comunidad.
    var etiqueta = sel === hoy ? 'Hoy' : sel === manana ? 'Mañana' : '';
    var arriba = h('div', { clase: 'enc-fecha' }, etiqueta ? h('b', { texto: etiqueta }) : null, h('span', { texto: U.mayus(U.fechaLarga(sel)) }));
    cu.appendChild(ENC_FECHA_ARRIBA ? h('div', { clase: 'hoyl-cab enc-cab' }, arriba, tituloEl)
      : h('div', { clase: 'hoyl-cab' }, tituloEl, h('small', { texto: U.mayus(U.fechaLarga(sel)) })));

    if (!coms.length) { cu.appendChild(h('div', { clase: 'card vacio', texto: 'No hay comunidades en el cuadrante.' })); }
    else {
      var delDia = c.turnos.filter(function (t) { return t.fecha === sel; });
      // Al abrir, la primera comunidad que tiene turnos ese día; después, la que elija él.
      if (!comSel || !porId(coms, comSel)) {
        var conTurnos = coms.filter(function (x) { return delDia.some(function (t) { return t.comunidad === x.id; }); })[0];
        comSel = (conTurnos || coms[0]).id;
      }
      var panel = h('div', { clase: 'hoyl-turnos', 'aria-live': 'polite' });
      var barra = h('div', { clase: 'hoyl-barra', role: 'tablist', 'aria-label': 'Comunidades' });
      var pintarPanel = function () {
        var com = porId(coms, comSel), ts = delDia.filter(function (t) { return t.comunidad === com.id; }).sort(porHora);
        panel.innerHTML = '';
        tituloEl.textContent = (ENC_FECHA_ARRIBA ? '' : prefijo) + com.nombre;
        panel.appendChild(h('div', { clase: 'hoyl-p sin-nombre' }));
        if (!ts.length) panel.appendChild(h('p', { clase: 'hoyl-n', texto: (sel === hoy ? 'Hoy' : sel === manana ? 'Mañana' : 'Ese día') + ' no hay turnos en esta comunidad.' }));
        ts.forEach(function (t) {
          var p = t.trabajador ? porId(c.trabajadores, t.trabajador) : null;
          panel.appendChild(h('div', { clase: 'hoyl-t' + (p ? '' : ' x') }, h('span', { clase: 'hh', texto: horas(c, t) }), h('strong', { texto: p ? p.nombre : 'Sin cubrir' })));
        });
        Array.prototype.forEach.call(barra.children, function (b) { var on = b.dataset.id === String(comSel); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      };
      coms.forEach(function (com) {
        barra.appendChild(h('button', { type: 'button', role: 'tab', 'data-id': String(com.id), onclick: function () { toque(); comSel = com.id; pintarPanel(); } }, h('span', { texto: com.nombre })));
      });
      var bloque = h('div', { clase: 'hoyl' }, panel, barra);
      cu.appendChild(bloque);
      pintarPanel();
      var ajustarAlto = function () {
        if (!bloque.isConnected) { window.removeEventListener('resize', ajustarAlto); return; }
        var abajo = document.getElementById('enc-dias'), tope = abajo && !abajo.hidden ? abajo.getBoundingClientRect().top : window.innerHeight;
        bloque.style.height = Math.max(300, Math.floor(tope - bloque.getBoundingClientRect().top - 12)) + 'px';
      };
      ajustarAlto(); window.addEventListener('resize', ajustarAlto);
      var elegido = barra.querySelector('.on'); if (elegido) barra.scrollTop = Math.max(0, elegido.offsetTop - barra.clientHeight + elegido.offsetHeight);
    }

    window.scrollTo(0, 0);
  }

  // v0.10.17: calendario de hoy hasta el último día programado, un mes debajo de otro (L a D), encima de la barra de abajo.
  // Los días con turnos se pueden tocar; los que no tienen, en gris. Hoy con un aro y el elegido relleno del color de la empresa.
  var LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  function cerrarCalendario() {
    var v = document.getElementById('enc-cal');
    if (!v) return false;
    v.parentNode.removeChild(v);
    var b = document.querySelector('#enc-dias .abierto'); if (b) b.classList.remove('abierto');
    // v0.10.24: los que estaban elegidos vuelven a resaltar al cerrar el calendario.
    Array.prototype.forEach.call(document.querySelectorAll('#enc-dias .era-on'), function (x) { x.classList.remove('era-on'); x.classList.add('on'); });
    return true;
  }
  function abrirCalendario(lista, hoy, boton, alElegir) {
    var hay = {}; lista.forEach(function (k) { hay[k] = true; });
    var dias = document.getElementById('enc-dias');
    var velo = h('div', { id: 'enc-cal', clase: 'enc-cal', onclick: function (e) { if (e.target === velo) cerrarCalendario(); } });
    var caja = h('div', { clase: 'enc-cal-caja', role: 'dialog', 'aria-label': 'Calendario' });
    velo.appendChild(caja);
    caja.appendChild(h('div', { clase: 'enc-cal-t' }, h('b', { texto: '¿Qué día quiere ver?' }),
      h('button', { type: 'button', clase: 'enc-cal-x', 'aria-label': 'Cerrar', onclick: cerrarCalendario }, ic('x', 22))));
    var meses = h('div', { clase: 'enc-cal-meses' });
    caja.appendChild(meses);
    if (!lista.length) meses.appendChild(h('p', { clase: 'nota', texto: 'No hay turnos programados de hoy en adelante.' }));
    else {
      var fin = lista[lista.length - 1], d = U.deClave(hoy), ultimo = U.deClave(fin);
      var mes = null, rejilla = null;
      while (d <= ultimo) {
        var k = CU.clave(d);
        if (k >= hoy) {
          if (d.getMonth() !== mes) {   // mes nuevo: su título, las letras L a D y los huecos hasta su primer día
            mes = d.getMonth();
            meses.appendChild(h('div', { clase: 'enc-mes', texto: U.mayus(MESES[mes]) + ' ' + d.getFullYear() }));
            rejilla = h('div', { clase: 'enc-rej' });
            LETRAS.forEach(function (l) { rejilla.appendChild(h('span', { clase: 'enc-sem', texto: l })); });
            for (var i = 0; i < (d.getDay() + 6) % 7; i++) rejilla.appendChild(h('span', {}));
            meses.appendChild(rejilla);
          }
          var clase = ((hay[k] ? '' : 'sin') + (k === hoy ? ' hoy' : '') + (k === sel ? ' on' : '')).trim();
          rejilla.appendChild(hay[k]
            ? h('button', { type: 'button', clase: clase, 'aria-label': U.mayus(U.fechaLarga(k)), onclick: (function (kk) { return function () { toque(); alElegir(kk); }; })(k) }, String(d.getDate()))
            : h('span', { clase: clase, texto: String(d.getDate()) }));
        }
        d.setDate(d.getDate() + 1);
      }
    }
    caja.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));   // v0.10.16: la versión, al final
    velo.style.bottom = (dias && !dias.hidden ? window.innerHeight - dias.getBoundingClientRect().top : 0) + 'px';
    document.body.appendChild(velo);
    // v0.10.24: con el calendario abierto, solo resalta «Calendario» (no dos botones a la vez).
    Array.prototype.forEach.call(document.querySelectorAll('#enc-dias .on'), function (x) { if (x !== boton) { x.classList.remove('on'); x.classList.add('era-on'); } });
    boton.classList.add('abierto');
    var elegido = caja.querySelector('.on') || caja.querySelector('.hoy');
    if (elegido) meses.scrollTop = Math.max(0, elegido.offsetTop - meses.offsetTop - 60);
  }

  // (v0.10.14, ya no se usa desde la v0.10.17) La lista de días con turnos, de hoy en adelante, por meses.
  function elegirFecha(lista, hoy, manana, alElegir) {
    var caja = h('div', { clase: 'enc-fechas' });
    if (!lista.length) caja.appendChild(h('p', { clase: 'nota', texto: 'No hay turnos programados de hoy en adelante.' }));
    var mes = null;
    lista.forEach(function (k) {
      var d = U.deClave(k);
      if (d.getMonth() !== mes) { mes = d.getMonth(); caja.appendChild(h('div', { clase: 'enc-mes', texto: U.mayus(MESES[mes]) + ' ' + d.getFullYear() })); }
      caja.appendChild(h('button', { type: 'button', clase: k === sel ? 'on' : '', onclick: function () { alElegir(k); } },
        h('b', { texto: U.mayus(U.diaNombre(k)) + ' ' + d.getDate() }),
        k === hoy ? h('small', { texto: 'Hoy' }) : k === manana ? h('small', { texto: 'Mañana' }) : null,
        ic('der', 20)));
    });
    caja.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));   // v0.10.16: la versión, al final
    U.abrirHoja('¿Qué día quiere ver?', caja);
  }

  function ocultar() {
    cerrarCalendario();
    var dias = document.getElementById('enc-dias');
    if (dias) { dias.hidden = true; dias.innerHTML = ''; }
    document.body.classList.remove('con-dias');
  }

  // v0.10.21 (Carlos: «que cuando la cierra vuelva a hoy, que cuando la abra vuelva a hoy»): al volver a la app, otra vez hoy.
  function aHoy() { sel = null; cerrarCalendario(); }

  raiz.TurnosEncargado = { pintar: pintar, ocultar: ocultar, aHoy: aHoy };
})(this);

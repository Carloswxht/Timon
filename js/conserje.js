/* Turnos · pantalla del conserje (Carlos, 13 dic: «solo tu turno: hoy, abajo mañana y los próximos 7 días,
   más pequeños; no ve más pantallas»). Sus datos llegan de mis_turnos_turnos: solo sus turnos, sin nombres de
   compañeros. Cada turno lleva la dirección del cliente y el botón «Cómo llegar». */
(function (raiz) {
  'use strict';
  var U = raiz.TurnosUI, CU = raiz.TurnosCuadrante;
  var h = U.h, ic = U.ic;
  // v0.10.28 (Carlos, 16 dic: «hoy, mañana y pasado mañana. Y abajo, próximos turnos, pero que esté oculto. Y si lo
  // toca, se despliega»): una tercera tarjeta «Pasado mañana» y la lista de los días siguientes tras un botón grande,
  // cerrada cada vez que se vuelve a la app. En false, lo de antes (Hoy, Mañana y «Próximos días» siempre a la vista).
  var PASADO_MANANA = true;
  var PROXIMOS_PLEGADO = true;
  var proxAbierto = false;
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function () { if (document.hidden) proxAbierto = false; });
  // v0.10.29 (Carlos, 16 dic: «algo recto, como celdas de Excel, todas pegadas, cuadradas… que no haya diferencia
  // entre ellas»; «el turno de hoy lo vio ayer… ¿cuál ve primero?»): una tabla de tres filas iguales. Empieza por hoy
  // mientras su turno de hoy no haya terminado; cuando termina, empieza por mañana. La dirección, solo en la primera
  // fila. En false, las tarjetas de la v0.10.28.
  var CONSERJE_TABLA = true;
  // v0.10.29b (Carlos, 16 dic: «una columna… hoy y la fecha en una banda gris y abajo el turno y la comunidad»):
  // cada día es una banda gris con el día y la fecha, y debajo la hora y la comunidad. En false, dos columnas.
  // La dirección en los tres días, con «Mapa» en letras al final (Carlos: «cámbialo de la ubicación»).
  var CONSERJE_BANDAS = !(typeof window !== 'undefined' && window.TURNOS_CONSERJE_BANDAS === false);
  var MOTIVO = { vacaciones: 'Vacaciones', permiso: 'Permiso', ausencia: 'Ausencia' };

  function hora(F, franja, cual) { return (F[franja] || {})[cual] || ''; }
  function minutos(hhmm) { var m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : 0; }
  function ausenciaDe(datos, k) {
    var as = datos.ausencias || [];
    for (var i = 0; i < as.length; i++) if (as[i].desde <= k && k <= as[i].hasta) return as[i];
    return null;
  }
  function delDia(datos, k) {
    var F = CU.franjas(datos.franjas), orden = { manana: 1, tarde: 2, noche: 3 };
    return (datos.turnos || []).filter(function (t) { return t.fecha === k; })
      .map(function (t) { return Object.assign({}, t, { desde: t.desde || hora(F, t.franja, 'desde'), hasta: t.hasta || hora(F, t.franja, 'hasta') }); })
      .sort(function (a, b) { return (orden[a.franja] - orden[b.franja]) || CU.ordenHora(a.desde) - CU.ordenHora(b.desde); });
  }
  function botonMapa(t, grande) {
    var url = U.mapa(t);
    if (!url) return null;
    if (grande) return h('a', { clase: 'ir', href: url, target: '_blank', rel: 'noopener' }, ic('nav', 20), 'Cómo llegar');
    return h('a', { clase: 'mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Cómo llegar a ' + t.comunidad }, ic('nav', 22), h('small', {}, 'Cómo', h('br'), 'llegar'));
  }
  // La dirección es el enlace al mapa: chincheta, la calle y una flecha discreta al final (sin botón grande).
  // v0.10.30 (Carlos: «la dirección abajo pequeña, una barra y Mapa, con el iconito de Google Maps»): una chincheta
  // con los colores de los mapas (dibujo propio, no el logo de Google).
  function pinMapas() {
    var s = document.createElement('span'); s.className = 'pin-g';
    s.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z" fill="#EA4335"/><path d="M12 2a7 7 0 0 0-5 2.1l5 5V2z" fill="#4285F4"/><path d="M5 9c0 1.4.4 2.9 1.1 4.3L12 9 7 4.1A7 7 0 0 0 5 9z" fill="#FBBC04"/><path d="M6.1 13.3C8 17 12 22 12 22s7-8 7-13c0-.7-.1-1.3-.3-1.9L6.1 13.3z" fill="#34A853"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>';
    return s;
  }
  // v0.10.32 (Carlos, 18 dic: «quita solo el código postal de la pantalla del conserje»): en pantalla, la dirección
  // sin el código postal; el mapa sigue usando la dirección completa guardada.
  var SIN_CODIGO_POSTAL = true;
  // v0.10.34 (Carlos, 18 dic: «quita la fecha hasta el 8 de enero… no es necesaria»): «Ver mis próximos turnos» sin «Hasta el…».
  var PROX_HASTA = false;
  function verDireccion(d) {
    if (!d || !SIN_CODIGO_POSTAL) return d;
    return d.replace(/\b\d{5}\b\s*/g, '').replace(/\s*,\s*,/g, ',').replace(/[\s,]+$/, '').trim() || d;
  }
  function lineaDireccion(t, conTexto) {
    var url = U.mapa(t);
    if (!t.direccion && !url) return null;
    var texto = h('span', { clase: 'txt', texto: verDireccion(t.direccion) || 'Ver en el mapa' });
    if (!url) return h('div', { clase: 'dir' }, ic('pin', 18), texto);
    return h('a', { clase: 'dir enlace-mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Cómo llegar a ' + (t.comunidad || '') + (t.direccion ? ', ' + t.direccion : '') },
      ic('pin', 18), texto, conTexto ? h('span', { clase: 'ir-txt', 'aria-hidden': 'true' }, h('i', { clase: 'sep' }), pinMapas(), 'Mapa') : h('span', { clase: 'ir-mini', 'aria-hidden': 'true' }, ic('nav', 16)));
  }
  function banda(clase, titulo, fecha) { return h('div', { clase: clase }, titulo, h('i', { clase: 'sep' }), fecha); }

  // El próximo turno después de hoy, para «Su próximo turno es mañana, a las 7:00, en Los Remedios».
  function proximo(datos, hoy) {
    for (var k = CU.sumar(hoy, 1), n = 0; n < 10; k = CU.sumar(k, 1), n++) {
      var ts = delDia(datos, k);
      if (ts.length) {
        var cuando = n === 0 ? 'mañana' : n === 1 ? 'pasado mañana' : 'el ' + U.diaNombre(k) + ' ' + U.deClave(k).getDate();
        return 'Su próximo turno es ' + cuando + ', a las ' + ts[0].desde + ', en ' + ts[0].comunidad + '.';
      }
    }
    return '';
  }

  function pintar(cont, datos, ahora) {
    ahora = ahora || new Date();
    var hoy = CU.clave(ahora), manana = CU.sumar(hoy, 1);
    cont.innerHTML = '';
    cont.className = 'vista conserje';
    cont.appendChild(h('div', { clase: 'tit' }, h('h1', { texto: datos.persona || datos.nombre || '' })));
    var cuerpo = h('div', { clase: 'cuerpo' });
    cont.appendChild(cuerpo);

    if (!datos.persona) {
      cuerpo.appendChild(h('div', { clase: 'card vacio' }, h('h2', { texto: 'Aún no tiene turnos aquí' }),
        'Su cuenta todavía no está unida a su nombre en el cuadrante. Dígaselo a su encargado.'));
      return;
    }

    // ---- HOY (y el turno de noche de ayer, si aún no ha terminado) ----
    var hoyTs = delDia(datos, hoy);
    var ayerNoche = delDia(datos, CU.sumar(hoy, -1)).filter(function (t) {
      var fin = minutos(t.hasta), ini = minutos(t.desde);
      return fin < ini && ahora.getHours() * 60 + ahora.getMinutes() < fin;
    });
    hoyTs = ayerNoche.concat(hoyTs);
    // HOY y MAÑANA: la misma tarjeta, del mismo tamaño. Hoy, rellena con el color de la empresa;
    // mañana, blanca con el borde del color. Arriba, «HOY» o «MAÑANA» bien grande (no solo el color).
    function tarjetaDia(titulo, k, ts, clara) {
      var clase = 'hero' + (clara ? ' claro' : '');
      if (ts.length) {
        var t0 = h('div', { clase: clase }, banda('r', titulo, U.fechaBanda(k)));
        ts.forEach(function (t) {
          t0.appendChild(h('div', { clase: 'cu' },
            h('div', { clase: 'sitio', texto: t.comunidad }),
            h('div', { clase: 'hora' }, h('small', { texto: 'De' }), ' ' + t.desde + ' ', h('small', { texto: 'a' }), ' ' + t.hasta),
            lineaDireccion(t)));
        });
        return t0;
      }
      var aus = ausenciaDe(datos, k), sig = proximo(datos, k);
      if (aus) return h('div', { clase: clase + ' fuera' }, banda('r', titulo, U.fechaBanda(k)),
        h('div', { clase: 'cu' }, h('div', { clase: 'gran' }, ic('cal', 28), MOTIVO[aus.motivo] || 'Ausencia'),
          h('p', { texto: (aus.hasta > k ? 'Hasta el ' + U.fechaLarga(aus.hasta) + '. ' : '') + (clara ? '' : sig) })));
      return h('div', { clase: clase + ' libre' }, banda('r', titulo, U.fechaBanda(k)),
        h('div', { clase: 'cu' }, h('div', { clase: 'gran' }, ic('check', 28), 'Día libre'),
          clara ? null : h('p', { texto: 'Descanse.' + (sig ? ' ' + sig : '') })));
    }
    var desdeProx = null;
    if (CONSERJE_TABLA) {
      var ya = ahora.getHours() * 60 + ahora.getMinutes();
      var hoyAcabado = hoyTs.length > 0 && hoyTs.every(function (t) {
        if (t.fecha !== hoy) return false;                                  // el de noche de ayer, aún en curso
        var ini = minutos(t.desde), fin = minutos(t.hasta);
        return fin > ini && ya >= fin;                                      // el que pasa de medianoche no ha acabado
      });
      var inicio = hoyAcabado ? manana : hoy;
      var tabla = h('div', { clase: 'ctab', id: 'cons-tabla' });
      for (var n = 0; n < 3; n++) {
        var k = CU.sumar(inicio, n), ts = k === hoy ? hoyTs : delDia(datos, k);
        var nombre = k === hoy ? 'Hoy' : k === manana ? 'Mañana' : k === CU.sumar(hoy, 2) ? 'Pasado mañana' : U.mayus(U.diaNombre(k));
        var izq = h('div', { clase: 'ctab-d' }, h('b', { texto: nombre }),
          h('span', { texto: (nombre === U.mayus(U.diaNombre(k)) ? '' : U.diaCorto(k) + ' ') + U.deClave(k).getDate() + ' ' + U.diaMesC(k).replace(/^\d+ /, '') }));
        var der = h('div', { clase: 'ctab-t' });
        if (ts.length) ts.forEach(function (t) {
          var cc = h('div', { clase: 'c', texto: t.comunidad }), hh = h('div', { clase: 'hh', texto: t.desde + ' – ' + t.hasta });
          der.appendChild(h('div', { clase: 'ctab-u' }, CONSERJE_BANDAS ? hh : cc, CONSERJE_BANDAS ? cc : hh, (CONSERJE_BANDAS || n === 0) ? lineaDireccion(t, CONSERJE_BANDAS) : null));
        });
        else {
          var aus = ausenciaDe(datos, k);
          der.appendChild(h('div', { clase: 'ctab-u' }, h('div', { clase: 'est ' + (aus ? 'av' : 'ok'), texto: aus ? MOTIVO[aus.motivo] || 'Ausencia' : 'Día libre' })));
        }
        if (CONSERJE_BANDAS) {
          var semana = nombre === U.mayus(U.diaNombre(k));
          tabla.appendChild(semana ? h('div', { clase: 'ctab-b' }, h('b', { texto: U.mayus(U.fechaBanda(k)) }))
            : h('div', { clase: 'ctab-b' }, h('b', { texto: nombre }), h('span', { texto: '·' }), h('span', { texto: U.mayus(U.fechaBanda(k)) })));
          der.classList.add('una');
          tabla.appendChild(der);
        } else tabla.appendChild(h('div', { clase: 'ctab-f' }, izq, der));
      }
      cuerpo.appendChild(tabla);
      desdeProx = CU.sumar(inicio, 3);
    } else {
    cuerpo.appendChild(tarjetaDia('Hoy', hoy, hoyTs, false));
    cuerpo.appendChild(tarjetaDia('Mañana', manana, delDia(datos, manana), true));
    if (PASADO_MANANA) cuerpo.appendChild(tarjetaDia('Pasado mañana', CU.sumar(hoy, 2), delDia(datos, CU.sumar(hoy, 2)), true));
    }

    // ---- PRÓXIMOS DÍAS: todos los que hay en el cuadrante, desde pasado mañana hasta el último día con algo suyo ----
    var desde = desdeProx || CU.sumar(hoy, PASADO_MANANA ? 3 : 2), hasta = desde;
    (datos.turnos || []).forEach(function (t) { if (t.fecha > hasta) hasta = t.fecha; });
    (datos.ausencias || []).forEach(function (a) { var fin = a.hasta > CU.sumar(hoy, 30) ? CU.sumar(hoy, 30) : a.hasta; if (fin > hasta) hasta = fin; });
    if (hasta < CU.sumar(hoy, 8)) hasta = CU.sumar(hoy, 8);
    var fechas = U.deClave(desde).getMonth() === U.deClave(hasta).getMonth()
      ? U.deClave(desde).getDate() + ' al ' + U.diaMesC(hasta) : U.diaMesC(desde) + ' al ' + U.diaMesC(hasta);
    var lista = h('div', { clase: 'lista' });
    for (var k = desde; k <= hasta; k = CU.sumar(k, 1)) {
      // Cada lunes (salvo el primero), una línea con la semana, para no perderse en la lista.
      if (k !== desde && U.deClave(k).getDay() === 1) {
        var dom = CU.sumar(k, 6);
        var fin = dom > hasta ? hasta : dom;
        var ini = U.deClave(k).getMonth() === U.deClave(fin).getMonth() ? String(U.deClave(k).getDate()) : U.diaMesC(k);
        lista.appendChild(h('div', { clase: 'semana-sep', texto: 'Semana del ' + ini + ' al ' + U.diaMesC(fin) }));
      }
      var ts = delDia(datos, k);
      var dia = h('div', { clase: 'd' }, U.diaCorto(k) + ' ', h('b', { texto: String(U.deClave(k).getDate()) }));
      if (ts.length) ts.forEach(function (t, i) {
        lista.appendChild(h('div', { clase: 'fila' }, i ? h('div', { clase: 'd' }) : dia,
          h('div', { clase: 'c', texto: t.comunidad }), h('div', { clase: 'h', texto: t.desde + ' – ' + t.hasta })));
      });
      else {
        var a = ausenciaDe(datos, k);
        lista.appendChild(h('div', { clase: 'fila' }, dia, h('div', { clase: 'c' }),
          h('div', { clase: 'h' }, h('span', { clase: 'pill ' + (a ? 'av' : 'ok'), texto: a ? MOTIVO[a.motivo] || 'Ausencia' : 'Día libre' }))));
      }
    }
    var caja = h('div', { clase: (CONSERJE_TABLA ? 'ctab-prox' : 'card') + ' caja', id: 'cons-proximos' }, banda('banda', 'Próximos días', fechas), lista);
    if (!PROXIMOS_PLEGADO) cuerpo.appendChild(caja);
    else {
      var txt = h('b'), sub = h('small', { texto: 'Hasta el ' + U.fechaLarga(hasta).replace(/^[^ ]+ /, '') });
      var btn = h('button', { type: 'button', clase: 'cons-ver' + (CONSERJE_TABLA ? ' recto' : ''), id: 'cons-ver' }, h('span', {}, txt, sub), h('i', { 'aria-hidden': 'true' }, ic('der', 24)));
      var poner = function () {
        caja.hidden = !proxAbierto;
        btn.classList.toggle('abierto', proxAbierto);
        btn.setAttribute('aria-expanded', proxAbierto ? 'true' : 'false');
        txt.textContent = proxAbierto ? 'Ocultar mis próximos turnos' : 'Ver mis próximos turnos';
        sub.hidden = proxAbierto || !PROX_HASTA;
      };
      btn.onclick = function () { proxAbierto = !proxAbierto; poner(); if (proxAbierto && caja.scrollIntoView) caja.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      poner();
      cuerpo.appendChild(btn);
      cuerpo.appendChild(caja);
    }
    cuerpo.appendChild(h('p', { clase: 'aviso-pie', texto: 'Si su encargado cambia algo, lo verá aquí.' }));
    cuerpo.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));   // v0.10.16: la versión, al final
  }

  // Demostración: los turnos de Luis Moreno en el cuadrante de ejemplo.
  function ejemplo(ahora) {
    var c = raiz.TurnosDatos.crearCuadranteEjemplo(ahora || new Date());
    var com = {};
    c.comunidades.forEach(function (x) { com[x.id] = x; });
    var quien = 'luis';
    return {
      persona: 'Luis Moreno',
      franjas: null,
      turnos: c.turnos.filter(function (t) { return t.trabajador === quien; }).map(function (t) {
        var x = com[t.comunidad];
        return { fecha: t.fecha, franja: t.franja, comunidad: x.nombre, direccion: x.direccion ? U.mayus(x.direccion) + ', Sevilla' : null, lat: null, lng: null };
      }),
      ausencias: c.ausencias.filter(function (a) { return a.trabajador === quien; }).map(function (a) { return { motivo: a.tipo, desde: a.desde, hasta: a.hasta }; })
    };
  }

  raiz.TurnosConserje = { pintar: pintar, ejemplo: ejemplo };
})(this);

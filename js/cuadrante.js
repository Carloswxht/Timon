/* Turnos · del horario fijo y los cambios guardados en la base al cuadrante de cada día.
   Recibe lo que da public.datos_turnos y devuelve la misma forma que el cuadrante de ejemplo,
   para que js/respuestas.js conteste igual con datos de verdad. Nunca inventa: si no hay
   turno guardado, no hay turno. */
(function (raiz) {
  'use strict';

  var NOMBRE_FRANJA = { manana: 'mañana', tarde: 'tarde', noche: 'noche' };
  var ORDEN = { manana: 1, tarde: 2, noche: 3 };
  var HORAS = { manana: ['07:00', '15:00'], tarde: ['15:00', '23:00'], noche: ['23:00', '07:00'] };
  // Palabras que no sirven para reconocer una comunidad o una persona.
  var VACIAS = { el: 1, la: 1, los: 1, las: 1, de: 1, del: 1, y: 1, comunidad: 1, calle: 1, avenida: 1, plaza: 1, edificio: 1, residencial: 1, urbanizacion: 1 };

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function hora(h) { // '07:00' → '7:00'
    var m = /^(\d{1,2}):(\d{2})/.exec(String(h || ''));
    return m ? String(parseInt(m[1], 10)) + ':' + m[2] : String(h || '');
  }
  function deClave(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function clave(d) {
    var m = d.getMonth() + 1, dd = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function sumar(k, n) { var d = deClave(k); d.setDate(d.getDate() + n); return clave(d); }
  function diaSemana(k) { var w = deClave(k).getDay(); return w === 0 ? 7 : w; } // 1 lunes … 7 domingo
  function cruza(desde, hasta, k) { return desde <= k && (!hasta || k <= hasta); }

  // La franja de un turno por su hora (la misma regla que privado.franja_hora_turnos):
  // empieza de 5:00 a 12:59 → mañana; de 13:00 a 19:59 sin pasar de medianoche → tarde; el resto → noche.
  function minutos(h) { if (!h) return 0; var p = String(h).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  // Para ordenar los turnos de un día: los que empiezan de madrugada (antes de las 5:00) van al final de la noche.
  function ordenHora(h) { var m = minutos(h); return h && m < 300 ? m + 1440 : m; }
  function franjaDeHora(d, h) {
    var a = minutos(d), b = minutos(h);
    if (a >= 300 && a < 780) return 'manana';
    if (a >= 780 && a < 1200 && (b > a || b === 0)) return 'tarde';
    return 'noche';
  }
  // Horario de un turno: el suyo si lo tiene (cuadrante del mes); si no, el de su franja.
  function horasDe(t, F) { return t.desde ? { desde: t.desde, hasta: t.hasta } : { desde: F[t.franja].desde, hasta: F[t.franja].hasta }; }

  function franjas(guardadas) {
    var F = {};
    ['manana', 'tarde', 'noche'].forEach(function (f) {
      var g = (guardadas && guardadas[f]) || {};
      var d = hora(g.desde || HORAS[f][0]), h = hora(g.hasta || HORAS[f][1]);
      F[f] = { nombre: NOMBRE_FRANJA[f], desde: d, hasta: h, horario: 'de ' + d + ' a ' + h, fin: 'las ' + h, orden: ORDEN[f] };
    });
    return F;
  }

  // Nombres con los que se puede reconocer: los guardados y los que salen solos del nombre.
  function aliasDe(nombre, guardados, esPersona) {
    var lista = [];
    function poner(a) { a = norm(a); if (a && a.length >= 3 && lista.indexOf(a) < 0) lista.push(a); }
    (guardados || []).forEach(poner);
    var palabras = norm(nombre).split(' ').filter(function (p) { return p && !VACIAS[p]; });
    if (esPersona) { if (palabras.length) poner(palabras[0]); }
    else if (palabras.length) poner(palabras.join(' '));
    return lista;
  }

  function construir(datos, desde, hasta) {
    var idCom = function (id) { return 'c' + id; }, idTra = function (id) { return 't' + id; };
    var comunidades = (datos.comunidades || []).map(function (c) {
      return { id: idCom(c.id), nombre: c.nombre, alias: aliasDe(c.nombre, c.alias, false), direccion: c.direccion || '', activo: c.activo !== false };
    });
    var trabajadores = (datos.trabajadores || []).map(function (t) {
      return { id: idTra(t.id), nombre: t.nombre, alias: aliasDe(t.nombre, t.alias, true), activo: t.activo !== false };
    });
    // Una comunidad archivada no sale ni en las respuestas ni en el cuadrante.
    var activas = {};
    comunidades = comunidades.filter(function (c) { if (c.activo) activas[c.id] = true; return c.activo; });
    var cambios = (datos.cambios || []).filter(function (c) { return !c.comunidad_id || activas[idCom(c.comunidad_id)]; });

    // 1) El cuadrante de siempre.
    var turnos = [];
    for (var k = desde; k <= hasta; k = sumar(k, 1)) {
      var w = diaSemana(k);
      (datos.fijos || []).forEach(function (f) {
        if ((f.dias || []).indexOf(w) < 0 || !cruza(f.desde, f.hasta, k) || !activas[idCom(f.comunidad_id)]) return;
        turnos.push({ fecha: k, comunidad: idCom(f.comunidad_id), franja: f.franja,
          trabajador: f.trabajador_id ? idTra(f.trabajador_id) : null, sustituye_a: null });
      });
    }
    function cadaDia(c, fn) {
      var d = c.desde > desde ? c.desde : desde, h = c.hasta < hasta ? c.hasta : hasta;
      for (var k = d; k <= h; k = sumar(k, 1)) fn(k);
    }
    function buscar(k, com, franja) {
      for (var i = 0; i < turnos.length; i++) {
        var t = turnos[i];
        if (t.fecha === k && t.comunidad === com && t.franja === franja) return t;
      }
      return null;
    }

    // 2) Días sin turno en una comunidad.
    cambios.filter(function (c) { return c.tipo === 'sin_turno'; }).forEach(function (c) {
      turnos = turnos.filter(function (t) {
        return !(t.comunidad === idCom(c.comunidad_id) && (!c.franja || t.franja === c.franja) && c.desde <= t.fecha && t.fecha <= c.hasta);
      });
    });

    // 3) Ausencias: el turno se queda sin cubrir (hueco) salvo que alguien lo cubra.
    var ausencias = cambios.filter(function (c) { return c.tipo === 'ausencia'; }).map(function (c) {
      return { trabajador: idTra(c.trabajador_id), tipo: c.motivo || 'ausencia', novedad: c.novedad || null, desde: c.desde, hasta: c.hasta };
    });
    turnos.forEach(function (t) {
      if (!t.trabajador) return;
      for (var i = 0; i < ausencias.length; i++) {
        var a = ausencias[i];
        if (a.trabajador === t.trabajador && a.desde <= t.fecha && t.fecha <= a.hasta) { t.sustituye_a = t.trabajador; t.trabajador = null; return; }
      }
    });

    // 4) Quien cubre un turno y 5) turnos extra (en el orden en que se apuntaron).
    cambios.filter(function (c) { return c.tipo === 'cubre' || c.tipo === 'extra'; }).forEach(function (c) {
      var com = idCom(c.comunidad_id), quien = idTra(c.trabajador_id);
      cadaDia(c, function (k) {
        var t = buscar(k, com, c.franja);
        // «Cubre» solo cambia quién hace un turno que existe ese día; «extra» añade uno (o llena un hueco).
        if (t && (c.tipo === 'cubre' || !t.trabajador)) {
          if (t.trabajador !== quien) { if (!t.sustituye_a && t.trabajador) t.sustituye_a = t.trabajador; t.trabajador = quien; }
        } else if (c.tipo === 'extra') {
          turnos.push({ fecha: k, comunidad: com, franja: c.franja, trabajador: quien, sustituye_a: null });
        }
      });
    });

    // 6) El cuadrante del mes (v0.10): cada turno de un día con su hora real. Las vacaciones y permisos
    //    lo dejan sin cubrir; «quién cubre» y «extra» no lo tocan (se cambia en el propio turno).
    var nombrePuesto = {};
    (datos.puestos || []).forEach(function (p) { if (p.nombre) nombrePuesto[p.id] = p.nombre; });
    (datos.dia || []).forEach(function (d) {
      if (d.fecha < desde || d.fecha > hasta || !activas[idCom(d.comunidad_id)]) return;
      var t = { fecha: d.fecha, comunidad: idCom(d.comunidad_id), franja: franjaDeHora(d.desde, d.hasta),
        trabajador: d.trabajador_id ? idTra(d.trabajador_id) : null, sustituye_a: null,
        desde: hora(d.desde), hasta: hora(d.hasta), id: d.id, puesto: d.puesto_id || null, nombre: nombrePuesto[d.puesto_id] || null };
      for (var i = 0; i < ausencias.length; i++) {
        var a = ausencias[i];
        if (t.trabajador && a.trabajador === t.trabajador && a.desde <= t.fecha && t.fecha <= a.hasta) { t.sustituye_a = t.trabajador; t.trabajador = null; break; }
      }
      turnos.push(t);
    });

    turnos.sort(function (a, b) {
      return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (ORDEN[a.franja] - ORDEN[b.franja]) || ordenHora(a.desde) - ordenHora(b.desde);
    });
    return {
      negocio: datos.negocio || '',
      ejemplo: false,
      franjas: franjas(datos.franjas),
      comunidades: comunidades,
      trabajadores: trabajadores,
      turnos: turnos,
      ausencias: ausencias
    };
  }

  var api = { construir: construir, clave: clave, sumar: sumar, diaSemana: diaSemana, franjas: franjas, aliasDe: aliasDe,
    franjaDeHora: franjaDeHora, horasDe: horasDe, minutos: minutos, ordenHora: ordenHora, hora: hora };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.TurnosCuadrante = api;
})(this);

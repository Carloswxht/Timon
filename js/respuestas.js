/* Turnos · respuestas SIN IA (Fase 1).
   Entiende las preguntas más frecuentes del encargado y contesta SOLO con lo
   que hay en el cuadrante. Nunca inventa: si no está, lo dice.
   En la Fase 2 esto seguirá contestando lo frecuente (rápido y gratis) y la
   IA (Claude Haiku 5.5) entrará solo cuando no se entienda la pregunta. */
(function (raiz) {
  'use strict';

  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var DIAS_NORM = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var ORDEN_FRANJA = { manana: 1, tarde: 2, noche: 3 };
  var NO_LO_TENGO = 'No lo tengo en el cuadrante.';

  // ---------- utilidades ----------
  function norm(s) {
    return (' ' + String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[¿?¡!.,;:"«»()]/g, ' ').replace(/\s+/g, ' ').trim() + ' ');
  }
  function soloDia(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function sumarDias(d, n) { var x = soloDia(d); x.setDate(x.getDate() + n); return x; }
  function clave(d) {
    var m = d.getMonth() + 1, dd = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function deClave(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function difDias(a, b) { return Math.round((soloDia(a) - soloDia(b)) / 86400000); }
  function mayus(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function listaY(arr) {
    if (arr.length <= 1) return arr.join('');
    return arr.slice(0, -1).join(', ') + ' y ' + arr[arr.length - 1];
  }
  function listaPuntoComa(arr) {
    if (arr.length <= 1) return arr.join('');
    return arr.slice(0, -1).join('; ') + '; y ' + arr[arr.length - 1];
  }
  function fechaCorta(d) { return 'el ' + DIAS[d.getDay()] + ' ' + d.getDate(); }
  // «hoy», «mañana, domingo 13», «el lunes 14»
  function nombreDia(d, hoy) {
    var n = difDias(d, hoy);
    if (n === 0) return 'hoy';
    if (n === 1) return 'mañana ' + DIAS[d.getDay()];
    if (n === -1) return 'ayer ' + DIAS[d.getDay()];
    return fechaCorta(d);
  }
  function porLa(franja) { return franja === 'manana' ? 'por la mañana' : franja === 'tarde' ? 'por la tarde' : 'por la noche'; }
  function quitarComaFinal(s) { return s.replace(/,$/, ''); }

  // Agrupa fechas en «de lunes a viernes» o «el sábado y el domingo».
  function agruparDias(fechas) {
    fechas = fechas.slice().sort();
    var tramos = [], ini = null, prev = null;
    fechas.forEach(function (k) {
      var d = deClave(k);
      if (prev && difDias(d, prev) === 1) { prev = d; return; }
      if (ini) tramos.push([ini, prev]);
      ini = d; prev = d;
    });
    if (ini) tramos.push([ini, prev]);
    var partes = [];
    tramos.forEach(function (t) {
      var largo = difDias(t[1], t[0]) + 1;
      if (largo >= 3) partes.push('de ' + DIAS[t[0].getDay()] + ' ' + t[0].getDate() + ' a ' + DIAS[t[1].getDay()] + ' ' + t[1].getDate());
      else for (var i = 0; i < largo; i++) partes.push(fechaCorta(sumarDias(t[0], i)));
    });
    return listaY(partes);
  }

  // ---------- el cuadrante ----------
  function Cuadrante(c) {
    this.c = c;
    var self = this;
    this.com = {}; c.comunidades.forEach(function (x) { self.com[x.id] = x; });
    this.tra = {}; c.trabajadores.forEach(function (x) { self.tra[x.id] = x; });
    this.claves = {}; c.turnos.forEach(function (t) { self.claves[t.fecha] = true; });
  }
  Cuadrante.prototype.nombreTra = function (id) { return id && this.tra[id] ? this.tra[id].nombre : ''; };
  Cuadrante.prototype.nombreCom = function (id) { return this.com[id] ? this.com[id].nombre : ''; };
  Cuadrante.prototype.tieneDia = function (d) { return !!this.claves[clave(d)]; };
  Cuadrante.prototype.turnosDe = function (filtro) {
    return this.c.turnos.filter(function (t) {
      if (filtro.fecha && t.fecha !== filtro.fecha) return false;
      if (filtro.desde && t.fecha < filtro.desde) return false;
      if (filtro.hasta && t.fecha > filtro.hasta) return false;
      if (filtro.comunidad && t.comunidad !== filtro.comunidad) return false;
      if (filtro.franja && t.franja !== filtro.franja) return false;
      if (filtro.trabajador && t.trabajador !== filtro.trabajador) return false;
      if (filtro.huecos && t.trabajador) return false;
      return true;
    }).sort(function (a, b) {
      return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : ORDEN_FRANJA[a.franja] - ORDEN_FRANJA[b.franja];
    });
  };
  Cuadrante.prototype.ausencia = function (trabajador, d) {
    var k = clave(d);
    for (var i = 0; i < this.c.ausencias.length; i++) {
      var a = this.c.ausencias[i];
      if (a.trabajador === trabajador && a.desde <= k && k <= a.hasta) return a;
    }
    return null;
  };
  // Sin motivos de salud: vacaciones, permiso o, sin más, ausente.
  function tipoAusencia(a) { return a.tipo === 'vacaciones' ? 'de vacaciones' : a.tipo === 'permiso' ? 'con permiso' : 'ausente'; }
  Cuadrante.prototype.textoAusencia = function (a) {
    var hasta = deClave(a.hasta);
    if (a.desde === a.hasta) return tipoAusencia(a) + ' ' + fechaCorta(hasta);
    return tipoAusencia(a) + ' hasta ' + fechaCorta(hasta);
  };

  // ---------- entender la pregunta ----------
  // Gana el nombre más largo que se oye: «Carlos Rafael» antes que «Carlos» (de Carlos Albert).
  function buscarEn(s, lista) {
    var mejor = null;
    for (var i = 0; i < lista.length; i++) {
      var nombres = [norm(lista[i].nombre).trim()].concat(lista[i].alias || []);
      for (var j = 0; j < nombres.length; j++) {
        if (nombres[j] && s.indexOf(' ' + nombres[j] + ' ') >= 0 && (!mejor || nombres[j].length > mejor.texto.length)) mejor = { item: lista[i], texto: nombres[j] };
      }
    }
    return mejor;
  }

  function interpretar(pregunta, cuadrante, ahora) {
    var s = norm(pregunta);
    var hoy = soloDia(ahora);
    var r = { dia: null, rango: null, franja: null, ahoraMismo: false, comunidad: null, trabajador: null, intencion: null, desconocido: null };
    var resto = s;
    function quitar(re) { resto = resto.replace(re, ' '); }

    if (/ (ahora|ahora mismo|en este momento|ya mismo|a esta hora) /.test(s)) { r.ahoraMismo = true; quitar(/ (ahora mismo|ahora|en este momento|ya mismo|a esta hora) /g); }

    // «esta mañana» (hoy por la mañana) frente a «¿quién está mañana?» (verbo + mañana)
    var conTilde = ' ' + String(pregunta || '').toLowerCase().replace(/[¿?¡!.,;:"«»()]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    var estaVerbo = / está mañana /.test(conTilde) || / (quien|quienes|donde|que|quién|quiénes|dónde|qué) esta manana /.test(s);
    if (!estaVerbo && / esta manana /.test(s)) { r.dia = hoy; r.franja = 'manana'; quitar(/ esta manana /g); }
    if (estaVerbo) quitar(/ esta (?=manana )/g);
    if (/ esta tarde /.test(s)) { r.dia = hoy; r.franja = 'tarde'; quitar(/ esta tarde /g); }
    if (/ esta noche /.test(s)) { r.dia = hoy; r.franja = 'noche'; quitar(/ esta noche /g); }
    if (/ (por|de|en|a) la manana /.test(resto)) { r.franja = 'manana'; quitar(/ (por|de|en|a) la manana /g); }
    if (/ (por la |de la |en la |a la |la )?tarde /.test(resto)) { r.franja = 'tarde'; quitar(/ (por la |de la |en la |a la |la )?tarde /g); }
    if (/ (por la |de la |en la |a la |la |de )?noche /.test(resto)) { r.franja = 'noche'; quitar(/ (por la |de la |en la |a la |la |de )?noche /g); }

    if (/ pasado manana /.test(resto)) { r.dia = sumarDias(hoy, 2); quitar(/ pasado manana /g); }
    if (/ manana /.test(resto)) { r.dia = sumarDias(hoy, 1); quitar(/ manana /g); }
    if (/ hoy /.test(resto)) { r.dia = hoy; quitar(/ hoy /g); }
    if (/ anteayer /.test(resto)) { r.dia = sumarDias(hoy, -2); quitar(/ anteayer /g); }
    if (/ ayer /.test(resto)) { r.dia = sumarDias(hoy, -1); quitar(/ ayer /g); }

    if (/ (semana que viene|proxima semana) /.test(resto)) {
      var lunes = sumarDias(hoy, ((8 - hoy.getDay()) % 7) || 7);
      r.rango = { desde: lunes, hasta: sumarDias(lunes, 6), texto: 'la semana que viene' };
      quitar(/ (la )?(semana que viene|proxima semana) /g);
    } else if (/ (fin de semana|finde) /.test(resto)) {
      var sab = hoy.getDay() === 0 ? sumarDias(hoy, -1) : sumarDias(hoy, (6 - hoy.getDay() + 7) % 7);
      r.rango = { desde: sab, hasta: sumarDias(sab, 1), texto: 'este fin de semana' };
      quitar(/ (este |el )?(fin de semana|finde) /g);
    } else if (/ semana /.test(resto)) {
      r.rango = { desde: hoy, hasta: sumarDias(hoy, 6), texto: 'en los próximos 7 días' };
      quitar(/ (esta |la )?semana /g);
    }

    // «el martes 22»: manda el número del día.
    resto = resto.replace(new RegExp(' (el )?(' + DIAS_NORM.join('|') + ') (\\d{1,2}) '), ' el dia $3 ');
    for (var w = 0; w < 7; w++) {
      var re = new RegExp(' (el )?' + DIAS_NORM[w] + ' ');
      if (re.test(resto)) {
        var n = (w - hoy.getDay() + 7) % 7;
        if (n === 0 && / (que viene|proximo) /.test(resto)) n = 7;
        r.dia = sumarDias(hoy, n);
        quitar(new RegExp(' (el )?' + DIAS_NORM[w] + '( que viene| proximo)? ', 'g'));
      }
    }
    var mDia = resto.match(/ (?:el |dia |el dia )(\d{1,2}) /);
    if (mDia) {
      var num = +mDia[1];
      if (num >= 1 && num <= 31) {
        var cand = new Date(hoy.getFullYear(), hoy.getMonth(), num);
        if (difDias(cand, hoy) < -7) cand = new Date(hoy.getFullYear(), hoy.getMonth() + 1, num);
        r.dia = cand;
        quitar(/ (el dia |dia |el )\d{1,2} /g);
      }
    }

    var c = buscarEn(resto, cuadrante.c.comunidades);
    if (c) { r.comunidad = c.item.id; quitar(new RegExp(' (en )?(la comunidad de |la comunidad |comunidad de |comunidad )?(los |las |el |la )?' + c.texto + ' ', 'g')); }
    var t = buscarEn(resto, cuadrante.c.trabajadores);
    if (t) { r.trabajador = t.item.id; }

    // Intención
    if (/ (telefono|llamar|llamo|numero|movil de) /.test(s)) r.intencion = 'telefono';
    else if (/ (hueco|huecos|sin cubrir|descubiert\w*|sin nadie|vacante|vacantes|falta alguien|falta gente) /.test(s)) r.intencion = 'huecos';
    else if (/ (abre|abren|abrir|abriendo) /.test(s)) r.intencion = 'abre';
    else if (/ (cierra|cierran|cerrar|cerrando) /.test(s)) r.intencion = 'cierra';
    else if (/ (libra|libran|librar|libre|libres|descansa|descansan|no trabaja|no trabajan) /.test(s)) r.intencion = 'libra';
    else if (/ (vacaciones|baja|bajas|permiso|permisos|ausencia\w*|falta|faltan|no viene|no vienen) /.test(s)) r.intencion = 'ausencias';
    else if (r.trabajador) r.intencion = 'trabajador';
    else if (r.comunidad || r.dia || r.franja || r.rango || r.ahoraMismo || / (quien|quienes|esta|estan|trabaja|trabajan|turno|turnos|hay alguien|toca|le toca) /.test(s)) r.intencion = 'quien';
    else if (/^ (hola|buenos dias|buenas tardes|buenas noches|buenas) $/.test(s)) r.intencion = 'saludo';
    else if (/ (gracias|muchas gracias) /.test(s)) r.intencion = 'gracias';
    else r.intencion = 'no-entendido';

    // ¿Nombra un sitio que no está en el cuadrante?
    if (!r.comunidad && (r.intencion === 'quien' || r.intencion === 'huecos')) {
      var m = resto.match(/ en (?:la comunidad de |la comunidad |comunidad de |comunidad |la calle |calle |la |el |los |las )?([a-z]+(?: [a-z]+){0,2}?) (?:hay|esta|estan|trabaja|$)/) ||
              resto.match(/ en (?:la comunidad de |la comunidad |comunidad de |comunidad |la calle |calle |la |el |los |las )?([a-z]+(?: [a-z]+){0,2}) $/);
      if (m && !/^(turno|el turno|total|general|todas|todos|alguna|algun sitio)$/.test(m[1])) r.desconocido = m[1];
    }
    // ¿Nombra una persona que no está? («¿dónde está Federico?»)
    if (!r.trabajador && r.intencion === 'quien') {
      var mp = resto.match(/ (?:donde|cuando) (?:esta|trabaja|le toca a|entra|sale) ([a-z]+) $/);
      if (mp && !/^(hoy|nadie|alguien)$/.test(mp[1])) { r.personaDesconocida = mp[1]; }
    }
    return r;
  }

  // ---------- contestar ----------
  function franjaActual(ahora) {
    var h = ahora.getHours();
    if (h < 7) return { dia: sumarDias(ahora, -1), franja: 'noche' };
    if (h < 15) return { dia: soloDia(ahora), franja: 'manana' };
    if (h < 23) return { dia: soloDia(ahora), franja: 'tarde' };
    return { dia: soloDia(ahora), franja: 'noche' };
  }

  // Horas de un turno: las suyas (cuadrante del mes) o las de su franja.
  function horasT(q, t) { return t.desde ? { desde: t.desde, hasta: t.hasta } : { desde: q.c.franjas[t.franja].desde, hasta: q.c.franjas[t.franja].hasta }; }
  function horarioT(q, t) { var x = horasT(q, t); return 'de ' + x.desde + ' a ' + x.hasta; }
  // «por la tarde» si es el turno de siempre; «de 19:00 a 23:00» si tiene su propia hora.
  function cuandoT(q, t) { return t.desde ? horarioT(q, t) : porLa(t.franja); }
  function nombreTurno(q, t) {
    if (!t.trabajador) return 'nadie (hueco sin cubrir)';
    return q.nombreTra(t.trabajador);
  }

  function contestarQuien(q, r, hoy, ahora) {
    var F = q.c.franjas;
    var dia = r.dia, franja = r.franja, ahoraTxt = false;
    if (r.ahoraMismo && !r.dia) { var fa = franjaActual(ahora); dia = fa.dia; franja = fa.franja; ahoraTxt = true; }

    if (r.rango && !r.dia) return contestarQuienRango(q, r);
    if (!dia) dia = hoy;
    if (!q.tieneDia(dia)) return 'No tengo turnos de ' + quitarComaFinal(nombreDia(dia, hoy)) + ' en el cuadrante.';
    var k = clave(dia);
    var cuando = ahoraTxt ? 'Ahora mismo' : mayus(nombreDia(dia, hoy));
    
    if (r.comunidad) {
      var C = q.nombreCom(r.comunidad);
      var delDia = q.turnosDe({ fecha: k, comunidad: r.comunidad });
      if (!delDia.length) return cuando + ' no hay turnos en ' + C + ' en el cuadrante.';
      if (franja) {
        var deFr = delDia.filter(function (x) { return x.franja === franja; });
        var t = deFr[0];
        if (deFr.length > 1) return cuando + ' ' + porLa(franja) + ', en ' + C + ': ' + listaPuntoComa(deFr.map(function (x) { return horarioT(q, x) + ', ' + nombreTurno(q, x); })) + '.';
        if (!t) return cuando + ' en ' + C + ' no hay turno de ' + F[franja].nombre + ' en el cuadrante. ' +
          (delDia.length === 1 ? 'Solo hay turno ' : 'Hay turno ') + listaY(delDia.map(function (x) { return cuandoT(q, x) + ', con ' + nombreTurno(q, x); })) + '.';
        if (!t.trabajador) {
          var aus = q.ausencia(t.sustituye_a, dia);
          return cuando + ' ' + porLa(franja) + ', en ' + C + ', ' + (t.desde ? horarioT(q, t) + ', ' : '') + 'no hay nadie: es un hueco sin cubrir. Le tocaba a ' + q.nombreTra(t.sustituye_a) + (aus ? ', que está ' + q.textoAusencia(aus) : '') + '.';
        }
        var txt = ahoraTxt
          ? 'Ahora mismo en ' + C + ' está ' + q.nombreTra(t.trabajador) + ', de turno de ' + F[franja].nombre + ' hasta las ' + horasT(q, t).hasta + '.'
          : cuando + ' ' + porLa(franja) + ', en ' + C + ', está ' + q.nombreTra(t.trabajador) + ', ' + horarioT(q, t) + '.';
        if (t.sustituye_a) {
          var a2 = q.ausencia(t.sustituye_a, dia);
          txt += ' Cubre a ' + q.nombreTra(t.sustituye_a) + (a2 ? ', que está ' + q.textoAusencia(a2) : '') + '.';
        }
        return txt;
      }
      var partes = delDia.map(function (x) { return cuandoT(q, x) + ', ' + nombreTurno(q, x); });
      return cuando + ' en ' + C + ': ' + listaPuntoComa(partes) + '.';
    }

    if (franja) {
      var deFranja = q.turnosDe({ fecha: k, franja: franja });
      if (!deFranja.length) return cuando + ' no hay turnos de ' + F[franja].nombre + ' en el cuadrante.';
      var ps = deFranja.map(function (x) { return 'en ' + q.nombreCom(x.comunidad) + ', ' + nombreTurno(q, x); });
      if (ahoraTxt) return 'Ahora mismo, turno de ' + F[franja].nombre + ': ' + listaPuntoComa(ps) + '.';
      return cuando + ' ' + porLa(franja) + ': ' + listaPuntoComa(ps) + '.';
    }

    var todos = q.turnosDe({ fecha: k });
    var frases = ['manana', 'tarde', 'noche'].map(function (f) {
      var lst = todos.filter(function (x) { return x.franja === f; });
      if (!lst.length) return null;
      return mayus(porLa(f)) + ': ' + listaPuntoComa(lst.map(function (x) { return 'en ' + q.nombreCom(x.comunidad) + ', ' + nombreTurno(q, x); })) + '.';
    }).filter(Boolean);
    return cuando + ' hay ' + todos.length + ' turnos. ' + frases.join(' ');
  }

  function contestarQuienRango(q, r) {
    var filtro = { desde: clave(r.rango.desde), hasta: clave(r.rango.hasta) };
    if (r.comunidad) filtro.comunidad = r.comunidad;
    if (r.franja) filtro.franja = r.franja;
    var lst = q.turnosDe(filtro);
    if (!lst.length) return NO_LO_TENGO;
    if (!r.comunidad) {
      return mayus(r.rango.texto) + ' hay ' + lst.length + ' turnos en ' + q.c.comunidades.length +
        ' comunidades. Pregúnteme por una comunidad o por un día, por ejemplo: ¿quién está mañana en Triana?';
    }
    var frases = ['manana', 'tarde', 'noche'].map(function (f) {
      var grupos = {}, orden = [];
      lst.filter(function (t) { return t.franja === f; }).forEach(function (t) {
        var g = t.trabajador || '';
        if (!grupos[g]) { grupos[g] = []; orden.push(g); }
        grupos[g].push(t.fecha);
      });
      if (!orden.length) return null;
      return mayus(porLa(f)) + ': ' + listaPuntoComa(orden.map(function (g) {
        return (g ? q.nombreTra(g) : 'nadie (hueco sin cubrir)') + ' ' + agruparDias(grupos[g]);
      })) + '.';
    }).filter(Boolean);
    return mayus(r.rango.texto) + ' en ' + q.nombreCom(r.comunidad) + '. ' + frases.join(' ');
  }

  function contestarTrabajador(q, r, hoy, ahora) {
    var F = q.c.franjas, id = r.trabajador, N = q.nombreTra(id);
    function frase(t) { return 'en ' + q.nombreCom(t.comunidad) + ' ' + porLa(t.franja) + ', ' + horarioT(q, t); }
    function proximo(desdeK, excluirK) {
      var lst = q.turnosDe({ trabajador: id, desde: desdeK }).filter(function (t) { return t.fecha !== excluirK; });
      return lst[0] || null;
    }

    if (r.ahoraMismo && !r.dia) {
      var fa = franjaActual(ahora);
      var t0 = q.turnosDe({ trabajador: id, fecha: clave(fa.dia), franja: fa.franja })[0];
      if (t0) return 'Ahora mismo ' + N + ' está en ' + q.nombreCom(t0.comunidad) + ', de turno de ' + F[t0.franja].nombre + ' hasta las ' + horasT(q, t0).hasta + '.';
      var p0 = proximo(clave(fa.dia), null);
      var a0 = q.ausencia(id, soloDia(ahora));
      return 'Ahora mismo ' + N + ' no está de turno' + (a0 ? ': está ' + q.textoAusencia(a0) : '') + '.' +
        (p0 ? ' Su próximo turno es ' + quitarComaFinal(nombreDia(deClave(p0.fecha), hoy)) + ' ' + frase(p0) + '.' : '');
    }

    if (r.rango && !r.dia) {
      var lst = q.turnosDe({ trabajador: id, desde: clave(r.rango.desde), hasta: clave(r.rango.hasta) });
      var ausR = q.c.ausencias.filter(function (a) { return a.trabajador === id && a.desde <= clave(r.rango.hasta) && a.hasta >= clave(r.rango.desde); });
      if (!lst.length) return mayus(r.rango.texto) + ' ' + N + ' no tiene turnos' + (ausR.length ? ': está ' + q.textoAusencia(ausR[0]) : '') + '.';
      var grupos = {};
      lst.forEach(function (t) { var g = t.comunidad + '|' + t.franja; (grupos[g] = grupos[g] || { t: t, fechas: [] }).fechas.push(t.fecha); });
      var partes = Object.keys(grupos).map(function (g) {
        var x = grupos[g]; return 'en ' + q.nombreCom(x.t.comunidad) + ' ' + porLa(x.t.franja) + ' ' + agruparDias(x.fechas);
      });
      var txt = mayus(r.rango.texto) + ', ' + N + ' trabaja ' + listaPuntoComa(partes) + '.';
      if (ausR.length) txt += ' Ojo: está ' + q.textoAusencia(ausR[0]) + '.';
      return txt;
    }

    var dia = r.dia || hoy;
    if (!q.tieneDia(dia)) return 'No tengo turnos de ' + quitarComaFinal(nombreDia(dia, hoy)) + ' en el cuadrante.';
    var k = clave(dia);
    var cuando = nombreDia(dia, hoy);
    var filtro = { trabajador: id, fecha: k };
    if (r.franja) filtro.franja = r.franja;
    var delDia = q.turnosDe(filtro);
    var sig = proximo(clave(sumarDias(dia, 1)), null);
    if (delDia.length) {
      var t1 = delDia[0];
      var tx = mayus(cuando) + ' ' + N + ' trabaja ' + frase(t1) + '.';
      if (t1.sustituye_a) tx += ' Cubre a ' + q.nombreTra(t1.sustituye_a) + '.';
      if (!r.dia && sig) tx += ' Su próximo turno es ' + quitarComaFinal(nombreDia(deClave(sig.fecha), hoy)) + ' ' + frase(sig) + '.';
      return tx;
    }
    var aus = q.ausencia(id, dia);
    var base = aus ? mayus(cuando) + ' ' + N + ' no trabaja: está ' + q.textoAusencia(aus) + '.'
      : mayus(cuando) + ' ' + N + ' no tiene turno' + (r.franja ? ' ' + porLa(r.franja) : '') + ' en el cuadrante.';
    return base + (sig ? ' Su próximo turno es ' + quitarComaFinal(nombreDia(deClave(sig.fecha), hoy)) + ' ' + frase(sig) + '.' : '');
  }

  function rangoPorDefecto(r, hoy) {
    if (r.dia) return { desde: r.dia, hasta: r.dia, texto: quitarComaFinal(nombreDia(r.dia, hoy)) };
    if (r.rango) return r.rango;
    return { desde: hoy, hasta: sumarDias(hoy, 6), texto: 'en los próximos 7 días' };
  }

  function listaHuecos(q, desde, hasta, comunidad) {
    var f = { desde: clave(desde), hasta: clave(hasta), huecos: true };
    if (comunidad) f.comunidad = comunidad;
    return q.turnosDe(f);
  }

  function contestarHuecos(q, r, hoy) {
    var rg = rangoPorDefecto(r, hoy);
    var lst = listaHuecos(q, rg.desde, rg.hasta, r.comunidad);
    if (r.franja) lst = lst.filter(function (t) { return t.franja === r.franja; });
    var donde = r.comunidad ? ' en ' + q.nombreCom(r.comunidad) : '';
    if (!lst.length) return 'No hay huecos sin cubrir' + donde + ' ' + rg.texto + '. Todo está cubierto.';
    var partes = lst.map(function (t) {
      return fechaCorta(deClave(t.fecha)) + (r.comunidad ? '' : ' en ' + q.nombreCom(t.comunidad)) + ' ' + porLa(t.franja);
    });
    var cab = lst.length === 1 ? 'Hay 1 hueco sin cubrir' : 'Hay ' + lst.length + ' huecos sin cubrir';
    return cab + donde + ' ' + rg.texto + ': ' + listaY(partes) + '.';
  }

  function contestarAusencias(q, r, hoy) {
    var rg = rangoPorDefecto(r, hoy);
    var d = clave(rg.desde), h = clave(rg.hasta);
    var lst = q.c.ausencias.filter(function (a) {
      return a.desde <= h && a.hasta >= d && (!r.trabajador || a.trabajador === r.trabajador);
    });
    if (r.trabajador) {
      if (!lst.length) return q.nombreTra(r.trabajador) + ' no tiene vacaciones ni permisos ' + rg.texto + ' en el cuadrante.';
      return q.nombreTra(r.trabajador) + ' está ' + q.textoAusencia(lst[0]) + '.';
    }
    if (!lst.length) return 'No falta nadie ' + rg.texto + ': no hay vacaciones ni permisos en el cuadrante.';
    var partes = lst.map(function (a) { return q.nombreTra(a.trabajador) + ', ' + q.textoAusencia(a); });
    return (lst.length === 1 ? 'Falta 1 persona ' : 'Faltan ' + lst.length + ' personas ') + rg.texto + ': ' + listaPuntoComa(partes) + '.';
  }

  // «¿Quién abre en Nervión?» (primer turno del día) y «¿quién cierra?» (el último)
  function contestarAbreCierra(q, r, hoy, abre) {
    var F = q.c.franjas;
    var dia = r.dia || hoy;
    if (!q.tieneDia(dia)) return 'No tengo turnos de ' + nombreDia(dia, hoy) + ' en el cuadrante.';
    var cuando = mayus(nombreDia(dia, hoy));
    var verbo = abre ? 'abre' : 'cierra';
    function una(id) {
      var lst = q.turnosDe({ fecha: clave(dia), comunidad: id });
      if (!lst.length) return null;
      var t = abre ? lst[0] : lst[lst.length - 1];
      return { t: t, quien: t.trabajador ? q.nombreTra(t.trabajador) : 'nadie (hueco sin cubrir)', hora: abre ? horasT(q, t).desde : horasT(q, t).hasta };
    }
    if (r.comunidad) {
      var x = una(r.comunidad), C = q.nombreCom(r.comunidad);
      if (!x) return cuando + ' no hay turnos en ' + C + ' en el cuadrante.';
      if (!x.t.trabajador) return cuando + ' nadie ' + verbo + ' ' + C + ': el turno ' + (x.t.desde ? horarioT(q, x.t) : 'de ' + F[x.t.franja].nombre) + ' es un hueco sin cubrir.';
      return cuando + ' ' + verbo + ' ' + C + ' ' + x.quien + ', a las ' + x.hora + '.';
    }
    var partes = q.c.comunidades.map(function (c) { var x = una(c.id); return x ? c.nombre + ', ' + x.quien + ' a las ' + x.hora : null; }).filter(Boolean);
    if (!partes.length) return NO_LO_TENGO;
    return cuando + (abre ? ' abren' : ' cierran') + ': ' + listaPuntoComa(partes) + '.';
  }

  // «¿Quién libra mañana?» / «¿quién tiene el día libre?»: quien no tiene turno ese día (se contesta «día libre»).
  function contestarLibra(q, r, hoy) {
    var dia = r.dia || hoy;
    if (!q.tieneDia(dia)) return 'No tengo turnos de ' + nombreDia(dia, hoy) + ' en el cuadrante.';
    var k = clave(dia), cuando = mayus(nombreDia(dia, hoy));
    var trabajan = {};
    q.turnosDe({ fecha: k }).forEach(function (t) { if (t.trabajador) trabajan[t.trabajador] = t; });
    if (r.trabajador) {
      var N = q.nombreTra(r.trabajador), t = trabajan[r.trabajador];
      if (t) return 'No. ' + cuando + ' ' + N + ' trabaja en ' + q.nombreCom(t.comunidad) + ' ' + porLa(t.franja) + '.';
      var a = q.ausencia(r.trabajador, dia);
      return 'Sí. ' + cuando + ' ' + N + ' no trabaja' + (a ? ': está ' + q.textoAusencia(a) : '') + '.';
    }
    var libres = q.c.trabajadores.filter(function (w) { return !trabajan[w.id]; }).map(function (w) {
      var a = q.ausencia(w.id, dia);
      return w.nombre + (a ? ' (' + tipoAusencia(a) + ')' : '');
    });
    if (!libres.length) return cuando + ' trabaja todo el mundo.';
    return cuando + (libres.length === 1 ? ' tiene el día libre ' : ' tienen el día libre ') + listaY(libres) + '.';
  }

  function ayuda() {
    return 'Perdone, no le he entendido bien. Puede preguntarme, por ejemplo: ¿quién está hoy en Los Remedios por la tarde?';
  }

  function responder(pregunta, cuadranteDatos, ahora) {
    ahora = ahora || new Date();
    var hoy = soloDia(ahora);
    var q = new Cuadrante(cuadranteDatos);
    var r = interpretar(pregunta, q, ahora);
    var texto;
    if (!String(pregunta || '').trim()) texto = 'No le he oído. Pulse el botón y hable cerca del móvil.';
    else if (r.desconocido) {
      texto = 'No tengo «' + r.desconocido + '» en el cuadrante. Las comunidades que llevo son: ' +
        listaY(q.c.comunidades.map(function (c) { return c.nombre; })) + '.';
    } else if (r.personaDesconocida) {
      texto = 'No tengo a nadie llamado «' + mayus(r.personaDesconocida) + '» en el cuadrante.';
    } else if (r.intencion === 'telefono') texto = 'No tengo teléfonos en el cuadrante.';
    else if (r.intencion === 'huecos') texto = contestarHuecos(q, r, hoy);
    else if (r.intencion === 'ausencias') texto = contestarAusencias(q, r, hoy);
    else if (r.intencion === 'abre') texto = contestarAbreCierra(q, r, hoy, true);
    else if (r.intencion === 'cierra') texto = contestarAbreCierra(q, r, hoy, false);
    else if (r.intencion === 'libra') texto = contestarLibra(q, r, hoy);
    else if (r.intencion === 'trabajador') texto = contestarTrabajador(q, r, hoy, ahora);
    else if (r.intencion === 'quien') texto = contestarQuien(q, r, hoy, ahora);
    else if (r.intencion === 'saludo') texto = saludo(ahora) + '. Pregúnteme por los turnos cuando quiera.';
    else if (r.intencion === 'gracias') texto = 'De nada. Aquí estoy para lo que necesite.';
    else texto = ayuda();
    return { texto: texto, entendido: r.intencion !== 'no-entendido', interpretacion: r };
  }

  function saludo(ahora) {
    var h = ahora.getHours();
    return h >= 6 && h < 14 ? 'Buenos días' : h >= 14 && h < 21 ? 'Buenas tardes' : 'Buenas noches';
  }

  // Lo que la app dice sola al abrirse: los huecos de los próximos 7 días.
  function avisoAlAbrir(cuadranteDatos, ahora) {
    ahora = ahora || new Date();
    var hoy = soloDia(ahora);
    var q = new Cuadrante(cuadranteDatos);
    var lst = listaHuecos(q, hoy, sumarDias(hoy, 6));
    return { huecos: lst.length, texto: lst.length ? contestarHuecos(q, { dia: null, rango: null, comunidad: null, franja: null }, hoy) : '' };
  }

  function fechaCabecera(ahora) {
    return mayus(DIAS[ahora.getDay()]) + ', ' + ahora.getDate() + ' de ' + MESES[ahora.getMonth()];
  }

  var api = { responder: responder, interpretar: function (p, c, a) { return interpretar(p, new Cuadrante(c), a || new Date()); }, avisoAlAbrir: avisoAlAbrir, saludo: saludo, fechaCabecera: fechaCabecera, norm: norm, NO_LO_TENGO: NO_LO_TENGO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.TurnosRespuestas = api;
})(this);

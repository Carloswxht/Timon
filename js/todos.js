/* Turnos · «Todos los turnos» del encargado (v0.9.5; Carlos, 13 dic: «un botón que muestre todos los turnos de la forma más clara»).
   Solo para mirar: un día cada vez, cada comunidad en su tarjeta, una línea por turno con la hora y la persona.
   Arriba lo que falta por cubrir; abajo quién no trabaja ese día. Nada se puede cambiar desde aquí. */
(function (raiz) {
  'use strict';
  var U = raiz.TurnosUI, CU = raiz.TurnosCuadrante, h = U.h, ic = U.ic;
  var DIAS_C = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];
  var ORDEN = { manana: 1, tarde: 2, noche: 3 };
  var NOMBRE_FR = { manana: 'Mañana', tarde: 'Tarde', noche: 'Noche' };
  var DIAS_VISTA = 14;   // de hoy a dos semanas
  var TIPO = { vacaciones: 'Vacaciones', permiso: 'Permiso', ausencia: 'Ausencia' };

  function horas(c, t) { var x = CU.horasDe(t, c.franjas || {}); return x.desde ? x.desde + ' – ' + x.hasta : ''; }
  function porHora(a, b) { return (ORDEN[a.franja] - ORDEN[b.franja]) || CU.ordenHora(a.desde) - CU.ordenHora(b.desde); }
  function nombre(lista, id) { for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i].nombre; return ''; }

  // contenedor: donde se pinta; c: el cuadrante (como el de js/respuestas.js); alVolver: volver a preguntar.
  function pintar(contenedor, c, alVolver, diaInicial) {
    var hoy = U.hoy(), sel = diaInicial || hoy;

    function dibujar() {
      contenedor.innerHTML = '';
      contenedor.appendChild(h('div', { clase: 'tit todos-tit' },
        h('button', { type: 'button', clase: 'volver', onclick: alVolver }, ic('izq', 22), 'Volver a preguntar'),
        h('h1', { texto: 'Todos los turnos' })));
      var cu = h('div', { clase: 'cuerpo todos' });
      contenedor.appendChild(cu);

      // Días: hoy y los 13 siguientes, en dos filas de una semana.
      var huecosDe = {};
      c.turnos.forEach(function (t) { if (!t.trabajador) huecosDe[t.fecha] = true; });
      for (var fila = 0; fila < DIAS_VISTA / 7; fila++) {
        var d = h('div', { clase: 'dias' });
        for (var i = 0; i < 7; i++) (function (k) {
          d.appendChild(h('button', { type: 'button', clase: [k === sel ? 'on' : '', k === hoy ? 'hoy' : '', huecosDe[k] ? 'h' : ''].join(' ').trim(),
            'aria-label': U.fechaLarga(k) + (huecosDe[k] ? ', con turnos sin cubrir' : ''), onclick: function () { sel = k; dibujar(); } },
            h('small', { texto: k === hoy ? 'HOY' : DIAS_C[CU.diaSemana(k) - 1] }), h('b', { texto: String(U.deClave(k).getDate()) })));
        })(CU.sumar(hoy, fila * 7 + i));
        cu.appendChild(d);
      }

      // El día elegido, en grande.
      var cuando = sel === hoy ? 'Hoy' : sel === CU.sumar(hoy, 1) ? 'Mañana' : null;
      cu.appendChild(h('div', { clase: 'todos-dia' },
        cuando ? h('small', { texto: cuando }) : null,
        h('b', { texto: U.mayus(U.fechaLarga(sel)) })));

      var delDia = c.turnos.filter(function (t) { return t.fecha === sel; });
      var huecos = delDia.filter(function (t) { return !t.trabajador; });

      if (!delDia.length) {
        cu.appendChild(h('div', { clase: 'card vacio' }, 'Ese día no hay turnos en el cuadrante.'));
      } else {
        if (huecos.length) {
          cu.appendChild(h('div', { clase: 'card todos-aviso' },
            h('div', { clase: 'q' }, ic('alerta', 20), huecos.length === 1 ? '1 turno sin cubrir' : huecos.length + ' turnos sin cubrir'),
            huecos.sort(porHora).map(function (t) {
              return h('p', { texto: nombre(c.comunidades, t.comunidad) + ', ' + (t.desde ? 'de ' + t.desde + ' a ' + t.hasta : NOMBRE_FR[t.franja].toLowerCase() + ' (' + horas(c, t) + ')') });
            })));
        } else {
          cu.appendChild(h('div', { clase: 'todos-ok' }, ic('check', 20), 'Todos los turnos están cubiertos.'));
        }

        // Una tarjeta por comunidad, en el orden del cuadrante.
        var sinTurno = [];
        c.comunidades.forEach(function (com) {
          if (com.activo === false) return;
          var ts = delDia.filter(function (t) { return t.comunidad === com.id; }).sort(porHora);
          if (!ts.length) { sinTurno.push(com.nombre); return; }
          cu.appendChild(h('div', { clase: 'card todos-com' },
            h('h2', { texto: com.nombre }),
            ts.map(function (t) {
              var antes = t.sustituye_a ? nombre(c.trabajadores, t.sustituye_a) : '';
              // v0.10.12 (Carlos, 15 dic): la hora en una línea («8:00 a 16:00») y el nombre debajo, en grande.
              var hh = horas(c, t).replace(' – ', ' a ');
              return h('div', { clase: 'todos-turno' + (t.trabajador ? '' : ' sin') },
                h('div', { clase: 'hora1', texto: hh || (t.nombre || NOMBRE_FR[t.franja]) }),
                h('div', { clase: 'quien' },
                  t.trabajador ? h('b', { texto: nombre(c.trabajadores, t.trabajador) }) : h('b', { clase: 'mal', texto: 'Sin cubrir' }),
                  antes ? h('span', { texto: (t.trabajador ? 'En lugar de ' : 'Le tocaba a ') + antes }) : null));
            })));
        });
        if (sinTurno.length) cu.appendChild(h('p', { clase: 'todos-nota', texto: 'Sin turnos ese día: ' + sinTurno.join(', ') + '.' }));
      }

      // Quién no trabaja ese día (vacaciones, permisos…), sin motivos.
      var fuera = c.ausencias.filter(function (a) { return a.desde <= sel && sel <= a.hasta; });
      if (fuera.length) {
        cu.appendChild(h('div', { clase: 'card todos-com' },
          h('h2', { texto: sel === hoy ? 'Hoy no trabajan' : 'Ese día no trabajan' }),
          fuera.map(function (a) {
            return h('div', { clase: 'todos-turno' },
              h('div', { clase: 'quien' }, h('b', { texto: nombre(c.trabajadores, a.trabajador) }),
                h('span', { texto: a.hasta === sel ? 'Vuelve mañana' : 'Hasta el ' + U.fechaCorta(a.hasta) })),
              h('span', { clase: 'pill av', texto: TIPO[a.tipo] || 'Ausencia' }));
          })));
      }
      cu.appendChild(h('button', { type: 'button', clase: 'todos-volver', onclick: alVolver }, ic('mic', 22), 'Volver a preguntar'));
    }
    dibujar();
    window.scrollTo(0, 0);
  }

  raiz.TurnosTodos = { pintar: pintar };
})(this);

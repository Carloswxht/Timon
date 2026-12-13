/* Turnos · gestión para el dueño y la administración (v0.9): pestañas Preguntar, Semana, Horario, Cambios y
   Clientes; en el círculo de arriba, Equipo (solo quien gestiona el equipo), Personas, Aspecto (solo el dueño) y Salir.
   Todo pasa por las funciones *_turnos de la base; aquí no se decide quién puede qué. */
(function (raiz) {
  'use strict';
  var B = raiz.TurnosBase, CU = raiz.TurnosCuadrante, M = raiz.TurnosMarca, U = raiz.TurnosUI;
  var h = U.h, ic = U.ic, campo = U.campo, entrada = U.entrada, selector = U.selector;
  var $ = function (id) { return document.getElementById(id); };
  var vista = $('vista');

  var DIAS_L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  var FRANJAS = [['manana', 'Mañana'], ['tarde', 'Tarde'], ['noche', 'Noche']];
  var FR_MIN = { manana: 'mañana', tarde: 'tarde', noche: 'noche' };
  var MOTIVO = { vacaciones: ['Vacaciones', 'av'], permiso: ['Permiso', 'av'], ausencia: ['Ausencia', 'mal'] };
  var PERMISOS = { preguntar: 'Preguntar por voz', ver_cuadrante: 'Ver el cuadrante', editar_cuadrante: 'Cambiar el cuadrante',
    gestionar_equipo: 'Gestionar el equipo', mis_turnos: 'Ver solo sus turnos' };
  var COLORES = [['#1F4E99', 'Azul'], ['#0E3A5F', 'Azul marino'], ['#1E7B4F', 'Verde'], ['#0F6B6B', 'Verde azulado'], ['#8A1C2B', 'Granate'],
    ['#7A4A1E', 'Marrón'], ['#4B3B8F', 'Morado'], ['#3D4A5C', 'Pizarra'], ['#15171A', 'Negro']];

  var ctx = null, yo = null, datos = null, pestana = 'semana', lunes = null, diaSel = null, comSel = null, verPasados = false;

  function puede(p) { return ctx.puede(p); }
  function veCuadrante() { return puede('ver_cuadrante') || puede('editar_cuadrante'); }
  function porId(lista, id) { for (var i = 0; i < (lista || []).length; i++) if (String(lista[i].id) === String(id)) return lista[i]; return null; }
  function nombreCom(id) { var c = porId(datos.comunidades, id); return c ? c.nombre : '—'; }
  function nombreTra(id) { var t = porId(datos.trabajadores, id); return t ? t.nombre : '—'; }
  function F() { return CU.franjas(datos && datos.franjas); }
  function horario(f) { var x = F()[f]; return x.desde + ' – ' + x.hasta; }
  function horasCortas(f) { var x = F()[f]; return x.desde.replace(':00', '') + '–' + x.hasta.replace(':00', ''); }
  function lunesDe(k) { return CU.sumar(k, 1 - CU.diaSemana(k)); }
  function activas() { return datos.comunidades.filter(function (c) { return c.activo; }); }
  function pestanaSec(t, sub) { return h('div', { clase: 'tit' }, sub ? h('small', { texto: sub }) : null, h('h1', { texto: t })); }

  // ---------- formulario en la hoja: guarda y enseña el error de la base sin cerrar ----------
  function formulario(campos, textoBoton, alGuardar, extras) {
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    var boton = h('button', { type: 'submit', clase: 'btn', texto: textoBoton });
    var f = h('form', { novalidate: true }, err, campos, boton, extras || null);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true;
      try { await alGuardar(f); } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; f.parentNode && f.parentNode.parentNode && (f.parentNode.parentNode.scrollTop = 0); }
      boton.disabled = false;
    });
    return f;
  }
  function valor(f, n) { var e = f.elements[n]; return e ? e.value.trim() : ''; }
  async function hecho(texto) { U.cerrarHoja(); U.avisar(texto); await recargar(); }
  function confirmar(texto) { return window.confirm(texto); }

  // ---------- arranque ----------
  function iniciar(c) {
    ctx = c; yo = c.yo;
    lunes = lunesDe(U.hoy()); diaSel = U.hoy();
    pestana = veCuadrante() ? 'semana' : (puede('gestionar_equipo') ? 'equipo' : 'preguntar');
    pintarTabs();
    if (pestana === 'equipo') { datos = { comunidades: [], trabajadores: [], fijos: [], cambios: [] }; ir('equipo'); return; }
    recargar();
  }

  function pintarTabs() {
    var t = [];
    if (puede('preguntar')) t.push(['preguntar', 'Preguntar', 'mic']);
    if (veCuadrante()) t.push(['semana', 'Semana', 'cal'], ['horario', 'Horario', 'grid'], ['cambios', 'Cambios', 'camb'], ['clientes', 'Clientes', 'edif']);
    var nav = $('tabs'); nav.innerHTML = '';
    if (t.length < 2) { nav.hidden = true; document.body.classList.remove('con-tabs'); return; }
    t.forEach(function (x) {
      var b = h('button', { type: 'button', 'data-p': x[0], clase: x[0] === pestana ? 'on' : '' }, h('i', {}, ic(x[2], 23)), x[1]);
      b.addEventListener('click', function () { ir(x[0]); });
      nav.appendChild(b);
    });
    nav.hidden = false; document.body.classList.add('con-tabs');
  }

  function ir(p) {
    pestana = p;
    Array.prototype.forEach.call($('tabs').children, function (b) { b.classList.toggle('on', b.dataset.p === p); });
    $('fab').hidden = true;
    if (p === 'preguntar') { ctx.voz.mostrar('Preguntar'); return; }
    ctx.voz.ocultar();
    window.scrollTo(0, 0);
    pintar();
  }

  async function recargar() {
    try {
      if (!veCuadrante() && !puede('preguntar')) datos = { comunidades: [], trabajadores: [], fijos: [], cambios: [] };
      else {
        var hoy = U.hoy();
        var desde = lunes < CU.sumar(hoy, -31) ? lunes : CU.sumar(hoy, -31);
        var hasta = CU.sumar(desde, 93);
        if (CU.sumar(lunes, 6) > hasta) { desde = lunes; hasta = CU.sumar(lunes, 93); }
        datos = await B.llamar('datos_turnos', { p_desde: desde, p_hasta: hasta });
        datos.desde = desde; datos.hasta = hasta;
        if (datos.marca) ctx.ponerMarca(datos.marca);
      }
      if (pestana === 'preguntar') ctx.voz.mostrar('Preguntar'); else pintar();
    } catch (e) {
      if (/SESION_CADUCADA|CUENTA_DESACTIVADA|SIN_ROL/.test(e.codigo || e.message || '')) { ctx.salir(); return; }
      vista.innerHTML = '';
      vista.appendChild(h('div', { clase: 'cuerpo' }, h('p', { clase: 'error', texto: B.mensaje(e) }),
        h('button', { clase: 'btn sec', texto: 'Volver a intentarlo', onclick: recargar })));
    }
  }

  function pintar() {
    if (!datos) return;
    vista.innerHTML = ''; vista.className = 'vista'; $('fab').hidden = true;
    ({ semana: pintarSemana, horario: pintarHorario, cambios: pintarCambios, clientes: pintarClientes,
      personas: pintarPersonas, equipo: pintarEquipo, aspecto: pintarAspecto })[pestana]();
  }

  function cuerpo() { var c = h('div', { clase: 'cuerpo' }); vista.appendChild(c); return c; }
  function volver(texto) {
    return h('small', {}, h('button', { type: 'button', clase: 'volver', onclick: function () { ir(veCuadrante() ? 'semana' : 'equipo'); } }, ic('izq', 15), 'Volver'),
      texto ? ' · ' + texto : null);
  }

  function sinDatos(c) {
    if (datos.comunidades.length) return false;
    var caja = h('div', { clase: 'card vacio' }, h('h2', { texto: 'Empiece por aquí' }),
      'Añada sus clientes en «Clientes» y las personas desde el círculo de arriba. Después, su horario fijo.');
    if (yo.es_dueno) caja.appendChild(h('button', { clase: 'btn suave', style: 'margin-top:14px', texto: 'Cargar el cuadrante de ejemplo', onclick: async function () {
      if (!confirmar('Se cargarán 5 comunidades, 10 personas y sus turnos de ejemplo. Podrá cambiarlos o archivarlos después. ¿Seguir?')) return;
      try { await B.llamar('cargar_ejemplo_turnos'); U.avisar('Ejemplo cargado.'); await recargar(); } catch (e) { alert(B.mensaje(e)); }
    } }));
    c.appendChild(caja);
    return true;
  }

  // =====================================================================
  // Semana
  // =====================================================================
  function pintarSemana() {
    var domingo = CU.sumar(lunes, 6), hoy = U.hoy();
    if (lunes < datos.desde || domingo > datos.hasta) { recargar(); return; }
    if (diaSel < lunes || diaSel > domingo) diaSel = (hoy >= lunes && hoy <= domingo) ? hoy : lunes;
    var esta = lunes === lunesDe(hoy);
    var cab = h('div', { clase: 'tit tit-fila' },
      h('div', {}, h('small', { texto: U.mayus(U.rangoLargo(lunes, domingo)) }), h('h1', { texto: esta ? 'Esta semana' : lunes === CU.sumar(lunesDe(hoy), 7) ? 'La semana que viene' : 'Semana' })),
      h('div', { clase: 'flechas' },
        h('button', { type: 'button', 'aria-label': 'Semana anterior', onclick: function () { lunes = CU.sumar(lunes, -7); pintar(); } }, ic('izq', 20)),
        h('button', { type: 'button', 'aria-label': 'Semana siguiente', onclick: function () { lunes = CU.sumar(lunes, 7); pintar(); } }, ic('der', 20))));
    vista.appendChild(cab);
    var c = cuerpo();
    if (sinDatos(c)) return;

    var cu = CU.construir(datos, lunes, domingo);
    var huecos = cu.turnos.filter(function (t) { return !t.trabajador; });
    var ausentes = cu.ausencias.filter(function (a) { return a.desde <= domingo && a.hasta >= lunes; });

    var dias = h('div', { clase: 'dias' });
    for (var k = lunes; k <= domingo; k = CU.sumar(k, 1)) (function (k) {
      var conHueco = huecos.some(function (t) { return t.fecha === k; });
      dias.appendChild(h('button', { type: 'button', clase: [k === diaSel ? 'on' : '', k === hoy ? 'hoy' : '', conHueco ? 'h' : ''].join(' ').trim(),
        'aria-label': U.fechaLarga(k) + (conHueco ? ', con turnos sin cubrir' : ''), onclick: function () { diaSel = k; pintar(); } },
        h('small', { texto: DIAS_L[CU.diaSemana(k) - 1] }), h('b', { texto: String(U.deClave(k).getDate()) })));
    })(k);
    c.appendChild(dias);
    if (!esta) c.appendChild(h('button', { clase: 'btn sec', texto: 'Volver a esta semana', onclick: function () { lunes = lunesDe(hoy); diaSel = hoy; pintar(); } }));

    c.appendChild(h('div', { clase: 'kpis' },
      h('div', { clase: 'card kpi' }, h('b', { texto: String(cu.turnos.length) }), h('span', { texto: 'turnos' })),
      h('div', { clase: 'card kpi' + (huecos.length ? ' mal' : '') }, h('b', { texto: String(huecos.length) }), h('span', { texto: 'sin cubrir' })),
      h('div', { clase: 'card kpi' }, h('b', { texto: String(ausentes.length) }), h('span', { texto: ausentes.length === 1 ? 'ausencia' : 'ausencias' }))));

    c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Por cubrir' })));
    if (!huecos.length) c.appendChild(h('div', { clase: 'card lst' }, h('div', { clase: 'f' }, h('span', { clase: 'pill ok' }, ic('check', 16), 'Todo cubierto'), h('div', { clase: 't' }, h('span', { texto: 'No hay turnos sin persona esta semana.' })))));
    else c.appendChild(h('div', { clase: 'card lst', id: 'por-cubrir' }, huecos.map(function (t) {
      var com = porId(cu.comunidades, t.comunidad);
      var antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a) : null;
      return h('div', { clase: 'f' },
        h('div', { clase: 't' }, h('b', { texto: com.nombre + ' · ' + FR_MIN[t.franja] }),
          h('span', { texto: U.mayus(U.diaNombre(t.fecha)) + ' ' + U.deClave(t.fecha).getDate() + ' · ' + horario(t.franja) + (antes ? ' · le tocaba a ' + antes.nombre : '') })),
        puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'mini', texto: 'Cubrir', onclick: function () {
          formCambio({ tipo: 'cubre', comunidad_id: com.id.slice(1), franja: t.franja, desde: t.fecha, hasta: t.fecha });
        } }) : null);
    })));

    var delDia = cu.turnos.filter(function (t) { return t.fecha === diaSel; });
    c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: (diaSel === hoy ? 'Hoy' : U.mayus(U.diaNombre(diaSel))) + ' en cada comunidad' }),
      h('div', { clase: 'ley', 'aria-hidden': 'true' }, h('i', { texto: 'M' }), h('i', { texto: 'T' }), h('i', { texto: 'N' }))));
    var lst = h('div', { clase: 'card lst' });
    cu.comunidades.forEach(function (com) {
      var ts = delDia.filter(function (t) { return t.comunidad === com.id; });
      var circulos = FRANJAS.map(function (fr) {
        var t = ts.filter(function (x) { return x.franja === fr[0]; })[0];
        if (!t) return h('i', { clase: 'n', title: fr[1] + ': sin turno', texto: '–' });
        if (!t.trabajador) return h('i', { clase: 'x', title: fr[1] + ': sin cubrir', texto: '!' });
        var p = porId(cu.trabajadores, t.trabajador);
        return h('i', { title: fr[1] + ': ' + p.nombre, texto: U.iniciales(p.nombre) });
      });
      lst.appendChild(h('button', { type: 'button', clase: 'f', onclick: function () { detalleDia(com, ts, cu); } },
        h('div', { clase: 't' }, h('b', { texto: com.nombre })), h('div', { clase: 'fr' }, circulos)));
    });
    if (!cu.comunidades.length) lst.appendChild(h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Sin comunidades.' })));
    c.appendChild(lst);
  }

  // Quién está cada turno de un día en una comunidad.
  function detalleDia(com, ts, cu) {
    var caja = h('div', { clase: 'lst', style: 'padding:0' });
    FRANJAS.forEach(function (fr) {
      var t = ts.filter(function (x) { return x.franja === fr[0]; })[0];
      var quien = t && t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : null;
      var antes = t && t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a).nombre : null;
      caja.appendChild(h('div', { clase: 'f' },
        h('div', { clase: 't' }, h('b', { texto: fr[1] + ' · ' + horario(fr[0]) }),
          h('span', { texto: !t ? 'Sin turno' : quien ? quien + (antes ? ' (cubre a ' + antes + ')' : '') : 'Sin cubrir' + (antes ? ': le tocaba a ' + antes : '') })),
        t && !quien ? h('span', { clase: 'pill mal', texto: 'Sin cubrir' }) : null,
        t && !quien && puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'mini', texto: 'Cubrir', onclick: function () {
          formCambio({ tipo: 'cubre', comunidad_id: com.id.slice(1), franja: fr[0], desde: diaSel, hasta: diaSel });
        } }) : null));
    });
    U.abrirHoja(com.nombre, h('div', {}, h('p', { clase: 'nota', style: 'padding:4px 0 6px', texto: U.mayus(U.fechaLarga(diaSel)) }), caja,
      h('button', { type: 'button', clase: 'btn sec', style: 'margin-top:14px', texto: 'Cerrar', onclick: U.cerrarHoja })));
  }

  // =====================================================================
  // Horario fijo
  // =====================================================================
  function fijoVigente(f, k) { return f.desde <= k && (!f.hasta || f.hasta >= k); }
  function pintarHorario() {
    vista.appendChild(pestanaSec('Horario fijo', 'Los turnos de cada semana'));
    var c = cuerpo();
    if (sinDatos(c)) return;
    var editar = puede('editar_cuadrante'), hoy = U.hoy();
    var coms = activas();
    if (!comSel || !porId(coms, comSel)) comSel = coms.length ? coms[0].id : null;
    var chips = h('div', { clase: 'chips', role: 'tablist' });
    coms.forEach(function (com) {
      chips.appendChild(h('button', { type: 'button', clase: String(com.id) === String(comSel) ? 'on' : '', role: 'tab', texto: com.nombre,
        onclick: function () { comSel = com.id; pintar(); } }));
    });
    c.appendChild(chips);
    if (!comSel) { c.appendChild(h('div', { clase: 'card vacio', texto: 'No hay clientes activos.' })); return; }

    var fs = datos.fijos.filter(function (f) { return String(f.comunidad_id) === String(comSel) && fijoVigente(f, hoy); });
    var tabla = h('table', {}, h('thead', {}, h('tr', {}, h('th'), DIAS_L.map(function (d) { return h('th', { texto: d }); }))));
    var tb = h('tbody');
    FRANJAS.forEach(function (fr) {
      var tr = h('tr', {}, h('th', {}, h('b', { texto: fr[1] }), h('small', { texto: horasCortas(fr[0]) })));
      for (var d = 1; d <= 7; d++) (function (d) {
        var f = fs.filter(function (x) { return x.franja === fr[0] && x.dias.indexOf(d) >= 0; })[0];
        var b;
        if (!f) b = h('button', { type: 'button', clase: 'n', 'aria-label': U.DIAS[d - 1] + ', ' + fr[1] + ': cerrado', texto: '–' });
        else if (!f.trabajador_id) b = h('button', { type: 'button', clase: 'x', 'aria-label': U.DIAS[d - 1] + ', ' + fr[1] + ': sin cubrir', texto: '!' });
        else b = h('button', { type: 'button', 'aria-label': U.DIAS[d - 1] + ', ' + fr[1] + ': ' + nombreTra(f.trabajador_id), texto: U.iniciales(nombreTra(f.trabajador_id)) });
        if (editar) b.addEventListener('click', function () { formFijo(f || null, f ? null : { comunidad_id: comSel, franja: fr[0], dias: [d] }); });
        else if (f) b.addEventListener('click', function () { U.avisar(fr[1] + ' del ' + U.DIAS[d - 1] + ': ' + (f.trabajador_id ? nombreTra(f.trabajador_id) : 'sin cubrir')); });
        tr.appendChild(h('td', {}, b));
      })(d);
      tb.appendChild(tr);
    });
    tabla.appendChild(tb);
    c.appendChild(h('div', { clase: 'card rejilla' }, tabla));
    c.appendChild(h('div', { clase: 'leyenda' },
      h('span', {}, h('i', { style: 'background:var(--marca-s)' }), 'Con persona'),
      h('span', {}, h('i', { style: 'background:var(--mal-s)' }), 'Sin cubrir'),
      h('span', {}, h('i', { style: 'background:#E5E7EB' }), 'Cerrado')));
    // Quién es cada inicial
    var gente = {};
    fs.forEach(function (f) { if (f.trabajador_id) gente[f.trabajador_id] = nombreTra(f.trabajador_id); });
    var nombres = Object.keys(gente).map(function (id) { return U.iniciales(gente[id]) + ' = ' + gente[id]; });
    if (nombres.length) c.appendChild(h('p', { clase: 'nota', texto: nombres.join(' · ') }));
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn sec', onclick: function () { formFijo(null, { comunidad_id: comSel }); } }, ic('mas', 20), 'Añadir un turno fijo'));
    var futuros = datos.fijos.filter(function (f) { return String(f.comunidad_id) === String(comSel) && f.desde > hoy; });
    if (futuros.length) {
      c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Empiezan más adelante' })));
      c.appendChild(h('div', { clase: 'card lst' }, futuros.map(function (f) {
        return h('button', { type: 'button', clase: 'f', onclick: function () { if (editar) formFijo(f); } },
          h('div', { clase: 't' }, h('b', { texto: FRANJAS.filter(function (x) { return x[0] === f.franja; })[0][1] + ' · ' + (f.trabajador_id ? nombreTra(f.trabajador_id) : 'sin cubrir') }),
            h('span', { texto: textoDias(f.dias) + ', desde el ' + U.fechaCorta(f.desde) })));
      })));
    }
    c.appendChild(h('div', { clase: 'card', style: 'padding:14px 16px;font-size:15px;line-height:1.45;color:var(--tinta2)' },
      editar ? 'Toque una casilla para cambiar la persona. ' : '', 'Los cambios de un solo día (vacaciones, sustituciones) van en ', h('b', { texto: 'Cambios' }), '.'));
  }
  function textoDias(dias) {
    var s = (dias || []).slice().sort().join(',');
    if (s === '1,2,3,4,5') return 'de lunes a viernes';
    if (s === '6,7') return 'sábados y domingos';
    if (s === '1,2,3,4,5,6,7') return 'todos los días';
    return (dias || []).map(function (d) { return U.DIAS[d - 1]; }).join(', ');
  }

  function formFijo(f, pre) {
    pre = pre || {};
    var dias = f ? f.dias.slice() : (pre.dias || [1, 2, 3, 4, 5]).slice();
    var caja = h('div', { clase: 'dias-elegir' });
    function pintarDias() {
      caja.innerHTML = '';
      DIAS_L.forEach(function (d, i) {
        var si = dias.indexOf(i + 1) >= 0;
        caja.appendChild(h('button', { type: 'button', clase: si ? 'si' : '', 'aria-label': U.DIAS[i], 'aria-pressed': String(si), texto: d, onclick: function () {
          var p = dias.indexOf(i + 1); if (p >= 0) dias.splice(p, 1); else dias.push(i + 1); pintarDias();
        } }));
      });
    }
    pintarDias();
    var atajos = h('div', { clase: 'atajos' },
      h('button', { type: 'button', texto: 'Lunes a viernes', onclick: function () { dias = [1, 2, 3, 4, 5]; pintarDias(); } }),
      h('button', { type: 'button', texto: 'Fin de semana', onclick: function () { dias = [6, 7]; pintarDias(); } }),
      h('button', { type: 'button', texto: 'Todos', onclick: function () { dias = [1, 2, 3, 4, 5, 6, 7]; pintarDias(); } }));
    var com = f ? f.comunidad_id : pre.comunidad_id;
    var coms = datos.comunidades.filter(function (c) { return c.activo || String(c.id) === String(com); }).map(function (c) { return [c.id, c.nombre]; });
    var tras = [['', 'Nadie: queda sin cubrir']].concat(datos.trabajadores.filter(function (t) { return t.activo || (f && String(t.id) === String(f.trabajador_id)); }).map(function (t) { return [t.id, t.nombre]; }));
    var quitar = f ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Quitar este turno fijo', onclick: async function () {
      if (!confirmar('¿Quitar este turno fijo del cuadrante? Deja de salir desde hoy.')) return;
      try { await B.llamar('quitar_turno_fijo_turnos', { p_id: f.id }); await hecho('Turno quitado.'); } catch (e) { alert(B.mensaje(e)); }
    } }) : null;
    var form = formulario([
      campo('Persona', selector('persona', tras, f ? f.trabajador_id : '')),
      campo('Cliente', selector('comunidad', coms, com)),
      campo('Turno', selector('franja', FRANJAS.map(function (x) { return [x[0], x[1] + ' (' + horario(x[0]) + ')']; }), f ? f.franja : (pre.franja || 'manana'))),
      h('div', { clase: 'campo' }, h('span', { texto: 'Días' }), caja, atajos),
      campo('Desde', entrada('desde', f ? f.desde : U.hoy(), 'date')),
      campo('Hasta (opcional)', entrada('hasta', f ? f.hasta : '', 'date'), 'Déjelo vacío si es para siempre.')
    ], f ? 'Guardar' : 'Añadir', async function (fm) {
      if (!dias.length) throw new Error('FALTAN_DATOS');
      await B.llamar('guardar_turno_fijo_turnos', { p: { id: f ? f.id : null, comunidad_id: valor(fm, 'comunidad'), franja: valor(fm, 'franja'),
        dias: dias.slice().sort(), trabajador_id: valor(fm, 'persona') || null, desde: valor(fm, 'desde') || null, hasta: valor(fm, 'hasta') || null } });
      await hecho('Horario guardado.');
    }, quitar);
    U.abrirHoja(f ? 'Cambiar turno fijo' : 'Añadir un turno fijo', h('div', {},
      f && f.dias.length > 1 ? h('p', { clase: 'nota', style: 'padding:6px 0 0', texto: 'Este turno es ' + textoDias(f.dias) + '. El cambio vale para todos esos días; para un solo día, use «Cambios».' }) : null, form));
  }

  // =====================================================================
  // Cambios
  // =====================================================================
  function infoCambio(c) {
    var fr = c.franja ? FR_MIN[c.franja] : null;
    var cuando = U.rangoDias(c.desde, c.hasta);
    if (c.tipo === 'ausencia') { var m = MOTIVO[c.motivo || 'ausencia'] || MOTIVO.ausencia; return { b: nombreTra(c.trabajador_id), s: cuando, pill: m[0], cl: m[1], ic: 'cal' }; }
    if (c.tipo === 'cubre') return { b: nombreTra(c.trabajador_id) + ' cubre en ' + nombreCom(c.comunidad_id), s: cuando + (fr ? ' · ' + fr : ''), pill: 'Sustitución', cl: 'm', ic: 'camb' };
    if (c.tipo === 'extra') return { b: nombreTra(c.trabajador_id), s: cuando + ' · ' + nombreCom(c.comunidad_id) + (fr ? ' · ' + fr : ''), pill: 'Turno extra', cl: 'ok', ic: 'mas' };
    return { b: nombreCom(c.comunidad_id), s: cuando + ' · ' + (fr ? 'por la ' + fr : 'todo el día'), pill: 'Día sin turno', cl: 'g', ic: 'sol' };
  }
  function pintarCambios() {
    vista.appendChild(pestanaSec('Cambios', 'Ausencias, sustituciones y extras'));
    var c = cuerpo();
    if (sinDatos(c)) return;
    var editar = puede('editar_cuadrante'), hoy = U.hoy();
    c.appendChild(h('div', { clase: 'seg', role: 'tablist' },
      h('button', { type: 'button', role: 'tab', clase: verPasados ? '' : 'on', texto: 'Próximos', onclick: function () { verPasados = false; pintar(); } }),
      h('button', { type: 'button', role: 'tab', clase: verPasados ? 'on' : '', texto: 'Pasados', onclick: function () { verPasados = true; pintar(); } })));
    var lista = verPasados
      ? datos.cambios.filter(function (x) { return x.hasta < hoy; }).sort(function (a, b) { return a.desde > b.desde ? -1 : 1; })
      : datos.cambios.filter(function (x) { return x.hasta >= hoy; }).sort(function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0; });
    if (!lista.length) c.appendChild(h('div', { clase: 'card vacio', texto: verPasados ? 'No hay cambios en el último mes.' : 'No hay cambios apuntados. Todo sigue el horario fijo.' }));
    lista.forEach(function (x) {
      var i = infoCambio(x);
      c.appendChild(h('button', { type: 'button', clase: 'card cam', onclick: function () { detalleCambio(x, i, editar && x.hasta >= hoy); } },
        h('span', { clase: 'ic pill ' + i.cl }, ic(i.ic, 21)),
        h('div', { clase: 't' }, h('b', { texto: i.b }), h('span', { texto: i.s }), h('span', { clase: 'pill ' + i.cl, texto: i.pill }))));
    });
    if (editar) {
      c.appendChild(h('div', { style: 'height:70px' }));
      var fab = $('fab'); fab.innerHTML = ''; fab.appendChild(ic('mas', 20)); fab.appendChild(document.createTextNode('Nuevo cambio'));
      fab.onclick = function () { formCambio(); };
      fab.hidden = false;
    }
  }
  function detalleCambio(x, i, anulable) {
    U.abrirHoja(i.b, h('div', {},
      h('p', { style: 'margin:8px 0 4px;font-size:17px;color:var(--tinta2)', texto: i.s }),
      h('span', { clase: 'pill ' + i.cl, texto: i.pill }),
      anulable ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Anular este cambio', onclick: async function () {
        if (!confirmar('¿Anular este cambio? Vuelve a contar el horario fijo.')) return;
        try { await B.llamar('anular_cambio_turnos', { p_id: x.id }); await hecho('Cambio anulado.'); } catch (e) { alert(B.mensaje(e)); }
      } }) : null,
      h('button', { type: 'button', clase: 'btn sec', texto: 'Cerrar', onclick: U.cerrarHoja })));
  }

  function formCambio(pre) {
    pre = pre || {};
    var tipo = pre.tipo || 'ausencia';
    var coms = activas().map(function (c) { return [c.id, c.nombre]; });
    var tras = datos.trabajadores.filter(function (t) { return t.activo; }).map(function (t) { return [t.id, t.nombre]; });
    var tipos = [['ausencia', 'Alguien falta', 'Vacaciones, permiso u otra ausencia'], ['cubre', 'Alguien cubre un turno', 'Hace el turno de otro o uno sin cubrir'],
      ['extra', 'Turno extra', 'Un turno que no está en el horario fijo'], ['sin_turno', 'Día sin turno', 'Ese cliente no tiene servicio']];
    var cajaTipos = h('div', { clase: 'opciones' }), zona = h('div');
    function pintarTipos() {
      cajaTipos.innerHTML = '';
      tipos.forEach(function (t) {
        cajaTipos.appendChild(h('button', { type: 'button', clase: 'opcion' + (t[0] === tipo ? ' on' : ''), 'aria-pressed': String(t[0] === tipo),
          onclick: function () { tipo = t[0]; pintarTipos(); pintarZona(); } }, h('div', {}, h('b', { texto: t[1] }), h('span', { texto: t[2] })), h('i', { clase: 'r' })));
      });
    }
    function pintarZona() {
      zona.innerHTML = '';
      if (tipo === 'ausencia') {
        zona.appendChild(campo('Quién falta', selector('persona', tras)));
        zona.appendChild(campo('Motivo', selector('motivo', [['vacaciones', 'Vacaciones'], ['permiso', 'Permiso'], ['ausencia', 'Otra ausencia']]),
          'No apunte motivos de salud: una baja médica es «Otra ausencia».'));
      } else {
        if (tipo !== 'sin_turno') zona.appendChild(campo(tipo === 'cubre' ? 'Quién cubre' : 'Quién', selector('persona', tras)));
        zona.appendChild(campo('Cliente', selector('comunidad', coms, pre.comunidad_id)));
        zona.appendChild(campo('Turno', selector('franja', (tipo === 'sin_turno' ? [['', 'Todo el día']] : []).concat(FRANJAS.map(function (x) { return [x[0], x[1] + ' (' + horario(x[0]) + ')']; })), pre.franja)));
      }
      zona.appendChild(campo('Desde', entrada('desde', pre.desde || U.hoy(), 'date')));
      zona.appendChild(campo('Hasta', entrada('hasta', pre.hasta && pre.hasta !== pre.desde ? pre.hasta : '', 'date'), 'Vacío: solo ese día.'));
    }
    pintarTipos(); pintarZona();
    U.abrirHoja(pre.tipo === 'cubre' ? 'Cubrir un turno' : 'Nuevo cambio', formulario([h('div', { clase: 'campo' }, h('span', { texto: '¿Qué pasa?' }), cajaTipos), zona], 'Apuntar', async function (fm) {
      await B.llamar('guardar_cambio_turnos', { p: { tipo: tipo, trabajador_id: valor(fm, 'persona') || null, comunidad_id: valor(fm, 'comunidad') || null,
        franja: valor(fm, 'franja') || null, motivo: valor(fm, 'motivo') || null, desde: valor(fm, 'desde') || null, hasta: valor(fm, 'hasta') || null } });
      await hecho('Cambio apuntado.');
    }));
  }

  // =====================================================================
  // Clientes (comunidades) con dirección y ubicación
  // =====================================================================
  function resumenCliente(com) {
    var hoy = U.hoy();
    var fs = datos.fijos.filter(function (f) { return String(f.comunidad_id) === String(com.id) && fijoVigente(f, hoy); });
    var franjas = {}, gente = {};
    fs.forEach(function (f) { franjas[f.franja] = 1; if (f.trabajador_id) gente[f.trabajador_id] = 1; });
    var nf = Object.keys(franjas).length, ng = Object.keys(gente).length;
    if (!fs.length) return 'Sin horario fijo';
    return (nf === 1 ? 'Solo ' + { manana: 'mañanas', tarde: 'tardes', noche: 'noches' }[Object.keys(franjas)[0]] : nf + ' turnos al día') +
      ' · ' + ng + (ng === 1 ? ' persona' : ' personas');
  }
  function pintarClientes() {
    vista.appendChild(pestanaSec('Clientes', 'Donde trabaja su gente'));
    var c = cuerpo(), editar = puede('editar_cuadrante');
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn', onclick: function () { formCliente(null); } }, ic('mas', 20), 'Añadir un cliente'));
    var act = datos.comunidades.filter(function (x) { return x.activo; }), arch = datos.comunidades.filter(function (x) { return !x.activo; });
    function fila(com) {
      var url = U.mapa(com);
      return h('div', { clase: 'f cl' + (com.activo ? '' : ' apagada') },
        h('button', { type: 'button', clase: 't', style: 'text-align:left', onclick: function () { if (editar) formCliente(com); else if (url) window.open(url, '_blank', 'noopener'); } },
          h('b', { texto: com.nombre }),
          h('span', {}, ic('pin', 15), com.direccion || 'Sin dirección'),
          com.activo ? h('i', { texto: resumenCliente(com) }) : h('i', { texto: 'Archivado' })),
        url ? h('a', { clase: 'mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Ver ' + com.nombre + ' en el mapa' }, ic('nav', 20), h('small', { texto: 'Mapa' })) : null);
    }
    c.appendChild(h('div', { clase: 'card lst' }, act.length ? act.map(fila) : h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Aún no hay clientes.' }))));
    if (arch.length) { c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Archivados' }))); c.appendChild(h('div', { clase: 'card lst' }, arch.map(fila))); }
    if (!datos.comunidades.length) sinDatos(c);
  }

  function formCliente(x) {
    var lat = x ? x.lat : null, lng = x ? x.lng : null;
    var dir = entrada('direccion', x ? x.direccion : '', 'text', { maxlength: 160, placeholder: 'Calle, número, código postal y ciudad' });
    var estadoUb = h('div');
    function pintarUb() {
      estadoUb.innerHTML = '';
      if (lat != null && lng != null) estadoUb.appendChild(h('p', { clase: 'ub-ok' }, ic('check', 16), 'Ubicación exacta guardada',
        h('button', { type: 'button', texto: 'Quitar', onclick: function () { lat = null; lng = null; pintarUb(); } })));
    }
    pintarUb();
    var ub = h('div', { clase: 'ub' },
      h('button', { type: 'button', onclick: function () {
        var url = U.mapa({ lat: lat, lng: lng, direccion: dir.value.trim() });
        if (url) window.open(url, '_blank', 'noopener'); else U.avisar('Escriba primero la dirección.');
      } }, ic('nav', 18), 'Ver en el mapa'),
      h('button', { type: 'button', onclick: function () {
        if (!navigator.geolocation) { U.avisar('Este móvil no da la ubicación.'); return; }
        U.avisar('Buscando su ubicación…');
        navigator.geolocation.getCurrentPosition(function (p) {
          lat = Math.round(p.coords.latitude * 1e6) / 1e6; lng = Math.round(p.coords.longitude * 1e6) / 1e6;
          pintarUb(); U.avisar('Ubicación tomada. Pulse «Guardar».');
        }, function () { U.avisar('No he podido saber su ubicación. Dé permiso de ubicación al navegador.'); }, { enableHighAccuracy: true, timeout: 15000 });
      } }, ic('pin', 18), 'Usar mi ubicación'));
    var archivar = x ? h('button', { type: 'button', clase: 'btn ' + (x.activo ? 'peligro' : 'sec'), texto: x.activo ? 'Archivar' : 'Recuperar', onclick: async function () {
      if (x.activo && !confirmar('Al archivarlo deja de salir en el cuadrante y en las respuestas. No se borra nada. ¿Archivar?')) return;
      try { await B.llamar('guardar_comunidad_turnos', { p: { id: x.id, nombre: x.nombre, direccion: x.direccion, alias: x.alias, activo: !x.activo } }); await hecho(x.activo ? 'Archivado.' : 'Recuperado.'); }
      catch (e) { alert(B.mensaje(e)); }
    } }) : null;
    U.abrirHoja(x ? x.nombre : 'Añadir un cliente', formulario([
      campo('Nombre', entrada('nombre', x ? x.nombre : '', 'text', { maxlength: 80, placeholder: 'Comunidad Los Remedios' })),
      campo('Dirección', dir), ub, estadoUb,
      h('p', { clase: 'nota', style: 'padding:8px 0 0', texto: 'Los conserjes verán esta dirección en su turno, con el botón «Cómo llegar». Si está en el sitio, «Usar mi ubicación» guarda el punto exacto.' }),
      campo('Otros nombres (opcional)', entrada('alias', x ? (x.alias || []).join(', ') : '', 'text', { maxlength: 300 }), 'Cómo lo llaman, separado por comas. Ej.: Asunción 40, la torre.')
    ], x ? 'Guardar' : 'Añadir', async function (fm) {
      await B.llamar('guardar_comunidad_turnos', { p: { id: x ? x.id : null, nombre: valor(fm, 'nombre'), direccion: valor(fm, 'direccion') || null,
        alias: valor(fm, 'alias'), lat: lat, lng: lng } });
      await hecho('Guardado.');
    }, archivar));
  }

  // =====================================================================
  // Personas (quién hace los turnos)
  // =====================================================================
  function pintarPersonas() {
    vista.appendChild(h('div', { clase: 'tit' }, volver(), h('h1', { texto: 'Personas' })));
    var c = cuerpo(), editar = puede('editar_cuadrante');
    c.appendChild(h('p', { clase: 'nota', texto: 'Quién hace los turnos. Solo el nombre: la app no necesita más datos.' }));
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn', onclick: function () { formPersona(null); } }, ic('mas', 20), 'Añadir una persona'));
    var act = datos.trabajadores.filter(function (x) { return x.activo; }), arch = datos.trabajadores.filter(function (x) { return !x.activo; });
    function fila(t) {
      return h('button', { type: 'button', clase: 'f p' + (t.activo ? '' : ' apagada'), onclick: function () { if (editar) formPersona(t); } },
        h('span', { clase: 'ava', texto: U.iniciales(t.nombre) }),
        h('div', { clase: 't' }, h('b', { texto: t.nombre }), (t.alias || []).length ? h('span', { texto: 'También: ' + t.alias.join(', ') }) : null));
    }
    c.appendChild(h('div', { clase: 'card lst' }, act.length ? act.map(fila) : h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Aún no hay nadie.' }))));
    if (arch.length) { c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Archivadas' }))); c.appendChild(h('div', { clase: 'card lst' }, arch.map(fila))); }
  }
  function formPersona(x) {
    var archivar = x ? h('button', { type: 'button', clase: 'btn ' + (x.activo ? 'peligro' : 'sec'), texto: x.activo ? 'Archivar' : 'Recuperar', onclick: async function () {
      if (x.activo && !confirmar('Al archivarla deja de salir en el cuadrante. No se borra nada. ¿Archivar?')) return;
      try { await B.llamar('guardar_trabajador_turnos', { p: { id: x.id, nombre: x.nombre, alias: x.alias, activo: !x.activo } }); await hecho(x.activo ? 'Archivada.' : 'Recuperada.'); }
      catch (e) { alert(B.mensaje(e)); }
    } }) : null;
    U.abrirHoja(x ? x.nombre : 'Añadir una persona', formulario([
      campo('Nombre y apellido', entrada('nombre', x ? x.nombre : '', 'text', { maxlength: 80 })),
      campo('Apodos (opcional)', entrada('alias', x ? (x.alias || []).join(', ') : '', 'text', { maxlength: 300 }), 'Separados por comas. Ej.: Manolo, Lolita.')
    ], x ? 'Guardar' : 'Añadir', async function (fm) {
      await B.llamar('guardar_trabajador_turnos', { p: { id: x ? x.id : null, nombre: valor(fm, 'nombre'), alias: valor(fm, 'alias') } });
      await hecho('Guardado.');
    }, archivar));
  }

  // =====================================================================
  // Equipo: quién entra en la app y qué puede hacer
  // =====================================================================
  function descripcionRol(perm, esDueno) {
    if (esDueno) return 'Todo, también el equipo';
    perm = perm || [];
    var tiene = function (p) { return perm.indexOf(p) >= 0; };
    if (tiene('gestionar_equipo') && tiene('editar_cuadrante')) return 'Todo, también el equipo';
    if (tiene('editar_cuadrante')) return 'Todo menos el equipo';
    if (tiene('gestionar_equipo')) return 'Gestiona el equipo';
    if (tiene('preguntar')) return 'Pregunta por todos';
    if (tiene('ver_cuadrante')) return 'Ve el cuadrante';
    if (tiene('mis_turnos')) return 'Solo ve sus turnos';
    return 'Sin permisos';
  }
  async function pintarEquipo() {
    var sub = veCuadrante() ? volver() : h('small');
    vista.appendChild(h('div', { clase: 'tit' }, sub, h('h1', { texto: 'Equipo' })));
    var c = cuerpo();
    c.appendChild(h('p', { clase: 'cargando', texto: 'Cargando…' }));
    var eq;
    try { eq = await B.llamar('equipo_turnos'); } catch (e) { c.innerHTML = ''; c.appendChild(h('p', { clase: 'error', texto: B.mensaje(e) })); return; }
    if (pestana !== 'equipo') return;
    c.innerHTML = '';
    var roles = eq.roles, activos = eq.miembros.filter(function (m) { return m.activo; }).length;
    sub.appendChild(document.createTextNode((veCuadrante() ? ' · ' : '') + activos + (activos === 1 ? ' persona con acceso' : ' personas con acceso')));
    function rolDe(id) { return porId(roles, id); }
    c.appendChild(h('button', { type: 'button', clase: 'btn', id: 'dar-acceso', onclick: function () { formDarAcceso(roles); } }, ic('mas', 20), 'Dar acceso a una persona'));
    c.appendChild(h('div', { clase: 'card lst', id: 'miembros' }, eq.miembros.map(function (m) {
      var r = rolDe(m.rol_id);
      var nombreRol = m.es_dueno ? 'Dueño' : r ? r.nombre : 'Sin rol';
      var cl = !m.activo ? 'mal' : m.es_dueno ? 'm' : r && r.permisos.length === 1 && r.permisos[0] === 'mis_turnos' ? 'ok' : 'g';
      var desc = !m.activo ? 'Sin acceso · ' + m.email : descripcionRol(r && r.permisos, m.es_dueno) + (m.trabajador_id && datos.trabajadores.length && nombreTra(m.trabajador_id) !== m.nombre ? ' · es ' + nombreTra(m.trabajador_id) : '');
      return h('button', { type: 'button', clase: 'f p' + (m.activo ? '' : ' apagada'), onclick: function () { if (!m.es_dueno && !m.yo) formMiembro(m, roles); else U.avisar(m.yo ? 'Es su cuenta.' : 'El dueño puede todo.'); } },
        h('span', { clase: 'ava', texto: U.iniciales(m.nombre) }),
        h('div', { clase: 't' }, h('b', { texto: m.nombre + (m.yo ? ' (usted)' : '') }), h('span', { texto: desc })),
        h('span', { clase: 'pill ' + cl, texto: m.activo ? nombreRol : 'Sin acceso' }));
    })));
    // Enlace de la app para el equipo
    var slug = yo.empresa && yo.empresa.slug;
    if (slug) {
      var url = location.origin + '/?e=' + slug;
      c.appendChild(h('div', { clase: 'card', style: 'padding:14px 16px' },
        h('b', { style: 'display:block;font-size:16px', texto: 'Enlace de la app' }),
        h('p', { clase: 'nota', style: 'padding:4px 0 10px;word-break:break-all', texto: url }),
        h('button', { type: 'button', clase: 'btn suave', onclick: function () { copiar(url); } }, ic('copiar', 18), 'Copiar el enlace')));
    }
    c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Roles' })));
    c.appendChild(h('div', { clase: 'card lst' }, roles.map(function (r) {
      return h('button', { type: 'button', clase: 'f' + (r.activo ? '' : ' apagada'), onclick: function () { formRol(r, eq.permisos); } },
        h('div', { clase: 't' }, h('b', { texto: r.nombre }), h('span', { texto: r.permisos.length ? r.permisos.map(function (p) { return PERMISOS[p] || p; }).join(' · ') : 'Sin permisos' })),
        ic('der', 18));
    })));
    c.appendChild(h('button', { type: 'button', clase: 'btn sec', onclick: function () { formRol(null, eq.permisos); } }, ic('mas', 20), 'Crear un rol'));
  }
  function copiar(t) {
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { U.avisar('Enlace copiado.'); }, function () { U.avisar(t); });
    else U.avisar(t);
  }

  // Lista de roles como opciones grandes (radio).
  function eligeRol(roles, actual, alCambiar) {
    var caja = h('div', { clase: 'opciones' });
    var sel = actual;
    function pintarR() {
      caja.innerHTML = '';
      roles.filter(function (r) { return r.activo; }).forEach(function (r) {
        caja.appendChild(h('button', { type: 'button', clase: 'opcion' + (String(r.id) === String(sel) ? ' on' : ''), 'aria-pressed': String(String(r.id) === String(sel)),
          onclick: function () { sel = r.id; pintarR(); alCambiar(r); } }, h('div', {}, h('b', { texto: r.nombre }), h('span', { texto: descripcionRol(r.permisos) })), h('i', { clase: 'r' })));
      });
    }
    pintarR();
    return { caja: caja, valor: function () { return sel; } };
  }
  function opcionesPersonas(libreDe) {
    return datos.trabajadores.filter(function (t) { return t.activo || String(t.id) === String(libreDe); }).map(function (t) { return [t.id, t.nombre]; });
  }
  function formDarAcceso(roles) {
    var porDefecto = roles.filter(function (r) { return r.activo && r.permisos.length === 1 && r.permisos[0] === 'mis_turnos'; })[0] || roles.filter(function (r) { return r.activo; })[0];
    var rolActual = porDefecto;
    var persona = selector('persona', [['', '— Elija la persona —']].concat(opcionesPersonas()));
    var cajaPersona = campo('¿Quién es en el cuadrante?', persona);
    var nombre = entrada('nombre', '', 'text', { maxlength: 60, placeholder: 'Nombre y apellido' });
    var cajaNombre = campo('Su nombre', nombre);
    function ajustar() {
      var necesita = rolActual && rolActual.permisos.indexOf('mis_turnos') >= 0;
      persona.options[0].textContent = necesita ? '— Elija la persona —' : '— Nadie (no hace turnos) —';
      cajaNombre.hidden = !!persona.value;
    }
    persona.addEventListener('change', ajustar);
    var r = eligeRol(roles, rolActual && rolActual.id, function (x) { rolActual = x; ajustar(); });
    var empresa = (yo.marca && yo.marca.nombre) || (yo.empresa && yo.empresa.nombre) || 'su empresa';
    var correo = entrada('correo', '', 'email', { inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', placeholder: 'nombre@correo.es' });
    ajustar();
    U.abrirHoja('Dar acceso', formulario([
      h('div', { clase: 'campo' }, h('span', { texto: '¿Qué puede hacer?' }), r.caja),
      cajaPersona, cajaNombre,
      campo('Su correo', correo, 'Le llegará un correo de ' + empresa + ' para poner su contraseña.')
    ], 'Dar acceso', async function (fm) {
      var email = B.limpiarCorreo(correo.value);
      await B.llamar('dar_acceso_turnos', { p: { email: email, rol_id: r.valor(), trabajador_id: persona.value || null, nombre: persona.value ? null : nombre.value.trim() || null } });
      var slug = yo.empresa && yo.empresa.slug;
      var envio = await B.cliente.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' + (slug ? '?e=' + slug : '') });
      U.cerrarHoja();
      if (envio.error) U.avisar('Acceso creado, pero el correo no salió (' + B.mensaje(envio.error) + '). Puede usar «He olvidado mi contraseña» al entrar.');
      else U.avisar('Acceso creado. Le hemos enviado el correo para poner su contraseña.');
      pintar();
    }));
  }
  function formMiembro(m, roles) {
    var rolActual = porId(roles, m.rol_id);
    var persona = selector('persona', [['', '— Nadie (no hace turnos) —']].concat(opcionesPersonas(m.trabajador_id)), m.trabajador_id || '');
    var r = eligeRol(roles, m.rol_id, function (x) { rolActual = x; });
    var activo = h('input', { type: 'checkbox', name: 'activo' }); activo.checked = m.activo;
    U.abrirHoja(m.nombre, formulario([
      h('p', { clase: 'nota', style: 'padding:4px 0 0', texto: m.email }),
      h('div', { clase: 'campo' }, h('span', { texto: '¿Qué puede hacer?' }), r.caja),
      campo('¿Quién es en el cuadrante?', persona),
      h('label', { clase: 'opcion', style: 'margin-top:16px' }, h('div', {}, h('b', { texto: 'Puede entrar' }), h('span', { texto: 'Si lo quita, no podrá entrar. No se borra nada.' })), activo)
    ], 'Guardar', async function () {
      await B.llamar('guardar_miembro_turnos', { p: { id: m.id, rol_id: r.valor(), trabajador_id: persona.value || null, activo: activo.checked } });
      U.cerrarHoja(); U.avisar('Guardado.'); pintar();
    }));
    void rolActual;
  }
  function formRol(r, permisos) {
    var marcas = (permisos || Object.keys(PERMISOS)).map(function (p) {
      var c = h('input', { type: 'checkbox', name: 'permiso', value: p }); c.checked = !!r && r.permisos.indexOf(p) >= 0;
      return h('label', { clase: 'opcion' }, h('div', {}, h('b', { texto: PERMISOS[p] || p })), c);
    });
    var activo = h('input', { type: 'checkbox', name: 'rol_activo' }); activo.checked = !r || r.activo;
    U.abrirHoja(r ? 'Rol: ' + r.nombre : 'Crear un rol', formulario([
      campo('Nombre del rol', entrada('nombre', r ? r.nombre : '', 'text', { maxlength: 40 })),
      h('div', { clase: 'campo' }, h('span', { texto: 'Qué puede hacer' }), h('div', { clase: 'opciones' }, marcas)),
      r ? h('label', { clase: 'opcion', style: 'margin-top:16px' }, h('div', {}, h('b', { texto: 'Rol en uso' }), h('span', { texto: 'Si lo apaga, quien lo tenga no podrá hacer nada.' })), activo) : null
    ], r ? 'Guardar' : 'Crear', async function (fm) {
      var ps = Array.prototype.filter.call(fm.querySelectorAll('input[name="permiso"]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
      await B.llamar('guardar_rol_turnos', { p: { id: r ? r.id : null, nombre: valor(fm, 'nombre'), permisos: ps, activo: activo.checked } });
      U.cerrarHoja(); U.avisar('Rol guardado.'); pintar();
    }));
  }

  // =====================================================================
  // Aspecto de la app (solo el dueño)
  // =====================================================================
  function pintarAspecto() {
    vista.appendChild(h('div', { clase: 'tit' }, volver(), h('h1', { texto: 'Aspecto' })));
    var c = cuerpo();
    var m = Object.assign({}, yo.marca || {});
    var empresa = yo.empresa.nombre;
    var color = M.valido(m.color) ? m.color.toUpperCase() : M.AZUL;
    var avatar = h('div', { clase: 'logo', 'aria-hidden': 'true' }), titulo = h('b');
    var aviso = h('p', { clase: 'nota', hidden: true, texto: 'Es un color claro: los botones usarán el azul de Turnos para que se lean bien.' });
    var nombre = entrada('nombre', m.nombre && m.nombre !== empresa ? m.nombre : '', 'text', { maxlength: 40, placeholder: empresa });
    var logo = entrada('logo', m.logo || '', 'url', { inputmode: 'url', placeholder: 'https://…', autocapitalize: 'none', spellcheck: 'false' });
    var libre = h('input', { type: 'color', name: 'color_libre', 'aria-label': 'Otro color', title: 'Otro color' }); libre.value = color;
    var colores = h('div', { clase: 'colores' });
    function vistaPrevia() {
      M.aplicar({ nombre: nombre.value.trim() || empresa, color: color, logo: logo.value.trim() || null }, { avatar: avatar, titulo: titulo });
      ctx.ponerMarca(yo.marca);   // la cabecera sigue con lo guardado hasta guardar
      aviso.hidden = M.contrasteBlanco(color) >= 4.5;
      Array.prototype.forEach.call(colores.children, function (b) { if (b.dataset.c) { b.classList.toggle('si', b.dataset.c === color); b.setAttribute('aria-pressed', String(b.dataset.c === color)); } });
    }
    COLORES.forEach(function (x) {
      colores.appendChild(h('button', { type: 'button', 'data-c': x[0], 'aria-label': x[1], title: x[1], style: 'background:' + x[0], onclick: function () { color = x[0]; libre.value = x[0]; vistaPrevia(); } }));
    });
    colores.appendChild(libre);
    libre.addEventListener('input', function () { color = libre.value.toUpperCase(); vistaPrevia(); });
    nombre.addEventListener('input', vistaPrevia); logo.addEventListener('change', vistaPrevia);
    var err = h('p', { clase: 'error', hidden: true });
    var boton = h('button', { type: 'submit', clase: 'btn', texto: 'Guardar' });
    var f = h('form', { novalidate: true }, err,
      campo('Nombre en la app', nombre, 'Sale arriba en la app. Si lo deja vacío: ' + empresa + '.'),
      h('div', { clase: 'campo' }, h('span', { texto: 'Color' }), colores), aviso,
      campo('Logo (opcional)', logo, 'Dirección de la imagen, que empiece por https://. Sin logo, sale la inicial.'), h('div', { style: 'height:16px' }), boton);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true;
      try {
        yo.marca = await B.llamar('guardar_marca_turnos', { p: { nombre: nombre.value.trim(), color: color, logo: logo.value.trim() } });
        ctx.ponerMarca(yo.marca); U.avisar('Aspecto guardado. Su equipo lo verá al abrir la app.');
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      boton.disabled = false;
    });
    c.appendChild(h('div', { clase: 'card vista-previa' }, avatar, h('div', { clase: 'q' }, titulo, h('span', { texto: 'Así la verá su equipo' }))));
    c.appendChild(h('div', { clase: 'card', style: 'padding:4px 16px 18px' }, f));
    vistaPrevia();
  }

  // ---------- menú del círculo de arriba ----------
  function menu() {
    var op = [];
    if (puede('gestionar_equipo')) op.push(['equipo', 'Equipo', 'Quién entra y qué puede hacer', 'users']);
    if (veCuadrante()) op.push(['personas', 'Personas', 'Quién hace los turnos', 'user']);
    if (yo.es_dueno) op.push(['aspecto', 'Aspecto', 'Nombre, color y logo de la app', 'pincel']);
    if (ctx.verComo) op.push(['vercomo', 'Ver como…', 'Mirar la app como Dueño, Administración, Encargado o Conserje', 'ojo']);
    var lista = h('div', { clase: 'lst menu', style: 'padding:0' }, op.map(function (o) {
      return h('button', { type: 'button', clase: 'f', 'data-m': o[0], onclick: function () {
          if (o[0] === 'vercomo') return elegirVista();
          U.cerrarHoja(); ir(o[0]); } },
        h('span', { clase: 'ava' }, ic(o[3], 20)), h('div', { clase: 't' }, h('b', { texto: o[1] }), h('span', { texto: o[2] })), ic('der', 18));
    }));
    lista.appendChild(h('button', { type: 'button', clase: 'f', 'data-m': 'salir', onclick: function () { if (confirmar('¿Salir de su cuenta en este móvil?')) ctx.salir(); } },
      h('span', { clase: 'ava', style: 'background:var(--mal-s);color:var(--mal)' }, ic('salir', 20)), h('div', { clase: 't' }, h('b', { texto: 'Salir' }), h('span', { texto: yo.email || '' }))));
    U.abrirHoja(yo.nombre, h('div', {}, h('p', { clase: 'nota', style: 'padding:2px 0 8px', texto: (yo.rol || '') + ' · ' + ((yo.marca && yo.marca.nombre) || '') }), lista));
  }

  // «Ver como» (solo el dueño): elegir la vista; para Conserje, también la persona.
  function elegirVista() {
    var vistas = [
      ['dueno', 'Dueño', 'Su vista: todo, también el equipo y el aspecto'],
      ['administracion', 'Administración', 'Hace los cuadrantes: todo menos el equipo'],
      ['encargado', 'Encargado', 'Solo la pantalla de preguntar'],
      ['conserje', 'Conserje', 'Solo sus turnos (elija la persona)']];
    var actual = ctx.viendoComo() ? ctx.viendoComo().rol : 'dueno';
    var caja = h('div', { clase: 'opciones' }, vistas.map(function (v) {
      return h('button', { type: 'button', clase: 'opcion' + (v[0] === actual ? ' on' : ''), 'data-vista': v[0],
        onclick: function () { if (v[0] === 'conserje') elegirPersona(); else ctx.verComo({ rol: v[0] }); } },
        h('div', {}, h('b', { texto: v[1] }), h('span', { texto: v[2] })), h('i', { clase: 'r' }));
    }));
    U.abrirHoja('Ver como', h('div', {}, h('p', { clase: 'nota', style: 'padding:2px 0 10px', texto: 'Para ver la app como la ve cada uno. Lo que cambie se guarda de verdad.' }), caja));
  }
  function elegirPersona() {
    var gente = (datos && datos.trabajadores || []).filter(function (t) { return t.activo; });
    var cuerpoH = gente.length
      ? h('div', { clase: 'lst menu', style: 'padding:0' }, gente.map(function (t) {
          return h('button', { type: 'button', clase: 'f', 'data-persona': t.nombre, onclick: function () { ctx.verComo({ rol: 'conserje', persona: { id: t.id, nombre: t.nombre } }); } },
            h('span', { clase: 'ava' }, U.iniciales(t.nombre)), h('div', { clase: 't' }, h('b', { texto: t.nombre })), ic('der', 18));
        }))
      : h('p', { clase: 'nota', texto: 'Aún no hay personas en el cuadrante.' });
    U.abrirHoja('¿Qué conserje?', cuerpoH);
  }

  raiz.TurnosGestion = { iniciar: iniciar, menu: menu };
})(this);

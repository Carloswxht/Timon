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
  // Clases de novedad (v0.12): nombre, color y ayuda. «Baja» nunca lleva la enfermedad ni el diagnóstico.
  var NOV = { vacaciones: ['Vacaciones', 'av', 'Sus días de vacaciones'], baja: ['Baja', 'mal', 'Enfermedad o accidente (sin poner el motivo)'],
    permiso: ['Permiso', 'm', 'Boda, nacimiento, mudanza, un familiar…'], asuntos_propios: ['Asuntos propios', 'm', 'Días de libre disposición'],
    formacion: ['Formación', 'ok', 'Un curso o una formación'], otra: ['Otra ausencia', 'g', 'Cualquier otro motivo'] };
  var NOV_ORDEN = ['vacaciones', 'baja', 'permiso', 'asuntos_propios', 'formacion', 'otra'];
  function novDe(c) { var n = c.novedad || c.motivo; return NOV[n] ? n : 'otra'; }
  var PERMISOS = { preguntar: 'Preguntar por voz', ver_cuadrante: 'Ver el cuadrante', editar_cuadrante: 'Cambiar el cuadrante',
    gestionar_equipo: 'Gestionar el equipo', mis_turnos: 'Ver solo sus turnos' };
  var COLORES = [['#1F4E99', 'Azul'], ['#0E3A5F', 'Azul marino'], ['#1E7B4F', 'Verde'], ['#0F6B6B', 'Verde azulado'], ['#8A1C2B', 'Granate'],
    ['#7A4A1E', 'Marrón'], ['#4B3B8F', 'Morado'], ['#3D4A5C', 'Pizarra'], ['#15171A', 'Negro']];

  var ctx = null, yo = null, datos = null, pestana = 'semana', lunes = null, diaSel = null, comSel = null, verPasados = false;
  var mesSel = null, pedir = null;   // Cuadrante: el mes que se ve (AAAA-MM-01) y el rango que se pide a la base

  function puede(p) { return ctx.puede(p); }
  function veCuadrante() { return puede('ver_cuadrante') || puede('editar_cuadrante'); }
  function porId(lista, id) { for (var i = 0; i < (lista || []).length; i++) if (String(lista[i].id) === String(id)) return lista[i]; return null; }
  function nombreCom(id) { var c = porId(datos.comunidades, id); return c ? c.nombre : '—'; }
  function nombreTra(id) { var t = porId(datos.trabajadores, id); return t ? t.nombre : '—'; }
  function F() { return CU.franjas(datos && datos.franjas); }
  function horario(f) { var x = F()[f]; return x.desde + ' – ' + x.hasta; }
  function horasT(t) { return t.desde ? t.desde + ' – ' + t.hasta : horario(t.franja); }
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
    pestana = veCuadrante() ? (TRES_PESTANAS ? 'cuadrante' : 'semana') : (puede('gestionar_equipo') ? 'equipo' : 'preguntar');
    if (INICIO_ABAJO && ABRE_EN_INICIO && veCuadrante()) pestana = 'menu';
    pintarTabs();
    if (pestana === 'equipo') { datos = { comunidades: [], trabajadores: [], fijos: [], cambios: [] }; ir('equipo'); return; }
    recargar();
  }

  function pintarTabs() {
    var t = [];
    if (PESTANA_PREGUNTAR && puede('preguntar')) t.push(['preguntar', 'Preguntar', 'mic']);
    if (veCuadrante() && TRES_PESTANAS) t.push(['cuadrante', 'Turnos', 'cal'], NOVEDADES ? ['novedades', 'Novedades', 'alerta'] : null, ['personas', 'Personas', 'user'], ['clientes', 'Comunidades', 'edif']);
    else if (veCuadrante()) t.push(['semana', SEMANA_COMPLETA ? 'Semana' : 'Hoy', 'cal'], ['cuadrante', 'Cuadrante', 'grid'], ['cambios', 'Cambios', 'camb'], ['clientes', 'Clientes', 'edif']);
    t = t.filter(Boolean);
    if (INICIO_ABAJO && !PESTANAS_ABAJO && veCuadrante()) {
      t = [['menu', 'Inicio', 'casa']];
      // v0.15: dentro de Turnos, la misma barra con «Inicio» primero y las opciones de Turnos.
      // v0.15.1: y lo mismo en las demás tarjetas, cada una con lo suyo primero y lo que va con ella.
      var B_MES = ['cuadrante', 'Mes', 'cal'], B_NOV = NOVEDADES ? ['novedades', 'Novedades', 'alerta'] : null,
        B_PER = ['personas', 'Personas', 'user'], B_COM = ['clientes', 'Comunidades', 'edif'];
      // v0.15.2: en Turnos, «Comunidad» y «Mes» abren una lista para elegir (sin la barra gris de la derecha).
      var B_ECOM = ['elegir-com', 'Comunidad', 'edif', elegirComunidad], B_EMES = ['elegir-mes', 'Mes', 'cal', elegirMes];
      var SECCIONES = { turnos: mesAbajo(true) ? [B_ECOM, B_EMES, B_NOV] : [B_MES, B_NOV, B_COM], novedades: [B_NOV, B_PER, B_MES], personas: [B_PER, B_NOV, B_COM], clientes: [B_COM, B_MES, B_PER] };
      if (BARRA_SECCION && TRES_PESTANAS && pestana !== 'menu' && SECCIONES[seccion] && (seccion === 'turnos' || BARRA_TODAS))
        t = t.concat(SECCIONES[seccion]);
      t = t.filter(Boolean);
    }
    var nav = $('tabs'); nav.innerHTML = '';
    nav.classList.toggle('solo-inicio', t.length === 1);
    nav.classList.toggle('barra-marca', INICIO_ABAJO && !PESTANAS_ABAJO && t[0] && t[0][0] === 'menu');
    if (!(t[0] && t[0][0] === 'menu') && (t.length < 2 || !PESTANAS_ABAJO)) { nav.hidden = true; document.body.classList.remove('con-tabs'); return; }
    t.forEach(function (x) {
      var b = h('button', { type: 'button', 'data-p': x[0], clase: tabOn(x[0]) ? 'on' : '' }, h('i', {}, ic(x[2], 23)), x[1]);
      b.addEventListener('click', function () { if (x[3]) x[3](); else ir(x[0]); });
      nav.appendChild(b);
    });
    nav.hidden = false; document.body.classList.add('con-tabs');
  }

  function tabOn(id) {
    return id === pestana || (id === 'cuadrante' && pestana === 'horario') || (TRES_PESTANAS && pestana === 'cambios' && id === (NOVEDADES ? 'novedades' : 'personas'))
      || (id === 'elegir-mes' && (pestana === 'cuadrante' || pestana === 'horario'));
  }
  // v0.15.2: ¿el mes se elige desde la barra de abajo (Comunidad · Mes), sin la barra gris de la derecha?
  function mesAbajo(enBarra) {
    return MES_ELEGIR_ABAJO && BARRA_SECCION && TRES_PESTANAS && INICIO_ABAJO && !PESTANAS_ABAJO && seccion === 'turnos' && (enBarra || pestana === 'cuadrante');
  }
  // v0.16 (Carlos, 19 dic: «cuando abras mes y comunidades hazlo más profesional y que se despliegue arriba de la barra,
  // que no la tape»): un panel que sube desde la barra de abajo, que sigue a la vista; se cierra con la X, tocando
  // fuera o tocando otra vez el mismo botón. En false, la hoja de la v0.15.2.
  function cerrarDesplegable() {
    var v = document.getElementById('desplegable'); if (!v) return false;
    v.parentNode.removeChild(v);
    var nav = $('tabs'); nav.classList.remove('con-desplegable');
    Array.prototype.forEach.call(nav.querySelectorAll('.abierto'), function (b) { b.classList.remove('abierto'); });
    return true;
  }
  function desplegable(id, titulo, filas) {
    var abierto = document.getElementById('desplegable');
    var mismo = abierto && abierto.dataset.de === id;
    cerrarDesplegable(); if (mismo) return;
    var nav = $('tabs'), boton = nav.querySelector('[data-p="' + id + '"]');
    var velo = h('div', { id: 'desplegable', clase: 'dp', 'data-de': id, onclick: function (e) { if (e.target === velo) cerrarDesplegable(); } });
    var caja = h('div', { clase: 'dp-caja', role: 'dialog', 'aria-label': titulo },
      h('div', { clase: 'dp-t' }, h('b', { texto: titulo }),
        h('button', { type: 'button', clase: 'dp-x', 'aria-label': 'Cerrar', onclick: cerrarDesplegable }, ic('x', 22))),
      h('div', { clase: 'dp-lista', id: 'elegir-lista' }, filas));
    velo.appendChild(caja);
    velo.style.bottom = (nav && !nav.hidden ? window.innerHeight - nav.getBoundingClientRect().top : 0) + 'px';
    document.body.appendChild(velo);
    nav.classList.add('con-desplegable'); if (boton) boton.classList.add('abierto');
    var on = caja.querySelector('.dp-f.on'); if (on) setTimeout(function () { on.scrollIntoView({ block: 'nearest' }); }, 0);
  }
  function filaDp(on, icono, titulo, sub, subRojo, pill, alElegir, attr) {
    return h('button', Object.assign({ type: 'button', clase: 'dp-f f' + (on ? ' on' : ''), onclick: alElegir }, attr || {}),
      h('span', { clase: 'dp-ico' }, ic(icono, 21)),
      h('span', { clase: 'dp-txt' }, h('b', { texto: titulo }), sub ? h('small', { clase: subRojo ? 'rojo' : '', texto: sub }) : null),
      pill ? h('span', { clase: 'dp-pill ' + pill[1], texto: pill[0] }) : null,
      h('span', { clase: 'dp-check', 'aria-hidden': 'true' }, on ? ic('check', 20) : null));
  }
  function faltanTexto(n) { return n === 1 ? 'Falta 1 por cubrir' : 'Faltan ' + n + ' por cubrir'; }
  function elegirComunidad() {
    var coms = activas();
    if (!coms.length) { U.avisar('No hay comunidades activas.'); return; }
    if (!comSel || !porId(coms, comSel)) comSel = coms[0].id;
    var m = mesSel || U.hoy().slice(0, 8) + '01', cu = null;
    try { cu = CU.construir(datos, m, finMes(m)); } catch (e) { cu = null; }
    var filas = coms.map(function (com) {
      var on = String(com.id) === String(comSel), sub = '', rojo = false;
      if (cu) {
        var ts = cu.turnos.filter(function (t) { return t.comunidad === 'c' + com.id && t.id; });
        var sin = ts.filter(function (t) { return !t.trabajador; }).length;
        sub = !ts.length ? 'Sin turnos en ' + nombreMes(m).toLowerCase() : sin ? faltanTexto(sin) : 'Todo cubierto';
        rojo = !!sin;
      }
      return filaDp(on, 'edif', com.nombre, sub, rojo, null, function () { comSel = com.id; cerrarDesplegable(); ir('cuadrante'); }, { 'data-id': String(com.id) });
    });
    if (!DESPLEGABLE_ARRIBA) { U.abrirHoja('Elija la comunidad', h('div', { clase: 'lst menu elegir', id: 'elegir-lista', style: 'padding:0' }, filas)); return; }
    if (tarjetaLimpia() && pestana === 'cuadrante') {
      var elegida = porId(coms, comSel);
      if (elegida) filas = filas.concat(accionesComunidad(elegida, puede('editar_cuadrante')));
    }
    desplegable('elegir-com', 'Comunidad', filas);
  }
  function elegirMes() {
    var hoy = U.hoy(), mesHoy = hoy.slice(0, 8) + '01', ms = {};
    ms[mesHoy] = true; ms[otroMes(mesHoy, 1)] = true; if (mesSel) ms[mesSel] = true;
    (datos.meses || []).forEach(function (x) { if (x.mes) ms[x.mes.slice(0, 8) + '01'] = true; });
    (datos.dia || []).forEach(function (d) { if (d.fecha) ms[d.fecha.slice(0, 8) + '01'] = true; });
    var actual = mesSel || mesHoy;
    var filas = Object.keys(ms).sort().map(function (m) {
      var fin = finMes(m), on = m === actual;
      var hay = (datos.dia || []).some(function (d) { return d.fecha >= m && d.fecha <= fin; });
      var enviado = (datos.meses || []).some(function (x) { return x.mes === m; });
      var pill = enviado ? ['Enviado', 'ok'] : hay ? ['Borrador', 'av'] : [m < mesHoy ? 'Sin turnos' : 'Sin preparar', 'g'];
      var sub = '', rojo = false;
      if (hay && m >= datos.desde && fin <= datos.hasta) {
        try { var sin = CU.construir(datos, m, fin).turnos.filter(function (t) { return t.id && !t.trabajador; }).length; sub = sin ? faltanTexto(sin) : 'Todo cubierto'; rojo = !!sin; } catch (e) { sub = ''; }
      } else if (!hay) sub = m < mesHoy ? '' : 'Aún vacío';
      if (m === mesHoy && !sub) sub = 'Este mes';
      return filaDp(on, 'cal', nombreMes(m), sub, rojo, pill, function () { mesSel = m; cerrarDesplegable(); ir('cuadrante'); }, { 'data-mes': m });
    });
    if (!DESPLEGABLE_ARRIBA) { U.abrirHoja('Elija el mes', h('div', { clase: 'lst menu elegir', id: 'elegir-lista', style: 'padding:0' }, filas)); return; }
    desplegable('elegir-mes', 'Mes', filas);
  }

  function ir(p) {
    pestana = p; cerrarPerfil(); cerrarDesplegable();
    if (p === 'menu') seccion = null;
    if (BARRA_SECCION && INICIO_ABAJO && !PESTANAS_ABAJO) pintarTabs();
    Array.prototype.forEach.call($('tabs').children, function (b) { b.classList.toggle('on', tabOn(b.dataset.p)); });
    $('fab').hidden = true;
    if (p === 'preguntar') { ctx.voz.mostrar('Preguntar'); return; }
    ctx.voz.ocultar();
    window.scrollTo(0, 0);
    // Las novedades miran desde hoy hasta dos meses: si lo leído no llega, se vuelve a leer.
    if (p === 'novedades' && datos && datos.desde && (datos.desde > CU.sumar(U.hoy(), -31) || datos.hasta < CU.sumar(U.hoy(), 60))) { recargar(); return; }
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
        if (!pedir && pestana === 'novedades') pedir = { desde: CU.sumar(hoy, -31), hasta: CU.sumar(hoy, 62) };
        if (!pedir && pestana === 'cuadrante' && mesSel) pedir = { desde: CU.sumar(mesSel, -7), hasta: CU.sumar(mesSel, 86) };
        if (pedir) { desde = pedir.desde; hasta = pedir.hasta; pedir = null; }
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
    ({ semana: pintarSemana, cuadrante: pintarCuadrante, horario: pintarHorario, cambios: pintarCambios, novedades: pintarNovedades, clientes: pintarClientes,
      personas: pintarPersonas, equipo: pintarEquipo, aspecto: pintarAspecto, icono: pintarIcono, menu: pintarMenu, ajustes: pintarAjustes })[pestana]();
  }

  function cuerpo() { var c = h('div', { clase: 'cuerpo' }); vista.appendChild(c); return c; }
  function volver(texto) {
    return h('small', {}, h('button', { type: 'button', clase: 'volver', onclick: function () { ir(PERFIL_CORTO && (pestana === 'equipo' || pestana === 'aspecto' || pestana === 'icono') && opcionesAjustes().length > 1 ? 'ajustes' : veCuadrante() ? (INICIO_ABAJO ? 'menu' : TRES_PESTANAS ? 'cuadrante' : 'semana') : 'equipo'); } }, ic('izq', 15), 'Volver'),
      texto ? ' · ' + texto : null);
  }

  function sinDatos(c) {
    if (datos.comunidades.length) return false;
    var caja = h('div', { clase: 'card vacio' }, h('h2', { texto: 'Empiece por aquí' }),
      TRES_PESTANAS ? 'Añada sus comunidades en «Comunidades» y las personas en «Personas». Después, los turnos de cada comunidad.'
        : 'Añada sus clientes en «Clientes» y las personas desde el círculo de arriba. Después, su horario fijo.');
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
  // v0.10.2 (Carlos, 14 dic: «quita todo lo que hay arriba de hoy en cada comunidad»): la pestaña Semana abre
  // directamente con hoy en cada comunidad. Lo de antes (título, flechas, días, cifras y «Por cubrir») queda apagado.
  var PUNTO_ROJO_HOY = false; // v0.10.8 (Carlos, 15 dic: «quítale el punto rojo»): apagado, no borrado
  // v0.10.13 (Carlos, 15 dic: «quita… el número de turnos… y el número de turnos sin cubrir»): sin cifras en «Hoy» (apagado, no borrado).
  var HOY_CIFRAS = false;
  // v0.11 (Carlos, 18 dic: «procede con las pestañas… y programa lo del borrador»): Dueño y Administración, igual:
  // abajo Turnos (el mes), Personas y Comunidades; el mes en borrador hasta «Enviar <mes> a los conserjes».
  // TURNOS_PESTANAS_VIEJAS (pruebas) vuelve a Hoy, Cuadrante, Cambios y Clientes.
  var TRES_PESTANAS = !window.TURNOS_PESTANAS_VIEJAS;
  // v0.13.1 (Carlos, 19 dic: «quita las pestañas de abajo»): sin pestañas; se va a cada sitio desde el «Menú» de la silueta.
  var PESTANAS_ABAJO = !!window.TURNOS_PESTANAS_ABAJO;
  // v0.14 (Carlos, 19 dic: «abajo, colócale una casita… que lleve al menú de las tarjetas, así como en Suelos La Giralda…
  // con una barra abajo»; «en la carita de perfil… solamente ajustes y cerrar sesión»): barra de abajo con «Inicio»,
  // la app abre en Inicio (las tarjetas) y el perfil despliega solo Ajustes y Cerrar sesión.
  var INICIO_ABAJO = true, ABRE_EN_INICIO = true, PERFIL_CORTO = true;
  // v0.15 (Carlos, 19 dic: «le damos turnos y abajo en esa barra aparezcan las opciones… novedades, comunidades, mes»;
  // «Sí, hazlo así empezando por Turnos»): una sola barra; en Inicio solo la casita, y al entrar en Turnos
  // «Inicio · Mes · Novedades · Comunidades», con «Inicio» siempre a la izquierda. En false, solo la casita.
  var BARRA_SECCION = true;
  // v0.15.1 (Carlos, 19 dic: «pon la misma barra en las demás tarjetas»): Novedades (Novedades · Personas · Mes),
  // Personas (Personas · Novedades · Comunidades) y Comunidades (Comunidades · Mes · Personas). En false, solo Turnos.
  var BARRA_TODAS = true;
  // v0.15.2 (Carlos, 19 dic: «en Turnos orden comunidad, mes, novedades; quita la barra de comunidades de la derecha;
  // cuando toques mes se despliegan los meses disponibles… cuando toques comunidades se despliegan las disponibles»):
  // en la sección Turnos, «Inicio · Comunidad · Mes · Novedades»; el mes ocupa todo el ancho, sin flechas.
  // En false, como la v0.15.1 (barra gris a la derecha y «Mes · Novedades · Comunidades»).
  var MES_ELEGIR_ABAJO = true;
  var DESPLEGABLE_ARRIBA = true;
  var seccion = null;
  var BORRADOR = true;
  // v0.11 (Carlos, 18 dic: «le toques y aparezcan disponibles los conserjes que en ese momento están disponibles
  // para ese horario»): al tocar un turno, primero quién está libre a esa hora; los ocupados, plegados, con el motivo.
  var SOLO_DISPONIBLES = true;
  // v0.11.1 (Carlos, 18 dic: «esas 3 tarjeticas… quítalas… a un lado las comunidades y un panel al lado izquierdo para
  // la información… como estaba la vista de administración»): el mes en el mismo bloque que el «Hoy» de antes:
  // comunidades en la barra gris de la derecha y los días en el panel blanco de la izquierda. Sin las cifras.
  var MES_LATERAL = true;
  // v0.12 (Carlos, 18 dic): pestaña «Novedades»: vacaciones, bajas, permisos… de tal fecha a tal fecha. Quien tiene
  // una novedad deja sus turnos sin cubrir; al usar el horario habitual, la app avisa de los que quedan sin cubrir.
  // En false, como la v0.11.1 (vacaciones y ausencias dentro de Personas).
  var NOVEDADES = true;
  // v0.12.1 (Carlos, 18 dic: «quita hoy, quita enviado, quita turnos de»): el mes sin «Turnos de» encima, sin el botón
  // «Hoy» (el mes de hoy abre ya en el día de hoy) y sin la tarjeta «Enviado» (si faltan turnos, solo ese aviso).
  // En true, como la v0.12.
  var MES_TITULO_LARGO = false, MES_BOTON_HOY = false, MES_TARJETA_ENVIADO = false;
  var CLIENTES_SIN_DIRECCION = true; // v0.10.32 (Carlos, 18 dic: «el resto quítale la dirección… no se desplazan»): la lista de Clientes sin dirección ni «Mapa» (la ficha la conserva para el conserje)
  var PESTANA_PREGUNTAR = !!window.TURNOS_PESTANA_PREGUNTAR; // v0.10.31 (Carlos, 17 dic): «Quita la pestaña de preguntar… a todo el mundo» (las pruebas la encienden)
  var HOY_FECHA_ARRIBA = true;   // v0.10.27 (Carlos, 16 dic): «Hoy · fecha» arriba y la comunidad debajo, como el encargado (en false, «Hoy en X»)
  var HOY_EN_COMUNIDAD = true;   // v0.10.16: «Hoy en <comunidad>» arriba en lugar de «Turnos de hoy»
  var HOY_LATERAL = true, hoySel = null; // v0.10.9: barra de comunidades a la derecha (v0.10.10: gris, cuadrada, abajo)
  var abiertasHoy = {}; // comunidades desplegadas en «Turnos de hoy» (se recuerdan mientras la app está abierta)
  var SEMANA_COMPLETA = !!window.TURNOS_SEMANA_COMPLETA; // apagado; las pruebas lo encienden para probar lo de antes
  function pintarSemana() {
    if (!SEMANA_COMPLETA) { lunes = lunesDe(U.hoy()); diaSel = U.hoy(); }
    var domingo = CU.sumar(lunes, 6), hoy = U.hoy();
    if (lunes < datos.desde || domingo > datos.hasta) { recargar(); return; }
    if (diaSel < lunes || diaSel > domingo) diaSel = (hoy >= lunes && hoy <= domingo) ? hoy : lunes;
    var esta = lunes === lunesDe(hoy);
    var cab = h('div', { clase: 'tit tit-fila' },
      h('div', {}, h('small', { texto: U.mayus(U.rangoLargo(lunes, domingo)) }), h('h1', { texto: esta ? 'Esta semana' : lunes === CU.sumar(lunesDe(hoy), 7) ? 'La semana que viene' : 'Semana' })),
      h('div', { clase: 'flechas' },
        h('button', { type: 'button', 'aria-label': 'Semana anterior', onclick: function () { lunes = CU.sumar(lunes, -7); pintar(); } }, ic('izq', 20)),
        h('button', { type: 'button', 'aria-label': 'Semana siguiente', onclick: function () { lunes = CU.sumar(lunes, 7); pintar(); } }, ic('der', 20))));
    if (SEMANA_COMPLETA) vista.appendChild(cab);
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
    if (SEMANA_COMPLETA) c.appendChild(dias);
    if (SEMANA_COMPLETA && !esta) c.appendChild(h('button', { clase: 'btn sec', texto: 'Volver a esta semana', onclick: function () { lunes = lunesDe(hoy); diaSel = hoy; pintar(); } }));

    if (SEMANA_COMPLETA) c.appendChild(h('div', { clase: 'kpis' },
      h('div', { clase: 'card kpi' }, h('b', { texto: String(cu.turnos.length) }), h('span', { texto: 'turnos' })),
      h('div', { clase: 'card kpi' + (huecos.length ? ' mal' : '') }, h('b', { texto: String(huecos.length) }), h('span', { texto: 'sin cubrir' })),
      h('div', { clase: 'card kpi' }, h('b', { texto: String(ausentes.length) }), h('span', { texto: ausentes.length === 1 ? 'ausencia' : 'ausencias' }))));

    if (SEMANA_COMPLETA) c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Por cubrir' })));
    if (!SEMANA_COMPLETA) { /* «Por cubrir» apagado */ }
    else if (!huecos.length) c.appendChild(h('div', { clase: 'card lst' }, h('div', { clase: 'f' }, h('span', { clase: 'pill ok' }, ic('check', 16), 'Todo cubierto'), h('div', { clase: 't' }, h('span', { texto: 'No hay turnos sin persona esta semana.' })))));
    else c.appendChild(h('div', { clase: 'card lst', id: 'por-cubrir' }, huecos.map(function (t) {
      var com = porId(cu.comunidades, t.comunidad);
      var antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a) : null;
      return h('div', { clase: 'f' },
        h('div', { clase: 't' }, h('b', { texto: com.nombre + ' · ' + (t.desde ? horasT(t) : FR_MIN[t.franja]) }),
          h('span', { texto: U.mayus(U.diaNombre(t.fecha)) + ' ' + U.deClave(t.fecha).getDate() + (t.desde ? '' : ' · ' + horario(t.franja)) + (antes ? ' · le tocaba a ' + antes.nombre : '') })),
        puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'mini', texto: 'Cubrir', onclick: function () {
          if (t.id) elegirPersonaTurno(t, porId(cu.comunidades, t.comunidad));
          else formCambio({ tipo: 'cubre', comunidad_id: com.id.slice(1), franja: t.franja, desde: t.fecha, hasta: t.fecha });
        } }) : null);
    })));

    var delDia = cu.turnos.filter(function (t) { return t.fecha === diaSel; });
    // v0.10.11 (Carlos, 15 dic: «más profesional, sobrio, elegante, líneas estilizadas»): la fecha encima, en pequeño.
    // v0.10.13 (Carlos, 15 dic: «pon turnos de hoy como está y la fecha abajito»).
    // v0.10.16 (Carlos, 15 dic: «quita Turnos de hoy… coloca Hoy en y el nombre de la comunidad que el usuario ha
    // seleccionado»): el título cambia al tocar otra comunidad; el nombre ya no se repite en el panel.
    var tituloHoy = h('h2', { texto: 'Turnos de hoy' });
    // v0.10.27 (Carlos, 16 dic: «coloca también como en la del encargado hoy, fecha y abajo la comunidad»).
    if (!SEMANA_COMPLETA && HOY_LATERAL && HOY_FECHA_ARRIBA) c.appendChild(h('div', { clase: 'hoyl-cab enc-cab' },
      h('div', { clase: 'enc-fecha' }, h('b', { texto: 'Hoy' }), h('span', { texto: U.mayus(U.fechaLarga(hoy)) })), tituloHoy));
    else if (!SEMANA_COMPLETA && HOY_LATERAL) c.appendChild(h('div', { clase: 'hoyl-cab' }, tituloHoy, h('small', { texto: U.mayus(U.fechaLarga(hoy)) })));
    else c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: !SEMANA_COMPLETA ? 'Turnos de hoy' : (diaSel === hoy ? 'Hoy' : U.mayus(U.diaNombre(diaSel))) + ' en cada comunidad' }),
      SEMANA_COMPLETA ? h('div', { clase: 'ley', 'aria-hidden': 'true' }, h('i', { texto: 'M' }), h('i', { texto: 'T' }), h('i', { texto: 'N' })) : null));
    var ORD = { manana: 0, tarde: 1, noche: 2 };
    // v0.10.9 (Carlos, 15 dic: «una barra al lado con las comunidades… que se mueva para arriba y para abajo cuando sean
    // varias y cuando la toques abras los turnos a la izquierda»): a la derecha, la lista de comunidades (se desliza si
    // son muchas); a la izquierda, los turnos de hoy de la elegida. Lo plegable de la v0.10.6 queda con HOY_LATERAL = false.
    if (!SEMANA_COMPLETA && HOY_LATERAL) {
      var coms = cu.comunidades;
      if (!coms.length) { c.appendChild(h('div', { clase: 'card vacio', texto: 'Sin comunidades.' })); return; }
      if (!hoySel || !porId(coms, hoySel)) hoySel = coms[0].id;
      var panel = h('div', { clase: 'hoyl-turnos', 'aria-live': 'polite' });
      var barra = h('div', { clase: 'hoyl-barra', role: 'tablist', 'aria-label': 'Comunidades' });
      function pintarPanel() {
        var com = porId(coms, hoySel), ts = delDia.filter(function (t) { return t.comunidad === com.id; })
          .sort(function (x, y) { return (ORD[x.franja] - ORD[y.franja]) || CU.ordenHora(x.desde) - CU.ordenHora(y.desde); });
        panel.innerHTML = '';
        var sin = ts.filter(function (t) { return !t.trabajador; }).length;
        if (HOY_EN_COMUNIDAD) tituloHoy.textContent = (HOY_FECHA_ARRIBA ? '' : 'Hoy en ') + com.nombre;
        panel.appendChild(h('div', { clase: 'hoyl-p' + (HOY_EN_COMUNIDAD ? ' sin-nombre' : '') }, HOY_EN_COMUNIDAD ? null : h('h3', { texto: com.nombre }),
          HOY_CIFRAS && ts.length ? h('p', {}, ts.length === 1 ? '1 turno' : ts.length + ' turnos', sin ? h('span', { clase: 'x', texto: ' · ' + sin + ' sin cubrir' }) : null) : null));
        if (!ts.length) panel.appendChild(h('p', { clase: 'hoyl-n', texto: 'Hoy no hay turnos en esta comunidad.' }));
        ts.forEach(function (t) {
          var p = t.trabajador ? porId(cu.trabajadores, t.trabajador) : null;
          // v0.10.12 (Carlos, 15 dic: la hora en una línea y el nombre debajo, «más fácil para un señor de 70 años»):
          // «8:00 a 16:00» arriba y el nombre debajo, en grande, con todo el ancho.
          panel.appendChild(h('div', { clase: 'hoyl-t' + (p ? '' : ' x') },
            h('span', { clase: 'hh', texto: horasT(t).replace(' – ', ' a ') }),
            h('strong', { texto: p ? p.nombre : 'Sin cubrir' })));
        });
        Array.prototype.forEach.call(barra.children, function (b) { var on = b.dataset.id === String(hoySel); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      }
      coms.forEach(function (com) {
        var n = delDia.filter(function (t) { return t.comunidad === com.id; }).length;
        barra.appendChild(h('button', { type: 'button', role: 'tab', 'data-id': String(com.id), onclick: function () { hoySel = com.id; pintarPanel(); } },
          h('span', { texto: com.nombre }), HOY_CIFRAS ? h('small', { texto: n === 1 ? '1 turno' : n + ' turnos' }) : null));
      });
      var bloque = h('div', { clase: 'hoyl' }, panel, barra);
      c.appendChild(bloque);
      pintarPanel();
      // v0.10.10: el bloque llena la pantalla hasta las pestañas de abajo, así la barra queda abajo a la derecha (el pulgar).
      function ajustarAlto() {
        if (!bloque.isConnected) { window.removeEventListener('resize', ajustarAlto); return; }
        var tabs = document.querySelector('.tabs:not([hidden])'), abajo = tabs ? tabs.getBoundingClientRect().top : window.innerHeight;
        bloque.style.height = Math.max(300, Math.floor(abajo - bloque.getBoundingClientRect().top - 12)) + 'px';
      }
      ajustarAlto(); window.addEventListener('resize', ajustarAlto);
      var elegido = barra.querySelector('.on'); if (elegido) barra.scrollTop = Math.max(0, elegido.offsetTop - barra.clientHeight + elegido.offsetHeight);
      return;
    }
    var lst = h('div', { clase: 'card lst' });
    cu.comunidades.forEach(function (com) {
      var ts = delDia.filter(function (t) { return t.comunidad === com.id; });
      // v0.10.4 (Carlos, 14 dic: «quita M T N y los círculos con las iniciales»): una línea por turno, hora y nombre entero.
      if (!SEMANA_COMPLETA) {
        var lineas = ts.slice().sort(function (x, y) { return (ORD[x.franja] - ORD[y.franja]) || CU.ordenHora(x.desde) - CU.ordenHora(y.desde); })
          .map(function (t) {
            var p = t.trabajador ? porId(cu.trabajadores, t.trabajador) : null;
            return h('span', { clase: 'hoyt' + (p ? '' : ' x') }, h('em', { texto: horasT(t) }), h('strong', { texto: p ? p.nombre : 'Sin cubrir' }));
          });
        if (!lineas.length) lineas = [h('span', { clase: 'hoyt n', texto: 'Hoy no hay turnos' })];
        // v0.10.6 (Carlos, 15 dic: «solamente el nombre de la comunidad y que al dar clic se desplieguen los turnos»).
        var abierta = !!abiertasHoy[com.id];
        var det = h('div', { clase: 'hoyd', hidden: abierta ? null : true }, lineas);
        var fila = h('button', { type: 'button', clase: 'f hoyc' + (abierta ? ' abierta' : ''), 'aria-expanded': String(abierta), onclick: function () {
          abierta = !abierta; abiertasHoy[com.id] = abierta;
          det.hidden = !abierta; fila.classList.toggle('abierta', abierta); fila.setAttribute('aria-expanded', String(abierta));
        } }, h('div', { clase: 't' }, h('b', {}, com.nombre, PUNTO_ROJO_HOY && ts.some(function (t) { return !t.trabajador; }) ? h('i', { clase: 'punto-mal', title: 'Hay turnos sin cubrir', 'aria-label': 'Hay turnos sin cubrir' }) : null)), h('span', { clase: 'flecha', 'aria-hidden': 'true' }, ic('der', 20)));
        lst.appendChild(h('div', { clase: 'hoyg' }, fila, det));
        return;
      }
      var circulos = FRANJAS.map(function (fr) {
        var deFr = ts.filter(function (x) { return x.franja === fr[0]; }), t = deFr[0];
        if (!t) return h('i', { clase: 'n', title: fr[1] + ': sin turno', texto: '–' });
        if (deFr.some(function (x) { return !x.trabajador; })) return h('i', { clase: 'x', title: fr[1] + ': sin cubrir', texto: '!' });
        if (deFr.length > 1) return h('i', { title: fr[1] + ': ' + deFr.length + ' turnos', texto: String(deFr.length) });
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
    // Cuadrante del mes: cada turno con su hora.
    if (ts.some(function (t) { return t.desde; })) ts.forEach(function (t) {
      var quien = t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : null;
      var antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a).nombre : null;
      caja.appendChild(h('div', { clase: 'f' },
        h('div', { clase: 't' }, h('b', { texto: horasT(t) + (t.nombre ? ' · ' + t.nombre : '') }),
          h('span', { texto: quien || 'Sin cubrir' + (antes ? ': le tocaba a ' + antes : '') })),
        !quien ? h('span', { clase: 'pill mal', texto: 'Sin cubrir' }) : null,
        t.id && puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'mini', texto: quien ? 'Cambiar' : 'Cubrir', onclick: function () { elegirPersonaTurno(t, com); } }) : null));
    });
    else FRANJAS.forEach(function (fr) {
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
  // Cuadrante del mes (v0.10): los turnos de cada comunidad con su hora, mes a mes.
  // «Usar el horario habitual» rellena el mes; luego se cambia quién hace cada turno.
  // =====================================================================
  var MESES_T = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  // Festivos nacionales que se proponen al preparar un mes (se pueden quitar o añadir otros).
  var FESTIVOS_NAC = { '01-01': 'Año Nuevo', '01-06': 'Reyes', '05-01': 'Día del Trabajo', '08-15': 'La Asunción', '10-12': 'Fiesta Nacional',
    '11-01': 'Todos los Santos', '12-06': 'La Constitución', '12-08': 'La Inmaculada', '12-25': 'Navidad' };
  function finMes(m) { var d = U.deClave(m); return CU.clave(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  function otroMes(m, n) { var d = U.deClave(m); return CU.clave(new Date(d.getFullYear(), d.getMonth() + n, 1)); }
  function nombreMes(m) { var d = U.deClave(m); return MESES_T[d.getMonth()] + (d.getFullYear() !== U.deClave(U.hoy()).getFullYear() ? ' ' + d.getFullYear() : ''); }
  function puestosDe(com) { return (datos.puestos || []).filter(function (p) { return String(p.comunidad_id) === String(com); }); }
  function textoDiasP(dias) {
    var s = (dias || []).slice().sort().join(',');
    if (s === '1,2,3,4,5') return 'De lunes a viernes';
    if (s === '6,7') return 'Fin de semana y festivos';
    if (s === '1,2,3,4,5,6,7') return 'Todos los días';
    return (dias || []).map(function (d) { return DIAS_L[d - 1]; }).join(' ');
  }
  function esFestivo(k) { return (datos.festivos || []).some(function (f) { return f.fecha === k; }); }
  function nombreFestivo(k) { var f = (datos.festivos || []).filter(function (x) { return x.fecha === k; })[0]; return f ? (f.nombre || 'Festivo') : null; }

  function pintarCuadrante() {
    var hoy = U.hoy();
    if (!mesSel) mesSel = hoy.slice(0, 8) + '01';
    var fin = finMes(mesSel);
    if (mesSel < datos.desde || fin > datos.hasta) { pedir = { desde: CU.sumar(mesSel, -7), hasta: CU.sumar(mesSel, 86) }; recargar(); return; }
    var editar = puede('editar_cuadrante');
    vista.appendChild(h('div', { clase: 'tit tit-fila' },
      h('div', {}, mesAbajo() ? h('small', { id: 'mes-comunidad', texto: (function () { var cs = activas(), x = porId(cs, comSel) || cs[0]; return x ? x.nombre : ''; })() })
        : (!TRES_PESTANAS || MES_TITULO_LARGO) ? h('small', { texto: TRES_PESTANAS ? 'Turnos de' : 'Cuadrante' }) : null, h('h1', { texto: nombreMes(mesSel) })),
      mesAbajo() ? null : h('div', { clase: 'flechas' },
        TRES_PESTANAS && MES_BOTON_HOY ? h('button', { type: 'button', clase: 'ir-hoy', id: 'ir-hoy', texto: 'Hoy', onclick: function () {
          var mesHoy = hoy.slice(0, 8) + '01';
          if (mesSel !== mesHoy) { mesSel = mesHoy; irAHoy = true; pintar(); return; }
          var d = $('dia-' + hoy); if (!d) return; var pn = d.closest('.mesl');
          if (pn) pn.scrollTo({ top: d.offsetTop - 8, behavior: 'smooth' }); else d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }) : null,
        h('button', { type: 'button', 'aria-label': 'Mes anterior', onclick: function () { mesSel = otroMes(mesSel, -1); pintar(); } }, ic('izq', 20)),
        h('button', { type: 'button', 'aria-label': 'Mes siguiente', onclick: function () { mesSel = otroMes(mesSel, 1); pintar(); } }, ic('der', 20)))));
    var c = cuerpo();
    if (sinDatos(c)) return;
    var coms = activas();
    if (!comSel || !porId(coms, comSel)) comSel = coms.length ? coms[0].id : null;
    var chips = h('div', { clase: 'chips', role: 'tablist' });
    coms.forEach(function (com) {
      chips.appendChild(h('button', { type: 'button', clase: String(com.id) === String(comSel) ? 'on' : '', role: 'tab', texto: com.nombre,
        onclick: function () { comSel = com.id; pintar(); } }));
    });
    if (BORRADOR && TRES_PESTANAS) estadoMes(c);
    if (MES_LATERAL && TRES_PESTANAS) { mesLateral(c, coms, editar, hoy, fin); return; }
    c.appendChild(chips);
    if (!comSel) { c.appendChild(h('div', { clase: 'card vacio', texto: 'No hay clientes activos.' })); return; }
    var com = porId(coms, comSel), ps = puestosDe(comSel);
    var hayFijos = datos.fijos.some(function (f) { return String(f.comunidad_id) === String(comSel); });

    if (!ps.length) {
      c.appendChild(h('div', { clase: 'card vacio' }, h('h2', { texto: 'Los turnos de ' + com.nombre }),
        'Apunte una vez los turnos de esta comunidad: a qué hora se entra y se sale, qué días y quién los hace normalmente. Después, cada mes, un botón rellena el cuadrante.',
        editar ? h('button', { type: 'button', clase: 'btn', style: 'margin-top:14px', onclick: function () { formPuesto(null, com); } }, ic('mas', 20), 'Añadir un turno') : null));
      if (hayFijos) c.appendChild(h('button', { type: 'button', clase: 'btn sec', texto: 'Ver el horario semanal de ' + com.nombre, onclick: function () { ir('horario'); } }));
      return;
    }

    var cu = CU.construir(datos, mesSel, fin);
    var cid = 'c' + comSel;
    var delMes = cu.turnos.filter(function (t) { return t.comunidad === cid && t.id; });
    var sin = delMes.filter(function (t) { return !t.trabajador; }).length;
    var gente = {}; delMes.forEach(function (t) { if (t.trabajador) gente[t.trabajador] = true; });
    c.appendChild(h('div', { clase: 'kpis' },
      h('div', { clase: 'card kpi' }, h('b', { texto: String(delMes.length) }), h('span', { texto: 'turnos' })),
      h('div', { clase: 'card kpi' + (sin ? ' mal' : '') }, h('b', { texto: String(sin) }), h('span', { texto: 'sin cubrir' })),
      h('div', { clase: 'card kpi' }, h('b', { texto: String(Object.keys(gente).length) }), h('span', { texto: 'personas' }))));
    if (editar) c.appendChild(h('div', { clase: 'cm-acciones' },
      h('button', { type: 'button', clase: 'btn', id: 'usar-habitual', onclick: function () { formPreparar(com); } }, ic('cal', 20), 'Usar el horario habitual'),
      h('button', { type: 'button', clase: 'btn sec', onclick: function () { hojaPuestos(com); } }, ic('grid', 20), 'Turnos de ' + com.nombre)));
    else c.appendChild(h('button', { type: 'button', clase: 'btn sec', onclick: function () { hojaPuestos(com); } }, ic('grid', 20), 'Turnos de ' + com.nombre));

    if (!delMes.length) {
      c.appendChild(h('div', { clase: 'card vacio' }, h('h2', { texto: nombreMes(mesSel) + ' aún está vacío' }),
        editar ? 'Pulse «Usar el horario habitual» y se rellena el mes con los turnos de siempre. Luego cambie lo que haga falta.' : 'Todavía no se ha preparado este mes.'));
      return;
    }
    // v0.10.5 (Carlos, 14 dic: «un botón que muestre el cuadrante de la forma tradicional»).
    c.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'ver-tradicional', onclick: function () { cuadranteTradicional(com, cu, delMes); } },
      ic('grid', 20), 'Ver el cuadrante completo'));
    var porDia = {}; delMes.forEach(function (t) { (porDia[t.fecha] = porDia[t.fecha] || []).push(t); });
    for (var k = mesSel; k <= fin; k = CU.sumar(k, 1)) (function (k) {
      var ts = porDia[k]; if (!ts) return;
      var w = CU.diaSemana(k), fest = nombreFestivo(k);
      var tarjeta = h('div', { clase: 'card cm-dia' + (k === hoy ? ' hoy' : ''), id: 'dia-' + k },
        h('div', { clase: 'cm-t' }, h('b', {}, h('small', { texto: (k === hoy ? 'Hoy · ' : '') + U.mayus(U.diaCorto(k)) + ' ' }), String(U.deClave(k).getDate())),
          fest ? h('span', { clase: 'pill av', texto: fest }) : w >= 6 ? h('span', { clase: 'pill g', texto: 'Fin de semana' }) : null));
      ts.forEach(function (t) {
        var antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a) : null;
        tarjeta.appendChild(h(editar ? 'button' : 'div', { type: editar ? 'button' : null, clase: 'cm-p' + (t.trabajador ? '' : ' x'),
          onclick: editar ? function () { elegirPersonaTurno(t, com); } : null },
          h('span', { clase: 'h' }, t.desde + ' – ' + t.hasta, t.nombre ? h('small', { texto: t.nombre }) : null),
          h('span', { clase: 'n' }, t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : 'Sin cubrir',
            antes ? h('small', { texto: 'Le tocaba a ' + antes.nombre }) : null),
          editar ? h('span', { clase: 'ed', 'aria-hidden': 'true' }, ic('pincel', 16)) : null));
      });
      c.appendChild(tarjeta);
    })(k);
    if (hayFijos) c.appendChild(h('button', { type: 'button', clase: 'btn sec', texto: 'Ver el horario semanal', onclick: function () { ir('horario'); } }));
    if (irAHoy) { irAHoy = false; var dh = $('dia-' + hoy); if (dh) setTimeout(function () { dh.scrollIntoView({ block: 'center' }); }, 0); }
  }

  // v0.19 (Carlos, 19 dic: «quita de la tarjeta nombre comunidad y los 3 botones… en la tarjeta pon el nombre del día
  // completo y el número, le pones fondo a esa línea un color super profesional, abajo pones el turno una barra y seguido
  // el conserje… quita esa etiqueta de la derecha que dice el nombre del día»): con la barra Comunidad · Mes, la tarjeta
  // solo tiene los días (banda del color de la empresa con «Sábado 19») y cada turno «7:00 a 19:00 | Nombre».
  // Los botones («Usar el horario habitual», «Turnos de siempre», «Ver el cuadrante completo») pasan al panel «Comunidad».
  // Si el mes está vacío, la tarjeta sigue con su explicación y «Usar el horario habitual». En false, como la v0.18.
  var MES_TARJETA_LIMPIA = true;
  function tarjetaLimpia() { return MES_TARJETA_LIMPIA && mesAbajo(); }
  function accionesComunidad(com, editar) {
    var m = mesSel, fin = finMes(m), cu = CU.construir(datos, m, fin), ps = puestosDe(com.id);
    var delMes = cu.turnos.filter(function (t) { return t.comunidad === 'c' + com.id && t.id; });
    var hayFijos = datos.fijos.some(function (f) { return String(f.comunidad_id) === String(com.id); });
    var acc = [];
    function fila(id, icono, titulo, sub, hacer) {
      return filaDp(false, icono, titulo, sub, false, null, function () { cerrarDesplegable(); hacer(); }, { id: id, 'data-acc': id });
    }
    if (ps.length && editar) acc.push(fila('dp-usar-habitual', 'cal', 'Usar el horario habitual', 'Rellena ' + nombreMes(m).toLowerCase() + ' con los turnos de siempre', function () { formPreparar(com); }));
    if (ps.length) acc.push(fila('dp-puestos', 'grid', 'Turnos de siempre', 'Horas y personas de cada día', function () { hojaPuestos(com); }));
    else if (editar) acc.push(fila('dp-anadir', 'mas', 'Añadir un turno', 'Los turnos de siempre de esta comunidad', function () { formPuesto(null, com); }));
    if (delMes.length) acc.push(fila('dp-ver-tradicional', 'grid', 'Ver el cuadrante completo', 'Como la hoja de Excel', function () { cuadranteTradicional(com, cu, delMes); }));
    if (hayFijos) acc.push(fila('dp-horario', 'grid', 'Horario semanal', '', function () { ir('horario'); }));
    return acc.length ? [h('p', { clase: 'dp-sec', texto: com.nombre })].concat(acc) : [];
  }
  function mesLateral(c, coms, editar, hoy, fin) {
    if (!coms.length) { c.appendChild(h('div', { clase: 'card vacio', texto: 'No hay comunidades activas.' })); return; }
    var panel = h('div', { clase: 'hoyl-turnos mesl' }), barra = h('div', { clase: 'hoyl-barra', role: 'tablist', 'aria-label': 'Comunidades' });
    var cu = CU.construir(datos, mesSel, fin);
    function pintarPanel() {
      panel.innerHTML = ''; panel.scrollTop = 0;
      var com = porId(coms, comSel), ps = puestosDe(comSel), cid = 'c' + comSel;
      var hayFijos = datos.fijos.some(function (f) { return String(f.comunidad_id) === String(comSel); });
      var delMes = cu.turnos.filter(function (t) { return t.comunidad === cid && t.id; });
      var acc = h('div', { clase: 'mesl-acc' });
      if (ps.length && editar) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b prim', id: 'usar-habitual', onclick: function () { formPreparar(com); } }, ic('cal', 17), 'Usar el horario habitual'));
      if (ps.length) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b', onclick: function () { hojaPuestos(com); } }, ic('grid', 17), 'Turnos de siempre'));
      if (delMes.length) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b', id: 'ver-tradicional', onclick: function () { cuadranteTradicional(com, cu, delMes); } }, ic('grid', 17), 'Ver el cuadrante completo'));
      if (hayFijos) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b', onclick: function () { ir('horario'); } }, ic('grid', 17), 'Horario semanal'));
      var limpia = tarjetaLimpia();
      if (!limpia || !delMes.length) panel.appendChild(h('div', { clase: 'hoyl-p' }, limpia ? null : h('h3', { texto: com.nombre }), limpia ? (delMes.length ? null : acc) : acc));
      panel.classList.toggle('limpia', limpia);
      if (!ps.length) {
        panel.appendChild(h('p', { clase: 'hoyl-n', texto: 'Apunte una vez los turnos de esta comunidad: a qué hora se entra y se sale, qué días y quién los hace normalmente. Después, cada mes, un botón rellena el cuadrante.' }));
        if (editar) panel.appendChild(h('button', { type: 'button', clase: 'btn', onclick: function () { formPuesto(null, com); } }, ic('mas', 20), 'Añadir un turno'));
      } else if (!delMes.length) {
        panel.appendChild(h('p', { clase: 'hoyl-n', texto: editar ? nombreMes(mesSel) + ' aún está vacío. Pulse «Usar el horario habitual» y se rellena con los turnos de siempre.' : 'Todavía no se ha preparado este mes.' }));
      }
      var porDia = {}; delMes.forEach(function (t) { (porDia[t.fecha] = porDia[t.fecha] || []).push(t); });
      for (var k = mesSel; k <= fin; k = CU.sumar(k, 1)) (function (k) {
        var ts = porDia[k]; if (!ts) return;
        var fest = nombreFestivo(k), w = CU.diaSemana(k);
        var dia = limpia
          ? h('div', { clase: 'mesl-dia banda-dia' + (k === hoy ? ' hoy' : ''), id: 'dia-' + k },
              h('div', { clase: 'mesl-f' }, h('b', { texto: (k === hoy ? 'Hoy · ' : '') + U.mayus(U.diaNombre(k)) + ' ' + U.deClave(k).getDate() }),
                fest ? h('span', { clase: 'pill av', texto: fest }) : null))
          : h('div', { clase: 'mesl-dia' + (k === hoy ? ' hoy' : ''), id: 'dia-' + k },
          h('div', { clase: 'mesl-f' }, h('b', { texto: (k === hoy ? 'Hoy · ' : '') + U.mayus(U.diaCorto(k)) + ' ' + U.deClave(k).getDate() }),
            fest ? h('span', { clase: 'pill av', texto: fest }) : w >= 6 ? h('span', { clase: 'pill g', texto: w === 6 ? 'Sábado' : 'Domingo' }) : null));
        ts.forEach(function (t) {
          var p = t.trabajador ? porId(cu.trabajadores, t.trabajador) : null, antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a) : null;
          dia.appendChild(h(editar ? 'button' : 'div', { type: editar ? 'button' : null, clase: 'hoyl-t mesl-t cm-p' + (p ? '' : ' x'),
            onclick: editar ? function () { elegirPersonaTurno(t, com); } : null },
            limpia ? h('span', { clase: 'linea' }, h('span', { clase: 'hh', texto: horasT(t).replace(' – ', ' a ') }), h('i', { clase: 'sep', 'aria-hidden': 'true' }),
                h('strong', { texto: p ? p.nombre : 'Sin cubrir' })) : null,
            limpia && t.nombre ? h('small', { texto: t.nombre }) : null,
            limpia ? null : h('span', { clase: 'hh', texto: horasT(t).replace(' – ', ' a ') + (t.nombre ? ' · ' + t.nombre : '') }),
            limpia ? null : h('strong', { texto: p ? p.nombre : 'Sin cubrir' }),
            antes ? h('small', { texto: 'Le tocaba a ' + antes.nombre + motivoFalta(t) }) : null,
            editar ? h('i', { clase: 'ed', 'aria-hidden': 'true' }, ic('pincel', 15)) : null));
        });
        panel.appendChild(dia);
      })(k);
      Array.prototype.forEach.call(barra.children, function (b) { var on = b.dataset.id === String(comSel); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      if (irAHoy) { irAHoy = false; var dh = $('dia-' + hoy); if (dh) panel.scrollTop = dh.offsetTop - (limpia ? 0 : 8); }
      // Sin el botón «Hoy», el mes de hoy abre ya en el día de hoy.
      else if (!MES_BOTON_HOY && mesSel === hoy.slice(0, 8) + '01') setTimeout(function () { var d = $('dia-' + hoy); if (d && d.closest('.mesl') === panel) panel.scrollTop = d.offsetTop - (limpia ? 0 : 8); }, 0);
    }
    coms.forEach(function (com) {
      barra.appendChild(h('button', { type: 'button', role: 'tab', 'data-id': String(com.id), onclick: function () { comSel = com.id; pintarPanel(); } }, h('span', { texto: com.nombre })));
    });
    var bloque = h('div', { clase: 'hoyl mesl-bloque' + (mesAbajo() ? ' sin-barra' : '') }, panel, mesAbajo() ? null : barra);
    c.appendChild(bloque);
    pintarPanel();
    function ajustarAlto() {
      if (!bloque.isConnected) { window.removeEventListener('resize', ajustarAlto); return; }
      var tabs = document.querySelector('.tabs:not([hidden])'), abajo = tabs ? tabs.getBoundingClientRect().top : window.innerHeight;
      bloque.style.height = Math.max(340, Math.floor(abajo - bloque.getBoundingClientRect().top - 12)) + 'px';
    }
    ajustarAlto(); window.addEventListener('resize', ajustarAlto);
    var elegido = barra.querySelector('.on'); if (elegido) barra.scrollTop = Math.max(0, elegido.offsetTop - barra.clientHeight + elegido.offsetHeight);
  }

  // v0.11 · El estado del mes (todas las comunidades): borrador o enviado, y cuántos turnos faltan por cubrir.
  // En borrador, el botón «Enviar <mes> a los conserjes»: hasta entonces solo lo ven el dueño y Administración.
  var irAHoy = false;
  function estadoMes(c) {
    var fin = finMes(mesSel), mes = nombreMes(mesSel).toLowerCase();
    var hay = (datos.dia || []).some(function (d) { return d.fecha >= mesSel && d.fecha <= fin; });
    if (!hay) return;
    var cu = CU.construir(datos, mesSel, fin);
    var sin = cu.turnos.filter(function (t) { return t.id && !t.trabajador; }).length;
    var enviado = (datos.meses || []).some(function (m) { return m.mes === mesSel; });
    var faltan = sin ? h('p', { clase: 'em-falta' }, ic('alerta', 17), sin === 1 ? 'Falta 1 turno por cubrir.' : 'Faltan ' + sin + ' turnos por cubrir.') : null;
    if (enviado && !MES_TARJETA_ENVIADO) {
      if (faltan) c.appendChild(h('div', { clase: 'card estado-mes ok solo-falta', id: 'estado-mes' }, faltan));
      return;
    }
    if (enviado) {
      c.appendChild(h('div', { clase: 'card estado-mes ok', id: 'estado-mes' },
        h('p', { clase: 'em-t' }, ic('check', 18), h('b', { texto: 'Enviado' }), h('span', { clase: 'em-s', texto: 'Los conserjes ya lo ven en su móvil.' })), faltan));
      return;
    }
    var editar = puede('editar_cuadrante');
    c.appendChild(h('div', { clase: 'card estado-mes borr', id: 'estado-mes' },
      h('p', { clase: 'em-t' }, h('b', { texto: 'Borrador' }), h('span', { clase: 'em-s', texto: 'Los conserjes aún no ven ' + mes + '.' })),
      faltan,
      editar ? h('button', { type: 'button', clase: 'btn', id: 'enviar-mes', onclick: async function (ev) {
        var b = ev.currentTarget;
        var txt = (sin ? (sin === 1 ? 'Queda 1 turno sin cubrir. ' : 'Quedan ' + sin + ' turnos sin cubrir. ') : '') +
          '¿Enviar ' + mes + ' a los conserjes? Desde ahora lo verán en su móvil, y lo que cambie después también.';
        if (!confirmar(txt)) return;
        b.disabled = true;
        try { await B.llamar('enviar_mes_turnos', { p_mes: mesSel }); await hecho(U.mayus(mes) + ' enviado a los conserjes.'); }
        catch (e) { alert(B.mensaje(e)); b.disabled = false; }
      } }, ic('nav', 20), 'Enviar ' + mes + ' a los conserjes') : null));
  }

  // Cuadrante tradicional (v0.10.5): como las hojas de siempre. Una tabla por semana: filas = horas de cada turno,
  // columnas = días de lunes a domingo, en cada casilla quién lo hace. En rojo, lo que no es lo de siempre
  // (otra persona que la habitual) y los turnos sin cubrir. Solo para mirar; se cambia tocando el día en la lista.
  function cuadranteTradicional(com, cu, delMes) {
    var cid = String(com.id).replace(/^c/, ''), ps = puestosDe(cid), hoy = U.hoy();
    var porPuesto = {}; ps.forEach(function (p) { porPuesto[p.id] = p; });
    function claveFila(t) { return t.puesto ? 'p' + t.puesto : 'h' + t.desde + '-' + t.hasta; }
    var filas = {}, orden = [];
    delMes.forEach(function (t) {
      var kf = claveFila(t);
      if (!filas[kf]) { filas[kf] = { desde: t.desde, hasta: t.hasta, nombre: t.nombre, franja: t.franja }; orden.push(kf); }
    });
    var ORD = { manana: 0, tarde: 1, noche: 2 };
    orden.sort(function (x, y) { var a = filas[x], b = filas[y]; return (ORD[a.franja] - ORD[b.franja]) || CU.ordenHora(a.desde) - CU.ordenHora(b.desde) || (a.nombre || '').localeCompare(b.nombre || ''); });
    var celda = {}; delMes.forEach(function (t) { celda[claveFila(t) + '|' + t.fecha] = t; });
    function nombreDe(t) { return t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : null; }
    function distinto(t) {
      var p = t.puesto && porPuesto[t.puesto]; if (!p || !t.trabajador) return false;
      var w = esFestivo(t.fecha) ? 7 : CU.diaSemana(t.fecha), hab = (p.personas || {})[String(w)];
      return hab != null && String(hab) !== t.trabajador.slice(1);
    }
    var cuerpoT = h('div', { clase: 'ct-cuerpo' });
    var fin = finMes(mesSel), lunes = CU.sumar(mesSel, 1 - CU.diaSemana(mesSel));
    for (var l = lunes; l <= fin; l = CU.sumar(l, 7)) {
      var cab = h('tr', {}, h('th', { clase: 'ct-h', texto: 'Hora' }));
      var dias = [];
      for (var i = 0; i < 7; i++) {
        var k = CU.sumar(l, i), dentro = k >= mesSel && k <= fin; dias.push(dentro ? k : null);
        cab.appendChild(h('th', { clase: (dentro ? '' : 'fuera') + (k === hoy ? ' hoy' : '') + (dentro && esFestivo(k) ? ' fest' : '') },
          dentro ? [U.DIAS[i].toUpperCase() + ' ' + U.deClave(k).getDate(), esFestivo(k) ? h('small', { texto: 'Festivo' }) : null] : ''));
      }
      var tabla = h('table', { clase: 'ct-tabla' }, h('thead', {}, cab));
      var tb = h('tbody');
      orden.forEach(function (kf) {
        var f = filas[kf];
        var tr = h('tr', {}, h('th', { clase: 'ct-h' }, f.desde + ' – ' + f.hasta, f.nombre ? h('small', { texto: f.nombre }) : null));
        dias.forEach(function (k) {
          var t = k && celda[kf + '|' + k];
          if (!t) { tr.appendChild(h('td', { clase: k ? '' : 'fuera' })); return; }
          var n = nombreDe(t);
          tr.appendChild(h('td', { clase: (!n ? 'sin' : distinto(t) ? 'rojo' : '') + (k === hoy ? ' hoy' : ''), texto: n || 'Sin cubrir' }));
        });
        tb.appendChild(tr);
      });
      tabla.appendChild(tb);
      cuerpoT.appendChild(h('div', { clase: 'ct-semana' }, tabla));
    }
    var capa = h('div', { clase: 'ct', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cuadrante de ' + com.nombre },
      h('div', { clase: 'ct-cab' },
        h('div', {}, h('small', { texto: nombreMes(mesSel).toUpperCase() }), h('b', { texto: com.nombre })),
        h('button', { type: 'button', clase: 'ct-cerrar', 'aria-label': 'Cerrar', onclick: cerrar }, '×')),
      h('p', { clase: 'ct-nota' }, h('i', { clase: 'ct-rojo' }), 'En rojo, lo que no es lo de siempre. Gire el móvil para verlo más grande.'),
      cuerpoT);
    function cerrar() { capa.remove(); document.body.classList.remove('sin-scroll'); }
    document.body.appendChild(capa); document.body.classList.add('sin-scroll');
  }

  // Quién hace un turno: ese día, todos los mismos días de la semana del mes o hasta una fecha.
  // v0.11 · Quién NO puede hacer un turno: { idPersona: {desde, hasta, com} si trabaja a esa hora (también la noche
  // de la víspera que pasa de medianoche), o {aus: 'vacaciones'…} si está fuera ese día }. El resto está libre.
  function disponibilidad(t) {
    function min(hhmm) { var p = String(hhmm || '0:0').split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
    function tramo(x, base) { var a = base + min(x.desde), b = base + min(x.hasta); if (b <= a) b += 1440; return [a, b]; }
    var ayer = CU.sumar(t.fecha, -1), man = CU.sumar(t.fecha, 1);
    var cu = CU.construir(datos, ayer, man), yo = tramo(t, 1440), ocup = {};
    cu.turnos.forEach(function (x) {
      if (!x.trabajador || (t.id && x.id === t.id) || !x.desde) return;
      var base = x.fecha === ayer ? 0 : x.fecha === t.fecha ? 1440 : 2880, r = tramo(x, base);
      if (r[0] < yo[1] && yo[0] < r[1]) ocup[x.trabajador.slice(1)] = { desde: x.desde, hasta: x.hasta, com: x.comunidad };
    });
    cu.ausencias.forEach(function (a) {
      if (a.desde <= t.fecha && (!a.hasta || a.hasta >= t.fecha)) ocup[a.trabajador.slice(1)] = { aus: NOVEDADES ? NOV[novDe({ novedad: a.novedad, motivo: a.tipo })][0] : (a.tipo === 'ausencia' ? 'ausente ese día' : a.tipo) };
    });
    return ocup;
  }

  function elegirPersonaTurno(t, com) {
    var cid = String(com.id).replace(/^c/, '');
    var deAqui = {};
    puestosDe(cid).forEach(function (p) { Object.keys(p.personas || {}).forEach(function (d) { deAqui[p.personas[d]] = true; }); });
    (datos.dia || []).forEach(function (d) { if (String(d.comunidad_id) === cid && d.trabajador_id) deAqui[d.trabajador_id] = true; });
    var actual = t.trabajador ? t.trabajador.slice(1) : (t.sustituye_a ? null : '');
    var elegido = actual == null ? '' : String(actual);
    var activos = datos.trabajadores.filter(function (x) { return x.activo; });
    var primeros = activos.filter(function (x) { return deAqui[x.id]; }), otros = activos.filter(function (x) { return !deAqui[x.id]; });
    var lista = h('div', { clase: 'opciones', role: 'radiogroup' });
    function opcion(id, texto, sub) {
      var b = h('button', { type: 'button', clase: 'op' + (String(id) === elegido ? ' on' : ''), role: 'radio', 'aria-checked': String(String(id) === elegido), 'data-id': String(id) },
        h('i'), h('span', {}, texto, sub ? h('small', { texto: sub }) : null));
      b.addEventListener('click', function () { elegido = String(id); Array.prototype.forEach.call(hoja.querySelectorAll('.op[data-id]'), function (x) { x.classList.toggle('on', x.dataset.id === elegido); x.setAttribute('aria-checked', String(x.dataset.id === elegido)); }); });
      return b;
    }
    var libres = SOLO_DISPONIBLES ? disponibilidad(t) : null;
    if (libres) {
      var nomCom = {}; datos.comunidades.forEach(function (x) { nomCom['c' + x.id] = x.nombre; });
      var si = activos.filter(function (x) { return !libres[x.id]; }), no = activos.filter(function (x) { return libres[x.id]; });
      si.sort(function (a, b) { return (deAqui[b.id] ? 1 : 0) - (deAqui[a.id] ? 1 : 0); });
      primeros = si; otros = no;
      si.forEach(function (x) { lista.appendChild(opcion(x.id, x.nombre, deAqui[x.id] ? 'Libre · suele trabajar aquí' : 'Libre ese día a esa hora')); });
      if (!si.length) lista.appendChild(h('p', { clase: 'nota', texto: 'Nadie está libre a esa hora.' }));
    } else primeros.forEach(function (x) { lista.appendChild(opcion(x.id, x.nombre)); });
    var motivo = function (x) { var m = libres && libres[x.id]; return !m ? null : m.aus ? U.mayus(m.aus) : 'Trabaja de ' + m.desde + ' a ' + m.hasta + (nomCom[m.com] ? ' en ' + nomCom[m.com] : ''); };
    if (libres) {
      var mas = otros.length ? h('div', { hidden: true }, h('p', { clase: 'etq', texto: 'Ocupados a esa hora' }), otros.map(function (x) { return opcion(x.id, x.nombre, motivo(x)); })) : null;
      var verMas = otros.length ? h('button', { type: 'button', clase: 'op', id: 'ver-ocupados', onclick: function () { mas.hidden = false; verMas.remove(); } }, h('i', { clase: 'mas' }), h('span', {}, 'Ver los ocupados (' + otros.length + ')', h('small', { texto: 'Trabajan a esa hora o están de vacaciones' }))) : null;
    } else {
    var mas = otros.length ? h('div', { hidden: primeros.length ? true : null }, primeros.length ? h('p', { clase: 'etq', texto: 'De otras comunidades' }) : null,
      otros.map(function (x) { return opcion(x.id, x.nombre); })) : null;
    var verMas = otros.length && primeros.length ? h('button', { type: 'button', clase: 'op', onclick: function () { mas.hidden = false; verMas.remove(); } }, h('i', { clase: 'mas' }), h('span', {}, 'Otra persona…', h('small', { texto: 'De otra comunidad' }))) : null;
    }
    var nadie = opcion('', 'Sin cubrir', 'Nadie hace este turno ese día');
    // Qué días
    var w = CU.diaSemana(t.fecha), fin = finMes(t.fecha.slice(0, 8) + '01');
    var modo = 'dia';
    var hasta = h('input', { type: 'date', name: 'hasta', min: t.fecha, value: fin, hidden: true });
    var seg = h('div', { clase: 'seg', role: 'radiogroup' });
    [['dia', 'Solo el ' + U.deClave(t.fecha).getDate()], ['semana', 'Todos los ' + (w === 6 || w === 7 ? U.DIAS[w - 1] + 's' : U.DIAS[w - 1] + (U.DIAS[w - 1].slice(-1) === 's' ? '' : 's'))], ['hasta', 'Hasta…']].forEach(function (o) {
      var b = h('button', { type: 'button', clase: o[0] === modo ? 'on' : '', role: 'radio', 'data-m': o[0], texto: o[1] });
      b.addEventListener('click', function () { modo = o[0]; Array.prototype.forEach.call(seg.children, function (x) { x.classList.toggle('on', x.dataset.m === modo); }); hasta.hidden = modo !== 'hasta'; });
      seg.appendChild(b);
    });
    if (!t.puesto) seg.hidden = true;
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    function ids() {
      if (!t.puesto || modo === 'dia') return [t.id];
      var mes = t.fecha.slice(0, 8);
      return (datos.dia || []).filter(function (d) {
        if (String(d.puesto_id) !== String(t.puesto)) return false;
        if (modo === 'semana') return d.fecha.slice(0, 8) === mes && CU.diaSemana(d.fecha) === w;
        return d.fecha >= t.fecha && d.fecha <= (hasta.value || t.fecha);
      }).map(function (d) { return d.id; }).slice(0, 62);
    }
    var guardar = h('button', { type: 'button', clase: 'btn', texto: 'Guardar', onclick: async function () {
      err.hidden = true; guardar.disabled = true;
      try {
        var lst = ids();
        await B.llamar('cambiar_turnos_dia_turnos', { p_ids: lst, p_trabajador: elegido ? Number(elegido) : null });
        await hecho(lst.length === 1 ? 'Turno guardado.' : lst.length + ' turnos guardados.');
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      guardar.disabled = false;
    } });
    var quitar = h('button', { type: 'button', clase: 'btn peligro', texto: 'Quitar este turno (ese día no se hace)', onclick: async function () {
      if (!confirmar('¿Quitar el turno de ' + t.desde + ' a ' + t.hasta + ' del ' + U.fechaLarga(t.fecha) + '? Ese día no saldrá.')) return;
      try { await B.llamar('quitar_turnos_dia_turnos', { p_ids: [t.id] }); await hecho('Turno quitado.'); } catch (e) { alert(B.mensaje(e)); }
    } });
    var hoja = h('div', { clase: 'cm-hoja' },
      h('p', { clase: 'nota', style: 'padding:2px 0 0', texto: com.nombre + ' · ' + U.fechaLarga(t.fecha) + ' · ' + t.desde + ' – ' + t.hasta + (t.nombre ? ' · ' + t.nombre : '') }),
      t.sustituye_a ? h('p', { clase: 'nota', style: 'padding:6px 0 0', texto: 'Le tocaba a ' + nombreTra(t.sustituye_a.slice(1)) + (motivoFalta(t) ? ', que ese día no está' + motivoFalta(t).replace(' · ', ' (') + ').' : ', que ese día no trabaja (vacaciones o permiso).') }) : null,
      err, libres ? h('p', { clase: 'etq', texto: 'Libres a esa hora' }) : primeros.length ? h('p', { clase: 'etq', texto: 'De ' + com.nombre }) : null, lista, verMas, mas, nadie,
      h('p', { clase: 'etq', texto: '¿Qué días?' }), seg, hasta, guardar, quitar);
    U.abrirHoja('¿Quién hace este turno?', hoja);
  }

  // «Usar el horario habitual»: rellena el mes con los turnos de siempre (lo ya preparado no se toca).
  function formPreparar(com) {
    var ini = mesSel, fin = finMes(mesSel), anio = ini.slice(0, 4);
    var guardados = (datos.festivos || []).filter(function (f) { return f.fecha >= ini && f.fecha <= fin; });
    var marcados = {};
    var lista = guardados.slice();
    var ya = guardados.length > 0;
    Object.keys(FESTIVOS_NAC).forEach(function (md) {
      var k = anio + '-' + md;
      if (k >= ini && k <= fin && !guardados.some(function (f) { return f.fecha === k; })) { lista.push({ fecha: k, nombre: FESTIVOS_NAC[md] }); if (!ya) marcados[k] = true; }
    });
    guardados.forEach(function (f) { marcados[f.fecha] = true; });
    var caja = h('div', { clase: 'cm-fest' });
    function pintarFest() {
      caja.innerHTML = '';
      lista.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }).forEach(function (f) {
        var si = !!marcados[f.fecha];
        caja.appendChild(h('button', { type: 'button', clase: 'fest' + (si ? ' si' : ''), role: 'checkbox', 'aria-checked': String(si), onclick: function () { marcados[f.fecha] = !marcados[f.fecha]; pintarFest(); } },
          h('b', { clase: 'ck' }, si ? ic('check', 15) : null), h('span', { texto: U.mayus(U.diaNombre(f.fecha)) + ' ' + U.deClave(f.fecha).getDate() }), h('em', { texto: f.nombre || '' })));
      });
      if (!lista.length) caja.appendChild(h('p', { clase: 'nota', texto: 'Este mes no tiene festivos nacionales.' }));
    }
    pintarFest();
    var nuevo = h('input', { type: 'date', min: ini, max: fin, 'aria-label': 'Otro festivo' });
    var anadir = h('div', { clase: 'cm-otro' }, nuevo, h('button', { type: 'button', clase: 'mini sec', texto: 'Añadir', onclick: function () {
      var k = nuevo.value; if (!k || k < ini || k > fin) return;
      if (!lista.some(function (f) { return f.fecha === k; })) lista.push({ fecha: k, nombre: 'Festivo local' });
      marcados[k] = true; nuevo.value = ''; pintarFest();
    } }));
    var todas = activas().filter(function (x) { return puestosDe(x.id).length; });
    var cual = 'una';
    var seg = h('div', { clase: 'seg', role: 'radiogroup' });
    [['una', 'Solo ' + com.nombre], ['todas', todas.length === 1 ? 'Toda la empresa' : 'Las ' + todas.length + ' comunidades']].forEach(function (o) {
      var b = h('button', { type: 'button', clase: o[0] === cual ? 'on' : '', role: 'radio', 'data-m': o[0], texto: o[1] });
      b.addEventListener('click', function () { cual = o[0]; Array.prototype.forEach.call(seg.children, function (x) { x.classList.toggle('on', x.dataset.m === cual); }); });
      seg.appendChild(b);
    });
    if (todas.length < 2) seg.hidden = true;
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    var boton = h('button', { type: 'button', clase: 'btn', id: 'preparar-mes', onclick: async function () {
      err.hidden = true; boton.disabled = true;
      try {
        var fest = lista.filter(function (f) { return marcados[f.fecha]; }).map(function (f) { return { fecha: f.fecha, nombre: f.nombre }; });
        var r = await B.llamar('preparar_mes_turnos', { p_mes: ini, p_comunidad: cual === 'una' ? Number(com.id) : null, p_festivos: fest });
        await hecho(r.creados ? r.creados + ' turnos preparados.' : 'No faltaba ningún turno: el mes ya estaba preparado.');
        if (NOVEDADES) avisoNovedades(ini, fin, cual === 'una' ? 'c' + com.id : null);
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      boton.disabled = false;
    } }, ic('cal', 20), 'Usar el horario habitual');
    U.abrirHoja(nombreMes(ini), h('div', { clase: 'cm-hoja' },
      h('p', { clase: 'nota', style: 'padding:2px 0 0', texto: 'Se rellenan los días del mes con los turnos de siempre y la persona habitual. Lo que ya esté preparado o cambiado no se toca.' }),
      err, h('p', { clase: 'etq', texto: '¿Qué comunidades?' }), seg,
      h('p', { clase: 'etq', texto: 'Festivos (se hacen como domingo)' }), caja, anadir, boton));
  }

  // Los turnos de una comunidad (una vez): horas, días y quién los hace normalmente.
  function hojaPuestos(com) {
    var editar = puede('editar_cuadrante'), ps = puestosDe(com.id);
    var caja = h('div', { clase: 'card lst', style: 'box-shadow:0 0 0 1px var(--linea)' });
    ps.forEach(function (p) {
      var quien = {}; Object.keys(p.personas || {}).forEach(function (d) { var n = nombreTra(p.personas[d]); (quien[n] = quien[n] || []).push(+d); });
      var txt = Object.keys(quien).map(function (n) { return n + (Object.keys(quien).length > 1 ? ' (' + quien[n].map(function (d) { return DIAS_L[d - 1]; }).join(' ') + ')' : ''); }).join(', ');
      caja.appendChild(h(editar ? 'button' : 'div', { type: editar ? 'button' : null, clase: 'f', onclick: editar ? function () { formPuesto(p, com); } : null },
        h('div', { clase: 't' }, h('b', { texto: p.desde + ' – ' + p.hasta + (p.nombre ? ' · ' + p.nombre : '') }),
          h('span', { texto: textoDiasP(p.dias) + (txt ? ' · ' + txt : ' · sin persona habitual') })),
        editar ? ic('der', 18) : null));
    });
    if (!ps.length) caja.appendChild(h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Sin turnos todavía.' })));
    U.abrirHoja('Turnos de ' + com.nombre, h('div', {},
      h('p', { clase: 'nota', style: 'padding:2px 0 10px', texto: 'Son los turnos de siempre. Con ellos se rellena cada mes; cambiarlos aquí no toca lo que ya está preparado.' }),
      caja, editar ? h('button', { type: 'button', clase: 'btn', onclick: function () { formPuesto(null, com); } }, ic('mas', 20), 'Añadir un turno') : null));
  }

  function formPuesto(p, com) {
    var dias = p ? p.dias.slice() : [1, 2, 3, 4, 5];
    var personas = Object.assign({}, p ? p.personas : {});
    var tras = [['', 'Nadie (sin cubrir)']].concat(datos.trabajadores.filter(function (t) { return t.activo; }).map(function (t) { return [t.id, t.nombre]; }));
    var caja = h('div', { clase: 'dias-elegir' }), quien = h('div', { clase: 'cm-quien' });
    function pintarQuien() {
      quien.innerHTML = '';
      var sel = dias.slice().sort();
      var todos = selector('todos', tras, '');
      todos.addEventListener('change', function () { sel.forEach(function (d) { personas[d] = todos.value || null; }); pintarQuien(); });
      if (sel.length > 1) quien.appendChild(h('label', { clase: 'cm-q todos' }, h('span', { texto: 'Todos' }), todos));
      sel.forEach(function (d) {
        var s = selector('p' + d, tras, personas[d] || '');
        s.addEventListener('change', function () { personas[d] = s.value || null; });
        quien.appendChild(h('label', { clase: 'cm-q' }, h('span', { texto: d === 7 ? 'D y fest.' : U.mayus(U.DIAS[d - 1]) }), s));
      });
    }
    function pintarDias() {
      caja.innerHTML = '';
      DIAS_L.forEach(function (d, i) {
        var si = dias.indexOf(i + 1) >= 0;
        caja.appendChild(h('button', { type: 'button', clase: si ? 'si' : '', 'aria-label': U.DIAS[i], 'aria-pressed': String(si), texto: d, onclick: function () {
          var x = dias.indexOf(i + 1); if (x >= 0) dias.splice(x, 1); else dias.push(i + 1); pintarDias(); pintarQuien();
        } }));
      });
    }
    pintarDias(); pintarQuien();
    var atajos = h('div', { clase: 'atajos' },
      h('button', { type: 'button', texto: 'Lunes a viernes', onclick: function () { dias = [1, 2, 3, 4, 5]; pintarDias(); pintarQuien(); } }),
      h('button', { type: 'button', texto: 'Fin de semana y festivos', onclick: function () { dias = [6, 7]; pintarDias(); pintarQuien(); } }),
      h('button', { type: 'button', texto: 'Todos', onclick: function () { dias = [1, 2, 3, 4, 5, 6, 7]; pintarDias(); pintarQuien(); } }));
    var dejar = p ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Dejar de usar este turno', onclick: async function () {
      if (!confirmar('¿Dejar de usar el turno de ' + p.desde + ' a ' + p.hasta + '? Ya no se pondrá en los meses nuevos; lo ya preparado se queda.')) return;
      try { await B.llamar('guardar_puesto_turnos', { p: Object.assign({}, p, { comunidad_id: com.id, activo: false }) }); await hecho('Turno quitado de los habituales.'); } catch (e) { alert(B.mensaje(e)); }
    } }) : null;
    var form = formulario([
      h('div', { clase: 'cm-horas' }, campo('Entra', entrada('desde', p ? p.desde.padStart(5, '0') : '', 'time')), campo('Sale', entrada('hasta', p ? p.hasta.padStart(5, '0') : '', 'time'))),
      h('div', { clase: 'campo' }, h('span', { texto: 'Qué días' }), caja, atajos, h('small', { texto: 'Los festivos se hacen como el domingo.' })),
      h('div', { clase: 'campo' }, h('span', { texto: 'Quién lo hace normalmente' }), quien),
      campo('Nombre (opcional)', entrada('nombre', p ? p.nombre : '', 'text', { maxlength: 40, placeholder: 'Por ejemplo: Garaje' }), 'Solo si hay dos turnos a la misma hora.')
    ], p ? 'Guardar' : 'Añadir', async function (fm) {
      if (!dias.length || !valor(fm, 'desde') || !valor(fm, 'hasta')) throw new Error('FALTAN_DATOS');
      var per = {}; dias.forEach(function (d) { if (personas[d]) per[d] = Number(personas[d]); });
      await B.llamar('guardar_puesto_turnos', { p: { id: p ? p.id : null, comunidad_id: com.id, nombre: valor(fm, 'nombre') || null,
        desde: valor(fm, 'desde'), hasta: valor(fm, 'hasta'), dias: dias.slice().sort(), personas: per } });
      await hecho(p ? 'Turno guardado.' : 'Turno añadido.');
    }, dejar);
    U.abrirHoja(p ? 'Cambiar turno' : 'Añadir un turno', h('div', {}, h('p', { clase: 'nota', style: 'padding:2px 0 0', texto: com.nombre }), form));
  }

  // =====================================================================
  // Horario fijo
  // =====================================================================
  function fijoVigente(f, k) { return f.desde <= k && (!f.hasta || f.hasta >= k); }
  function pintarHorario() {
    vista.appendChild(h('div', { clase: 'tit' }, h('small', {}, h('button', { type: 'button', clase: 'volver', onclick: function () { ir('cuadrante'); } }, ic('izq', 15), 'Cuadrante'),
      ' · Los turnos de cada semana'), h('h1', { texto: 'Horario semanal' })));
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
    vista.appendChild(TRES_PESTANAS ? h('div', { clase: 'tit' }, h('small', {}, h('button', { type: 'button', clase: 'volver', onclick: function () { ir('personas'); } }, ic('izq', 15), 'Personas')), h('h1', { texto: 'Vacaciones y ausencias' }))
      : pestanaSec('Cambios', 'Ausencias, sustituciones y extras'));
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
  // Novedades (v0.12): vacaciones, bajas, permisos… de tal fecha a tal fecha.
  // =====================================================================
  // «· Vacaciones» detrás de «Le tocaba a…», si se sabe por qué falta.
  function motivoFalta(t) {
    if (!NOVEDADES || !t.sustituye_a) return '';
    var a = (datos.cambios || []).filter(function (c) { return c.tipo === 'ausencia' && 't' + c.trabajador_id === t.sustituye_a && c.desde <= t.fecha && t.fecha <= c.hasta; })[0];
    return a ? ' · ' + NOV[novDe(a)][0] : '';
  }
  function novedades() { return (datos.cambios || []).filter(function (c) { return c.tipo === 'ausencia'; }); }
  function textoFechas(x) {
    if (x.sin_fin) return 'Desde el ' + U.diaMesC(x.desde) + ' · sin fecha de vuelta';
    return U.rangoDias(x.desde, x.hasta);
  }
  // Turnos del cuadrante del mes que deja sin cubrir (de lo leído).
  function turnosQueDeja(x) {
    var a = x.desde > datos.desde ? x.desde : datos.desde, b = x.hasta < datos.hasta ? x.hasta : datos.hasta;
    if (a > b) return [];
    return CU.construir(datos, a, b).turnos.filter(function (t) { return t.id && t.sustituye_a === 't' + x.trabajador_id; });
  }
  function pintarNovedades() {
    vista.appendChild(pestanaSec('Novedades', 'Vacaciones, bajas y permisos'));
    var c = cuerpo();
    if (sinDatos(c)) return;
    var editar = puede('editar_cuadrante'), hoy = U.hoy(), todas = novedades();
    var act = datos.trabajadores.filter(function (x) { return x.activo; });
    var fuera = todas.filter(function (x) { return x.desde <= hoy && hoy <= x.hasta; });
    var fueraIds = {}; fuera.forEach(function (x) { fueraIds[x.trabajador_id] = x; });
    var cuenta = act.filter(function (x) { return !fueraIds[x.id]; }).length;
    // Con quién cuenta hoy.
    var tarjeta = h('div', { clase: 'card nov-hoy', id: 'nov-hoy' },
      h('p', { clase: 'nh-t', texto: 'Hoy cuenta con' }),
      h('p', { clase: 'nh-n' }, h('b', { texto: String(cuenta) }), ' de ' + act.length + ' personas'));
    if (fuera.length) {
      tarjeta.appendChild(h('p', { clase: 'nh-s', texto: fuera.length === 1 ? 'Hoy no está:' : 'Hoy no están:' }));
      fuera.sort(function (a, b) { return nombreTra(a.trabajador_id).localeCompare(nombreTra(b.trabajador_id)); }).forEach(function (x) {
        var n = NOV[novDe(x)];
        tarjeta.appendChild(h('div', { clase: 'nh-f' }, h('b', { texto: nombreTra(x.trabajador_id) }),
          h('span', { clase: 'pill ' + n[1], texto: n[0] }),
          h('small', { texto: x.sin_fin ? 'Sin fecha de vuelta' : x.hasta === hoy ? 'Vuelve mañana' : 'Hasta el ' + U.diaMesC(x.hasta) })));
      });
    } else tarjeta.appendChild(h('p', { clase: 'nh-s', texto: 'Hoy están todos.' }));
    c.appendChild(tarjeta);
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn', id: 'nueva-novedad', onclick: function () { formNovedad(null); } }, ic('mas', 20), 'Apuntar una novedad'));
    c.appendChild(h('div', { clase: 'seg', role: 'tablist' },
      h('button', { type: 'button', role: 'tab', clase: verPasados ? '' : 'on', texto: 'Ahora y próximas', onclick: function () { verPasados = false; pintar(); } }),
      h('button', { type: 'button', role: 'tab', clase: verPasados ? 'on' : '', texto: 'Pasadas', onclick: function () { verPasados = true; pintar(); } })));
    var lista = verPasados
      ? todas.filter(function (x) { return x.hasta < hoy; }).sort(function (a, b) { return a.desde > b.desde ? -1 : 1; })
      : todas.filter(function (x) { return x.hasta >= hoy; }).sort(function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0; });
    if (!lista.length) c.appendChild(h('div', { clase: 'card vacio', texto: verPasados ? 'No hay novedades en el último mes.' : 'No hay novedades: cuenta con todo el equipo.' }));
    lista.forEach(function (x) {
      var n = NOV[novDe(x)], deja = x.hasta >= hoy ? turnosQueDeja(x).filter(function (t) { return t.fecha >= hoy; }).length : 0;
      var ahora = x.desde <= hoy && hoy <= x.hasta;
      c.appendChild(h('button', { type: 'button', clase: 'card cam nov', 'data-id': String(x.id), onclick: function () { detalleNovedad(x); } },
        h('span', { clase: 'ic pill ' + n[1] }, ic('cal', 21)),
        h('div', { clase: 't' }, h('b', { texto: nombreTra(x.trabajador_id) }), h('span', { texto: textoFechas(x) }),
          h('span', { clase: 'nov-pills' }, h('span', { clase: 'pill ' + n[1], texto: n[0] }), ahora ? h('span', { clase: 'pill g', texto: 'Ahora' }) : null),
          deja ? h('em', { clase: 'nov-deja', texto: 'Deja ' + deja + (deja === 1 ? ' turno sin cubrir' : ' turnos sin cubrir') }) : null)));
    });
  }
  function detalleNovedad(x, aviso) {
    var n = NOV[novDe(x)], editar = puede('editar_cuadrante'), hoy = U.hoy();
    var deja = turnosQueDeja(x).filter(function (t) { return t.fecha >= hoy; });
    var lst = h('div', { clase: 'card lst nov-turnos' });
    deja.forEach(function (t) {
      var com = porId(datos.comunidades, t.comunidad.slice(1));
      lst.appendChild(h('button', { type: 'button', clase: 'f', onclick: editar ? function () { elegirPersonaTurno(t, com); } : null },
        h('div', { clase: 't' }, h('b', { texto: U.mayus(U.diaNombre(t.fecha)) + ' ' + U.diaMesC(t.fecha) }), h('span', { texto: (com ? com.nombre : '') + ' · ' + t.desde + ' a ' + t.hasta })),
        editar ? h('span', { clase: 'mini', texto: 'Cubrir' }) : null));
    });
    U.abrirHoja(nombreTra(x.trabajador_id), h('div', { clase: 'cm-hoja' },
      aviso ? h('p', { clase: 'nov-aviso', role: 'alert' }, ic('alerta', 18), h('span', { texto: aviso })) : null,
      h('p', { style: 'margin:6px 0 6px;font-size:17px;color:var(--tinta2)', texto: textoFechas(x) }),
      h('span', { clase: 'pill ' + n[1], texto: n[0] }),
      deja.length ? h('p', { clase: 'etq', texto: deja.length === 1 ? 'Deja este turno sin cubrir' : 'Deja estos ' + deja.length + ' turnos sin cubrir' }) : h('p', { clase: 'nota', texto: 'No deja turnos sin cubrir en el cuadrante preparado.' }),
      deja.length ? lst : null,
      deja.length && editar ? h('p', { clase: 'nota', texto: 'Toque un turno para elegir quién lo hace.' }) : null,
      editar ? h('button', { type: 'button', clase: 'btn sec', texto: 'Cambiar las fechas', onclick: function () { formNovedad(x); } }) : null,
      editar ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Anular esta novedad', onclick: async function () {
        if (!confirmar('¿Anular la novedad de ' + nombreTra(x.trabajador_id) + '? Vuelve a contar en sus turnos.')) return;
        try { await B.llamar('anular_cambio_turnos', { p_id: x.id }); await hecho('Novedad anulada.'); } catch (e) { alert(B.mensaje(e)); }
      } }) : null,
      h('button', { type: 'button', clase: 'btn sec', texto: 'Cerrar', onclick: U.cerrarHoja })));
  }
  function formNovedad(x) {
    var tipo = x ? novDe(x) : 'vacaciones', sinFin = !!(x && x.sin_fin);
    var tras = datos.trabajadores.filter(function (t) { return t.activo || (x && String(t.id) === String(x.trabajador_id)); }).map(function (t) { return [t.id, t.nombre]; });
    var cajaTipos = h('div', { clase: 'opciones nov-tipos' });
    var notaBaja = h('p', { clase: 'nota', texto: 'No apunte la enfermedad ni el diagnóstico: basta con «Baja».' });
    function pintarTipos() {
      cajaTipos.innerHTML = '';
      NOV_ORDEN.forEach(function (k) {
        var n = NOV[k];
        cajaTipos.appendChild(h('button', { type: 'button', clase: 'opcion' + (k === tipo ? ' on' : ''), 'aria-pressed': String(k === tipo), 'data-t': k,
          onclick: function () { tipo = k; pintarTipos(); } }, h('div', {}, h('b', { texto: n[0] }), h('span', { texto: n[2] })), h('i', { clase: 'r' })));
      });
      notaBaja.hidden = tipo !== 'baja';
    }
    pintarTipos();
    var hasta = entrada('hasta', x && !x.sin_fin && x.hasta !== x.desde ? x.hasta : '', 'date');
    var campoHasta = campo('Hasta (último día que falta)', hasta, 'Vacío: solo ese día.');
    var ck = h('input', { type: 'checkbox', name: 'sin_fin' }); ck.checked = sinFin;
    var sinFinOp = h('label', { clase: 'opcion' }, h('div', {}, h('b', { texto: 'Aún no sabe cuándo vuelve' }), h('span', { texto: 'Cuando vuelva, cambie la fecha.' })), ck);
    function verHasta() { campoHasta.hidden = ck.checked; }
    ck.addEventListener('change', verHasta); verHasta();
    U.abrirHoja(x ? 'Cambiar la novedad' : 'Apuntar una novedad', formulario([
      campo('¿Quién?', selector('persona', (x ? [] : [['', 'Elija una persona']]).concat(tras), x ? x.trabajador_id : '')),
      h('div', { clase: 'campo' }, h('span', { texto: '¿Qué tiene?' }), cajaTipos), notaBaja,
      campo('Desde (primer día que falta)', entrada('desde', x ? x.desde : U.hoy(), 'date')),
      campoHasta, sinFinOp
    ], x ? 'Guardar' : 'Apuntar', async function (fm) {
      var quien = valor(fm, 'persona');
      if (!quien) throw new Error('FALTAN_DATOS');
      var r = await B.llamar('guardar_novedad_turnos', { p: { id: x ? x.id : null, trabajador_id: Number(quien), novedad: tipo,
        desde: valor(fm, 'desde') || null, hasta: ck.checked ? null : (valor(fm, 'hasta') || null), sin_fin: ck.checked } });
      var nom = nombreTra(quien), n = r.sin_cubrir || 0;
      await hecho(n ? 'Apuntado.' : 'Apuntado. ' + nom + ' no tenía turnos esos días.');
      if (n) {
        var nx = novedades().filter(function (c) { return String(c.id) === String(r.id); })[0];
        var txt = 'Atención: ' + nom + (n === 1 ? ' tenía 1 turno esos días. Queda sin cubrir.' : ' tenía ' + n + ' turnos esos días. Quedan sin cubrir.');
        if (nx) detalleNovedad(nx, txt); else alert(txt);
      }
    }));
  }
  // Después de «Usar el horario habitual»: quién no puede por una novedad y qué turnos quedan sin cubrir.
  function avisoNovedades(ini, fin, cid) {
    var ts = CU.construir(datos, ini, fin).turnos.filter(function (t) { return t.id && t.sustituye_a && (!cid || t.comunidad === cid); });
    if (!ts.length) return;
    var por = {}, orden = [];
    ts.forEach(function (t) { if (!por[t.sustituye_a]) { por[t.sustituye_a] = []; orden.push(t.sustituye_a); } por[t.sustituye_a].push(t); });
    var lst = h('div', { clase: 'card lst nov-turnos' });
    orden.forEach(function (k) {
      var lista = por[k], m = motivoFalta(lista[0]).replace(' · ', '');
      lst.appendChild(h('div', { clase: 'f' }, h('div', { clase: 't' }, h('b', { texto: nombreTra(k.slice(1)) }),
        h('span', { texto: (m ? m + ' · ' : '') + lista.length + (lista.length === 1 ? ' turno' : ' turnos') + ' (' + (lista.length === 1 ? U.diaMesC(lista[0].fecha) : U.rangoDias(lista[0].fecha, lista[lista.length - 1].fecha).replace(/^Del /, 'del ')) + ')' }))));
    });
    U.abrirHoja('Revise las novedades', h('div', { clase: 'cm-hoja', id: 'aviso-novedades' },
      h('p', { clase: 'nov-aviso', role: 'alert' }, ic('alerta', 18), h('span', { texto: ts.length === 1 ? '1 turno queda sin cubrir porque la persona habitual tiene una novedad.' : ts.length + ' turnos quedan sin cubrir porque la persona habitual tiene una novedad.' })),
      lst,
      h('p', { clase: 'nota', texto: 'Salen en rojo, «Sin cubrir». Tóquelos para elegir quién los hace: primero salen los que están libres.' }),
      h('button', { type: 'button', clase: 'btn', texto: 'Entendido', onclick: U.cerrarHoja })));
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
    vista.appendChild(pestanaSec(TRES_PESTANAS ? 'Comunidades' : 'Clientes', 'Donde trabaja su gente'));
    var c = cuerpo(), editar = puede('editar_cuadrante');
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn', onclick: function () { formCliente(null); } }, ic('mas', 20), TRES_PESTANAS ? 'Añadir una comunidad' : 'Añadir un cliente'));
    var act = datos.comunidades.filter(function (x) { return x.activo; }), arch = datos.comunidades.filter(function (x) { return !x.activo; });
    function fila(com) {
      var url = U.mapa(com);
      return h('div', { clase: 'f cl' + (com.activo ? '' : ' apagada') },
        h('button', { type: 'button', clase: 't', style: 'text-align:left', onclick: function () { if (editar) formCliente(com); else if (url) window.open(url, '_blank', 'noopener'); } },
          h('b', { texto: com.nombre }),
          CLIENTES_SIN_DIRECCION ? null : h('span', {}, ic('pin', 15), com.direccion || 'Sin dirección'),
          com.activo ? h('i', { texto: resumenCliente(com) }) : h('i', { texto: 'Archivado' })),
        url && !CLIENTES_SIN_DIRECCION ? h('a', { clase: 'mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Ver ' + com.nombre + ' en el mapa' }, ic('nav', 20), h('small', { texto: 'Mapa' })) : null);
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
    vista.appendChild(TRES_PESTANAS ? pestanaSec('Personas', 'Quién hace los turnos') : h('div', { clase: 'tit' }, volver(), h('h1', { texto: 'Personas' })));
    var c = cuerpo(), editar = puede('editar_cuadrante');
    if (!TRES_PESTANAS) c.appendChild(h('p', { clase: 'nota', texto: 'Quién hace los turnos. Solo el nombre: la app no necesita más datos.' }));
    // v0.11: las vacaciones y ausencias (la pestaña Cambios de antes) se apuntan desde aquí.
    // v0.15.1: con Novedades en la barra de abajo, sin el botón (en la sección Personas).
    if (TRES_PESTANAS && !(BARRA_SECCION && BARRA_TODAS && NOVEDADES && seccion === 'personas' && INICIO_ABAJO && !PESTANAS_ABAJO)) c.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'ir-ausencias', onclick: function () { ir(NOVEDADES ? 'novedades' : 'cambios'); } }, ic('camb', 20), NOVEDADES ? 'Novedades: vacaciones, bajas y permisos' : 'Vacaciones y ausencias'));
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

  // =====================================================================
  // v0.18 · Icono de la app (solo el dueño). Carlos, 19 dic: «haz en ajuste la opción de subir el ícono».
  // Elige una foto o su logo; la app la encaja (sin recortar) en un cuadrado blanco de 512 px, la sube a la
  // Edge Function «archivos-turnos» (como en SueloPro) y guarda la dirección (guardar_icono_turnos).
  // El manifiesto de la empresa (v0.17) ya la usa. «Quitar» vuelve al icono de Turnos. En false, no sale.
  // =====================================================================
  var ICONO_SUBIR = true;
  var ICONO_T = 'icons/icono-512.png';

  // Encaja la imagen en un cuadrado de 512 px con fondo blanco y un margen, sin recortarla. Devuelve un PNG.
  function prepararIcono(archivo) {
    return new Promise(function (bien, mal) {
      var url = URL.createObjectURL(archivo), img = new Image();
      img.onload = function () {
        try {
          var L = 512, margen = 44, cv = document.createElement('canvas'); cv.width = L; cv.height = L;
          var g = cv.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, L, L);
          var e = Math.min((L - 2 * margen) / img.naturalWidth, (L - 2 * margen) / img.naturalHeight);
          var w = Math.round(img.naturalWidth * e), hh = Math.round(img.naturalHeight * e);
          g.imageSmoothingQuality = 'high';
          g.drawImage(img, Math.round((L - w) / 2), Math.round((L - hh) / 2), w, hh);
          URL.revokeObjectURL(url);
          cv.toBlob(function (b) { b ? bien(b) : mal(new Error('IMAGEN')); }, 'image/png');
        } catch (x) { URL.revokeObjectURL(url); mal(new Error('IMAGEN')); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('IMAGEN')); };
      img.src = url;
    });
  }
  async function subirIcono(blob) {
    var s = await B.cliente.auth.getSession(), t = s && s.data && s.data.session && s.data.session.access_token;
    if (!t) throw new Error('SESION_CADUCADA');
    var r = await fetch(B.url + '/functions/v1/archivos-turnos', { method: 'POST', body: blob,
      headers: { apikey: B.clave, Authorization: 'Bearer ' + t, 'x-tipo': 'icono', 'Content-Type': 'image/png' } });
    var j = {}; try { j = await r.json(); } catch (x) { /* sin JSON */ }
    if (!r.ok || !j.url) throw new Error(j.codigo || 'ERROR_SERVIDOR');
    return j.url;
  }

  function pintarIcono() {
    vista.appendChild(h('div', { clase: 'tit' }, volver(), h('h1', { texto: 'Icono de la app' })));
    var c = cuerpo();
    var nombreApp = (yo.marca && yo.marca.nombre) || yo.empresa.nombre;
    var actual = null, nuevo = null, nuevoUrl = null;
    var img = h('img', { alt: 'Icono de la app', id: 'icono-img', src: ICONO_T });
    var movil = h('div', { clase: 'ico-movil' }, h('div', { clase: 'ico-app' }, img), h('span', { clase: 'ico-nom', texto: nombreApp }));
    var estado = h('p', { clase: 'ico-estado', id: 'icono-estado' });
    var err = h('p', { clase: 'error', hidden: true, id: 'icono-error' });
    var archivo = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/*', id: 'icono-archivo', hidden: true });
    var elegir = h('button', { type: 'button', clase: 'btn', id: 'icono-elegir', texto: 'Elegir una imagen' });
    var guardar = h('button', { type: 'button', clase: 'btn', id: 'icono-guardar', texto: 'Guardar este icono', hidden: true });
    var cancelar = h('button', { type: 'button', clase: 'btn sec', id: 'icono-cancelar', texto: 'Cancelar', hidden: true });
    var quitar = h('button', { type: 'button', clase: 'btn sec', id: 'icono-quitar', texto: 'Quitar el icono', hidden: true });
    function mostrar() {
      img.src = nuevoUrl || actual || ICONO_T;
      estado.textContent = nuevo ? 'Así quedará. Si le gusta, pulse «Guardar este icono».'
        : actual ? 'Este es el icono de su app.' : 'Ahora sale la «T» de Turnos.';
      elegir.hidden = !!nuevo; elegir.textContent = actual ? 'Cambiar la imagen' : 'Elegir una imagen';
      guardar.hidden = cancelar.hidden = !nuevo;
      quitar.hidden = !!nuevo || !actual;
    }
    function soltar() { if (nuevoUrl) URL.revokeObjectURL(nuevoUrl); nuevo = null; nuevoUrl = null; }
    elegir.addEventListener('click', function () { err.hidden = true; archivo.value = ''; archivo.click(); });
    archivo.addEventListener('change', async function () {
      var f = archivo.files && archivo.files[0]; if (!f) return;
      err.hidden = true;
      try { soltar(); nuevo = await prepararIcono(f); nuevoUrl = URL.createObjectURL(nuevo); }
      catch (x) { soltar(); err.textContent = 'Esa imagen no se puede abrir. Pruebe con otra (una foto o un PNG).'; err.hidden = false; }
      mostrar();
    });
    cancelar.addEventListener('click', function () { soltar(); err.hidden = true; mostrar(); });
    guardar.addEventListener('click', async function () {
      err.hidden = true; guardar.disabled = cancelar.disabled = true; guardar.textContent = 'Guardando…';
      try {
        var url = await subirIcono(nuevo);
        actual = (await B.llamar('guardar_icono_turnos', { p_icono: url })).icono;
        soltar(); U.avisar('Icono guardado. Lo verá quien instale la app; en los móviles que ya la tienen, Chrome lo cambia solo en unos días.');
      } catch (x) { err.textContent = B.mensaje(x); err.hidden = false; }
      guardar.disabled = cancelar.disabled = false; guardar.textContent = 'Guardar este icono';
      mostrar();
    });
    quitar.addEventListener('click', async function () {
      if (!confirmar('¿Quitar el icono? Volverá a salir la «T» de Turnos.')) return;
      err.hidden = true; quitar.disabled = true;
      try { actual = (await B.llamar('guardar_icono_turnos', { p_icono: null })).icono; U.avisar('Icono quitado.'); }
      catch (x) { err.textContent = B.mensaje(x); err.hidden = false; }
      quitar.disabled = false; mostrar();
    });
    c.appendChild(h('div', { clase: 'card ico-card' }, movil, estado));
    c.appendChild(h('div', { clase: 'card', style: 'padding:14px 16px 16px' }, err, archivo,
      h('p', { clase: 'nota', texto: 'Es el dibujo que sale en la pantalla del móvil cuando se instala la app. Elija su logo o una foto: la app la encaja en un cuadrado blanco, sin recortarla.' }),
      h('div', { clase: 'ico-botones' }, elegir, guardar, cancelar, quitar)));
    estado.textContent = 'Cargando…';
    B.llamar('icono_turnos').then(function (r) { actual = (r && r.icono) || null; if (!nuevo) mostrar(); },
      function (x) { err.textContent = B.mensaje(x); err.hidden = false; mostrar(); });
    mostrar(); estado.textContent = 'Cargando…';
  }

  // ---------- menú del círculo de arriba ----------
  // v0.13 (Carlos, 19 dic: «como el panel de Suelos La Giralda… le das clic y se va para el menú y que el menú lo muestre
  // en cuadros»): el círculo de arriba abre una pantalla «Menú» con cuadros (dos por fila); tocarlo otra vez vuelve.
  // En false, la hoja con la lista de antes.
  var MENU_CUADROS = true;
  var antesDelMenu = null;
  function menu() {
    if (PERFIL_CORTO) return perfil();
    if (MENU_CUADROS) {
      if (pestana === 'menu') { ir(antesDelMenu || (veCuadrante() ? (TRES_PESTANAS ? 'cuadrante' : 'semana') : 'equipo')); return; }
      antesDelMenu = pestana; ir('menu'); return;
    }
    menuLista();
  }

  // Lo de ajustes (Equipo, Aspecto, Ver como): qué puede abrir esta cuenta.
  function opcionesAjustes() {
    var op = [];
    if (puede('gestionar_equipo')) op.push(['equipo', 'Equipo', 'Quién entra y qué puede hacer', 'users']);
    if (yo.es_dueno) op.push(['aspecto', 'Aspecto', 'Nombre, color y logo de la app', 'pincel']);
    if (yo.es_dueno && ICONO_SUBIR) op.push(['icono', 'Icono de la app', 'El dibujo que sale en el móvil al instalarla', 'imagen']);
    if (ctx.verComo) op.push(['vercomo', 'Ver como…', 'Mirar la app como Dueño, Administración, Encargado o Conserje', 'ojo']);
    return op;
  }

  // El perfil (silueta de arriba): un desplegable pequeño con Ajustes y Cerrar sesión, como en SueloPro.
  function perfil() {
    var viejo = $('perfil-menu');
    if (viejo) { cerrarPerfil(); return; }
    var boton = $('yo'), caja = boton.getBoundingClientRect();
    var pm = h('div', { clase: 'perfil-menu', id: 'perfil-menu', role: 'menu', style: 'top:' + Math.round(caja.bottom + 8) + 'px' },
      h('div', { clase: 'pm-quien' }, h('b', { texto: yo.nombre || '' }), h('span', { texto: (yo.rol || '') + (yo.email ? ' · ' + yo.email : '') })));
    if (opcionesAjustes().length) pm.appendChild(h('button', { type: 'button', clase: 'pm-b', 'data-m': 'ajustes', role: 'menuitem',
      onclick: function () { cerrarPerfil(); ir('ajustes'); } }, ic('ajustes', 20), 'Ajustes'));
    pm.appendChild(h('button', { type: 'button', clase: 'pm-b pm-salir', 'data-m': 'salir', role: 'menuitem',
      onclick: function () { cerrarPerfil(); if (confirmar('¿Cerrar sesión en este móvil?')) ctx.salir(); } }, ic('salir', 20), 'Cerrar sesión'));
    var fondo = h('div', { clase: 'perfil-fondo', id: 'perfil-fondo', onclick: cerrarPerfil });
    document.body.appendChild(fondo); document.body.appendChild(pm);
    boton.setAttribute('aria-expanded', 'true');
  }
  function cerrarPerfil() {
    ['perfil-menu', 'perfil-fondo'].forEach(function (id) { var x = $(id); if (x) x.remove(); });
    if ($('yo')) $('yo').setAttribute('aria-expanded', 'false');
  }

  function pintarAjustes() {
    vista.appendChild(pestanaSec('Ajustes', (yo.marca && yo.marca.nombre) || ''));
    var c = cuerpo();
    var lista = h('div', { clase: 'lst menu card', id: 'ajustes-lista', style: 'padding:2px 16px' }, opcionesAjustes().map(function (o) {
      return h('button', { type: 'button', clase: 'f', 'data-m': o[0], onclick: function () { if (o[0] === 'vercomo') return elegirVista(); ir(o[0]); } },
        h('span', { clase: 'ava' }, ic(o[3], 20)), h('div', { clase: 't' }, h('b', { texto: o[1] }), h('span', { texto: o[2] })), ic('der', 18));
    }));
    c.appendChild(lista);
    c.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));
  }

  function pintarMenu() {
    vista.appendChild(h('div', { clase: 'tit' }, h('small', { texto: (yo.nombre || '') + (yo.rol ? ' · ' + yo.rol : '') }), h('h1', { texto: INICIO_ABAJO ? 'Inicio' : 'Menú' })));
    var c = cuerpo();
    if (veCuadrante() && datos && datos.comunidades) sinDatos(c);
    var hoy = U.hoy(), cuadros = [];
    function cuadro(id, nombre, icono, sub, rojo, ancho) {
      return h('button', { type: 'button', clase: 'mc' + (rojo ? ' rojo' : '') + (ancho ? ' ancho' : ''), 'data-m': id, onclick: function () {
          if (id === 'vercomo') return elegirVista();
          if (id === 'salir') { if (confirmar('¿Salir de su cuenta en este móvil?')) ctx.salir(); return; }
          seccion = id === 'cuadrante' ? 'turnos' : id;
          ir(id); } },
        h('span', { clase: 'mc-ico' }, ic(icono, 26)), h('span', { clase: 'mc-txt' }, h('b', { texto: nombre }), h('small', { texto: sub || '' })));
    }
    if (PESTANA_PREGUNTAR && puede('preguntar')) cuadros.push(cuadro('preguntar', 'Preguntar', 'mic', 'Por voz'));
    if (veCuadrante()) {
      var sin = 0;
      try {
        var cu = CU.construir(datos, hoy.slice(0, 8) + '01', finMes(hoy.slice(0, 8) + '01'));
        sin = cu.turnos.filter(function (t) { return t.id && !t.trabajador; }).length;
      } catch (e) { sin = 0; }
      var act = (datos.trabajadores || []).filter(function (x) { return x.activo; });
      var fuera = {};
      if (NOVEDADES) novedades().forEach(function (x) { if (x.desde <= hoy && hoy <= x.hasta) fuera[x.trabajador_id] = true; });
      var nFuera = Object.keys(fuera).length;
      var nCom = activas().length;
      if (TRES_PESTANAS) {
        cuadros.push(cuadro('cuadrante', 'Turnos', 'cal', sin ? (sin === 1 ? 'Falta 1 por cubrir' : 'Faltan ' + sin + ' por cubrir') : 'Todo cubierto', !!sin));
        if (NOVEDADES) cuadros.push(cuadro('novedades', 'Novedades', 'alerta', nFuera ? (nFuera === 1 ? 'Hoy falta 1 persona' : 'Hoy faltan ' + nFuera + ' personas') : 'Hoy están todos'));
        cuadros.push(cuadro('personas', 'Personas', 'user', act.length === 1 ? '1 persona' : act.length + ' personas'));
        cuadros.push(cuadro('clientes', 'Comunidades', 'edif', nCom === 1 ? '1 comunidad' : nCom + ' comunidades'));
      } else {
        cuadros.push(cuadro('semana', SEMANA_COMPLETA ? 'Semana' : 'Hoy', 'cal', ''), cuadro('cuadrante', 'Cuadrante', 'grid', sin ? 'Faltan ' + sin + ' por cubrir' : '', !!sin),
          cuadro('cambios', 'Cambios', 'camb', ''), cuadro('clientes', 'Clientes', 'edif', nCom + ' comunidades'), cuadro('personas', 'Personas', 'user', act.length + ' personas'));
      }
    }
    if (!PERFIL_CORTO && puede('gestionar_equipo')) cuadros.push(cuadro('equipo', 'Equipo', 'users', 'Quién entra en la app'));
    if (!PERFIL_CORTO && yo.es_dueno) cuadros.push(cuadro('aspecto', 'Aspecto', 'pincel', 'Nombre, color y logo'));
    if (!PERFIL_CORTO && ctx.verComo) cuadros.push(cuadro('vercomo', 'Ver como…', 'ojo', 'La app de cada rol'));
    var rejilla = h('div', { clase: 'menu-cuadros', id: 'menu-cuadros' }, cuadros);
    if (cuadros.length % 2) rejilla.lastChild.classList.add('ancho');
    if (!PERFIL_CORTO) rejilla.appendChild(cuadro('salir', 'Salir', 'salir', yo.email || '', false, true));
    c.appendChild(rejilla);
    c.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));
  }

  function menuLista() {
    var op = [];
    if (puede('gestionar_equipo')) op.push(['equipo', 'Equipo', 'Quién entra y qué puede hacer', 'users']);
    if (veCuadrante() && !TRES_PESTANAS) op.push(['personas', 'Personas', 'Quién hace los turnos', 'user']);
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
    // v0.10.16: la versión, al final del menú del perfil (antes arriba, en la cabecera).
    U.abrirHoja(yo.nombre, h('div', {}, h('p', { clase: 'nota', style: 'padding:2px 0 8px', texto: (yo.rol || '') + ' · ' + ((yo.marca && yo.marca.nombre) || '') }), lista,
      h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' })));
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

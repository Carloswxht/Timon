/* Turnos · panel del dueño: comunidades, personas, horario fijo, cambios y equipo con roles.
   Todo pasa por las funciones *_turnos de la base; aquí no se decide quién puede qué. */
(function () {
  'use strict';

  var B = window.TurnosBase, CU = window.TurnosCuadrante, M = window.TurnosMarca;
  var $ = function (id) { return document.getElementById(id); };
  var contenido = $('contenido');
  var DIAS_CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  var DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var FRANJAS = [['manana', 'Mañana'], ['tarde', 'Tarde'], ['noche', 'Noche']];
  var PERMISOS = { preguntar: 'Preguntar por voz en la app', ver_cuadrante: 'Ver el cuadrante en el panel',
    editar_cuadrante: 'Cambiar el cuadrante', gestionar_equipo: 'Gestionar el equipo y los roles' };
  var MOTIVOS = { vacaciones: 'de vacaciones', permiso: 'con permiso', ausencia: 'ausente' };

  var yo = null, datos = null, pestana = 'semana', lunes = null;
  var COLORES = [['#1F4E99', 'Azul'], ['#1E7B4F', 'Verde'], ['#0F6B6B', 'Verde azulado'], ['#8A1C2B', 'Granate'],
    ['#7A4A1E', 'Marrón'], ['#4B3B8F', 'Morado'], ['#3D4A5C', 'Pizarra'], ['#15171A', 'Negro']];
  var partesMarca = { avatar: document.querySelector('.barra .avatar'), titulo: document.querySelector('.barra .marca strong') };
  var marcaEnlace = null, marcaDeCuenta = false;   // la de la cuenta manda sobre la del enlace
  function ponerMarca(marca) { if (!marca) return; marcaDeCuenta = true; M.aplicar(marca, partesMarca); document.title = marca.nombre + ' · Panel'; M.guardar(marca); }
  function mostrarMarca(m) { if (m) { M.aplicar(m, partesMarca); document.title = m.nombre + ' · Panel'; } }
  function tituloEntrar() { var t = document.getElementById('titulo-entrar'); if (t) t.textContent = 'Panel de ' + (marcaEnlace ? marcaEnlace.nombre : 'Turnos'); }
  // Con el enlace de la empresa (/panel/?e=SLUG), su imagen antes de entrar; sin él, la última usada en este móvil.
  if (M.enlace()) {
    M.delEnlace(B).then(function (m) {
      if (marcaDeCuenta) return;
      if (m) { marcaEnlace = m; M.guardar(m); }
      mostrarMarca(m || M.guardada()); tituloEntrar();
    });
  } else mostrarMarca(M.guardada());

  // ---------- utilidades ----------
  function h(etiqueta, attrs) {
    var e = document.createElement(etiqueta);
    attrs = attrs || {};
    for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'texto') e.textContent = attrs[k];
      else if (k === 'clase') e.className = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
    }
    return e;
  }
  function hoyClave() { return CU.clave(new Date()); }
  function deClave(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fechaLarga(k) { var d = deClave(k); return DIAS[(d.getDay() + 6) % 7] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; }
  function fechaCorta(k) { var d = deClave(k); return d.getDate() + ' de ' + MESES[d.getMonth()]; }
  function mayus(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function lunesDe(k) { return CU.sumar(k, 1 - CU.diaSemana(k)); }
  function puede(p) { return !!yo && (yo.es_dueno || (yo.permisos || []).indexOf(p) >= 0); }
  function avisar(txt) {
    var a = $('aviso'); a.textContent = txt; a.hidden = false;
    clearTimeout(avisar.t); avisar.t = setTimeout(function () { a.hidden = true; }, 2600);
  }
  function porId(lista, id) { for (var i = 0; i < (lista || []).length; i++) if (String(lista[i].id) === String(id)) return lista[i]; return null; }
  function nombreCom(id) { var c = porId(datos.comunidades, id); return c ? c.nombre : '—'; }
  function nombreTra(id) { var t = porId(datos.trabajadores, id); return t ? t.nombre : '—'; }
  function textoDias(dias) {
    var s = (dias || []).slice().sort().join(',');
    if (s === '1,2,3,4,5') return 'de lunes a viernes';
    if (s === '6,7') return 'sábados y domingos';
    if (s === '1,2,3,4,5,6,7') return 'todos los días';
    return (dias || []).map(function (d) { return DIAS[d - 1]; }).join(', ');
  }
  function horario(f) { var F = CU.franjas(datos && datos.franjas); return F[f].desde + '–' + F[f].hasta; }
  function nombreFranja(f) { return { manana: 'Mañana', tarde: 'Tarde', noche: 'Noche' }[f] || ''; }
  function rango(desde, hasta) { return desde === hasta ? 'el ' + fechaLarga(desde) : 'del ' + fechaCorta(desde) + ' al ' + fechaCorta(hasta); }

  // ---------- hoja (formularios) ----------
  function abrirHoja(titulo, cuerpo) {
    $('hoja-titulo').textContent = titulo;
    var c = $('hoja-cuerpo'); c.innerHTML = ''; c.appendChild(cuerpo);
    $('hoja').hidden = false;
    var primero = c.querySelector('input, select'); if (primero && window.innerWidth > 700) primero.focus();
  }
  function cerrarHoja() { $('hoja').hidden = true; }
  $('hoja').addEventListener('click', function (e) { if (e.target === $('hoja')) cerrarHoja(); });

  function campo(etiqueta, control, ayuda) { return h('label', { clase: 'campo' }, h('span', { texto: etiqueta }), control, ayuda ? h('small', { texto: ayuda }) : null); }
  function entrada(nombre, valor, tipo, extra) {
    var e = h('input', Object.assign({ name: nombre, type: tipo || 'text', autocomplete: 'off' }, extra || {}));
    if (valor != null) e.value = valor;
    return e;
  }
  function selector(nombre, opciones, valor) {
    var s = h('select', { name: nombre });
    opciones.forEach(function (o) { var op = h('option', { value: o[0], texto: o[1] }); if (String(o[0]) === String(valor == null ? '' : valor)) op.selected = true; s.appendChild(op); });
    return s;
  }
  // Formulario con su botón de guardar, que muestra los errores de la base sin cerrar.
  function formulario(campos, textoBoton, alGuardar, extras) {
    var err = h('p', { clase: 'error', hidden: true });
    var boton = h('button', { type: 'submit', clase: 'boton ancho', texto: textoBoton });
    var f = h('form', { novalidate: true }, err, campos, boton,
      h('div', { clase: 'acciones', style: 'margin-top:10px' }, h('button', { type: 'button', clase: 'boton sec', texto: 'Cancelar', onclick: cerrarHoja }), extras || null));
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true;
      try { await alGuardar(f); } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      boton.disabled = false;
    });
    return f;
  }
  function valor(f, nombre) { var e = f.elements[nombre]; return e ? e.value.trim() : ''; }
  async function hecho(texto) { cerrarHoja(); avisar(texto); await recargar(); }

  // ---------- entrar ----------
  function pantallaEntrar(mensajeInicial) {
    $('pestanas').hidden = true; $('salir').hidden = true; $('empresa').textContent = 'de autonomIA Lab';
    var err = h('p', { clase: 'error', hidden: !mensajeInicial, texto: mensajeInicial || '' });
    var correo = entrada('correo', '', 'email', { autocomplete: 'username', inputmode: 'email' });
    var clave = entrada('clave', '', 'password', { autocomplete: 'current-password' });
    var boton = h('button', { type: 'submit', clase: 'boton ancho', texto: 'Entrar' });
    var f = h('form', { novalidate: true }, err, campo('Correo', correo), campo('Contraseña', clave), boton);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true;
      var r = await B.cliente.auth.signInWithPassword({ email: B.limpiarCorreo(correo.value), password: clave.value });
      boton.disabled = false;
      if (r.error) { err.textContent = B.mensaje(r.error); err.hidden = false; return; }
      arrancar();
    });
    var olvido = h('button', { type: 'button', clase: 'enlace', texto: 'He olvidado mi contraseña', onclick: async function () {
      var c = B.limpiarCorreo(correo.value);
      if (!c) { err.textContent = 'Escriba primero su correo arriba.'; err.hidden = false; return; }
      var r = await B.cliente.auth.resetPasswordForEmail(c, { redirectTo: M.conEnlace(location.origin + location.pathname) });
      if (r.error) { err.textContent = B.mensaje(r.error); err.hidden = false; return; }
      err.hidden = true; avisar('Le hemos enviado un correo para poner una contraseña nueva.');
    } });
    contenido.innerHTML = '';
    contenido.appendChild(h('div', { clase: 'entrar' }, h('h1', { id: 'titulo-entrar', texto: 'Panel de ' + (marcaEnlace ? marcaEnlace.nombre : 'Turnos') }),
      h('p', { clase: 'intro', texto: 'Comunidades, personas, horarios y cambios de su empresa.' }), f, olvido));
  }

  // Enlace del correo de «contraseña nueva»: ?token_hash=…&type=recovery
  async function enlaceDeCorreo() {
    var q = new URLSearchParams(location.search);
    if (!q.get('token_hash')) return false;
    var r = await B.cliente.auth.verifyOtp({ token_hash: q.get('token_hash'), type: q.get('type') || 'recovery' });
    history.replaceState(null, '', M.conEnlace(location.pathname));
    if (r.error) { pantallaEntrar('El enlace ha caducado o ya se usó. Pida otro con «He olvidado mi contraseña».'); return true; }
    var clave = entrada('clave', '', 'password', { autocomplete: 'new-password' });
    var err = h('p', { clase: 'error', hidden: true });
    var f = h('form', { novalidate: true }, err, campo('Contraseña nueva', clave, 'Al menos 8 caracteres.'),
      h('button', { type: 'submit', clase: 'boton ancho', texto: 'Guardar y entrar' }));
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (clave.value.length < 8) { err.textContent = 'La contraseña debe tener al menos 8 caracteres.'; err.hidden = false; return; }
      var u = await B.cliente.auth.updateUser({ password: clave.value });
      if (u.error) { err.textContent = B.mensaje(u.error); err.hidden = false; return; }
      avisar('Contraseña guardada.'); arrancar();
    });
    contenido.innerHTML = '';
    contenido.appendChild(h('div', { clase: 'entrar' }, h('h1', { texto: 'Contraseña nueva' }), f));
    return true;
  }

  $('salir').addEventListener('click', async function () { await B.cliente.auth.signOut(); yo = null; pantallaEntrar(); });

  // ---------- arranque ----------
  async function arrancar() {
    var s = await B.cliente.auth.getSession();
    if (!s.data.session) return pantallaEntrar();
    try { yo = await B.llamar('yo_turnos'); } catch (e) { return pantallaEntrar(B.mensaje(e)); }
    $('salir').hidden = false;
    if (!yo || yo.otra_cuenta) { contenido.innerHTML = ''; contenido.appendChild(h('p', { clase: 'error', texto: 'Esta cuenta no es de esta app.' })); return; }
    if (!yo.activo) { contenido.innerHTML = ''; contenido.appendChild(h('p', { clase: 'error', texto: B.mensaje('CUENTA_DESACTIVADA') })); return; }
    ponerMarca(yo.marca);
    $('empresa').textContent = 'Panel · ' + yo.nombre;
    document.querySelector('[data-p="aspecto"]').hidden = !yo.es_dueno;
    if (!puede('ver_cuadrante') && !puede('editar_cuadrante') && !puede('gestionar_equipo')) {
      contenido.innerHTML = '';
      contenido.appendChild(h('div', { clase: 'entrar' }, h('h1', { texto: 'Su cuenta es para preguntar' }),
        h('p', { clase: 'intro', texto: 'Abra la app y pregunte en voz alta por los turnos.' }), h('a', { clase: 'boton ancho', href: M.conEnlace('../'), texto: 'Abrir la app' })));
      return;
    }
    $('pestanas').hidden = false;
    document.querySelector('[data-p="equipo"]').hidden = !puede('gestionar_equipo');
    if (!puede('ver_cuadrante') && !puede('editar_cuadrante')) pestana = 'equipo';
    lunes = lunesDe(hoyClave());
    await recargar();
  }

  Array.prototype.forEach.call(document.querySelectorAll('#pestanas button'), function (b) {
    b.addEventListener('click', function () { pestana = b.dataset.p; window.scrollTo(0, 0); pintar(); });
  });

  async function recargar() {
    try {
      if (pestana === 'equipo' && !puede('ver_cuadrante') && !puede('editar_cuadrante')) { datos = { comunidades: [], trabajadores: [], fijos: [], cambios: [] }; }
      else {
        var hoy = hoyClave();
        var desde = lunes < CU.sumar(hoy, -31) ? lunes : CU.sumar(hoy, -31);
        var hasta = CU.sumar(desde, 93);
        if (CU.sumar(lunes, 6) > hasta) { desde = lunes; hasta = CU.sumar(lunes, 93); }
        datos = await B.llamar('datos_turnos', { p_desde: desde, p_hasta: hasta });
        datos.desde = desde; datos.hasta = hasta;
      }
      pintar();
    } catch (e) {
      if (/SESION_CADUCADA/.test(e.codigo || '')) { await B.cliente.auth.signOut(); return pantallaEntrar(B.mensaje(e)); }
      contenido.innerHTML = ''; contenido.appendChild(h('p', { clase: 'error', texto: B.mensaje(e) }));
      contenido.appendChild(h('button', { clase: 'boton sec', texto: 'Reintentar', onclick: recargar }));
    }
  }

  function pintar() {
    Array.prototype.forEach.call(document.querySelectorAll('#pestanas button'), function (b) { b.classList.toggle('activa', b.dataset.p === pestana); });
    contenido.innerHTML = '';
    ({ semana: pintarSemana, fijos: pintarFijos, cambios: pintarCambios, comunidades: pintarComunidades,
      personas: pintarPersonas, equipo: pintarEquipo, aspecto: pintarAspecto })[pestana]();
  }

  function sinDatos() {
    if (datos.comunidades.length) return null;
    var caja = h('div', { clase: 'bloque', style: 'padding:16px' },
      h('h2', { texto: 'Empiece por aquí' }),
      h('p', { clase: 'intro', texto: 'Añada las comunidades y las personas, y después su horario fijo. Los cambios del día a día se apuntan en «Cambios».' }));
    if (yo.es_dueno) caja.appendChild(h('button', { clase: 'boton sec', texto: 'Cargar el cuadrante de ejemplo', onclick: async function () {
      if (!confirm('Se cargarán 5 comunidades, 10 personas y sus turnos de ejemplo. Podrá cambiarlos o archivarlos después. ¿Seguir?')) return;
      try { await B.llamar('cargar_ejemplo_turnos'); avisar('Ejemplo cargado.'); await recargar(); } catch (e) { alert(B.mensaje(e)); }
    } }));
    return caja;
  }

  // ---------- semana ----------
  function pintarSemana() {
    var vacio = sinDatos(); if (vacio) { contenido.appendChild(vacio); return; }
    var domingo = CU.sumar(lunes, 6);
    if (lunes < datos.desde || domingo > datos.hasta) { recargar(); return; }
    var c = CU.construir(datos, lunes, domingo);
    var huecos = c.turnos.filter(function (t) { return !t.trabajador; });
    var hoy = hoyClave();
    contenido.appendChild(h('div', { clase: 'nav-semana' },
      h('button', { clase: 'mini', texto: '‹ Anterior', 'aria-label': 'Semana anterior', onclick: function () { lunes = CU.sumar(lunes, -7); pintarSemana2(); } }),
      h('strong', { texto: deClave(lunes).getMonth() === deClave(domingo).getMonth() ? deClave(lunes).getDate() + '–' + fechaCorta(domingo) : fechaCorta(lunes) + ' – ' + fechaCorta(domingo) }),
      h('button', { clase: 'mini', texto: 'Siguiente ›', 'aria-label': 'Semana siguiente', onclick: function () { lunes = CU.sumar(lunes, 7); pintarSemana2(); } })));
    contenido.appendChild(h('div', { clase: 'resumen' },
      h('div', { clase: 'dato' }, h('b', { texto: String(c.turnos.length) }), h('span', { texto: 'turnos' })),
      h('div', { clase: 'dato' + (huecos.length ? ' alerta' : '') }, h('b', { texto: String(huecos.length) }), h('span', { texto: huecos.length === 1 ? 'hueco sin cubrir' : 'huecos sin cubrir' })),
      h('div', { clase: 'dato' }, h('b', { texto: String(c.comunidades.length) }), h('span', { texto: 'comunidades' }))));
    if (lunes !== lunesDe(hoy)) contenido.appendChild(h('div', { clase: 'acciones' }, h('button', { clase: 'mini', texto: 'Volver a esta semana', onclick: function () { lunes = lunesDe(hoy); pintarSemana2(); } })));
    for (var k = lunes; k <= domingo; k = CU.sumar(k, 1)) {
      var delDia = c.turnos.filter(function (t) { return t.fecha === k; });
      contenido.appendChild(h('h3', { clase: 'dia', texto: k === hoy ? 'Hoy, ' + fechaLarga(k) : mayus(fechaLarga(k)) }));
      if (!delDia.length) { contenido.appendChild(h('p', { clase: 'nota', texto: 'Sin turnos.' })); continue; }
      c.comunidades.forEach(function (com) {
        var ts = delDia.filter(function (t) { return t.comunidad === com.id; });
        if (!ts.length) return;
        contenido.appendChild(h('div', { clase: 'bloque' }, h('h3', { texto: com.nombre }), ts.map(function (t) {
          var quien = t.trabajador ? porId(c.trabajadores, t.trabajador).nombre : null;
          var antes = t.sustituye_a ? porId(c.trabajadores, t.sustituye_a).nombre : null;
          return h('div', { clase: 'fila' },
            h('div', { clase: 'franja' }, h('b', { texto: nombreFranja(t.franja) }), c.franjas[t.franja].desde + '–' + c.franjas[t.franja].hasta),
            h('div', { clase: 'principal' },
              quien ? h('b', { texto: quien }) : h('b', { clase: 'hueco', texto: 'Sin cubrir' }),
              antes ? h('span', { clase: 'detalle', texto: (quien ? 'Cubre a ' : 'Le tocaba a ') + antes }) : null));
        })));
      });
    }
  }
  function pintarSemana2() { window.scrollTo(0, 0); pintar(); }

  // ---------- horario fijo ----------
  function pintarFijos() {
    var vacio = sinDatos(); if (vacio) { contenido.appendChild(vacio); return; }
    var editar = puede('editar_cuadrante');
    contenido.appendChild(h('h1', { texto: 'Horario fijo' }));
    contenido.appendChild(h('p', { clase: 'intro', texto: 'El cuadrante de siempre. Las vacaciones, bajas y sustituciones se apuntan en «Cambios».' }));
    if (editar) contenido.appendChild(h('div', { clase: 'acciones' }, h('button', { clase: 'boton', texto: 'Añadir turno fijo', onclick: function () { formFijo(null); } })));
    datos.comunidades.filter(function (c) { return c.activo; }).forEach(function (com) {
      var fs = datos.fijos.filter(function (f) { return String(f.comunidad_id) === String(com.id); })
        .sort(function (a, b) { return a.franja === b.franja ? a.dias[0] - b.dias[0] : { manana: 1, tarde: 2, noche: 3 }[a.franja] - { manana: 1, tarde: 2, noche: 3 }[b.franja]; });
      contenido.appendChild(h('div', { clase: 'bloque' }, h('h3', { texto: com.nombre }),
        fs.length ? fs.map(function (f) {
          return h('div', { clase: 'fila' },
            h('div', { clase: 'franja' }, h('b', { texto: nombreFranja(f.franja) }), horario(f.franja)),
            h('div', { clase: 'principal' },
              f.trabajador_id ? h('b', { texto: nombreTra(f.trabajador_id) }) : h('b', { clase: 'hueco', texto: 'Sin asignar' }),
              h('span', { clase: 'detalle', texto: textoDias(f.dias) + (f.hasta ? ', hasta el ' + fechaCorta(f.hasta) : '') + (f.desde > hoyClave() ? ', desde el ' + fechaCorta(f.desde) : '') })),
            editar ? h('button', { clase: 'mini', texto: 'Cambiar', onclick: function () { formFijo(f); } }) : null);
        }) : h('div', { clase: 'fila' }, h('span', { clase: 'nota', texto: 'Sin turnos fijos.' }))));
    });
  }

  function formFijo(f) {
    var dias = f ? f.dias.slice() : [1, 2, 3, 4, 5];
    var caja = h('div', { clase: 'dias' });
    function pintarDias() {
      caja.innerHTML = '';
      DIAS_CORTOS.forEach(function (d, i) {
        caja.appendChild(h('button', { type: 'button', clase: dias.indexOf(i + 1) >= 0 ? 'si' : '', 'aria-label': DIAS[i], 'aria-pressed': String(dias.indexOf(i + 1) >= 0), texto: d, onclick: function () {
          var p = dias.indexOf(i + 1); if (p >= 0) dias.splice(p, 1); else dias.push(i + 1); pintarDias();
        } }));
      });
    }
    pintarDias();
    var atajos = h('div', { clase: 'atajos' },
      h('button', { type: 'button', clase: 'mini', texto: 'Lunes a viernes', onclick: function () { dias = [1, 2, 3, 4, 5]; pintarDias(); } }),
      h('button', { type: 'button', clase: 'mini', texto: 'Fin de semana', onclick: function () { dias = [6, 7]; pintarDias(); } }),
      h('button', { type: 'button', clase: 'mini', texto: 'Todos', onclick: function () { dias = [1, 2, 3, 4, 5, 6, 7]; pintarDias(); } }));
    var coms = datos.comunidades.filter(function (c) { return c.activo || (f && String(c.id) === String(f.comunidad_id)); }).map(function (c) { return [c.id, c.nombre]; });
    var tras = [['', 'Sin asignar (queda como hueco)']].concat(datos.trabajadores.filter(function (t) { return t.activo || (f && String(t.id) === String(f.trabajador_id)); }).map(function (t) { return [t.id, t.nombre]; }));
    var form = formulario([
      campo('Comunidad', selector('comunidad', coms, f ? f.comunidad_id : '')),
      campo('Turno', selector('franja', FRANJAS.map(function (x) { return [x[0], x[1] + ' (' + horario(x[0]) + ')']; }), f ? f.franja : 'manana')),
      h('div', { clase: 'campo' }, h('span', { texto: 'Días' }), caja, atajos),
      campo('Persona', selector('persona', tras, f ? f.trabajador_id : '')),
      campo('Desde', entrada('desde', f ? f.desde : hoyClave(), 'date')),
      campo('Hasta (opcional)', entrada('hasta', f ? f.hasta : '', 'date'), 'Déjelo vacío si es para siempre.')
    ], f ? 'Guardar' : 'Añadir', async function (fm) {
      if (!dias.length) throw new Error('FALTAN_DATOS');
      await B.llamar('guardar_turno_fijo_turnos', { p: { id: f ? f.id : null, comunidad_id: valor(fm, 'comunidad'), franja: valor(fm, 'franja'),
        dias: dias.slice().sort(), trabajador_id: valor(fm, 'persona') || null, desde: valor(fm, 'desde') || null, hasta: valor(fm, 'hasta') || null } });
      await hecho('Horario guardado.');
    }, f ? h('button', { type: 'button', clase: 'boton peligro', texto: 'Quitar este turno', onclick: async function () {
      if (!confirm('¿Quitar este turno fijo del cuadrante?')) return;
      try { await B.llamar('quitar_turno_fijo_turnos', { p_id: f.id }); await hecho('Turno quitado.'); } catch (e) { alert(B.mensaje(e)); }
    } }) : null);
    abrirHoja(f ? 'Cambiar turno fijo' : 'Añadir turno fijo', form);
  }

  // ---------- cambios ----------
  function textoCambio(c) {
    var fr = c.franja ? ' por la ' + { manana: 'mañana', tarde: 'tarde', noche: 'noche' }[c.franja] : '';
    if (c.tipo === 'ausencia') return nombreTra(c.trabajador_id) + ' está ' + MOTIVOS[c.motivo || 'ausencia'] + ' ' + rango(c.desde, c.hasta) + '.';
    if (c.tipo === 'cubre') return nombreTra(c.trabajador_id) + ' hace el turno de ' + nombreCom(c.comunidad_id) + fr + ' ' + rango(c.desde, c.hasta) + '.';
    if (c.tipo === 'extra') return 'Turno extra de ' + nombreTra(c.trabajador_id) + ' en ' + nombreCom(c.comunidad_id) + fr + ' ' + rango(c.desde, c.hasta) + '.';
    return 'Sin turno en ' + nombreCom(c.comunidad_id) + (fr || ' en todo el día') + ' ' + rango(c.desde, c.hasta) + '.';
  }

  function pintarCambios() {
    var vacio = sinDatos(); if (vacio) { contenido.appendChild(vacio); return; }
    var editar = puede('editar_cuadrante'), hoy = hoyClave();
    contenido.appendChild(h('h1', { texto: 'Cambios' }));
    contenido.appendChild(h('p', { clase: 'intro', texto: 'Vacaciones, permisos, quién cubre a quién, turnos extra y días sin servicio. La app los tiene en cuenta al contestar.' }));
    if (editar) contenido.appendChild(h('div', { clase: 'acciones' }, h('button', { clase: 'boton', texto: 'Apuntar un cambio', onclick: formCambio })));
    var actuales = datos.cambios.filter(function (c) { return c.hasta >= hoy; }).sort(function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0; });
    var pasados = datos.cambios.filter(function (c) { return c.hasta < hoy; }).sort(function (a, b) { return a.desde > b.desde ? -1 : 1; });
    function lista(titulo, cs) {
      contenido.appendChild(h('div', { clase: 'bloque' }, h('h3', { texto: titulo }),
        cs.length ? cs.map(function (c) {
          return h('div', { clase: 'fila' }, h('div', { clase: 'principal' }, h('span', { texto: textoCambio(c) })),
            editar && c.hasta >= hoy ? h('button', { clase: 'mini', texto: 'Anular', onclick: async function () {
              if (!confirm('¿Anular este cambio?\n\n' + textoCambio(c))) return;
              try { await B.llamar('anular_cambio_turnos', { p_id: c.id }); avisar('Cambio anulado.'); await recargar(); } catch (e) { alert(B.mensaje(e)); }
            } }) : null);
        }) : h('div', { clase: 'fila' }, h('span', { clase: 'nota', texto: 'Ninguno.' }))));
    }
    lista('Ahora y próximos', actuales);
    if (pasados.length) lista('Último mes', pasados);
  }

  function formCambio() {
    var tipo = 'ausencia';
    var coms = datos.comunidades.filter(function (c) { return c.activo; }).map(function (c) { return [c.id, c.nombre]; });
    var tras = datos.trabajadores.filter(function (t) { return t.activo; }).map(function (t) { return [t.id, t.nombre]; });
    var tipos = [['ausencia', 'Alguien falta', 'Vacaciones, permiso u otra ausencia'], ['cubre', 'Alguien cubre un turno', 'Hace el turno de otro'],
      ['extra', 'Turno extra', 'Un turno que no está en el horario fijo'], ['sin_turno', 'Día sin turno', 'Esa comunidad no tiene servicio']];
    var cajaTipos = h('div', { clase: 'opciones' });
    var zona = h('div');
    function pintarTipos() {
      cajaTipos.innerHTML = '';
      tipos.forEach(function (t) {
        var r = h('input', { type: 'radio', name: 'tipo', value: t[0] }); r.checked = t[0] === tipo;
        r.addEventListener('change', function () { tipo = t[0]; pintarTipos(); pintarZona(); });
        cajaTipos.appendChild(h('label', { clase: 'opcion' + (t[0] === tipo ? ' si' : '') }, r, h('span', {}, h('b', { texto: t[1] }), h('span', { clase: 'detalle', texto: ' · ' + t[2] }))));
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
        zona.appendChild(campo('Comunidad', selector('comunidad', coms)));
        zona.appendChild(campo('Turno', selector('franja', (tipo === 'sin_turno' ? [['', 'Todo el día']] : []).concat(FRANJAS.map(function (x) { return [x[0], x[1] + ' (' + horario(x[0]) + ')']; })))));
      }
      zona.appendChild(campo('Desde', entrada('desde', hoyClave(), 'date')));
      zona.appendChild(campo('Hasta', entrada('hasta', '', 'date'), 'Vacío: solo ese día.'));
    }
    pintarTipos(); pintarZona();
    var form = formulario([h('div', { clase: 'campo' }, h('span', { texto: 'Qué pasa' }), cajaTipos), zona], 'Apuntar', async function (fm) {
      await B.llamar('guardar_cambio_turnos', { p: { tipo: tipo, trabajador_id: valor(fm, 'persona') || null, comunidad_id: valor(fm, 'comunidad') || null,
        franja: valor(fm, 'franja') || null, motivo: valor(fm, 'motivo') || null, desde: valor(fm, 'desde') || null, hasta: valor(fm, 'hasta') || null } });
      await hecho('Cambio apuntado.');
    });
    abrirHoja('Apuntar un cambio', form);
  }

  // ---------- comunidades y personas ----------
  function pintarLista(titulo, intro, lista, conDireccion, alGuardar, textoNuevo) {
    var editar = puede('editar_cuadrante');
    contenido.appendChild(h('h1', { texto: titulo }));
    contenido.appendChild(h('p', { clase: 'intro', texto: intro }));
    if (editar) contenido.appendChild(h('div', { clase: 'acciones' }, h('button', { clase: 'boton', texto: textoNuevo, onclick: function () { formFicha(null); } })));
    var activos = lista.filter(function (x) { return x.activo; }), archivados = lista.filter(function (x) { return !x.activo; });
    function fila(x) {
      var det = [conDireccion ? x.direccion : null, (x.alias || []).length ? 'También: ' + x.alias.join(', ') : null].filter(Boolean).join(' · ');
      return h('div', { clase: 'fila' + (x.activo ? '' : ' apagada') }, h('div', { clase: 'principal' }, h('b', { texto: x.nombre }), det ? h('span', { clase: 'detalle', texto: det }) : null),
        editar ? h('button', { clase: 'mini', texto: 'Cambiar', onclick: function () { formFicha(x); } }) : null);
    }
    contenido.appendChild(h('div', { clase: 'bloque' }, activos.length ? activos.map(fila) : h('div', { clase: 'fila' }, h('span', { clase: 'nota', texto: 'Aún no hay ninguna.' }))));
    if (archivados.length) contenido.appendChild(h('div', { clase: 'bloque' }, h('h3', { texto: 'Archivadas' }), archivados.map(fila)));
    var sd = sinDatos(); if (sd && conDireccion && yo.es_dueno) contenido.appendChild(sd);

    function formFicha(x) {
      var campos = [campo('Nombre', entrada('nombre', x ? x.nombre : '', 'text', { maxlength: 80 }))];
      if (conDireccion) campos.push(campo('Dirección (opcional)', entrada('direccion', x ? x.direccion : '', 'text', { maxlength: 160 })));
      campos.push(campo('Otros nombres (opcional)', entrada('alias', x ? (x.alias || []).join(', ') : '', 'text', { maxlength: 300 }),
        conDireccion ? 'Cómo la llaman, separado por comas. Ej.: Asunción 40, la torre.' : 'Apodos, separados por comas. Ej.: Manolo, Lolita.'));
      var extra = x ? h('button', { type: 'button', clase: 'boton ' + (x.activo ? 'peligro' : 'sec'), texto: x.activo ? 'Archivar' : 'Recuperar', onclick: async function () {
        if (x.activo && !confirm('Al archivarla deja de salir en el cuadrante y en las respuestas. No se borra nada. ¿Archivar?')) return;
        try { await alGuardar({ id: x.id, nombre: x.nombre, direccion: x.direccion, alias: x.alias, activo: !x.activo }); await hecho(x.activo ? 'Archivada.' : 'Recuperada.'); }
        catch (e) { alert(B.mensaje(e)); }
      } }) : null;
      abrirHoja(x ? 'Cambiar ' + x.nombre : textoNuevo, formulario(campos, x ? 'Guardar' : 'Añadir', async function (fm) {
        await alGuardar({ id: x ? x.id : null, nombre: valor(fm, 'nombre'), direccion: valor(fm, 'direccion') || null, alias: valor(fm, 'alias') });
        await hecho('Guardado.');
      }, extra));
    }
  }
  function pintarComunidades() {
    pintarLista('Comunidades', 'Los sitios donde trabaja su gente.', datos.comunidades, true,
      function (p) { return B.llamar('guardar_comunidad_turnos', { p: p }); }, 'Añadir comunidad');
  }
  function pintarPersonas() {
    pintarLista('Personas', 'Quién hace los turnos. Solo el nombre: la app no necesita más datos.', datos.trabajadores, false,
      function (p) { return B.llamar('guardar_trabajador_turnos', { p: p }); }, 'Añadir persona');
  }

  // ---------- equipo y roles ----------
  async function pintarEquipo() {
    contenido.appendChild(h('p', { clase: 'cargando', texto: 'Cargando…' }));
    var eq;
    try { eq = await B.llamar('equipo_turnos'); } catch (e) { contenido.innerHTML = ''; contenido.appendChild(h('p', { clase: 'error', texto: B.mensaje(e) })); return; }
    if (pestana !== 'equipo') return;
    contenido.innerHTML = '';
    var roles = eq.roles;
    function nombreRol(id) { var r = porId(roles, id); return r ? r.nombre : 'Sin rol'; }
    contenido.appendChild(h('h1', { texto: 'Equipo' }));
    contenido.appendChild(h('p', { clase: 'intro', texto: 'Quién entra en la app y en el panel, y qué puede hacer. Cada persona entra con su correo y su contraseña.' }));
    if (M.enlace()) contenido.appendChild(h('p', { clase: 'intro', texto: 'Enlace de la app para su equipo: ' + location.origin + '/?e=' + M.enlace() }));
    contenido.appendChild(h('div', { clase: 'acciones' }, h('button', { clase: 'boton', texto: 'Dar acceso a alguien', onclick: formMiembro })));
    contenido.appendChild(h('div', { clase: 'bloque' }, eq.miembros.map(function (m) {
      return h('div', { clase: 'fila' + (m.activo ? '' : ' apagada') },
        h('div', { clase: 'principal' }, h('b', { texto: m.nombre + (m.yo ? ' (usted)' : '') }),
          h('span', { clase: 'detalle', texto: (m.es_dueno ? 'Dueño' : nombreRol(m.rol_id)) + ' · ' + m.email + (m.activo ? '' : ' · sin acceso') })),
        !m.es_dueno && !m.yo ? h('button', { clase: 'mini', texto: 'Cambiar', onclick: function () { formCambiarMiembro(m); } }) : null);
    })));
    contenido.appendChild(h('h2', { texto: 'Roles', style: 'margin-top:26px' }));
    contenido.appendChild(h('p', { clase: 'intro', texto: 'El dueño puede todo. Los demás, lo que diga su rol.' }));
    contenido.appendChild(h('div', { clase: 'acciones' }, h('button', { clase: 'boton sec', texto: 'Crear un rol', onclick: function () { formRol(null); } })));
    contenido.appendChild(h('div', { clase: 'bloque' }, roles.map(function (r) {
      return h('div', { clase: 'fila' + (r.activo ? '' : ' apagada') },
        h('div', { clase: 'principal' }, h('b', { texto: r.nombre }),
          h('span', { clase: 'detalle', texto: (r.permisos.length ? r.permisos.map(function (p) { return PERMISOS[p]; }).join(' · ') : 'Sin permisos') + (r.activo ? '' : ' · apagado') })),
        h('button', { clase: 'mini', texto: 'Cambiar', onclick: function () { formRol(r); } }));
    })));

    function opcionesRoles() { return roles.filter(function (r) { return r.activo; }).map(function (r) { return [r.id, r.nombre]; }); }
    function formMiembro() {
      abrirHoja('Dar acceso a alguien', formulario([
        campo('Nombre', entrada('nombre', '', 'text', { maxlength: 60 })),
        campo('Correo', entrada('correo', '', 'email', { inputmode: 'email' }), 'Con este correo entrará en la app.'),
        campo('Contraseña para empezar', entrada('clave', '', 'text', { minlength: 8 }), 'Al menos 8 caracteres. Désela usted; podrá cambiarla con «He olvidado mi contraseña».'),
        campo('Rol', selector('rol', opcionesRoles()))
      ], 'Dar acceso', async function (fm) {
        await B.llamar('alta_miembro_turnos', { p_email: B.limpiarCorreo(valor(fm, 'correo')), p_nombre: valor(fm, 'nombre'), p_password: fm.elements.clave.value, p_rol: valor(fm, 'rol') });
        cerrarHoja(); avisar('Acceso creado.'); pintar();
      }));
    }
    function formCambiarMiembro(m) {
      var activo = entrada('activo', null, 'checkbox'); activo.checked = m.activo;
      abrirHoja(m.nombre, formulario([
        campo('Rol', selector('rol', opcionesRoles(), m.rol_id)),
        h('label', { clase: 'opcion', style: 'margin-bottom:14px' }, activo, h('span', { texto: 'Puede entrar' }))
      ], 'Guardar', async function (fm) {
        await B.llamar('cambiar_miembro_turnos', { p_usuario: m.id, p_rol: valor(fm, 'rol') || null, p_activo: activo.checked });
        cerrarHoja(); avisar('Guardado.'); pintar();
      }));
    }
    function formRol(r) {
      var marcas = Object.keys(PERMISOS).map(function (p) {
        var c = entrada('permiso', p, 'checkbox'); c.checked = !!r && r.permisos.indexOf(p) >= 0;
        return h('label', { clase: 'opcion' }, c, h('span', { texto: PERMISOS[p] }));
      });
      var activo = entrada('rol_activo', null, 'checkbox'); activo.checked = !r || r.activo;
      abrirHoja(r ? 'Rol: ' + r.nombre : 'Crear un rol', formulario([
        campo('Nombre del rol', entrada('nombre', r ? r.nombre : '', 'text', { maxlength: 40 })),
        h('div', { clase: 'campo' }, h('span', { texto: 'Qué puede hacer' }), h('div', { clase: 'opciones' }, marcas)),
        r ? h('label', { clase: 'opcion', style: 'margin-bottom:14px' }, activo, h('span', { texto: 'Rol en uso (si lo apaga, quien lo tenga no podrá hacer nada)' })) : null
      ], r ? 'Guardar' : 'Crear', async function (fm) {
        var permisos = Array.prototype.filter.call(fm.querySelectorAll('input[name="permiso"]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
        await B.llamar('guardar_rol_turnos', { p: { id: r ? r.id : null, nombre: valor(fm, 'nombre'), permisos: permisos, activo: activo.checked } });
        cerrarHoja(); avisar('Rol guardado.'); pintar();
      }));
    }
  }

  // ---------- aspecto de la app (solo el dueño) ----------
  function pintarAspecto() {
    var m = Object.assign({}, yo.marca || {});
    var empresa = yo.empresa.nombre;
    var color = M.valido(m.color) ? m.color.toUpperCase() : M.AZUL;
    var avatar = h('span', { clase: 'avatar', 'aria-hidden': 'true' });
    var titulo = h('strong');
    var aviso = h('p', { clase: 'intro', hidden: true, texto: 'Es un color claro: los botones de la app usarán el azul de Turnos para que se lean bien.' });
    var nombre = entrada('nombre', m.nombre && m.nombre !== empresa ? m.nombre : '', 'text', { maxlength: 40, placeholder: empresa });
    var logo = entrada('logo', m.logo || '', 'url', { inputmode: 'url', placeholder: 'https://…', autocapitalize: 'none', spellcheck: 'false' });
    var libre = entrada('color_libre', color, 'color', { 'aria-label': 'Otro color' });
    var colores = h('div', { clase: 'colores' });
    function vista() {
      var actual = { nombre: nombre.value.trim() || empresa, color: color, logo: logo.value.trim() || null };
      M.aplicar(actual, { avatar: avatar, titulo: titulo });
      M.aplicar(yo.marca || {}, partesMarca);   // la barra sigue con lo guardado hasta guardar
      aviso.hidden = M.contrasteBlanco(color) >= 4.5;
      Array.prototype.forEach.call(colores.children, function (b) { b.classList.toggle('si', b.dataset.c === color); b.setAttribute('aria-pressed', String(b.dataset.c === color)); });
    }
    COLORES.forEach(function (c) {
      colores.appendChild(h('button', { type: 'button', 'data-c': c[0], 'aria-label': c[1], title: c[1], style: 'background:' + c[0],
        onclick: function () { color = c[0]; libre.value = c[0]; vista(); } }));
    });
    libre.addEventListener('input', function () { color = libre.value.toUpperCase(); vista(); });
    nombre.addEventListener('input', vista);
    logo.addEventListener('change', vista);
    var err = h('p', { clase: 'error', hidden: true });
    var boton = h('button', { type: 'submit', clase: 'boton ancho', texto: 'Guardar' });
    var f = h('form', { novalidate: true }, err,
      campo('Nombre en la app', nombre, 'Sale arriba en la app del encargado. Si lo deja vacío: ' + empresa + '.'),
      h('div', { clase: 'campo' }, h('span', { texto: 'Color' }), colores, h('label', { clase: 'opcion' }, libre, h('span', { texto: 'Otro color' }))),
      aviso,
      campo('Logo (opcional)', logo, 'Dirección de la imagen, que empiece por https://. Sin logo, sale la inicial en el círculo.'),
      boton);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true;
      try {
        yo.marca = await B.llamar('guardar_marca_turnos', { p: { nombre: nombre.value.trim(), color: color, logo: logo.value.trim() } });
        ponerMarca(yo.marca); avisar('Aspecto guardado. El encargado lo verá en su próxima pregunta.');
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      boton.disabled = false;
    });
    contenido.appendChild(h('h1', { texto: 'Aspecto de la app' }));
    contenido.appendChild(h('p', { clase: 'intro', texto: 'Así verá la app su encargado: con el nombre y el color de su empresa.' }));
    contenido.appendChild(h('div', { clase: 'vista-previa' }, avatar, h('span', null, titulo, h('small', { texto: 'Hoy, ' + fechaLarga(hoyClave()) }))));
    contenido.appendChild(f);
    vista();
  }

  // ---------- empezar ----------
  (async function () { if (!(await enlaceDeCorreo())) arrancar(); })();
})();

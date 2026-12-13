/* Turnos · panel de plataforma de autonomIA Lab: empresas clientes de Turnos (alta, aspecto, baja).
   Solo entra la cuenta de plataforma (la base lo comprueba en cada función plataforma_*_turnos). */
(function () {
  'use strict';

  var B = window.TurnosBase, M = window.TurnosMarca;
  var $ = function (id) { return document.getElementById(id); };
  var contenido = $('contenido');
  var COLORES = [['#1F4E99', 'Azul'], ['#0E3A5F', 'Azul marino'], ['#1E7B4F', 'Verde'], ['#0F6B6B', 'Verde azulado'],
    ['#8A1C2B', 'Granate'], ['#7A4A1E', 'Marrón'], ['#4B3B8F', 'Morado'], ['#3D4A5C', 'Pizarra'], ['#15171A', 'Negro']];
  var empresas = [];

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
  function avisar(txt) {
    var a = $('aviso'); a.textContent = txt; a.hidden = false;
    clearTimeout(avisar.t); avisar.t = setTimeout(function () { a.hidden = true; }, 3200);
  }
  function campo(etiqueta, control, ayuda) { return h('label', { clase: 'campo' }, h('span', { texto: etiqueta }), control, ayuda ? h('small', { texto: ayuda }) : null); }
  function entrada(nombre, valor, tipo, extra) {
    var e = h('input', Object.assign({ name: nombre, type: tipo || 'text', autocomplete: 'off' }, extra || {}));
    if (valor != null) e.value = valor;
    return e;
  }
  // Círculo con el logo o la inicial, en el color de la empresa (sin tocar los colores de esta página).
  function avatar(marca) {
    marca = marca || {};
    var color = M.valido(marca.color) ? marca.color : M.AZUL;
    var a = h('span', { clase: 'avatar', 'aria-hidden': 'true', style: 'background:' + color + ';color:' + (M.contrasteBlanco(color) >= 4.5 ? '#fff' : '#15171A') });
    var letra = M.inicial(marca.nombre);
    if (marca.logo && /^https:\/\//.test(marca.logo)) {
      var img = h('img', { alt: '', referrerpolicy: 'no-referrer', src: marca.logo });
      img.onerror = function () { a.textContent = letra; };
      a.appendChild(img);
    } else a.textContent = letra;
    return a;
  }
  // Dirección corta a partir del nombre: «Limpiezas Sur, S.L.» → «limpiezas-sur-sl».
  function slugDe(nombre) {
    return String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\./g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  }
  function fecha(iso) { try { return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }

  // ---------- hoja (formularios) ----------
  function abrirHoja(titulo, cuerpo) {
    $('hoja-titulo').textContent = titulo;
    var c = $('hoja-cuerpo'); c.innerHTML = ''; c.appendChild(cuerpo);
    $('hoja').hidden = false;
  }
  function cerrarHoja() { $('hoja').hidden = true; }
  $('hoja').addEventListener('click', function (e) { if (e.target === $('hoja')) cerrarHoja(); });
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

  // Elegir color: 9 sobrios u «Otro color»; avisa si es claro (la app usará el azul en los botones).
  function selectorColor(inicial, alCambiar) {
    var color = (M.valido(inicial) ? inicial : M.AZUL).toUpperCase();
    var caja = h('div', { clase: 'colores' });
    var aviso = h('small', { hidden: true, texto: 'Es un color claro: los botones usarán el azul de Turnos para que se lean bien.' });
    var libre = entrada('color_libre', color, 'color', { clase: 'color-otro', 'aria-label': 'Otro color', title: 'Otro color' });
    function marcar() {
      Array.prototype.forEach.call(caja.querySelectorAll('.color'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.c === color)); });
      aviso.hidden = M.contrasteBlanco(color) >= 4.5;
      alCambiar(color);
    }
    COLORES.forEach(function (c) {
      caja.appendChild(h('button', { type: 'button', clase: 'color', 'data-c': c[0], title: c[1], 'aria-label': c[1], style: 'background:' + c[0],
        onclick: function () { color = c[0]; libre.value = color; marcar(); } }));
    });
    libre.addEventListener('input', function () { color = libre.value.toUpperCase(); marcar(); });
    caja.appendChild(libre);
    setTimeout(marcar, 0);
    return { nodo: h('div', { clase: 'campo' }, h('span', { texto: 'Color' }), caja, aviso), valor: function () { return color; } };
  }

  // Enlaces de cada empresa: abren la app y el panel ya con su nombre, color y logo.
  function enlaces(slug) { return { app: location.origin + '/?e=' + slug, panel: location.origin + '/panel/?e=' + slug }; }

  // Correo al dueño para que ponga su contraseña (vuelve al panel de su empresa, con su imagen).
  async function correoContrasena(email, slug) {
    var r = await B.cliente.auth.resetPasswordForEmail(email, { redirectTo: slug ? enlaces(slug).panel : location.origin + '/panel/' });
    if (r.error) throw r.error;
  }

  // Copiar al portapapeles (y si el móvil no deja, se enseña para copiarlo a mano).
  async function copiar(texto, hecho) {
    try { await navigator.clipboard.writeText(texto); avisar(hecho); }
    catch (x) { window.prompt('Copie el texto:', texto); }
  }

  // ---------- entrar ----------
  function pantallaEntrar(mensajeInicial) {
    $('salir').hidden = true;
    var err = h('p', { clase: 'error', hidden: !mensajeInicial, texto: mensajeInicial || '' });
    var correo = entrada('correo', '', 'email', { autocomplete: 'username', inputmode: 'email' });
    var clave = entrada('clave', '', 'password', { autocomplete: 'current-password' });
    var boton = h('button', { type: 'submit', clase: 'boton ancho', texto: 'Entrar' });
    var f = h('form', { novalidate: true }, err, campo('Correo de la cuenta de plataforma', correo), campo('Contraseña', clave), boton);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true;
      var r = await B.cliente.auth.signInWithPassword({ email: B.limpiarCorreo(correo.value), password: clave.value });
      boton.disabled = false;
      if (r.error) { err.textContent = B.mensaje(r.error); err.hidden = false; return; }
      arrancar();
    });
    var olvido = h('button', { type: 'button', clase: 'enlace', texto: 'He olvidado mi contraseña', onclick: async function () {
      var c = B.limpiarCorreo(correo.value);
      if (!c) { err.textContent = 'Escriba primero el correo arriba.'; err.hidden = false; return; }
      var r = await B.cliente.auth.resetPasswordForEmail(c, { redirectTo: location.origin + location.pathname });
      if (r.error) { err.textContent = B.mensaje(r.error); err.hidden = false; return; }
      err.hidden = true; avisar('Le hemos enviado un correo para poner una contraseña nueva.');
    } });
    contenido.innerHTML = '';
    contenido.appendChild(h('div', { clase: 'entrar' }, h('p', { clase: 'etiqueta', texto: 'Plataforma' }), h('h1', { texto: 'Empresas de Turnos' }),
      h('p', { clase: 'intro', texto: 'Alta y gestión de las empresas clientes. Solo con la cuenta de plataforma de autonomIA Lab.' }), f, olvido));
  }

  // Enlace del correo de «contraseña nueva»: ?token_hash=…&type=recovery
  async function enlaceDeCorreo() {
    var q = new URLSearchParams(location.search);
    if (!q.get('token_hash')) return false;
    var r = await B.cliente.auth.verifyOtp({ token_hash: q.get('token_hash'), type: q.get('type') || 'recovery' });
    history.replaceState(null, '', location.pathname);
    if (r.error) { pantallaEntrar('El enlace ha caducado o ya se usó. Pida otro con «He olvidado mi contraseña».'); return true; }
    var clave = entrada('clave', '', 'password', { autocomplete: 'new-password' });
    var err = h('p', { clase: 'error', hidden: true });
    var f = h('form', { novalidate: true }, err, campo('Contraseña nueva', clave, 'Al menos 8 caracteres. Es la misma cuenta de plataforma de todos los productos.'),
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

  $('salir').addEventListener('click', async function () { await B.cliente.auth.signOut(); pantallaEntrar(); });

  // ---------- arranque ----------
  async function arrancar() {
    var s = await B.cliente.auth.getSession();
    if (!s.data.session) return pantallaEntrar();
    try { await B.llamar('plataforma_yo_turnos'); }
    catch (e) {
      if (/SIN_PERMISO/.test(e.codigo || '')) { await B.cliente.auth.signOut(); return pantallaEntrar('Esta cuenta no es la de plataforma de autonomIA Lab.'); }
      return pantallaEntrar(B.mensaje(e));
    }
    $('salir').hidden = false;
    await recargar();
  }

  async function recargar() {
    try { empresas = await B.llamar('plataforma_empresas_turnos') || []; pintar(); }
    catch (e) {
      if (/SIN_PERMISO/.test(e.codigo || '')) { await B.cliente.auth.signOut(); return pantallaEntrar('Su sesión ha caducado. Vuelva a entrar.'); }
      contenido.innerHTML = ''; contenido.appendChild(h('p', { clase: 'error', texto: B.mensaje(e) }));
      contenido.appendChild(h('button', { clase: 'boton sec', texto: 'Reintentar', onclick: recargar }));
    }
  }

  // ---------- lista ----------
  function pintar() {
    contenido.innerHTML = '';
    var activas = empresas.filter(function (e) { return e.activo; });
    contenido.appendChild(h('p', { clase: 'etiqueta', texto: 'Plataforma' }));
    contenido.appendChild(h('h1', { texto: 'Empresas de Turnos' }));
    contenido.appendChild(h('div', { clase: 'resumen' },
      h('div', { clase: 'dato' }, h('b', { texto: String(activas.length) }), h('span', { texto: activas.length === 1 ? 'empresa activa' : 'empresas activas' })),
      h('div', { clase: 'dato' }, h('b', { texto: String(activas.reduce(function (s, e) { return s + (e.cuentas || 0); }, 0)) }), h('span', { texto: 'cuentas' })),
      h('div', { clase: 'dato' }, h('b', { texto: String(activas.reduce(function (s, e) { return s + (e.comunidades || 0); }, 0)) }), h('span', { texto: 'comunidades' }))));
    contenido.appendChild(h('div', { clase: 'acciones', style: 'margin:0 0 16px' }, h('button', { clase: 'boton', texto: 'Dar de alta una empresa', onclick: formAlta })));
    if (!empresas.length) { contenido.appendChild(h('p', { clase: 'vacio', texto: 'Aún no hay empresas. Dé de alta la primera.' })); return; }
    empresas.forEach(function (e) {
      contenido.appendChild(h('button', { type: 'button', clase: 'empresa' + (e.activo ? '' : ' baja'), onclick: function () { ficha(e); } },
        avatar(e.marca),
        h('span', { clase: 'principal' },
          h('b', { texto: e.marca && e.marca.nombre || e.nombre }),
          h('small', { texto: (e.dueno ? e.dueno.nombre + ' · ' + e.dueno.email : 'Sin dueño') }),
          h('span', { clase: 'cifras', texto: e.comunidades + ' comunidades · ' + e.personas + ' personas · ' + e.cuentas + (e.cuentas === 1 ? ' cuenta' : ' cuentas') })),
        h('span', { clase: 'estado ' + (e.activo ? 'activa' : 'de-baja'), texto: e.activo ? 'Activa' : 'De baja' })));
    });
  }

  // ---------- alta ----------
  function formAlta() {
    var nombre = entrada('nombre', '', 'text', { maxlength: 60, placeholder: 'Conserjería Pérez' });
    var slug = entrada('slug', '', 'text', { maxlength: 40, autocapitalize: 'none', spellcheck: 'false', placeholder: 'conserjeria-perez' });
    var tocado = false;
    nombre.addEventListener('input', function () { if (!tocado) slug.value = slugDe(nombre.value); });
    slug.addEventListener('input', function () { tocado = true; });
    var color = selectorColor(M.AZUL, function () {});
    var f = formulario([
      campo('Nombre de la empresa', nombre),
      campo('Dirección corta', slug, 'Minúsculas, números y guiones. Va en los enlaces de su app y su panel (…/?e=conserjeria-perez). No se puede cambiar después.'),
      campo('Nombre del dueño', entrada('dueno', '', 'text', { maxlength: 60 })),
      campo('Correo del dueño', entrada('email', '', 'email', { inputmode: 'email', autocapitalize: 'none' }), 'Con él entrará en el panel. Le llegará un correo para poner su contraseña.'),
      color.nodo
    ], 'Dar de alta', async function (f) {
      var email = B.limpiarCorreo(valor(f, 'email'));
      var e = await B.llamar('plataforma_alta_empresa_turnos', { p_datos: {
        nombre: valor(f, 'nombre'), slug: valor(f, 'slug').toLowerCase(), email: email, dueno: valor(f, 'dueno'),
        marca: { color: color.valor().toLowerCase() } } });
      var txt = 'Empresa dada de alta.';
      try { await correoContrasena(email, e.slug || valor(f, 'slug').toLowerCase()); txt += ' Le hemos enviado a ' + email + ' el correo para poner su contraseña.'; }
      catch (x) { txt += ' El correo de la contraseña no salió: mándelo desde su ficha. (' + B.mensaje(x) + ')'; }
      cerrarHoja(); await recargar();
      var nueva = empresas.filter(function (x) { return x.id === e.id; })[0]; if (nueva) ficha(nueva, txt); else avisar(txt);
    });
    abrirHoja('Nueva empresa', f);
  }

  // ---------- ficha de una empresa ----------
  function ficha(e, nota) {
    var m = e.marca || {};
    var vistaAv = h('span'), vistaNombre = h('b'), vistaPie = h('small', { texto: 'Turnos de autonomIA Lab' });
    var nombre = entrada('nombre', e.nombre, 'text', { maxlength: 60 });
    var nombreApp = entrada('nombre_app', m.nombre && m.nombre !== e.nombre ? m.nombre : '', 'text', { maxlength: 40, placeholder: e.nombre });
    var logo = entrada('logo', m.logo || '', 'url', { inputmode: 'url', placeholder: 'https://…', autocapitalize: 'none', spellcheck: 'false' });
    var colorActual = m.color;
    function vista() {
      var actual = { nombre: nombreApp.value.trim() || nombre.value.trim() || e.nombre, color: colorActual, logo: logo.value.trim() || null };
      var nuevo = avatar(actual); vistaAv.replaceWith(nuevo); vistaAv = nuevo;
      vistaNombre.textContent = actual.nombre;
    }
    var color = selectorColor(m.color, function (c) { colorActual = c; vista(); });
    [nombre, nombreApp, logo].forEach(function (x) { x.addEventListener('input', vista); });
    var vistaCaja = h('div', { clase: 'vista' }, vistaAv, h('span', null, vistaNombre, vistaPie));

    var f = formulario([
      nota ? h('p', { clase: 'nota', texto: nota }) : null,
      h('p', { clase: 'nota', texto: 'Alta: ' + fecha(e.alta) + '. Dueño: ' + (e.dueno ? e.dueno.nombre + ' (' + e.dueno.email + ')' : '—') + '.' }),
      h('span', { clase: 'etiqueta', texto: 'Así se ve en la app y en los correos' }), vistaCaja,
      campo('Nombre de la empresa', nombre),
      campo('Nombre en la app (opcional)', nombreApp, 'Si la empresa quiere que su app se llame de otra forma.'),
      color.nodo,
      campo('Logo (dirección de la imagen)', logo, 'Una dirección que empiece por https://. Si no hay, sale la inicial.'),
      campo('Correo para las respuestas', entrada('correo', e.correo || '', 'email', { inputmode: 'email', autocapitalize: 'none' }), 'Si alguien responde a un correo de la app, le llega aquí.')
    ], 'Guardar', async function (f) {
      await B.llamar('plataforma_guardar_empresa_turnos', { p_id: e.id, p: {
        nombre: valor(f, 'nombre'), correo: B.limpiarCorreo(valor(f, 'correo')),
        marca: { nombre: valor(f, 'nombre_app') || null, color: colorActual.toLowerCase(), logo: valor(f, 'logo') || null } } });
      cerrarHoja(); avisar('Guardado.'); await recargar();
    });
    var dirs = enlaces(e.slug);
    function filaEnlace(titulo, url) {
      return h('div', { clase: 'enlace-empresa' }, h('span', null, h('b', { texto: titulo }), h('code', { texto: url })),
        h('button', { type: 'button', clase: 'boton sec', texto: 'Copiar', onclick: function () { copiar(url, titulo + ' copiado.'); } }));
    }
    var textoEnlaces = 'App del encargado: ' + dirs.app + '\nPanel del dueño: ' + dirs.panel;
    var bloqueEnlaces = h('div', { style: 'margin-top:18px' },
      h('p', { clase: 'etiqueta', texto: 'Enlaces de la empresa' }),
      h('p', { clase: 'nota', texto: 'Con estos enlaces la app y el panel se abren ya con su nombre, color y logo. Mándeselos al dueño.' }),
      filaEnlace('App del encargado', dirs.app), filaEnlace('Panel del dueño', dirs.panel),
      h('div', { clase: 'acciones' }, h('button', { type: 'button', clase: 'boton', texto: 'Copiar los dos enlaces', onclick: function () { copiar(textoEnlaces, 'Enlaces copiados.'); } })));
    var acciones = h('div', { style: 'margin-top:18px' },
      h('p', { clase: 'etiqueta', texto: 'Acciones' }),
      h('div', { clase: 'acciones' },
        e.dueno ? h('button', { type: 'button', clase: 'boton sec', texto: 'Mandar al dueño el correo de contraseña', onclick: async function (ev) {
          ev.target.disabled = true;
          try { await correoContrasena(e.dueno.email, e.slug); avisar('Correo enviado a ' + e.dueno.email + '.'); } catch (x) { alert(B.mensaje(x)); }
          ev.target.disabled = false;
        } }) : null,
        h('button', { type: 'button', clase: e.activo ? 'boton peligro' : 'boton sec', texto: e.activo ? 'Dar de baja' : 'Volver a dar de alta', onclick: async function () {
          var pregunta = e.activo ? '¿Dar de baja «' + e.nombre + '»? Nadie de la empresa podrá entrar. No se borra nada y se puede deshacer.'
                                  : '¿Volver a dar de alta «' + e.nombre + '»? Sus cuentas podrán entrar otra vez.';
          if (!confirm(pregunta)) return;
          try { await B.llamar('plataforma_estado_empresa_turnos', { p_id: e.id, p_activo: !e.activo }); cerrarHoja(); avisar(e.activo ? 'Empresa de baja.' : 'Empresa activa otra vez.'); await recargar(); }
          catch (x) { alert(B.mensaje(x)); }
        } })));
    abrirHoja(e.nombre, h('div', null, f, bloqueEnlaces, acciones));
    vista();
  }

  (async function () { if (!(await enlaceDeCorreo())) arrancar(); })();
})();

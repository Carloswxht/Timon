/* Turnos · una sola app para todos (v0.9). Cada cuenta ve lo suyo según su rol:
   - Conserje: solo sus turnos (hoy, mañana y los 7 días siguientes).
   - Encargado: pregunta por voz por todos.
   - Dueño y Administración: Preguntar, Semana, Horario, Cambios y Clientes (y el dueño, el equipo).
   Quien decide qué puede cada uno es la base; aquí solo se elige qué pantalla enseñar. */
(function () {
  'use strict';

  var VERSION = '0.15.1';
  var PRODUCTO = 'Turnos';
  var B = window.TurnosBase, CU = window.TurnosCuadrante, M = window.TurnosMarca, U = window.TurnosUI;
  var h = U.h, ic = U.ic;
  var $ = function (id) { return document.getElementById(id); };
  var vista = $('vista'), preguntarSec = $('preguntar');
  var CLAVE_MIS = 'turnos-mis-turnos';

  var yo = null;          // la cuenta que ha entrado
  var modo = null;        // 'cuenta' o 'ejemplo'
  var rol = null;         // 'conserje', 'voz' o 'gestion'

  // ---------- aspecto de la empresa ----------
  // v0.10.16 (Carlos, 15 dic: «no pongas el nombre de la empresa, pon el nombre de la aplicación, Turnos, y abajo de
  // autonomIA Lab»): en el centro de la cabecera, el producto; el logo y el color siguen siendo los de la empresa.
  // Con CABECERA_PRODUCTO = false vuelve el nombre de la empresa.
  var CABECERA_PRODUCTO = true;
  var partesMarca = { avatar: $('logo'), titulo: CABECERA_PRODUCTO ? null : $('empresa') };
  var marcaDeCuenta = false, marcaEnlace = null;
  function ponerMarca(marca, guardarla) {
    if (!marca) return;
    M.aplicar(marca, partesMarca);
    document.title = marca.nombre || PRODUCTO;
    M.instalable(marca);
    if (guardarla) M.guardar(marca);
  }
  function marcaProducto() { M.aplicar({ nombre: PRODUCTO, color: M.AZUL }, partesMarca); document.title = PRODUCTO; }
  var marcaLista = (M.enlace() && B)
    ? M.delEnlace(B).then(function (m) { if (m) { marcaEnlace = m; M.guardar(m); } if (!marcaDeCuenta) ponerMarca(m || M.guardada(), false); })
    : Promise.resolve(ponerMarca(M.guardada(), false));

  // v0.10.16 (Carlos, 15 dic: «arriba quita Turnos de autonomIA Lab… la versión en el perfil»): la firma ya no sale en la
  // cabecera (FIRMA_ARRIBA = false, no borrada); va en el menú del perfil y, sin menú, al final de la pantalla.
  var FIRMA_ARRIBA = false;
  function textoFirma(extra) { return (extra || '') + PRODUCTO + ' de autonomIA Lab · v' + VERSION; }
  function firma(extra) { $('firma').textContent = textoFirma(extra); $('firma').hidden = !FIRMA_ARRIBA; window.TURNOS_FIRMA = textoFirma(extra); }

  // ---------- qué ve cada cuenta ----------
  function puede(p) { return !!yo && (yo.es_dueno || (yo.permisos || []).indexOf(p) >= 0); }
  function queVe() {
    if (puede('editar_cuadrante') || puede('gestionar_equipo') || (puede('ver_cuadrante') && !puede('preguntar'))) return 'gestion';
    if (puede('preguntar')) return 'voz';
    if (puede('mis_turnos')) return 'conserje';
    return null;
  }

  // ---------- cabecera y pestañas ----------
  var MOSTRAR_QUIEN = false;   // «Nombre · Rol» debajo del nombre de la empresa (apagado, no borrado)
  function cabecera(subtitulo, conAvatar) {
    $('cab').hidden = false;
    // v0.10.16 (Carlos, 15 dic: «quita el nombre del usuario y coloca Turnos centrado»): solo el nombre de la empresa, centrado.
    $('quien').textContent = MOSTRAR_QUIEN ? (subtitulo || '') : ''; $('quien').hidden = !MOSTRAR_QUIEN;
    if (CABECERA_PRODUCTO) { $('empresa').textContent = PRODUCTO; $('quien').textContent = 'de autonomIA Lab'; $('quien').hidden = false; $('cab').classList.add('producto'); }
    var a = $('yo');
    a.hidden = !conAvatar;
    // v0.10.15: pastilla de la cuenta (silueta de persona en un círculo blanco + flecha) sobre la banda del color de la empresa.
    if (conAvatar) { a.innerHTML = ''; a.classList.remove('solo-ico'); a.appendChild(h('span', { clase: 'ini' }, ic('user', 20))); /* la silueta de siempre del perfil (Carlos, 15 dic), no la inicial */ a.appendChild(ic('abajo', 18)); a.setAttribute('aria-label', 'Su cuenta'); }
    colorBarra(true);
  }
  // La barra del móvil (arriba) del mismo color que la cabecera; en la entrada, el gris claro.
  function colorBarra(enCabecera) {
    var m = document.querySelector('meta[name="theme-color"]'); if (!m) return;
    var c = enCabecera ? getComputedStyle(document.documentElement).getPropertyValue('--azul').trim() : '';
    m.setAttribute('content', c || '#F3F4F6');
  }
  function limpiarPantalla() {
    $('tabs').hidden = true; $('tabs').innerHTML = ''; $('fab').hidden = true;
    document.body.classList.remove('con-tabs');
    preguntarSec.hidden = true; vista.hidden = false; vista.className = 'vista';
    $('ver-todos').hidden = true;
    $('hablar').hidden = true; window.TurnosEncargado.ocultar();
    U.cerrarHoja();
  }

  // ---------- entrar (una sola vez: luego la app le recuerda) ----------
  var ENTRAR_GOOGLE = true;   // v0.10.25: «Continuar con Google» arriba y la contraseña como opción (en false, como antes)
  // La «G» de Google en sus colores (logotipo oficial, sin cambiarlo).
  var G_LOGO = '<svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  function gLogo() { var e = document.createElement('span'); e.className = 'g'; e.innerHTML = G_LOGO; return e; }

  // Vuelta de Google: la sesión llega en la dirección (#access_token=…) o un error (#error=…).
  function vueltaDeGoogle() {
    var hs = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    if (!hs.get('access_token') && !hs.get('error') && !hs.get('error_description')) return Promise.resolve(false);
    history.replaceState(null, '', M.conEnlace(location.pathname));
    if (!hs.get('access_token')) { pantallaEntrar('No se pudo entrar con Google. Vuelva a intentarlo o entre con su correo y contraseña.'); return Promise.resolve(true); }
    return B.cliente.auth.setSession({ access_token: hs.get('access_token'), refresh_token: hs.get('refresh_token') || '' }).then(function (r) {
      if (r.error) { pantallaEntrar('No se pudo entrar con Google. Vuelva a intentarlo.'); return true; }
      iniciar(); return true;
    });
  }
  function pantallaEntrar(motivo) {
    Voz.callar(); Voz.parar();
    yo = null; rol = null; vistaComo = null; yoReal = null;
    $('vercomo').hidden = true; document.body.classList.remove('viendo-como');
    limpiarPantalla();
    $('cab').hidden = true; colorBarra(false);
    marcaLista.then(function () {
      var m = marcaEnlace || M.guardada() || { nombre: PRODUCTO, color: M.AZUL };
      if (!marcaEnlace && !M.guardada()) marcaProducto(); else { M.aplicar(m, partesMarca); M.instalable(m); }
      var logo = h('div', { clase: 'logo lg', 'aria-hidden': 'true' });
      M.aplicar(m, { avatar: logo });
      var err = h('p', { clase: 'error', role: 'alert', hidden: !motivo, texto: motivo || '' });
      var correo = U.entrada('correo', '', 'email', { id: 'entrar-correo', autocomplete: 'username', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false' });
      var clave = U.entrada('clave', '', 'password', { id: 'entrar-clave', autocomplete: 'current-password' });
      var boton = h('button', { type: 'submit', clase: 'btn', id: 'entrar-boton', texto: 'Entrar' });
      var f = h('form', { novalidate: true, id: 'entrar-form' }, err, U.campo('Correo', correo), U.campo('Contraseña', clave), boton);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var c = B.limpiarCorreo(correo.value);
        if (!c || !clave.value) { err.textContent = 'Escriba su correo y su contraseña.'; err.hidden = false; return; }
        boton.disabled = true; err.hidden = true;
        B.cliente.auth.signInWithPassword({ email: c, password: clave.value }).then(function (r) {
          boton.disabled = false;
          if (r.error) { err.textContent = B.mensaje(r.error); err.hidden = false; return; }
          clave.value = '';
          iniciar();
        });
      });
      var olvido = h('button', { type: 'button', clase: 'enlace', texto: 'He olvidado mi contraseña', onclick: function () {
        var c = B.limpiarCorreo(correo.value);
        if (!c) { err.textContent = 'Escriba primero su correo arriba.'; err.hidden = false; correo.focus(); return; }
        B.cliente.auth.resetPasswordForEmail(c, { redirectTo: M.conEnlace(location.origin + '/') }).then(function (r) {
          if (r.error) { err.textContent = B.mensaje(r.error); err.hidden = false; return; }
          err.hidden = true; U.avisar('Le hemos enviado un correo para poner una contraseña nueva.');
        });
      } });
      var demo = h('button', { type: 'button', clase: 'enlace gris', id: 'ver-ejemplo', texto: 'Ver una demostración', onclick: function () { empezar('ejemplo', 'voz'); } });
      // v0.10.25 (Carlos, 15 dic: «la entrada con Gmail, con un solo toque, y la contraseña una opción abajo»):
      // arriba «Continuar con Google»; debajo, «Entrar con correo y contraseña» abre el formulario de siempre.
      // Solo si Google está encendido en Supabase (si no, el formulario como antes). ENTRAR_GOOGLE = false lo apaga.
      var conClave = h('div', { clase: 'con-clave' }, f, olvido);
      var intro = h('p', { clase: 'intro', texto: 'Entre una sola vez. Después, la app le recuerda.' });
      var zonaGoogle = h('div', { clase: 'zona-google', hidden: true });
      vista.innerHTML = '';
      vista.appendChild(h('div', { clase: 'entrar' },
        logo, h('h1', { texto: m.nombre || PRODUCTO }), intro,
        zonaGoogle, conClave, demo,
        h('p', { clase: 'pie-entrar', texto: PRODUCTO + ' de autonomIA Lab · v' + VERSION })));
      if (!ENTRAR_GOOGLE || !B.hayGoogle) return;
      B.hayGoogle().then(function (si) {
        if (!si) return;
        var errG = h('p', { clase: 'error', role: 'alert', hidden: !motivo, texto: motivo || '' });
        err.hidden = true;
        var bG = h('button', { type: 'button', clase: 'btn-google', id: 'entrar-google', onclick: function () {
          bG.disabled = true; errG.hidden = true;
          B.cliente.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: M.conEnlace(location.origin + '/'), queryParams: { prompt: 'select_account' } } })
            .then(function (r) { if (r && r.error) { bG.disabled = false; errG.textContent = B.mensaje(r.error); errG.hidden = false; } });
        } }, gLogo(), h('span', { texto: 'Acceder con Google' }));
        var abrir = h('button', { type: 'button', clase: 'enlace', id: 'entrar-con-clave', texto: 'Otro método de ingreso', onclick: function () {
          abrir.hidden = true; conClave.hidden = false; demo.hidden = false; correo.focus();
        } });
        // v0.10.25 (Carlos: «no pongas nada más arriba, solamente el logo, el nombre, Acceder con Google y abajo otro método
        // de ingreso»): sin la frase de debajo del nombre; la demostración, dentro de «Otro método de ingreso».
        intro.hidden = true; demo.hidden = true;
        zonaGoogle.appendChild(errG); zonaGoogle.appendChild(bG); zonaGoogle.appendChild(abrir);
        zonaGoogle.hidden = false; conClave.hidden = true;
      });
    });
  }

  // Enlace del correo de «poner contraseña»: ?token_hash=…&type=recovery
  function enlaceDeCorreo() {
    var q = new URLSearchParams(location.search);
    if (!q.get('token_hash')) return Promise.resolve(false);
    return B.cliente.auth.verifyOtp({ token_hash: q.get('token_hash'), type: q.get('type') || 'recovery' }).then(function (r) {
      history.replaceState(null, '', M.conEnlace(location.pathname));
      if (r.error) { pantallaEntrar('El enlace ha caducado o ya se usó. Pida otro con «He olvidado mi contraseña».'); return true; }
      limpiarPantalla(); $('cab').hidden = true;
      var clave = U.entrada('clave', '', 'password', { autocomplete: 'new-password', id: 'clave-nueva' });
      var err = h('p', { clase: 'error', hidden: true });
      var f = h('form', { novalidate: true }, err, U.campo('Contraseña nueva', clave, 'Al menos 8 caracteres.'),
        h('button', { type: 'submit', clase: 'btn', texto: 'Guardar y entrar' }));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (clave.value.length < 8) { err.textContent = 'La contraseña debe tener al menos 8 caracteres.'; err.hidden = false; return; }
        B.cliente.auth.updateUser({ password: clave.value }).then(function (u) {
          if (u.error) { err.textContent = B.mensaje(u.error); err.hidden = false; return; }
          U.avisar('Contraseña guardada.'); iniciar();
        });
      });
      var logo = h('div', { clase: 'logo lg', 'aria-hidden': 'true' });
      M.aplicar(marcaEnlace || M.guardada() || { nombre: PRODUCTO }, { avatar: logo });
      vista.innerHTML = '';
      vista.appendChild(h('div', { clase: 'entrar' }, logo, h('h1', { texto: 'Su contraseña' }),
        h('p', { clase: 'intro', texto: 'Elija una contraseña para entrar en la app.' }), f));
      return true;
    });
  }

  function salir() {
    U.cerrarHoja();
    if (yoReal) { yo = yoReal; yoReal = null; } vistaComo = null; $('vercomo').hidden = true; document.body.classList.remove('viendo-como');
    try { localStorage.removeItem(CLAVE_MIS); } catch (e) { /* nada */ }
    B.cliente.auth.signOut().then(function () { pantallaEntrar(); });
  }

  // ---------- al abrir ----------
  function iniciar() {
    var q = new URLSearchParams(location.search);
    if (q.has('ejemplo') || !B) return empezar('ejemplo', q.get('ejemplo') === 'conserje' ? 'conserje' : 'voz');
    B.cliente.auth.getSession().then(function (s) {
      if (!s.data.session) return pantallaEntrar();
      return B.llamar('yo_turnos').then(function (y) {
        if (!y || y.otra_cuenta) { M.olvidar(); marcaProducto(); return B.cliente.auth.signOut().then(function () { pantallaEntrar(y ? 'Esta cuenta no es de esta app.' : 'Este correo no tiene acceso a la app. Pida a su empresa que le dé acceso con este mismo correo.'); }); }
        yo = y;
        marcaDeCuenta = true; ponerMarca(yo.marca, true);
        if (!yo.activo) return pantallaEntrar(B.mensaje('CUENTA_DESACTIVADA'));
        var r = queVe();
        if (!r) return pantallaEntrar('Esta cuenta aún no tiene nada que ver. Hable con el dueño de la empresa.');
        empezar('cuenta', r);
      }, function (e) {
        if (/SESION_CADUCADA|CUENTA_DESACTIVADA|SIN_ROL/.test(e.message || '')) return pantallaEntrar(B.mensaje(e));
        throw e;
      });
    }).catch(function () {
      // Sin conexión al abrir: si ya había entrado, se abre con lo último que vio.
      var guardado = leerMisTurnos();
      if (guardado) { yo = { nombre: guardado.persona }; return empezar('cuenta', 'conserje'); }
      empezar('cuenta', 'voz');
    });
  }

  function empezar(m, r) {
    modo = m; rol = r;
    limpiarPantalla();
    firma(modo === 'ejemplo' ? 'Ejemplo · ' : '');
    if (modo === 'ejemplo') { marcaDeCuenta = true; marcaProducto(); }
    if (rol === 'conserje') return conserje();
    if (rol === 'voz') {
      cabecera(modo === 'ejemplo' ? 'Demostración' : yo.nombre + ' · ' + (yo.rol || 'Encargado'), modo !== 'ejemplo');
      $('yo').hidden = true;   // el encargado no tiene menús (nada que se pueda romper)
      // v0.10.22 (Carlos, 15 dic: «dónde está el botón de cerrar… que pregunte antes de salir»): el encargado tiene arriba a la
      // derecha el botón de salir (antes solo en la demostración), y siempre pregunta antes.
      if (modo === 'ejemplo' || (ENCARGADO_SALIR && !vistaComo)) { $('yo').hidden = false; $('yo').textContent = ''; $('yo').classList.add('solo-ico'); $('yo').appendChild(ic('salir', 20)); $('yo').setAttribute('aria-label', modo === 'ejemplo' ? 'Salir de la demostración' : 'Salir'); }
      $('ver-todos').hidden = false;   // el encargado ve todos los turnos de un vistazo
      if (ENCARGADO_TURNOS) { $('ver-todos').querySelector('span').textContent = 'Ver los turnos'; return turnosEncargado(); }
      Voz.mostrar('¿Qué necesita saber?');
      return;
    }
    cabecera(yo.nombre + ' · ' + (yo.rol || ''), true);
    window.TurnosGestion.iniciar({ yo: yo, puede: puede, voz: Voz, salir: salir, ponerMarca: function (mm) { ponerMarca(mm, true); },
      verComo: (yoReal || (yo && yo.es_dueno)) ? verComo : null, viendoComo: function () { return vistaComo; } });
  }

  // ---------- «Ver como» (solo el dueño): mirar la app como la ve cada rol ----------
  // Es solo para mirar: la base sigue siendo la del dueño. Lo que se cambie en «Administración» se guarda de verdad.
  var NOMBRE_VISTA = { dueno: 'Dueño', administracion: 'Administración', encargado: 'Encargado', conserje: 'Conserje' };
  var PERMISOS_VISTA = { administracion: ['preguntar', 'ver_cuadrante', 'editar_cuadrante'], encargado: ['preguntar', 'ver_cuadrante'], conserje: ['mis_turnos'] };
  var vistaComo = null, yoReal = null;
  // El conserje ve desde ayer hasta 30 días adelante (lo máximo que da la base de una vez: 31 días).
  var DIAS_ADELANTE = 30;
  function verComo(v) {
    U.cerrarHoja(); Voz.callar();
    if (!yoReal) { if (!yo || !yo.es_dueno) return; yoReal = yo; }
    if (!v || v.rol === 'dueno' || !PERMISOS_VISTA[v.rol]) {
      vistaComo = null; yo = yoReal; yoReal = null;
      $('vercomo').hidden = true; document.body.classList.remove('viendo-como');
      return empezar('cuenta', 'gestion');
    }
    vistaComo = v;
    yo = Object.assign({}, yoReal, { es_dueno: false, permisos: PERMISOS_VISTA[v.rol], rol: NOMBRE_VISTA[v.rol] });
    $('vercomo-txt').textContent = 'Vista como ' + NOMBRE_VISTA[v.rol] + (v.persona ? ' · ' + v.persona.nombre : '');
    $('vercomo').hidden = false; document.body.classList.add('viendo-como');
    empezar('cuenta', v.rol === 'administracion' ? 'gestion' : v.rol === 'encargado' ? 'voz' : 'conserje');
    window.scrollTo(0, 0);
  }
  $('vercomo-volver').addEventListener('click', function () { verComo(null); });
  // v0.11: el dueño, «viendo como» otro rol, no ve los meses en borrador (ellos aún no los ven).
  function sinBorrador(d) {
    if (vistaComo && d && d.dia) d.dia = d.dia.filter(function (x) { return !x.borrador; });
    return d;
  }
  // Los turnos de una persona, como los vería ella (se calculan con el cuadrante del dueño).
  function turnosDePersona(persona) {
    var hoy = U.hoy(), desde = CU.sumar(hoy, -1), hasta = CU.sumar(hoy, DIAS_ADELANTE);
    return B.llamar('datos_turnos', { p_desde: desde, p_hasta: hasta }).then(function (d) {
      d = sinBorrador(d);
      var c = CU.construir(d, desde, hasta), tid = 't' + persona.id, com = {};
      (d.comunidades || []).forEach(function (x) { com['c' + x.id] = x; });
      return {
        persona: persona.nombre, franjas: d.franjas,
        turnos: c.turnos.filter(function (t) { return t.trabajador === tid; }).map(function (t) {
          var x = com[t.comunidad] || {};
          return { fecha: t.fecha, franja: t.franja, desde: t.desde || null, hasta: t.hasta || null, comunidad: x.nombre, direccion: x.direccion || null, lat: x.lat == null ? null : x.lat, lng: x.lng == null ? null : x.lng };
        }),
        ausencias: c.ausencias.filter(function (a) { return a.trabajador === tid; }).map(function (a) { return { motivo: a.tipo, desde: a.desde, hasta: a.hasta }; })
      };
    });
  }

  // v0.10.22: antes de salir, una hoja con la pregunta y dos botones grandes («No, seguir aquí» primero).
  var ENCARGADO_SALIR = false;   // Carlos, 15 dic: «no lo añadas al encargado» (en true, el encargado tendría el botón de salir)
  function preguntarSalir(alSalir, demo) {
    var caja = h('div', { clase: 'salir-preg' },
      h('p', { texto: demo ? 'Volverá a la pantalla de entrar.' : 'Para volver a entrar tendrá que tocar «Acceder con Google» o poner su correo y su contraseña.' }),
      h('button', { type: 'button', clase: 'btn', id: 'salir-no', onclick: function () { U.cerrarHoja(); } }, 'No, seguir aquí'),
      h('button', { type: 'button', clase: 'btn peligro', id: 'salir-si', onclick: function () { U.cerrarHoja(); alSalir(); } }, ic('salir', 20), 'Sí, salir'));
    U.abrirHoja(demo ? '¿Salir de la demostración?' : '¿Quiere salir?', caja);
  }
  // v0.10.26 (Carlos, 15 dic: «ponle la salida manteniendo el dedo en el logo»): el encargado sale manteniendo el dedo
  // en el logo de arriba (casi un segundo); así no sale sin querer. Pregunta antes. ENCARGADO_SALIR_LOGO = false lo apaga.
  var ENCARGADO_SALIR_LOGO = true;
  (function () {
    var logo = $('logo'), reloj = null;
    function puede() { return ENCARGADO_SALIR_LOGO && modo === 'cuenta' && rol === 'voz' && !vistaComo; }
    function parar() { if (reloj) { clearTimeout(reloj); reloj = null; } logo.classList.remove('pulsando'); }
    logo.addEventListener('pointerdown', function () {
      if (!puede()) return;
      parar(); logo.classList.add('pulsando');
      reloj = setTimeout(function () {
        reloj = null; logo.classList.remove('pulsando');
        if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) { /* nada */ } }
        preguntarSalir(salir);
      }, 800);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { logo.addEventListener(ev, parar); });
    logo.addEventListener('contextmenu', function (ev) { if (puede()) ev.preventDefault(); });
  })();

  $('yo').addEventListener('click', function () {
    if (modo === 'ejemplo') { preguntarSalir(function () { location.href = M.conEnlace(location.pathname); }, true); return; }
    if (rol === 'voz' && ENCARGADO_SALIR) { preguntarSalir(salir); return; }
    if (rol === 'gestion') window.TurnosGestion.menu();
  });

  // ---------- conserje: solo sus turnos ----------
  function leerMisTurnos() { try { return JSON.parse(localStorage.getItem(CLAVE_MIS) || 'null'); } catch (e) { return null; } }
  var relojConserje = null;
  function conserje() {
    cabecera(modo === 'ejemplo' ? 'Demostración' : 'Conserje', false);
    // v0.10.30 (Carlos, 16 dic: «a la vista del conserje… quita de autonomIA Lab»): arriba solo «Turnos».
    if (CONSERJE_SIN_FIRMA) $('quien').hidden = true;
    vista.innerHTML = '';
    if (modo === 'ejemplo') { window.TurnosConserje.pintar(vista, window.TurnosConserje.ejemplo(new Date())); return; }
    if (vistaComo) {
      var v = vistaComo;
      vista.appendChild(h('p', { clase: 'cargando', texto: 'Cargando los turnos de ' + v.persona.nombre + '…' }));
      turnosDePersona(v.persona).then(function (d) { if (vistaComo === v && rol === 'conserje') window.TurnosConserje.pintar(vista, d); })
        .catch(function (e) { if (vistaComo === v) { vista.innerHTML = ''; vista.appendChild(h('div', { clase: 'cuerpo' }, h('div', { clase: 'card vacio' }, B.mensaje(e)))); } });
      return;
    }
    var guardado = leerMisTurnos();
    if (guardado) window.TurnosConserje.pintar(vista, guardado);
    else vista.appendChild(h('p', { clase: 'cargando', texto: 'Cargando sus turnos…' }));
    function leer() {
      if (rol !== 'conserje' || vistaComo) return;
      var hoy = U.hoy();
      B.llamar('mis_turnos_turnos', { p_desde: CU.sumar(hoy, -1), p_hasta: CU.sumar(hoy, DIAS_ADELANTE) }).then(function (d) {
        if (rol !== 'conserje') return;
        d.nombre = yo && yo.nombre;
        if (d.marca) ponerMarca(d.marca, true);
        try { localStorage.setItem(CLAVE_MIS, JSON.stringify(d)); } catch (e) { /* nada */ }
        window.TurnosConserje.pintar(vista, d);
      }).catch(function (e) {
        if (/SESION_CADUCADA|CUENTA_DESACTIVADA|SIN_ROL|SIN_PERMISO/.test(e.message || '')) {
          try { localStorage.removeItem(CLAVE_MIS); } catch (x) { /* nada */ }
          return pantallaEntrar(B.mensaje(e));
        }
        if (!leerMisTurnos()) { vista.innerHTML = ''; vista.appendChild(h('div', { clase: 'cuerpo' }, h('div', { clase: 'card vacio' }, 'Ahora no puedo leer sus turnos. Compruebe que el móvil tiene internet.'))); }
      });
    }
    leer();
    clearInterval(relojConserje);
    relojConserje = setInterval(leer, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) leer(); });
  }

  // =====================================================================
  // Preguntar por voz (encargado, y pestaña «Preguntar» de dueño y administración)
  // Pulsar una vez para hablar y otra para terminar. Nada se borra ni se rompe.
  // =====================================================================
  var Voz = (function () {
    var conv = $('conversacion'), boton = $('microfono'), estado = $('estado'), formulario = $('escribir'), campoP = $('pregunta');
    var cuadrante = null, empezada = false;
    var Reconocimiento = window.SpeechRecognition || window.webkitSpeechRecognition;

    function el(etiqueta, clase, texto) { var e = document.createElement(etiqueta); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
    function burbujaTurnos(texto, opciones) {
      opciones = opciones || {};
      var b = el('div', 'burbuja turnos' + (opciones.aviso ? ' aviso' : ''));
      if (opciones.aviso) { var q = el('span', 'quien'); q.appendChild(ic('alerta', 18)); q.appendChild(document.createTextNode('Atención')); b.appendChild(q); }
      b.appendChild(el('p', 'texto', texto));
      var esc = el('button', 'escuchar'); esc.type = 'button';
      pintarEscuchar(esc, false);
      esc.addEventListener('click', function () { leer(texto, esc); });
      b.appendChild(esc);
      conv.appendChild(b);
      return b;
    }
    function burbujaUsted(texto, porVoz) {
      var b = el('div', 'burbuja usted'), q = el('span', 'quien');
      if (porVoz) q.appendChild(ic('mic', 14));
      q.appendChild(document.createTextNode(porVoz ? ' Usted dijo' : ' Usted preguntó'));
      b.appendChild(q); b.appendChild(el('p', 'texto', texto));
      conv.appendChild(b);
      return b;
    }
    function ver(e) { if (e && e.scrollIntoView) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

    // Cada pregunta lee el cuadrante de ese momento: así cuenta el último cambio.
    function preguntar(texto, porVoz) {
      callar();
      var u = burbujaUsted(texto, porVoz); ver(u);
      refrescar().then(function () {
        if (!cuadrante) { burbujaTurnos('Ahora no puedo leer el cuadrante. Compruebe que el móvil tiene internet y vuelva a preguntar.'); return; }
        burbujaTurnos(window.TurnosRespuestas.responder(texto, cuadrante, new Date()).texto);
        ver(u);
      });
    }
    function conPlazo(p, ms) { return Promise.race([p, new Promise(function (_, mal) { setTimeout(function () { mal(new Error('Failed: plazo')); }, ms); })]); }
    function refrescar() {
      var hoy = new Date();
      if (modo === 'ejemplo') { cuadrante = window.TurnosDatos.crearCuadranteEjemplo(hoy); return Promise.resolve(true); }
      var desde = CU.sumar(CU.clave(hoy), -7), hasta = CU.sumar(CU.clave(hoy), 21);
      return conPlazo(B.llamar('datos_turnos', { p_desde: desde, p_hasta: hasta }), 8000).then(function (d) {
        cuadrante = CU.construir(sinBorrador(d), desde, hasta);
        if (d.marca) ponerMarca(d.marca, true);
        return true;
      }).catch(function (e) {
        if (/SESION_CADUCADA|CUENTA_DESACTIVADA|SIN_ROL|SIN_PERMISO/.test(e.message || '')) { cuadrante = null; pantallaEntrar(B.mensaje(e)); }
        return false;
      });
    }

    // ---- leer en voz alta ----
    var voz = null, botonSonando = null;
    function elegirVoz() {
      var vs = window.speechSynthesis.getVoices();
      voz = vs.filter(function (v) { return v.lang === 'es-ES'; })[0] || vs.filter(function (v) { return /^es/i.test(v.lang); })[0] || null;
    }
    if ('speechSynthesis' in window) { elegirVoz(); window.speechSynthesis.onvoiceschanged = elegirVoz; }
    function pintarEscuchar(b, sonando) {
      b.classList.toggle('sonando', sonando);
      b.innerHTML = '';
      b.appendChild(ic(sonando ? 'parar' : 'vol', 20));
      b.appendChild(el('span', null, sonando ? 'Parar' : 'Escuchar'));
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
      u.lang = 'es-ES'; if (voz) u.voice = voz; u.rate = 0.92;
      u.onend = u.onerror = function () { if (botonSonando === b) { pintarEscuchar(b, false); botonSonando = null; } };
      botonSonando = b; pintarEscuchar(b, true);
      window.speechSynthesis.speak(u);
    }

    // ---- escuchar (voz a texto) ----
    var rec = null, escuchando = false, oidoFinal = '', oidoParcial = '', burbujaEscucha = null, limite = null, errorGrave = null;
    var cerrando = false, esperaCierre = null;
    function mostrarEscribir(motivo, decirlo) {
      if (decirlo && motivo && formulario.hidden) burbujaTurnos(motivo);
      formulario.hidden = false;
    }
    function pintarBoton() {
      boton.classList.toggle('escuchando', escuchando);
      boton.setAttribute('aria-label', escuchando ? 'Pulse para terminar' : 'Pulse y pregunte');
    }
    function actualizarOido() {
      if (!burbujaEscucha) return;
      var t = (oidoFinal + ' ' + oidoParcial).trim();
      burbujaEscucha.querySelector('.oido').textContent = t ? '«' + t + '»' : '';
    }
    function empezarEscucha() {
      callar(); errorGrave = null; oidoFinal = ''; oidoParcial = ''; escuchando = true;
      burbujaEscucha = el('div', 'burbuja escuchando');
      burbujaEscucha.appendChild(el('span', 'quien', 'Le escucho… Hable tranquilo.'));
      burbujaEscucha.appendChild(el('p', 'oido'));
      conv.appendChild(burbujaEscucha);
      burbujaEscucha.scrollIntoView({ behavior: 'smooth', block: 'end' });
      pintarBoton(); arrancar();
      clearTimeout(limite);
      limite = setTimeout(function () { if (escuchando) terminar(); }, 60000); // como mucho, un minuto
    }
    function arrancar() {
      rec = new Reconocimiento();
      rec.lang = 'es-ES'; rec.interimResults = true;
      rec.continuous = false; // en Android, una frase cada vez y se vuelve a escuchar hasta que pulse
      rec.maxAlternatives = 1;
      rec.onresult = function (ev) {
        var parcial = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var txt = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) oidoFinal = (oidoFinal + ' ' + txt).trim(); else parcial += txt;
        }
        oidoParcial = parcial; actualizarOido();
      };
      rec.onerror = function (ev) {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') errorGrave = 'Para hablar, el móvil tiene que dejar usar el micrófono. Mientras, puede escribir la pregunta.';
        else if (ev.error === 'network') errorGrave = 'Sin conexión no puedo entender la voz. Puede escribir la pregunta.';
        else if (ev.error === 'audio-capture') errorGrave = 'No encuentro el micrófono. Puede escribir la pregunta.';
      };
      rec.onend = function () {
        if (oidoParcial) { oidoFinal = (oidoFinal + ' ' + oidoParcial).trim(); oidoParcial = ''; }
        if (cerrando) { contestar(); return; } // ya pulsó para terminar: ahora llega lo último que oyó
        if (escuchando && !errorGrave) { try { arrancar(); return; } catch (e) { /* sigue */ } }
        if (escuchando) terminar();
      };
      try { rec.start(); } catch (e) { errorGrave = 'No he podido abrir el micrófono. Puede escribir la pregunta.'; terminar(); }
    }
    // Al pulsar para terminar se espera la frase que da el móvil (en Android llega al parar; como mucho 2,5 s).
    function terminar(sinPreguntar) {
      if (cerrando) return;
      escuchando = false; clearTimeout(limite); pintarBoton();
      var r = rec;
      if (sinPreguntar === true || !r) {
        rec = null;
        if (r) { r.onend = null; r.onresult = null; try { r.abort(); } catch (e) { /* ya parado */ } }
        if (sinPreguntar === true) { quitarEscucha(); return; }
        contestar(); return;
      }
      cerrando = true;
      try { r.stop(); } catch (e) { contestar(); return; }
      esperaCierre = setTimeout(contestar, 2500);
    }
    function quitarEscucha() { if (burbujaEscucha) { burbujaEscucha.remove(); burbujaEscucha = null; } }
    function contestar() {
      clearTimeout(esperaCierre); cerrando = false;
      var r = rec; rec = null;
      if (r) { r.onend = null; r.onresult = null; r.onerror = null; try { r.abort(); } catch (e) { /* ya parado */ } }
      if (oidoParcial) { oidoFinal = (oidoFinal + ' ' + oidoParcial).trim(); oidoParcial = ''; }
      quitarEscucha(); pintarBoton();
      if (errorGrave) { burbujaTurnos(errorGrave); mostrarEscribir(errorGrave); return; }
      var texto = oidoFinal.trim(); oidoFinal = '';
      if (!texto) { ver(burbujaTurnos('No le he oído bien. Pulse el botón, hable cerca del móvil y vuelva a pulsar al terminar.')); return; }
      preguntar(texto.charAt(0).toUpperCase() + texto.slice(1), true);
    }
    boton.addEventListener('click', function () {
      if (!Reconocimiento) { mostrarEscribir('Este móvil no entiende la voz. Escriba la pregunta abajo.', true); campoP.focus(); return; }
      if (cerrando) return;
      if (escuchando) terminar(); else empezarEscucha();
    });
    formulario.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var t = campoP.value.trim();
      if (!t) { campoP.focus(); return; }
      campoP.value = ''; campoP.blur();
      preguntar(t, false);
    });

    // Al abrir: saludo y aviso de huecos (la app se adelanta).
    function bienvenida() {
      refrescar().then(function () {
        var ahora = new Date();
        var primera = cuadrante && cuadrante.comunidades[0] ? cuadrante.comunidades[0].nombre : 'Los Remedios';
        if (!cuadrante) { burbujaTurnos('Ahora no puedo leer el cuadrante. Compruebe que el móvil tiene internet.'); return; }
        var aviso = window.TurnosRespuestas.avisoAlAbrir(cuadrante, ahora);
        if (aviso.huecos) burbujaTurnos(aviso.texto, { aviso: true });
        burbujaTurnos(window.TurnosRespuestas.saludo(ahora) + '. Pulse el botón verde y pregúnteme por los turnos. Por ejemplo: ¿quién está hoy en ' + primera + ' por la tarde?');
      });
    }

    function mostrar(titulo) {
      vista.hidden = true; preguntarSec.hidden = false;
      var p = window.TurnosRespuestas.fechaCabecera(new Date()).split(', ');
      $('preguntar-fecha').textContent = U.mayus(p[0]) + ', ' + p[1];
      $('preguntar-titulo').textContent = titulo || '¿Qué necesita saber?';
      if (!Reconocimiento) { boton.hidden = true; mostrarEscribir('Este móvil no entiende la voz. Escriba la pregunta abajo.', true); }
      if (!empezada) { empezada = true; bienvenida(); }
      else if (conv.lastChild) conv.lastChild.scrollIntoView({ block: 'end' });
    }
    function ocultar() { callar(); if (escuchando) terminar(true); preguntarSec.hidden = true; vista.hidden = false; }
    function parar() { if (escuchando) terminar(true); empezada = false; conv.innerHTML = ''; formulario.hidden = true; }

    // Lee el cuadrante de este momento (para «Todos los turnos»).
    function leerCuadrante() { return refrescar().then(function () { return cuadrante; }); }
    return { mostrar: mostrar, ocultar: ocultar, callar: callar, parar: parar, leerCuadrante: leerCuadrante };
  })();

  // ---------- primera pantalla del encargado (v0.10.15) ----------
  // Carlos, 15 dic: «Esta va a ser la primera pantalla del encargado… hoy…, mañana y escoger fecha». Con
  // ENCARGADO_TURNOS = false vuelve lo de antes (la voz primero y «Ver todos los turnos»). La voz sigue a un toque:
  // el micrófono verde de arriba a la derecha; desde la voz, «Ver los turnos» vuelve aquí.
  var ENCARGADO_TURNOS = true;
  // v0.10.20 (Carlos, 15 dic: «quita el micrófono del encargado por el momento»; «esa es la única pantalla que tiene el
  // encargado… entre más básico, mejor»): sin el micrófono de arriba, el encargado solo tiene su pantalla de turnos.
  // En true vuelve el micrófono (la voz no se borra); las pruebas lo encienden con window.TURNOS_VOZ_ENCARGADO.
  var ENCARGADO_VOZ = false;
  var ENCARGADO_SIN_FIRMA = true;
  var CONSERJE_SIN_FIRMA = true;
  function vozEncargado() { return ENCARGADO_VOZ || !!window.TURNOS_VOZ_ENCARGADO; }
  var DIAS_ENCARGADO = 90;   // de hoy en adelante (la base da 93 días de una vez)
  var cuadranteEnc = null;
  function leerAdelante() {
    var hoy = U.hoy(), hasta = CU.sumar(hoy, DIAS_ENCARGADO);
    if (modo === 'ejemplo') return Promise.resolve(window.TurnosDatos.crearCuadranteEjemplo(new Date()));
    return Promise.race([B.llamar('datos_turnos', { p_desde: hoy, p_hasta: hasta }),
      new Promise(function (_, mal) { setTimeout(function () { mal(new Error('Failed: plazo')); }, 8000); })]).then(function (d) {
      if (d.marca) ponerMarca(d.marca, true);
      cuadranteEnc = CU.construir(sinBorrador(d), hoy, hasta);
      return cuadranteEnc;
    }, function (e) {
      if (/SESION_CADUCADA|CUENTA_DESACTIVADA|SIN_ROL|SIN_PERMISO/.test(e.message || '')) { pantallaEntrar(B.mensaje(e)); return 'fuera'; }
      return cuadranteEnc;   // sin conexión: lo último que se leyó
    });
  }
  function turnosEncargado() {
    Voz.callar(); Voz.ocultar();
    vista.hidden = false; vista.innerHTML = '';
    vista.appendChild(h('p', { clase: 'cargando', texto: 'Cargando los turnos…' }));
    $('hablar').hidden = !vozEncargado();
    // v0.10.21 (Carlos: «quita de autonomIA Lab»): en la pantalla del encargado, arriba solo «Turnos».
    if (ENCARGADO_SIN_FIRMA) $('quien').hidden = true;
    window.scrollTo(0, 0);
    leerAdelante().then(function (c) {
      if (c === 'fuera' || rol !== 'voz' || preguntarSec.hidden === false) return;
      if (!c) { vista.innerHTML = ''; vista.appendChild(h('div', { clase: 'cuerpo' }, h('div', { clase: 'card vacio' }, 'Ahora no puedo leer el cuadrante. Compruebe que el móvil tiene internet.'),
        h('button', { type: 'button', clase: 'todos-volver', onclick: turnosEncargado }, 'Volver a intentarlo'))); return; }
      window.TurnosEncargado.pintar(vista, c);
    });
  }
  // v0.10.21: cada vez que vuelve a la app (la cerró, cambió de app o se apagó la pantalla), su pantalla vuelve a «Hoy»
  // con los turnos al día.
  var ENCARGADO_VUELVE_A_HOY = true;
  document.addEventListener('visibilitychange', function () {
    if (!ENCARGADO_VUELVE_A_HOY || !ENCARGADO_TURNOS || rol !== 'voz') return;
    var dias = $('enc-dias');
    if (!dias || dias.hidden) return;   // solo si está en su pantalla de turnos (no en la voz)
    if (document.hidden) { window.TurnosEncargado.aHoy(); return; }
    window.TurnosEncargado.aHoy();
    if (cuadranteEnc) window.TurnosEncargado.pintar(vista, cuadranteEnc);   // ya en hoy; luego, los turnos al día
    leerAdelante().then(function (c) { if (c && c !== 'fuera' && rol === 'voz' && !$('enc-dias').hidden) window.TurnosEncargado.pintar(vista, c); });
  });
  $('hablar').addEventListener('click', function () {
    if (rol !== 'voz' || (ENCARGADO_TURNOS && !vozEncargado())) return;
    window.TurnosEncargado.ocultar(); $('hablar').hidden = true;
    vista.innerHTML = '';
    Voz.mostrar('¿Qué necesita saber?');
    window.scrollTo(0, 0);
  });

  // ---------- «Todos los turnos» (encargado): un día cada vez, por comunidad ----------
  function volverAPreguntar() { if (rol === 'voz') { vista.innerHTML = ''; Voz.mostrar(); window.scrollTo(0, 0); } }
  $('ver-todos').addEventListener('click', function () {
    if (ENCARGADO_TURNOS) return turnosEncargado();
    Voz.ocultar();
    vista.innerHTML = '';
    vista.appendChild(h('p', { clase: 'cargando', texto: 'Cargando los turnos…' }));
    window.scrollTo(0, 0);
    Voz.leerCuadrante().then(function (c) {
      if (rol !== 'voz' || preguntarSec.hidden === false) return;
      if (!c) { vista.innerHTML = ''; vista.appendChild(h('div', { clase: 'cuerpo' }, h('div', { clase: 'card vacio' }, 'Ahora no puedo leer el cuadrante. Compruebe que el móvil tiene internet.'),
        h('button', { type: 'button', clase: 'todos-volver', onclick: volverAPreguntar }, 'Volver a preguntar'))); return; }
      window.TurnosTodos.pintar(vista, c, volverAPreguntar);
    });
  });

  // ---------- empezar ----------
  (B ? vueltaDeGoogle() : Promise.resolve(false)).then(function (g) { if (!g) enlaceDeCorreo().then(function (era) { if (!era) iniciar(); }); });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* sin conexión no pasa nada */ });
  }
})();

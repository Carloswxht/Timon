/* Turnos · conexión con la base (autonomIA Lab, Supabase).
   Solo la clave publicable, que es pública por diseño: la seguridad está en las funciones
   *_turnos de la base, que comprueban la cuenta, su empresa y su permiso. */
(function (raiz) {
  'use strict';
  var URL_BASE = 'https://dorunbacwnkwdatfscri.supabase.co';
  var CLAVE_PUBLICABLE = 'sb_publishable_PK12CcvGBEZsFT9lsLpSIA_IsP-v8iS';
  var cliente = raiz.supabase.createClient(URL_BASE, CLAVE_PUBLICABLE, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: raiz.TURNOS_SESION || 'turnos-sesion' }
  });

  // Mensajes claros para los errores de la base.
  var MENSAJES = {
    SESION_CADUCADA: 'Su sesión ha caducado. Vuelva a entrar.',
    CUENTA_DESACTIVADA: 'Esta cuenta está desactivada. Hable con el dueño de la empresa.',
    SIN_ROL: 'Esta cuenta aún no tiene un rol. Hable con el dueño de la empresa.',
    SIN_PERMISO: 'Esta cuenta no tiene permiso para hacer esto.',
    FALTAN_DATOS: 'Faltan datos: revise el formulario.',
    DATOS_NO_VALIDOS: 'Algún dato no es válido: revise el formulario.',
    MES_VACIO: 'Este mes aún no tiene turnos: prepárelo antes de enviarlo.',
    NOVEDAD_SOLAPADA: 'Esta persona ya tiene una novedad en esas fechas. Cambie esa en lugar de apuntar otra.',
    EMAIL_NO_VALIDO: 'El correo no es válido.',
    EMAIL_EN_USO: 'Ese correo ya tiene una cuenta en autonomIA Lab. Use otro.',
    PASSWORD_CORTA: 'La contraseña debe tener al menos 8 caracteres.',
    NOMBRE_EN_USO: 'Ya hay un rol con ese nombre.',
    YA_HAY_DATOS: 'La empresa ya tiene datos: el ejemplo solo se carga en una empresa vacía.',
    LOGO_NO_VALIDO: 'El logo debe ser una dirección que empiece por https://',
    ICONO_NO_VALIDO: 'El icono no es válido. Elija otra imagen.',
    ARCHIVO_NO_VALIDO: 'Esa imagen no vale. Elija otra (una foto o un PNG).',
    ARCHIVO_GRANDE: 'La imagen es demasiado grande. Elija otra más pequeña.',
    DEMASIADOS: 'Se ha llegado al máximo permitido.',
    DEMASIADOS_INTENTOS: 'Demasiados cambios seguidos. Espere un rato y vuelva a intentarlo.',
    SLUG_NO_VALIDO: 'La dirección corta solo admite minúsculas, números y guiones (de 2 a 40).',
    SLUG_EN_USO: 'Esa dirección corta ya la usa otra empresa. Elija otra.',
    NO_EXISTE: 'Esa empresa no existe.',
    FALTA_PERSONA: 'Elija quién es esta persona en el cuadrante: así verá solo sus turnos.',
    PERSONA_CON_CUENTA: 'Esa persona del cuadrante ya tiene una cuenta. Elija otra.'
  };
  function mensaje(error) {
    var m = String((error && (error.message || error.error_description)) || error || '');
    for (var k in MENSAJES) if (m.indexOf(k) >= 0) return MENSAJES[k];
    if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/security purposes|rate limit|after \d+ seconds/i.test(m)) return 'Espere un minuto antes de pedir otro correo.';
    if (/fetch|network|Failed/i.test(m)) return 'No hay conexión. Compruebe internet y vuelva a intentarlo.';
    return 'Algo ha fallado. Vuelva a intentarlo.';
  }
  async function llamar(funcion, args) {
    var r = await cliente.rpc(funcion, args || {});
    if (r.error) { var e = new Error(r.error.message); e.codigo = r.error.message; throw e; }
    return r.data;
  }
  // El dictado añade a veces espacios o un punto al final del correo.
  function limpiarCorreo(c) { return String(c || '').trim().replace(/[\s.]+$/, '').toLowerCase(); }

  // v0.10.25: ¿está encendida la entrada con Google en Supabase? (Authentication → Providers → Google).
  // Si no lo está, o no hay conexión, la app enseña directamente el correo y la contraseña.
  var googleListo = null;
  function hayGoogle() {
    if (!googleListo) googleListo = fetch(URL_BASE + '/auth/v1/settings', { headers: { apikey: CLAVE_PUBLICABLE } })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { return !!(j && j.external && j.external.google); }, function () { return false; });
    return googleListo;
  }

  raiz.TurnosBase = { url: URL_BASE, clave: CLAVE_PUBLICABLE, cliente: cliente, llamar: llamar, mensaje: mensaje, limpiarCorreo: limpiarCorreo, hayGoogle: hayGoogle };
})(this);

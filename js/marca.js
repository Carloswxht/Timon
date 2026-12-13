/* Turnos · aspecto de cada empresa (nombre, color y logo), guardado en la base por el dueño.
   La app del encargado y el panel llevan el nombre y el color de la empresa; «Turnos de autonomIA Lab», pequeño.
   Se guarda una copia en el móvil para que al abrir salga ya con su aspecto. */
(function (raiz) {
  'use strict';
  var AZUL = '#1F4E99';
  var CLAVE = 'turnos-marca';

  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function luz(hex) {
    return rgb(hex).map(function (c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); })
      .reduce(function (s, c, i) { return s + c * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  // Contraste con el blanco (1 a 21). Con menos de 4,5 el texto blanco no se lee bien.
  function contrasteBlanco(hex) { return 1.05 / (luz(hex) + 0.05); }
  function valido(hex) { return /^#[0-9a-fA-F]{6}$/.test(hex || ''); }

  function inicial(nombre) {
    var palabras = String(nombre || '').replace(/^(conserjer[ií]a|limpiezas?|servicios|seguridad|grupo|empresa)\s+/i, '').trim();
    return (palabras.charAt(0) || 'T').toUpperCase();
  }

  // Pone el aspecto: color en la variable --azul (si se lee bien sobre blanco), avatar y título.
  function aplicar(marca, partes) {
    marca = marca || {};
    var color = valido(marca.color) ? marca.color : AZUL;
    var legible = contrasteBlanco(color) >= 4.5;
    var raizCss = document.documentElement.style;
    raizCss.setProperty('--azul', legible ? color : AZUL);
    if (partes.avatar) {
      var a = partes.avatar;
      a.innerHTML = '';
      a.style.background = color;
      a.style.color = legible ? '#fff' : '#15171A';
      var letra = document.createTextNode(inicial(marca.nombre));
      if (marca.logo && /^https:\/\//.test(marca.logo)) {
        var img = document.createElement('img');
        img.alt = ''; img.referrerPolicy = 'no-referrer'; img.src = marca.logo;
        img.onerror = function () { a.innerHTML = ''; a.appendChild(letra); a.classList.remove('con-logo'); };
        a.classList.add('con-logo');
        a.appendChild(img);
      } else {
        a.classList.remove('con-logo');
        a.appendChild(letra);
      }
    }
    if (partes.titulo && marca.nombre) partes.titulo.textContent = marca.nombre;
  }

  function guardar(marca) { try { localStorage.setItem(CLAVE, JSON.stringify(marca || null)); } catch (e) { /* sin sitio: no pasa nada */ } }
  function guardada() { try { return JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { return null; } }
  function olvidar() { try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ } }

  // Enlace de cada empresa: ?e=SLUG (https://turnos.autonomialab.es/?e=timon y /panel/?e=timon).
  // Se lee al abrir la página, antes de que se quite nada de la dirección.
  var SLUG = (function () {
    try { var e = (new URLSearchParams(location.search).get('e') || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9-]{1,39}$/.test(e) ? e : null; }
    catch (x) { return null; }
  })();
  function enlace() { return SLUG; }
  // La misma página con el enlace de la empresa (para la vuelta de los correos).
  function conEnlace(ruta) { return ruta + (SLUG ? '?e=' + SLUG : ''); }
  // Imagen pública de la empresa del enlace (nombre, color y logo; sin cuenta). null si no hay enlace o no existe.
  function delEnlace(base) {
    if (!SLUG || !base) return Promise.resolve(null);
    return base.llamar('marca_publica_turnos', { p_slug: SLUG }).catch(function () { return null; });
  }

  raiz.TurnosMarca = { AZUL: AZUL, aplicar: aplicar, guardar: guardar, guardada: guardada, olvidar: olvidar,
    contrasteBlanco: contrasteBlanco, valido: valido, inicial: inicial, enlace: enlace, conEnlace: conEnlace, delEnlace: delEnlace };
})(this);

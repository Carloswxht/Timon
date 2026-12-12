/* Timón · cuadrante de EJEMPLO (Fase 1, sin base).
   Todo inventado: comunidades, personas y turnos. Las fechas se calculan
   a partir del día en que se abre, para que siempre haya datos.
   En la Fase 2 esto lo dará la base (carpeta `timon`, funciones `*_timon`). */
(function (raiz) {
  'use strict';

  var FRANJAS = {
    manana: { nombre: 'mañana', desde: '7:00', hasta: '15:00', horario: 'de 7 de la mañana a 3 de la tarde', fin: 'las 3 de la tarde', orden: 1 },
    tarde: { nombre: 'tarde', desde: '15:00', hasta: '23:00', horario: 'de 3 de la tarde a 11 de la noche', fin: 'las 11 de la noche', orden: 2 },
    noche: { nombre: 'noche', desde: '23:00', hasta: '7:00', horario: 'de 11 de la noche a 7 de la mañana', fin: 'las 7 de la mañana', orden: 3 }
  };

  var COMUNIDADES = [
    { id: 'remedios', nombre: 'Los Remedios', alias: ['remedios', 'asuncion'], direccion: 'calle Asunción, 40' },
    { id: 'triana', nombre: 'Triana', alias: ['triana', 'pages del corro'], direccion: 'calle Pagés del Corro, 90' },
    { id: 'nervion', nombre: 'Nervión', alias: ['nervion', 'luis de morales'], direccion: 'calle Luis de Morales, 12' },
    { id: 'heliopolis', nombre: 'Heliópolis', alias: ['heliopolis'], direccion: 'avenida de la Palmera, 51' },
    { id: 'porvenir', nombre: 'El Porvenir', alias: ['porvenir'], direccion: 'calle Felipe II, 8' }
  ];

  var TRABAJADORES = [
    { id: 'luis', nombre: 'Luis Moreno', alias: ['luis'] },
    { id: 'pepa', nombre: 'Pepa Romero', alias: ['pepa', 'josefa'] },
    { id: 'antonio', nombre: 'Antonio Ruiz', alias: ['antonio'] },
    { id: 'rocio', nombre: 'Rocío Navarro', alias: ['rocio'] },
    { id: 'manuel', nombre: 'Manuel Díaz', alias: ['manuel', 'manolo'] },
    { id: 'javier', nombre: 'Javier Prieto', alias: ['javier', 'javi'] },
    { id: 'paco', nombre: 'Paco Mena', alias: ['paco', 'francisco'] },
    { id: 'carmen', nombre: 'Carmen Vega', alias: ['carmen'] },
    { id: 'lola', nombre: 'Lola Gil', alias: ['lola', 'dolores'] },
    { id: 'rafael', nombre: 'Rafael Ortiz', alias: ['rafael', 'rafa'] }
  ];

  // De lunes a viernes: el titular de cada puesto.
  var LABORABLES = [
    ['remedios', 'manana', 'luis'], ['remedios', 'tarde', 'pepa'],
    ['triana', 'manana', 'antonio'], ['triana', 'tarde', 'rocio'],
    ['nervion', 'manana', 'manuel'], ['nervion', 'tarde', 'javier'], ['nervion', 'noche', 'paco'],
    ['heliopolis', 'manana', 'carmen'],
    ['porvenir', 'manana', 'lola']
  ];
  // Sábados y domingos, menos puestos.
  var FINDE = [
    ['remedios', 'manana', 'rafael'], ['remedios', 'tarde', 'lola'],
    ['triana', 'manana', 'pepa'],
    ['nervion', 'manana', 'javier'], ['nervion', 'tarde', 'antonio'], ['nervion', 'noche', 'manuel']
  ];

  function soloDia(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function sumarDias(d, n) { var x = soloDia(d); x.setDate(x.getDate() + n); return x; }
  function clave(d) {
    var m = d.getMonth() + 1, dd = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function esLaborable(d) { var w = d.getDay(); return w >= 1 && w <= 5; }
  function siguienteLaborable(d) { var x = soloDia(d); while (!esLaborable(x)) x = sumarDias(x, 1); return x; }

  function crearCuadranteEjemplo(ahora) {
    var hoy = soloDia(ahora || new Date());

    // Ausencias (sin motivos de salud: solo el tipo).
    var huecoTriana = siguienteLaborable(sumarDias(hoy, 1));
    var huecoNervion = sumarDias(huecoTriana, 2);
    var ausencias = [
      { trabajador: 'carmen', tipo: 'vacaciones', desde: clave(sumarDias(hoy, -2)), hasta: clave(sumarDias(hoy, 8)) },
      { trabajador: 'rocio', tipo: 'permiso', desde: clave(huecoTriana), hasta: clave(huecoTriana) },
      { trabajador: 'paco', tipo: 'permiso', desde: clave(huecoNervion), hasta: clave(huecoNervion) }
    ];

    function ausente(trabajador, dia) {
      var k = clave(dia);
      for (var i = 0; i < ausencias.length; i++) {
        var a = ausencias[i];
        if (a.trabajador === trabajador && a.desde <= k && k <= a.hasta) return a;
      }
      return null;
    }

    var turnos = [];
    for (var n = -7; n <= 21; n++) {
      var dia = sumarDias(hoy, n);
      var puestos = esLaborable(dia) ? LABORABLES : FINDE;
      for (var p = 0; p < puestos.length; p++) {
        var t = { fecha: clave(dia), comunidad: puestos[p][0], franja: puestos[p][1], trabajador: puestos[p][2], sustituye_a: null };
        if (ausente(t.trabajador, dia)) {
          var titular = t.trabajador;
          // Rafael es el correturnos: cubre a Carmen entre semana.
          if (titular === 'carmen') { t.trabajador = 'rafael'; t.sustituye_a = titular; }
          else { t.trabajador = null; t.sustituye_a = titular; } // hueco sin cubrir
        }
        turnos.push(t);
      }
    }

    return {
      negocio: 'Conserjería de ejemplo',
      ejemplo: true,
      franjas: FRANJAS,
      comunidades: COMUNIDADES,
      trabajadores: TRABAJADORES,
      turnos: turnos,
      ausencias: ausencias
    };
  }

  var api = { crearCuadranteEjemplo: crearCuadranteEjemplo, clave: clave, sumarDias: sumarDias, soloDia: soloDia };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.TimonDatos = api;
})(this);

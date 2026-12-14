// Pruebas del motor de respuestas (sin IA). Uso: node pruebas/respuestas.test.js
const assert = require('assert');
const D = require('../js/datos-ejemplo.js'), R = require('../js/respuestas.js');
const SAB = new Date(2026, 11, 12, 10, 30); // sábado 12 dic, 10:30
const c = D.crearCuadranteEjemplo(SAB);
const r = (p, a) => R.responder(p, c, a || SAB).texto;
let n = 0; const ok = (p, contiene, a) => { const t = r(p, a); n++;
  for (const x of [].concat(contiene)) assert.ok(t.includes(x), `«${p}» → «${t}» no contiene «${x}»`); };

ok('¿Quién está hoy en Los Remedios por la tarde?', ['Hoy por la tarde, en Los Remedios, está Lola Gil', 'de 15:00 a 23:00']);
ok('¿quién está mañana por la mañana en Triana?', ['Mañana domingo por la mañana, en Triana, está Pepa Romero']);
ok('¿Qué huecos hay?', ['Hay 2 huecos sin cubrir', 'el lunes 14 en Triana por la tarde', 'el miércoles 16 en Nervión por la noche']);
ok('¿hay huecos en Nervión?', ['Hay 1 hueco sin cubrir en Nervión']);
ok('¿Quién está el lunes en Triana por la tarde?', ['no hay nadie: es un hueco sin cubrir', 'Le tocaba a Rocío Navarro', 'con permiso']);
ok('¿Quién está el lunes en Heliópolis?', ['Rafael Ortiz']);
ok('¿Quién está el lunes en Heliópolis por la mañana?', ['Cubre a Carmen Vega', 'de vacaciones']);
ok('¿Qué tiene Carmen el lunes?', ['Carmen Vega no trabaja', 'de vacaciones hasta el domingo 20']);
ok('¿Quién falta esta semana?', ['Faltan 3 personas', 'Carmen Vega']);
ok('¿Dónde está Luis el lunes?', ['Luis Moreno trabaja en Los Remedios por la mañana']);
ok('¿Quién está ahora en Nervión?', ['Ahora mismo en Nervión está Javier Prieto', 'hasta las 15:00']);
ok('¿Quién está ahora en Nervión?', ['Manuel Díaz', 'turno de noche'], new Date(2026, 11, 13, 3, 0)); // de madrugada, turno de la noche anterior
ok('¿Quién está en Heliópolis hoy por la tarde?', ['no hay turnos en Heliópolis']);
ok('¿Quién está el lunes en El Porvenir por la tarde?', ['no hay turno de tarde', 'Solo hay turno por la mañana, con Lola Gil']);
ok('¿Y mañana quién abre en Nervión?', ['Mañana domingo abre Nervión Javier Prieto, a las 7:00']);
ok('¿Quién cierra hoy Los Remedios?', ['Hoy cierra Los Remedios Lola Gil, a las 23:00']);
ok('¿Quién libra mañana?', ['Mañana domingo tienen el día libre', 'Luis Moreno', 'Carmen Vega (de vacaciones)']);
ok('¿Quién tiene el día libre mañana?', ['Mañana domingo tienen el día libre', 'Luis Moreno']);
ok('¿Quién descansa mañana?', ['tienen el día libre']);
ok('¿Libra Luis el lunes?', ['No. El lunes 14 Luis Moreno trabaja en Los Remedios']);
ok('¿Dónde está Luis el martes 22?', ['El martes 22']); // manda el número, no el próximo martes
// Dos personas con el mismo nombre de pila: gana el nombre completo que se dice.
{ const c2 = JSON.parse(JSON.stringify(c)); c2.trabajadores.unshift({ id: 'tx', nombre: 'Luis Alberto Prieto', alias: ['luis alberto prieto', 'luis'] });
  const t = R.responder('¿Dónde está Luis Moreno el lunes?', c2, SAB).texto; n++; assert.ok(t.includes('Luis Moreno'), t); }
// Nunca inventar
ok('¿Quién está en Bermejales hoy?', ['No tengo «bermejales» en el cuadrante']);
ok('¿Dónde está Federico?', ['No tengo a nadie llamado «Federico»']);
ok('dame el teléfono de Luis', ['No tengo teléfonos en el cuadrante']);
ok('¿Quién está el 3 de marzo en Triana?', ['No tengo turnos']);
ok('qué tal el tiempo', ['no le he entendido']);
ok('', ['No le he oído']);
console.log('PRUEBAS_OK', n);

// Pruebas de js/cuadrante.js: horario fijo + cambios → cuadrante. Uso: node pruebas/cuadrante.test.js
const assert = require('assert');
const C = require('../js/cuadrante.js');
const R = require('../js/respuestas.js');

const datos = {
  negocio: 'Prueba',
  franjas: { manana: { desde: '06:00', hasta: '14:00' } },
  comunidades: [{ id: 1, nombre: 'Residencial Los Olivos', alias: ['olivos viejo'] }, { id: 2, nombre: 'Torre Sur', alias: [] },
    { id: 3, nombre: 'Archivada', alias: [], activo: false }],
  trabajadores: [{ id: 1, nombre: 'Luis Moreno', alias: [] }, { id: 2, nombre: 'Pepa Romero', alias: ['josefa'] }, { id: 3, nombre: 'Rafa Gil', alias: [] }],
  fijos: [
    { comunidad_id: 1, franja: 'manana', dias: [1, 2, 3, 4, 5], trabajador_id: 1, desde: '2026-12-01', hasta: null },
    { comunidad_id: 2, franja: 'tarde', dias: [1, 2, 3, 4, 5, 6, 7], trabajador_id: 2, desde: '2026-12-01', hasta: '2026-12-31' },
    { comunidad_id: 2, franja: 'noche', dias: [6], trabajador_id: null, desde: '2026-12-01', hasta: null },
    { comunidad_id: 3, franja: 'manana', dias: [1, 2, 3, 4, 5, 6, 7], trabajador_id: 3, desde: '2026-12-01', hasta: null }
  ],
  cambios: [
    { tipo: 'ausencia', trabajador_id: 1, motivo: 'ausencia', desde: '2026-12-14', hasta: '2026-12-15' },
    { tipo: 'cubre', trabajador_id: 3, comunidad_id: 1, franja: 'manana', desde: '2026-12-15', hasta: '2026-12-20' },
    { tipo: 'extra', trabajador_id: 1, comunidad_id: 2, franja: 'manana', desde: '2026-12-16', hasta: '2026-12-16' },
    { tipo: 'sin_turno', comunidad_id: 2, franja: null, desde: '2026-12-17', hasta: '2026-12-17' }
  ]
};
const c = C.construir(datos, '2026-12-12', '2026-12-20');
const de = (f, com, fr) => c.turnos.filter(t => t.fecha === f && t.comunidad === com && t.franja === fr);
let n = 0; const ok = (v, m) => { assert.ok(v, m); n++; };

ok(c.franjas.manana.horario === 'de 6:00 a 14:00' && c.franjas.tarde.horario === 'de 15:00 a 23:00', 'horas de la empresa y por defecto');
ok(c.comunidades.length === 2, 'la archivada no sale');
ok(!c.turnos.some(t => t.comunidad === 'c3'), 'sin turnos de la archivada');
ok(c.comunidades[0].alias.includes('olivos') && c.comunidades[0].alias.includes('olivos viejo'), 'alias solos y guardados');
ok(c.trabajadores[1].alias.includes('pepa') && c.trabajadores[1].alias.includes('josefa'), 'alias de persona');
ok(de('2026-12-12', 'c1', 'manana').length === 0, 'sábado sin turno de lunes a viernes');
ok(de('2026-12-12', 'c2', 'noche')[0].trabajador === null, 'puesto sin asignar = hueco');
ok(de('2026-12-14', 'c1', 'manana')[0].trabajador === null && de('2026-12-14', 'c1', 'manana')[0].sustituye_a === 't1', 'ausencia deja hueco');
ok(de('2026-12-15', 'c1', 'manana')[0].trabajador === 't3' && de('2026-12-15', 'c1', 'manana')[0].sustituye_a === 't1', 'cubre el hueco');
ok(de('2026-12-16', 'c1', 'manana')[0].trabajador === 't3' && de('2026-12-16', 'c1', 'manana')[0].sustituye_a === 't1', 'cubre al titular presente');
ok(de('2026-12-19', 'c1', 'manana').length === 0, 'cubrir no crea turnos el sábado');
ok(de('2026-12-16', 'c2', 'manana')[0].trabajador === 't1', 'turno extra');
ok(c.turnos.filter(t => t.fecha === '2026-12-17' && t.comunidad === 'c2').length === 0, 'día sin turno');
ok(c.ausencias[0].tipo === 'ausencia', 'ausencia sin motivo');

const ahora = new Date(2026, 11, 14, 10, 0);
const r = q => R.responder(q, c, ahora).texto;
ok(/Los Olivos.*no hay nadie.*Luis Moreno, que está ausente hasta el martes 15/.test(r('¿quién está hoy en los olivos por la mañana?')), r('¿quién está hoy en los olivos por la mañana?'));
ok(/Josefa|Pepa Romero/.test(r('¿dónde trabaja josefa hoy?')), r('¿dónde trabaja josefa hoy?'));
ok(/de 6:00 a 14:00/.test(r('¿quién está el miércoles en los olivos por la mañana?')), r('¿quién está el miércoles en los olivos por la mañana?'));
ok(/No tengo/.test(r('¿quién está hoy en Bellavista?')), 'nunca inventa');
console.log('CUADRANTE_OK ' + n);

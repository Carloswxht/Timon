/* Turnos · «mis turnos» de la base (privado.mis_turnos_calc) frente al cuadrante de la app (js/cuadrante.js).
   Con muchos cambios al azar (ausencias, quién cubre, extras y días sin turno), para cada persona
   la base debe dar exactamente los mismos turnos que la app. Necesita la base turnos_roles de pruebas/base.sh.
   Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres node pruebas/mis-turnos.test.js */
'use strict';
const { Client } = require('pg');
const CU = require('../js/cuadrante.js');

(async () => {
  const db = new Client({ database: 'turnos_roles' });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  const neg = (await q("select id from comun.negocios where slug = 'conserjeria-a'"))[0].id;
  const coms = (await q('select id from turnos.comunidades_turnos where negocio_id = $1 and activo', [neg])).map((r) => r.id);
  const tras = (await q('select id from turnos.trabajadores_turnos where negocio_id = $1', [neg])).map((r) => r.id);
  const hoy = (await q('select current_date::text d'))[0].d;
  let semilla = 7;
  const azar = (n) => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla % n; };
  const uno = (l) => l[azar(l.length)];
  const fr = ['manana', 'tarde', 'noche'];
  for (let i = 0; i < 120; i++) {
    const tipo = uno(['ausencia', 'cubre', 'cubre', 'extra', 'extra', 'sin_turno']);
    const desde = CU.sumar(hoy, azar(30) - 3), hasta = CU.sumar(desde, azar(4));
    await q(`insert into turnos.cambios_turnos (negocio_id, tipo, trabajador_id, comunidad_id, franja, motivo, desde, hasta, anulado, created_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + ($10 || ' seconds')::interval)`,
      [neg, tipo, tipo === 'sin_turno' ? null : uno(tras), tipo === 'ausencia' ? null : uno(coms),
       tipo === 'ausencia' || (tipo === 'sin_turno' && azar(2)) ? null : uno(fr),
       tipo === 'ausencia' ? uno(['vacaciones', 'permiso', 'ausencia']) : null, desde, hasta, azar(10) === 0, String(azar(100000))]);
  }
  const desde = hoy, hasta = CU.sumar(hoy, 30);
  await q("select set_config('prueba.uid', (select auth_id::text from comun.usuarios where email = 'dueno.a@prueba.es'), false)");
  const datos = (await q('select public.datos_turnos($1, $2) d', [desde, hasta]))[0].d;
  const c = CU.construir(datos, desde, hasta);
  const idDe = {};
  datos.comunidades.forEach((y) => { idDe[y.nombre] = String(y.id); });
  let total = 0;
  for (const t of tras) {
    const app = c.turnos.filter((x) => x.trabajador === 't' + t)
      .map((x) => x.fecha + ' ' + x.comunidad.slice(1) + ' ' + x.franja);
    const base = (await q('select privado.mis_turnos_calc($1, $2, $3, $4) r', [neg, t, desde, hasta]))[0].r
      .map((x) => x.fecha + ' ' + idDe[x.comunidad] + ' ' + x.franja);
    const a = [...new Set(app)].sort().join('\n'), b = [...new Set(base)].sort().join('\n');
    if (a !== b) { console.log('DISTINTO para', t, '\nAPP:\n' + a + '\nBASE:\n' + b); process.exit(1); }
    total += app.length;
  }
  await db.end();
  console.log('MIS_TURNOS_OK', total, 'turnos de', tras.length, 'personas');
})().catch((e) => { console.error(e); process.exit(1); });

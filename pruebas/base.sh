#!/bin/sh
# Prueba la carpeta turnopro en un Postgres local (base vacía cada vez).
# Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres sh pruebas/base.sh
set -e
export PGOPTIONS="-c client_min_messages=warning"
cd "$(dirname "$0")/.."
dropdb --if-exists turnopro_prueba && createdb turnopro_prueba
psql -q -X -v ON_ERROR_STOP=1 -d turnopro_prueba -f pruebas/base-simulada.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnopro_prueba -f datos/cambios/2026-12-12-turnopro-base.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnopro_prueba -f datos/cambios/2026-12-12-turnopro-base.sql   # dos veces: no rompe
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnopro_prueba -f pruebas/base.test.sql | tail -1

# Cambio de nombre en una base que ya tenía Timón (carpeta `timon`, con una empresa y su ejemplo).
dropdb --if-exists turnopro_cambio && createdb turnopro_cambio
psql -q -X -v ON_ERROR_STOP=1 -d turnopro_cambio -f pruebas/base-simulada.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnopro_cambio -f datos/archivo/2026-12-12-timon-base.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnopro_cambio -c "select privado.cargar_ejemplo_timon(privado.alta_empresa_timon('Vieja', 'vieja', 'vieja@prueba.es', 'V'), null)" > /dev/null
for f in 2026-12-12-timon-a-turnopro.sql 2026-12-12-turnopro-base.sql 2026-12-12-timon-a-turnopro.sql 2026-12-12-turnopro-base.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnopro_cambio -f datos/cambios/$f
done
psql -X -tA -v ON_ERROR_STOP=1 -d turnopro_cambio <<'SQL'
select case when
  to_regnamespace('timon') is null
  and (select count(*) from turnopro.comunidades_turnopro) = 5
  and (select count(*) from turnopro.turnos_fijos_turnopro) > 0
  and (select tipo from comun.negocios where slug = 'vieja') = 'turnopro'
  and (select producto from comun.productos_contratados p join comun.negocios n on n.id = p.negocio_id where n.slug = 'vieja') = 'turnopro'
  and public.es_dueno_turnopro((select id from comun.usuarios where email = 'vieja@prueba.es'))
  and not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'turnopro' and c.relname like '%timon%')
  and not exists (select 1 from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'turnopro' and c.conname like '%timon%')
  and not has_function_privilege('authenticated', 'public.datos_timon(date, date)', 'execute')
  and has_function_privilege('authenticated', 'public.guardar_marca_turnopro(jsonb)', 'execute')
  then 'CAMBIO_OK' else 'CAMBIO_MAL' end;
SQL

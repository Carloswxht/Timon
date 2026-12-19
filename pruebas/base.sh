#!/bin/sh
# Prueba la carpeta turnos en un Postgres local (base vacía cada vez).
# Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres sh pruebas/base.sh
set -e
export PGOPTIONS="-c client_min_messages=warning"
cd "$(dirname "$0")/.."
dropdb --if-exists turnos_prueba && createdb turnos_prueba
psql -q -X -v ON_ERROR_STOP=1 -d turnos_prueba -f pruebas/base-simulada.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_prueba -f datos/cambios/2026-12-12-turnos-base.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_prueba -f datos/cambios/2026-12-12-turnos-base.sql   # dos veces: no rompe
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_prueba -f pruebas/base.test.sql | tail -1

# Panel de plataforma y correos (empresa vacía cada vez).
dropdb --if-exists turnos_plataforma && createdb turnos_plataforma
for f in pruebas/base-simulada.sql datos/cambios/2026-12-12-turnos-base.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-enlaces.sql datos/cambios/2026-12-13-turnos-enlaces.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_plataforma -f $f
done
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_plataforma -f pruebas/plataforma.test.sql | tail -1

# v0.9: roles Conserje y Administración, «mis turnos» y ubicación (dos veces: no rompe).
dropdb --if-exists turnos_roles && createdb turnos_roles
for f in pruebas/base-simulada.sql datos/cambios/2026-12-12-turnos-base.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-enlaces.sql datos/cambios/2026-12-13-turnos-roles.sql datos/cambios/2026-12-13-turnos-roles.sql datos/cambios/2026-12-13-turnos-cuatro-roles.sql datos/cambios/2026-12-13-turnos-cuatro-roles.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_roles -f $f
done
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_roles -f pruebas/roles.test.sql | tail -1
# Cuatro roles: «Solo preguntar» apagado si nadie lo usa, y las empresas nuevas ya no lo tienen.
psql -X -tA -v ON_ERROR_STOP=1 -d turnos_roles <<'SQL'
select privado.roles_por_defecto_turnos(n.id) from comun.negocios n where n.tipo = 'turnos';
select privado.alta_empresa_turnos('Empresa nueva', 'empresa-nueva', 'nueva@prueba.es', 'Ana') is not null;
select case when
  not exists (select 1 from turnos.roles_turnos where nombre = 'Solo preguntar' and activo
               and not exists (select 1 from turnos.miembros_turnos m where m.rol_id = roles_turnos.id))
  and (select string_agg(r.nombre, ',' order by r.id) from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id
        where n.slug = 'empresa-nueva') = 'Encargado,Administración,Conserje'
  then 'CUATRO_ROLES_OK' else 'CUATRO_ROLES_MAL' end;
SQL

# v0.10: cuadrante del mes con las horas de cada comunidad (dos veces: no rompe).
dropdb --if-exists turnos_mes && createdb turnos_mes
for f in pruebas/base-simulada.sql datos/cambios/2026-12-12-turnos-base.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-enlaces.sql datos/cambios/2026-12-13-turnos-roles.sql datos/cambios/2026-12-13-turnos-cuatro-roles.sql datos/cambios/2026-12-14-turnos-cuadrante-mes.sql datos/cambios/2026-12-14-turnos-cuadrante-mes.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_mes -f $f
done
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_mes -f pruebas/cuadrante-mes.test.sql | tail -1

# v0.11: el mes en borrador hasta que se envía (diciembre existe antes del cambio; enero, después).
dropdb --if-exists turnos_borrador && createdb turnos_borrador
for f in pruebas/base-simulada.sql datos/cambios/2026-12-12-turnos-base.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-enlaces.sql datos/cambios/2026-12-13-turnos-roles.sql datos/cambios/2026-12-13-turnos-cuatro-roles.sql datos/cambios/2026-12-14-turnos-cuadrante-mes.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_borrador -f $f
done
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_borrador -f pruebas/borrador.test.sql | tail -1

# v0.12: novedades del personal (vacaciones, baja, permiso…).
dropdb --if-exists turnos_novedades && createdb turnos_novedades
for f in pruebas/base-simulada.sql datos/cambios/2026-12-12-turnos-base.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-enlaces.sql datos/cambios/2026-12-13-turnos-roles.sql datos/cambios/2026-12-13-turnos-cuatro-roles.sql datos/cambios/2026-12-14-turnos-cuadrante-mes.sql datos/cambios/2026-12-18-turnos-borrador.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_novedades -f $f
done
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_novedades -f pruebas/novedades.test.sql | tail -1

# v0.17: el manifiesto de cada empresa (dos veces: no rompe).
dropdb --if-exists turnos_manifiesto && createdb turnos_manifiesto
for f in pruebas/base-simulada.sql datos/cambios/2026-12-12-turnos-base.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-enlaces.sql datos/cambios/2026-12-13-turnos-roles.sql datos/cambios/2026-12-13-turnos-cuatro-roles.sql datos/cambios/2026-12-14-turnos-cuadrante-mes.sql datos/cambios/2026-12-18-turnos-borrador.sql datos/cambios/2026-12-18-turnos-novedades.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_manifiesto -f $f
done
psql -q -X -v ON_ERROR_STOP=1 -d turnos_manifiesto -c "select privado.alta_empresa_turnos('Conserjería de prueba', 'conserjeria-prueba', 'dueno@prueba.es', 'Carlos')" > /dev/null
psql -q -X -v ON_ERROR_STOP=1 -d turnos_manifiesto -f datos/cambios/2026-12-13-turnos-plataforma.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_manifiesto -f datos/cambios/2026-12-19-turnos-manifiesto.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_manifiesto -f datos/cambios/2026-12-19-turnos-manifiesto.sql
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_manifiesto -f pruebas/manifiesto.test.sql | tail -1

# v0.18: el icono de la app (dos veces: no rompe).
dropdb --if-exists turnos_icono && createdb turnos_icono
for f in pruebas/base-simulada.sql datos/cambios/2026-12-12-turnos-base.sql datos/cambios/2026-12-13-turnos-plataforma.sql datos/cambios/2026-12-13-turnos-enlaces.sql datos/cambios/2026-12-13-turnos-roles.sql datos/cambios/2026-12-13-turnos-cuatro-roles.sql datos/cambios/2026-12-14-turnos-cuadrante-mes.sql datos/cambios/2026-12-18-turnos-borrador.sql datos/cambios/2026-12-18-turnos-novedades.sql datos/cambios/2026-12-19-turnos-manifiesto.sql datos/cambios/2026-12-19-turnos-icono.sql datos/cambios/2026-12-19-turnos-icono.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_icono -f $f
done
psql -q -X -tA -v ON_ERROR_STOP=1 -d turnos_icono -f pruebas/icono.test.sql | tail -1

# La empresa de prueba pasa a ser Timón (como en Supabase), y repetirlo no cambia nada.
dropdb --if-exists turnos_timon && createdb turnos_timon
psql -q -X -v ON_ERROR_STOP=1 -d turnos_timon -f pruebas/base-simulada.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_timon -f datos/cambios/2026-12-12-turnos-base.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_timon -c "select privado.alta_empresa_turnos('Conserjería de prueba', 'conserjeria-prueba', 'dueno@prueba.es', 'Carlos')" > /dev/null
psql -q -X -v ON_ERROR_STOP=1 -d turnos_timon -c "update comun.negocios set correo_legal = 'viejo@prueba.es'"
psql -q -X -v ON_ERROR_STOP=1 -d turnos_timon -f datos/cambios/2026-12-13-turnos-plataforma.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_timon -c "update turnos.ajustes_turnos set marca = marca || '{\"color\":\"#123456\"}'"
psql -q -X -v ON_ERROR_STOP=1 -d turnos_timon -f datos/cambios/2026-12-13-turnos-plataforma.sql
psql -X -tA -v ON_ERROR_STOP=1 -d turnos_timon <<'SQL'
select case when
  (select nombre || '|' || slug || '|' || correo_legal from comun.negocios where tipo = 'turnos') = 'Timón|timon|dueno@prueba.es'
  and (select marca->>'color' from turnos.ajustes_turnos) = '#123456'
  and public.marca_correo_turnos((select id from comun.negocios where slug = 'timon'))->>'nombre' = 'Timón'
  then 'TIMON_OK' else 'TIMON_MAL' end;
SQL

# Cambio de nombre en una base que ya tenía Timón y luego TurnoPro (con una empresa y su ejemplo).
dropdb --if-exists turnos_cambio && createdb turnos_cambio
psql -q -X -v ON_ERROR_STOP=1 -d turnos_cambio -f pruebas/base-simulada.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_cambio -f datos/archivo/2026-12-12-timon-base.sql
psql -q -X -v ON_ERROR_STOP=1 -d turnos_cambio -c "select privado.cargar_ejemplo_timon(privado.alta_empresa_timon('Vieja', 'vieja', 'vieja@prueba.es', 'V'), null)" > /dev/null
for f in archivo/2026-12-12-timon-a-turnopro.sql archivo/2026-12-12-turnopro-base.sql cambios/2026-12-12-turnopro-a-turnos.sql cambios/2026-12-12-turnos-base.sql cambios/2026-12-12-turnopro-a-turnos.sql cambios/2026-12-12-turnos-base.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d turnos_cambio -f datos/$f
done
psql -X -tA -v ON_ERROR_STOP=1 -d turnos_cambio <<'SQL'
select case when
  to_regnamespace('timon') is null and to_regnamespace('turnopro') is null
  and (select count(*) from turnos.comunidades_turnos) = 5
  and (select count(*) from turnos.turnos_fijos_turnos) > 0
  and (select tipo from comun.negocios where slug = 'vieja') = 'turnos'
  and (select producto from comun.productos_contratados p join comun.negocios n on n.id = p.negocio_id where n.slug = 'vieja') = 'turnos'
  and public.es_dueno_turnos((select id from comun.usuarios where email = 'vieja@prueba.es'))
  and not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'turnos' and c.relname ~ 'timon|turnopro')
  and not exists (select 1 from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'turnos' and c.conname ~ 'timon|turnopro')
  and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'privado') and p.proname ~ 'timon|turnopro')
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'archivo_turnos') = 48
  and not has_schema_privilege('authenticated', 'archivo_turnos', 'usage')
  and has_function_privilege('authenticated', 'public.guardar_marca_turnos(jsonb)', 'execute')
  then 'CAMBIO_OK' else 'CAMBIO_MAL' end;
SQL

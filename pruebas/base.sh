#!/bin/sh
# Prueba la carpeta timon en un Postgres local (base vacía cada vez).
# Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres sh pruebas/base.sh
set -e
cd "$(dirname "$0")/.."
dropdb --if-exists timon_prueba && createdb timon_prueba
psql -q -X -v ON_ERROR_STOP=1 -d timon_prueba -f pruebas/base-simulada.sql
psql -q -X -v ON_ERROR_STOP=1 -d timon_prueba -f datos/cambios/2026-12-12-timon-base.sql
psql -q -X -v ON_ERROR_STOP=1 -d timon_prueba -f datos/cambios/2026-12-12-timon-base.sql   # dos veces: no rompe
psql -q -X -tA -v ON_ERROR_STOP=1 -d timon_prueba -f pruebas/base.test.sql | tail -1

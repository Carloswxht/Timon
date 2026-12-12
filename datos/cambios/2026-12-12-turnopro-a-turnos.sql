-- Turnos · el producto se llamó Timón y TurnoPro el 12 dic 2026; ahora todo es «turnos»
-- (Carlos: «pon todo con turnos y quita lo otro»).
-- Solo para la base que ya tenía la carpeta `turnopro`: le cambia el nombre sin perder datos.
-- Orden: 1) este archivo, 2) 2026-12-12-turnos-base.sql.
-- Sin DELETE ni DROP: las funciones viejas (*_timon y *_turnopro) se mueven a la carpeta
-- cerrada `archivo_turnos`, sin permiso para nadie. Si se pega dos veces, la segunda no hace nada.

begin;

create schema if not exists archivo_turnos;
revoke all on schema archivo_turnos from public;
do $$ begin
  execute 'revoke all on schema archivo_turnos from anon, authenticated';
exception when undefined_object then null; end $$;

do $$
declare r record;
begin
  -- Funciones viejas fuera de la web: a la carpeta de archivo.
  -- (se llaman «public_…» o «privado_…» en el archivo, porque había dos yo_timon y dos yo_turnopro).
  for r in select p.oid, p.oid::regprocedure as f, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('public', 'privado') and (p.proname like '%\_timon' or p.proname like '%\_turnopro') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', r.f);
    execute format('comment on function %s is %L', r.f, 'Archivada el 12 dic 2026: el producto se llama Turnos (*_turnos).');
    execute format('alter function %s rename to %I', r.f, r.nspname || '_' || r.proname);
    execute format('alter function %s set schema archivo_turnos', r.oid::regprocedure);
  end loop;

  if to_regnamespace('turnopro') is null then return; end if;   -- ya cambiada (o nunca existió)
  if to_regnamespace('turnos') is not null then raise exception 'YA_EXISTE_TURNOS'; end if;
  execute 'alter schema turnopro rename to turnos';

  for r in select c.conrelid::regclass as t, c.conname from pg_constraint c join pg_namespace n on n.oid = c.connamespace
            where n.nspname = 'turnos' and c.conname like '%turnopro%' and c.contype in ('c', 'f') loop
    execute format('alter table %s rename constraint %I to %I', r.t, r.conname, replace(r.conname, 'turnopro', 'turnos'));
  end loop;
  for r in select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'turnos' and c.relname like '%turnopro%' order by c.relkind loop
    execute format('alter %s turnos.%I rename to %I',
      case r.relkind when 'r' then 'table' when 'i' then 'index' when 'S' then 'sequence' when 'c' then 'type' end,
      r.relname, replace(r.relname, 'turnopro', 'turnos'));
  end loop;

  update comun.productos_contratados set producto = 'turnos' where producto in ('turnopro', 'timon');
  update comun.negocios set tipo = 'turnos' where tipo in ('turnopro', 'timon');
end $$;

commit;

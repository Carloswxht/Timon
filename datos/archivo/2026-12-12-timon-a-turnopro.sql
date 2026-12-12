-- TurnoPro · el producto se llamaba Timón (12 dic 2026, Carlos: «cámbialo a TurnoPro»).
-- Solo para la base que ya tenía la carpeta `timon`: le cambia el nombre sin perder datos.
-- Orden: 1) este archivo, 2) 2026-12-12-turnopro-base.sql (funciones *_turnopro y aspecto).
-- Sin DELETE ni DROP: las funciones viejas *_timon se quedan, sin permiso para nadie.
-- Si se pega dos veces, la segunda no hace nada.

begin;

do $$
declare r record;
begin
  if to_regnamespace('timon') is null then return; end if;   -- ya cambiada (o nunca existió)
  if to_regnamespace('turnopro') is not null then raise exception 'YA_EXISTE_TURNOPRO'; end if;

  -- Las funciones viejas dejan de servir a la web (su código nombra la carpeta vieja).
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('public', 'privado') and p.proname like '%\_timon' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', r.f);
    execute format('comment on function %s is %L', r.f, 'Archivada el 12 dic 2026: el producto pasó a llamarse TurnoPro (*_turnopro).');
  end loop;

  execute 'alter schema timon rename to turnopro';

  -- Restricciones (las de índices cambian de nombre con su índice, más abajo).
  for r in select c.conrelid::regclass as t, c.conname from pg_constraint c join pg_namespace n on n.oid = c.connamespace
            where n.nspname = 'turnopro' and c.conname like '%timon%' and c.contype in ('c', 'f') loop
    execute format('alter table %s rename constraint %I to %I', r.t, r.conname, replace(r.conname, 'timon', 'turnopro'));
  end loop;
  -- Tablas, índices, secuencias y el tipo.
  for r in select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'turnopro' and c.relname like '%timon%' order by c.relkind loop
    execute format('alter %s turnopro.%I rename to %I',
      case r.relkind when 'r' then 'table' when 'i' then 'index' when 'S' then 'sequence' when 'c' then 'type' end,
      r.relname, replace(r.relname, 'timon', 'turnopro'));
  end loop;

  -- La empresa de prueba (y las que hubiera) pasan al producto nuevo.
  update comun.productos_contratados set producto = 'turnopro' where producto = 'timon';
  update comun.negocios set tipo = 'turnopro' where tipo = 'timon';
end $$;

commit;

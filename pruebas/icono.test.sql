-- v0.18 · El dueño sube el icono de la app (Postgres local: ver pruebas/base.sh).
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
grant execute on function pg_temp.falla(text, text) to authenticated, anon, service_role;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon, service_role;
create function pg_temp.auth(p_email text) returns uuid language sql security definer as $$
  select auth_id from comun.usuarios where email = p_email $$;
grant execute on function pg_temp.auth(text) to service_role;
create function pg_temp.neg(p_slug text) returns integer language sql security definer as $$
  select id from comun.negocios where slug = p_slug $$;
grant execute on function pg_temp.neg(text) to service_role;
create function pg_temp.icono(p_slug text) returns text language sql security definer as $$
  select a.icono from turnos.ajustes_turnos a join comun.negocios n on n.id = a.negocio_id where n.slug = p_slug $$;
grant execute on function pg_temp.icono(text) to authenticated;
create function pg_temp.rol(p_slug text, p_nombre text) returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = p_slug and r.nombre = p_nombre $$;
grant execute on function pg_temp.rol(text, text) to authenticated;

-- Dos empresas; en A, además del dueño, una cuenta de Administración.
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es',
  'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;

-- El dueño: sin icono, lo pone, lo ve y lo quita (vacío = la T de Turnos).
select pg_temp.ok(public.icono_turnos()->>'icono' is null, 'sin icono al principio');
select pg_temp.ok(public.guardar_icono_turnos('https://x.supabase.co/storage/v1/object/public/turnos/iconos/1-abc.png')->>'icono'
  = 'https://x.supabase.co/storage/v1/object/public/turnos/iconos/1-abc.png', 'guardar');
select pg_temp.ok(public.icono_turnos()->>'icono' like 'https://x.supabase.co/%', 'lo ve');
select pg_temp.ok(pg_temp.icono('conserjeria-a') like 'https://%' and pg_temp.icono('conserjeria-b') is null, 'solo en su empresa');
select pg_temp.falla($$select public.guardar_icono_turnos('http://mal.es/x.png')$$, 'ICONO_NO_VALIDO');
select pg_temp.falla($$select public.guardar_icono_turnos('https://mal.es/<x>.png')$$, 'ICONO_NO_VALIDO');
select pg_temp.ok(public.guardar_icono_turnos('  ')->>'icono' is null and pg_temp.icono('conserjeria-a') is null, 'quitar');
select public.guardar_icono_turnos('https://x.supabase.co/storage/v1/object/public/turnos/iconos/1-def.png') is not null;

-- Administración no puede (ni verlo ni cambiarlo); sin sesión, tampoco.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.falla($$select public.icono_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_icono_turnos(null)$$, 'SIN_PERMISO');
select pg_temp.como('nadie@prueba.es');
select pg_temp.falla($$select public.guardar_icono_turnos(null)$$, 'SESION_CADUCADA');
-- La web no puede llamar al permiso de subida.
select pg_temp.falla($$select public.archivo_permiso_turnos(null, 'icono')$$, 'permission denied for function archivo_permiso_turnos');
reset role;

-- El permiso de subida (lo llama la Edge Function con service_role).
set role service_role;
select pg_temp.ok(public.archivo_permiso_turnos(pg_temp.auth('dueno.a@prueba.es'), 'icono')
  = pg_temp.neg('conserjeria-a'), 'dueño A: su empresa');
select pg_temp.ok(public.archivo_permiso_turnos(pg_temp.auth('dueno.b@prueba.es'), 'icono')
  = pg_temp.neg('conserjeria-b'), 'dueño B: la suya');
select pg_temp.falla(format($$select public.archivo_permiso_turnos(%L, 'icono')$$, pg_temp.auth('admin.a@prueba.es')), 'SIN_PERMISO');
select pg_temp.falla(format($$select public.archivo_permiso_turnos(%L, 'pdf')$$, pg_temp.auth('dueno.a@prueba.es')), 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.archivo_permiso_turnos(null, 'icono')$$, 'SESION_CADUCADA');
select pg_temp.falla($$select public.archivo_permiso_turnos('00000000-0000-0000-0000-000000000000', 'icono')$$, 'SESION_CADUCADA');
reset role;
update comun.negocios set activo = false where slug = 'conserjeria-b';
set role service_role;
select pg_temp.falla(format($$select public.archivo_permiso_turnos(%L, 'icono')$$, pg_temp.auth('dueno.b@prueba.es')), 'SESION_CADUCADA');
reset role;

-- El manifiesto de A ya lleva su icono subido.
select pg_temp.ok(public.manifiesto_turnos('conserjeria-a')->'icons'->0->>'src' like '%/iconos/1-def.png', 'manifiesto con el icono');
-- anon sigue con solo dos funciones.
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
select 'ICONO_OK';

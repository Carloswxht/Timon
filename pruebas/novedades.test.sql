-- Pruebas de la v0.12: novedades del personal.
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
grant execute on function pg_temp.falla(text, text) to authenticated, anon;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon;
create function pg_temp.rol(p_slug text, p_nombre text) returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = p_slug and r.nombre = p_nombre $$;
grant execute on function pg_temp.rol(text, text) to authenticated;

select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana');
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto');
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_comunidad_turnos('{"nombre":"Residencial Norte"}');
select public.guardar_trabajador_turnos('{"nombre":"Ciro Tres"}');
select public.guardar_trabajador_turnos('{"nombre":"Dora Cuatro"}');
reset role;
create temp table ids as select
  (select id from turnos.comunidades_turnos where nombre = 'Residencial Norte') norte,
  (select id from turnos.trabajadores_turnos where nombre = 'Ciro Tres') ciro,
  (select id from turnos.trabajadores_turnos where nombre = 'Dora Cuatro') dora;
grant select on ids to authenticated;
set role authenticated;
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', norte, 'desde', '7:00', 'hasta', '15:00', 'dias', '[1,2,3,4,5,6,7]'::jsonb,
  'personas', jsonb_build_object('1', ciro, '2', ciro, '3', ciro, '4', ciro, '5', ciro, '6', ciro, '7', ciro))) from ids;
select public.preparar_mes_turnos('2026-12-01', null, '[]');
select public.enviar_mes_turnos('2026-12-01');
select public.guardar_cambio_turnos(jsonb_build_object('tipo', 'ausencia', 'trabajador_id', dora, 'motivo', 'vacaciones', 'desde', '2026-12-01', 'hasta', '2026-12-02')) from ids;
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'nombre', 'Adri', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración')));
select public.dar_acceso_turnos(jsonb_build_object('email', 'encargado.a@prueba.es', 'nombre', 'Eva', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado')));
select public.dar_acceso_turnos(jsonb_build_object('email', 'ciro@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'), 'trabajador_id', ciro)) from ids;
reset role;

-- El cambio, como en Supabase, y otra vez: no rompe; lo de antes sigue (vacaciones viejas = «vacaciones»).
\i datos/cambios/2026-12-18-turnos-novedades.sql
\i datos/cambios/2026-12-18-turnos-novedades.sql
set role authenticated;
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok((select x->>'novedad' from jsonb_array_elements(public.datos_turnos('2026-12-01', '2026-12-31')->'cambios') x) = 'vacaciones', 'la vieja sale como vacaciones');

-- Baja de Ciro del 10 al 14: deja 5 turnos sin cubrir; él ya no los ve.
create temp table r1 as select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'baja', 'desde', '2026-12-10', 'hasta', '2026-12-14')) r from ids;
select pg_temp.ok((select (r->>'sin_cubrir')::int from r1) = 5, 'baja: 5 turnos sin cubrir');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'vacaciones', 'desde', '2026-12-14', 'hasta', '2026-12-20')) from ids$$, 'NOVEDAD_SOLAPADA');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'enfermo', 'desde', '2026-12-20')) from ids$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('novedad', 'baja', 'desde', '2026-12-20'))$$, 'FALTAN_DATOS');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'baja', 'desde', '2026-12-20', 'hasta', '2026-12-19')) from ids$$, 'DATOS_NO_VALIDOS');
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2026-12-01', '2026-12-31')->'turnos') = 26, 'Ciro no ve sus 5 días de baja');
-- El encargado ve que falta, pero no la clase («ausencia» como antes).
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok((select bool_and(x->>'novedad' is null) and bool_or(x->>'motivo' = 'ausencia') from jsonb_array_elements(public.datos_turnos('2026-12-01', '2026-12-31')->'cambios') x), 'el encargado no ve «baja»');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', 1, 'novedad', 'baja', 'desde', '2026-12-20'))$$, 'SIN_PERMISO');

-- Se acorta (vuelve el 12): vuelven sus turnos. Baja sin fecha de vuelta: hasta un año.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok((public.guardar_novedad_turnos(jsonb_build_object('id', (select r->>'id' from r1), 'trabajador_id', ciro, 'novedad', 'baja', 'desde', '2026-12-10', 'hasta', '2026-12-11'))->>'sin_cubrir')::int = 2, 'acortada: 2') from ids;
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2026-12-01', '2026-12-31')->'turnos') = 29, 'Ciro recupera sus días');
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok((select (r->>'hasta')::date = '2027-12-20' and (r->>'sin_cubrir')::int = 12
                     from (select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'baja', 'desde', '2026-12-20', 'sin_fin', true)) r from ids) z), 'sin fecha de vuelta');
select pg_temp.ok((select bool_or((x->>'sin_fin')::boolean) from jsonb_array_elements(public.datos_turnos('2026-12-01', '2026-12-31')->'cambios') x), 'sin_fin en los datos');
-- La otra empresa no puede tocar las de A.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'baja', 'desde', '2027-02-01')) from ids$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('id', (select r->>'id' from r1), 'trabajador_id', 1, 'novedad', 'baja', 'desde', '2027-02-01'))$$, 'DATOS_NO_VALIDOS');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2026-12-01', '2026-12-31')->'cambios') = 0, 'B no ve las de A');
reset role;
set role anon;
select pg_temp.falla($$select public.guardar_novedad_turnos('{}')$$, 'permission denied for function guardar_novedad_turnos');
reset role;
select 'NOVEDADES_OK';

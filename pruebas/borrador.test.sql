-- Pruebas de la v0.11: el mes en borrador hasta que se envía a los conserjes.
-- Dos empresas, datos inventados. Diciembre ya existe antes del cambio (queda enviado); enero se prepara
-- después y queda en borrador hasta «Enviar». Se aplica el archivo dos veces: no envía los borradores.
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
reset role;
create temp table ids as select
  (select id from turnos.comunidades_turnos where nombre = 'Residencial Norte') norte,
  (select id from turnos.trabajadores_turnos where nombre = 'Ciro Tres') ciro;
grant select on ids to authenticated;
set role authenticated;
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', norte, 'desde', '23:00', 'hasta', '7:00', 'dias', '[1,2,3,4,5,6,7]'::jsonb,
  'personas', jsonb_build_object('1', ciro, '2', ciro, '3', ciro, '4', ciro, '5', ciro, '6', ciro, '7', ciro))) from ids;
select public.preparar_mes_turnos('2026-12-01', null, '[]');
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'nombre', 'Adri', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración')));
select public.dar_acceso_turnos(jsonb_build_object('email', 'encargado.a@prueba.es', 'nombre', 'Eva', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado')));
select public.dar_acceso_turnos(jsonb_build_object('email', 'ciro@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'), 'trabajador_id', ciro)) from ids;
reset role;

-- El cambio, como en Supabase (con diciembre ya hecho), y otra vez: no rompe.
\i datos/cambios/2026-12-18-turnos-borrador.sql
\i datos/cambios/2026-12-18-turnos-borrador.sql
select pg_temp.ok((select count(*) from turnos.meses_turnos) = 1 and (select bool_and(enviado) from turnos.meses_turnos), 'diciembre queda enviado');

set role authenticated;
-- Diciembre: todos lo ven, como antes.
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2026-12-01', '2026-12-31')->'dia') = 31, 'el encargado ve diciembre');
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2026-12-01', '2026-12-31')->'turnos') = 31, 'Ciro ve diciembre');

-- Administración prepara enero: borrador.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok((public.preparar_mes_turnos('2027-01-01', null, '[]')->>'creados')::int = 31, 'enero preparado');
reset role;
\i datos/cambios/2026-12-18-turnos-borrador.sql
set role authenticated;
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') x where (x->>'borrador')::boolean) = 31,
  'Administración ve enero en borrador (volver a pegar el archivo no lo envía)');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'meses') = 1, 'solo diciembre enviado');
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') = 31, 'el dueño ve el borrador');
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') = 0, 'el encargado no ve el borrador');
select pg_temp.falla($$select public.enviar_mes_turnos('2027-01-01')$$, 'SIN_PERMISO');
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2027-01-01', '2027-01-31')->'turnos') = 0, 'Ciro no ve el borrador');
select pg_temp.falla($$select public.enviar_mes_turnos('2027-01-01')$$, 'SIN_PERMISO');
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.falla($$select public.enviar_mes_turnos('2027-01-01')$$, 'MES_VACIO');   -- la otra empresa no tiene enero

-- Administración lo envía: ahora lo ven todos. Un mes vacío no se envía.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.falla($$select public.enviar_mes_turnos('2027-02-01')$$, 'MES_VACIO');
select pg_temp.ok((public.enviar_mes_turnos('2027-01-15')->>'mes') = '2027-01-01', 'enero enviado');
select pg_temp.ok((public.enviar_mes_turnos('2027-01-01')->>'enviado')::boolean, 'enviar otra vez no rompe');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') x where (x->>'borrador')::boolean) = 0, 'ya no es borrador');
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') = 31, 'el encargado ve enero');
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2027-01-01', '2027-01-31')->'turnos') = 31, 'Ciro ve enero');
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'meses') = 0, 'la otra empresa no ve los meses de A');

reset role;
set role anon;
select pg_temp.como('nadie');
select pg_temp.falla($$select public.enviar_mes_turnos('2027-01-01')$$, 'permission denied for function enviar_mes_turnos');
reset role;
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.mes_enviado_turnos(integer, date)', 'execute')
  and not has_table_privilege('authenticated', 'turnos.meses_turnos', 'select'), 'ayudas y tabla cerradas');
select 'BORRADOR_OK';

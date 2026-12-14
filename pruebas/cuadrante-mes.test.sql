-- Pruebas de la v0.10: cuadrante del mes con las horas de cada comunidad (puestos, «Usar el horario
-- habitual», cambiar quién hace un turno, quitar un turno, festivos y los turnos del conserje).
-- Dos empresas, con datos inventados (Postgres local: ver pruebas/base.sh).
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
create function pg_temp.q(p_sql text) returns text language plpgsql security definer as $$
declare r text; begin execute 'select (' || p_sql || ')::text' into r; return r; end $$;
grant execute on function pg_temp.q(text) to authenticated;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon;
create function pg_temp.rol(p_slug text, p_nombre text) returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = p_slug and r.nombre = p_nombre $$;
grant execute on function pg_temp.rol(text, text) to authenticated;

-- La franja de cada horario real.
select pg_temp.ok(privado.franja_hora_turnos('07:00', '19:00') = 'manana' and privado.franja_hora_turnos('08:00', '16:00') = 'manana'
  and privado.franja_hora_turnos('19:00', '23:00') = 'tarde' and privado.franja_hora_turnos('17:30', '22:30') = 'tarde'
  and privado.franja_hora_turnos('16:00', '00:00') = 'tarde' and privado.franja_hora_turnos('19:00', '07:00') = 'noche'
  and privado.franja_hora_turnos('20:00', '08:00') = 'noche' and privado.franja_hora_turnos('22:30', '08:30') = 'noche'
  and privado.franja_hora_turnos('00:00', '08:00') = 'noche' and privado.franja_hora_turnos('23:00', '07:00') = 'noche', 'franjas');

select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana');
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto');

set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_comunidad_turnos('{"nombre":"Residencial Norte","direccion":"Calle Uno, 1"}');
select public.guardar_comunidad_turnos('{"nombre":"Edificio Sur"}');
select public.guardar_trabajador_turnos('{"nombre":"Ana Uno"}');
select public.guardar_trabajador_turnos('{"nombre":"Bea Dos"}');
select public.guardar_trabajador_turnos('{"nombre":"Ciro Tres"}');
select public.guardar_trabajador_turnos('{"nombre":"Dani Cuatro"}');
reset role;
create temp table ids as select
  (select id from turnos.comunidades_turnos where nombre = 'Residencial Norte') norte,
  (select id from turnos.comunidades_turnos where nombre = 'Edificio Sur') sur,
  (select id from turnos.trabajadores_turnos where nombre = 'Ana Uno') ana,
  (select id from turnos.trabajadores_turnos where nombre = 'Bea Dos') bea,
  (select id from turnos.trabajadores_turnos where nombre = 'Ciro Tres') ciro,
  (select id from turnos.trabajadores_turnos where nombre = 'Dani Cuatro') dani;
grant select on ids to authenticated;
set role authenticated;

-- Turnos de Residencial Norte: entre semana 19–23 (Ana L–X, Bea J–V) y 23–7 (Ciro); fin de semana y festivos 7–19 (Dani).
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', norte, 'desde', '19:00', 'hasta', '23:00', 'dias', '[1,2,3,4,5]'::jsonb,
  'personas', jsonb_build_object('1', ana, '2', ana, '3', ana, '4', bea, '5', bea))) from ids;
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', norte, 'desde', '23:00', 'hasta', '7:00', 'dias', '[1,2,3,4,5]'::jsonb,
  'personas', jsonb_build_object('1', ciro, '2', ciro, '3', ciro, '4', ciro, '5', ciro))) from ids;
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', norte, 'nombre', 'Portería', 'desde', '07:00', 'hasta', '19:00', 'dias', '[6,7]'::jsonb,
  'personas', jsonb_build_object('6', dani, '7', dani))) from ids;
-- Datos que no valen.
select pg_temp.falla(format($$select public.guardar_puesto_turnos('{"comunidad_id":%s,"desde":"25:00","hasta":"7:00","dias":[1]}')$$, norte), 'DATOS_NO_VALIDOS') from ids;
select pg_temp.falla(format($$select public.guardar_puesto_turnos('{"comunidad_id":%s,"desde":"7:00","hasta":"7:00","dias":[1]}')$$, norte), 'DATOS_NO_VALIDOS') from ids;
select pg_temp.falla(format($$select public.guardar_puesto_turnos('{"comunidad_id":%s,"desde":"7:00","hasta":"15:00","dias":[]}')$$, norte), 'DATOS_NO_VALIDOS') from ids;
select pg_temp.falla(format($$select public.guardar_puesto_turnos('{"comunidad_id":%s,"desde":"7:00","hasta":"15:00","dias":[8]}')$$, norte), 'DATOS_NO_VALIDOS') from ids;

-- B no puede usar lo de A.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.falla(format($$select public.guardar_puesto_turnos('{"comunidad_id":%s,"desde":"7:00","hasta":"15:00","dias":[1]}')$$, norte), 'DATOS_NO_VALIDOS') from ids;
select public.guardar_comunidad_turnos('{"nombre":"Torre B"}');
select pg_temp.falla(format($$select public.guardar_puesto_turnos('{"comunidad_id":%s,"desde":"7:00","hasta":"15:00","dias":[1],"personas":{"1":%s}}')$$,
  pg_temp.q($q$select id from turnos.comunidades_turnos where nombre = 'Torre B'$q$), ana), 'DATOS_NO_VALIDOS') from ids;
select pg_temp.falla(format($$select public.preparar_mes_turnos('2026-12-01', %s, null)$$, norte), 'DATOS_NO_VALIDOS') from ids;
select pg_temp.ok((public.preparar_mes_turnos('2026-12-01', null, null)->>'creados')::int = 0, 'B no tiene turnos que preparar');

-- Preparar diciembre de 2026 con el 8 festivo (martes: se hace como domingo).
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.falla($$select public.preparar_mes_turnos('2026-12-01', null, '[{"fecha":"2027-01-01"}]')$$, 'DATOS_NO_VALIDOS');
select pg_temp.ok(public.preparar_mes_turnos('2026-12-01', null, '[{"fecha":"2026-12-08","nombre":"Inmaculada"}]')
  = '{"creados": 53, "ya_estaban": 0}'::jsonb, 'diciembre: 22 días laborables × 2 + 9 días de fin de semana o festivo');
select pg_temp.ok((public.preparar_mes_turnos('2026-12-01', null, '[{"fecha":"2026-12-08","nombre":"Inmaculada"}]')->>'creados')::int = 0, 'repetir no crea nada');
select pg_temp.ok((select string_agg((x->>'desde') || '-' || (x->>'hasta') || ':' || coalesce(x->>'trabajador_id', 'nadie'), ',' order by x->>'desde')
                     from jsonb_array_elements(public.datos_turnos('2026-12-08', '2026-12-08')->'dia') x)
                  = (select '7:00-19:00:' || dani from ids), 'el festivo solo tiene el turno de 7 a 19');
select pg_temp.ok((select string_agg((x->>'desde') || '-' || (x->>'hasta') || ':' || (x->>'trabajador_id'), ',' order by x->>'desde')
                     from jsonb_array_elements(public.datos_turnos('2026-12-10', '2026-12-10')->'dia') x)
                  = (select '19:00-23:00:' || bea || ',23:00-7:00:' || ciro from ids), 'el jueves 10: Bea y Ciro con sus horas');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2026-12-01', '2026-12-31')->'puestos') = 3
  and public.datos_turnos('2026-12-01', '2026-12-31')->'festivos' = '[{"fecha": "2026-12-08", "nombre": "Inmaculada"}]', 'puestos y festivos');

-- Cambiar quién hace un turno (uno o varios), dejarlo sin cubrir y quitarlo.
reset role;
create temp table t10 as select t.id from turnos.turnos_dia_turnos t join ids on t.comunidad_id = ids.norte where t.fecha = '2026-12-10' and t.desde = '19:00';
grant select on t10 to authenticated; set role authenticated;
select public.cambiar_turnos_dia_turnos(array[(select id from t10)], (select dani from ids));
select pg_temp.ok((select x->>'trabajador_id' from jsonb_array_elements(public.datos_turnos('2026-12-10', '2026-12-10')->'dia') x where x->>'desde' = '19:00')
  = (select dani::text from ids), 'cambiado a Dani');
select public.cambiar_turnos_dia_turnos(array[(select id from t10)], null);
select pg_temp.ok((select x->'trabajador_id' from jsonb_array_elements(public.datos_turnos('2026-12-10', '2026-12-10')->'dia') x where x->>'desde' = '19:00')
  = 'null'::jsonb, 'sin cubrir');
select public.quitar_turnos_dia_turnos(array[(select id from t10)]);
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2026-12-10', '2026-12-10')->'dia') = 1, 'quitado: solo queda el de la noche');
select pg_temp.ok((public.preparar_mes_turnos('2026-12-01', null, null)->>'creados')::int = 0, 'preparar otra vez no lo vuelve a poner');
select pg_temp.falla(format('select public.quitar_turnos_dia_turnos(array[%s])', (select id from t10)), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.cambiar_turnos_dia_turnos(array[%s], null)', (select id from t10)), 'DATOS_NO_VALIDOS');
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.falla(format('select public.cambiar_turnos_dia_turnos(array[%s], null)', (select id + 1 from t10)), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.quitar_turnos_dia_turnos(array[%s])', (select id + 1 from t10)), 'DATOS_NO_VALIDOS');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2026-12-01', '2026-12-31')->'dia') = 0, 'B no ve los turnos de A');

-- El encargado ve el cuadrante pero no lo cambia; el conserje ve solo los suyos, con su hora.
select pg_temp.como('dueno.a@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'encargado.a@prueba.es', 'nombre', 'Eva', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado')));
select public.dar_acceso_turnos(jsonb_build_object('email', 'ciro@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'), 'trabajador_id', ciro)) from ids;
select public.guardar_cambio_turnos(jsonb_build_object('tipo', 'ausencia', 'motivo', 'vacaciones', 'trabajador_id', ciro, 'desde', '2026-12-02', 'hasta', '2026-12-03')) from ids;
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2026-12-01', '2026-12-31')->'dia') = 52, 'el encargado lo ve');
select pg_temp.falla($$select public.preparar_mes_turnos('2027-01-01', null, null)$$, 'SIN_PERMISO');
select pg_temp.falla(format('select public.cambiar_turnos_dia_turnos(array[%s], null)', (select id + 1 from t10)), 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_puesto_turnos('{}')$$, 'SIN_PERMISO');
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok((select string_agg((x->>'fecha') || ' ' || (x->>'desde') || '-' || (x->>'hasta') || ' ' || (x->>'franja') || ' ' || (x->>'comunidad'), ',' order by x->>'fecha')
                     from jsonb_array_elements(public.mis_turnos_turnos('2026-12-01', '2026-12-04')->'turnos') x)
                  = '2026-12-01 23:00-7:00 noche Residencial Norte,2026-12-04 23:00-7:00 noche Residencial Norte', 'Ciro: sus noches, sin los días de vacaciones');
select pg_temp.ok(public.mis_turnos_turnos('2026-12-01', '2026-12-31')::text not like '%Ana Uno%', 'el conserje no ve a nadie más');
select pg_temp.falla($$select public.datos_turnos('2026-12-01', '2026-12-31')$$, 'SIN_PERMISO');

-- Una comunidad archivada no sale ni se prepara.
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_comunidad_turnos(jsonb_build_object('id', norte, 'nombre', 'Residencial Norte', 'activo', false)) from ids;
select pg_temp.ok((public.preparar_mes_turnos('2027-01-01', null, null)->>'creados')::int = 0, 'archivada: no se prepara');
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2026-12-01', '2026-12-31')->'turnos') = 0, 'archivada: el conserje no la ve');

reset role;
set role anon;
select pg_temp.como('nadie');
select pg_temp.falla($$select public.preparar_mes_turnos('2026-12-01', null, null)$$, 'permission denied for function preparar_mes_turnos');
reset role;
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.franja_hora_turnos(time, time)', 'execute')
  and not has_table_privilege('authenticated', 'turnos.turnos_dia_turnos', 'select'), 'ayudas y tablas cerradas');
select 'CUADRANTE_MES_OK';

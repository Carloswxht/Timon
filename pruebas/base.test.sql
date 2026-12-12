-- Pruebas de la carpeta timon con dos empresas (Postgres local: ver pruebas/base.sh).
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
grant execute on function pg_temp.falla(text, text) to authenticated;
-- Busca datos como dueño de la base (las llamadas a probar van como la web: authenticated).
create function pg_temp.q(p_sql text) returns text language plpgsql security definer as $$
declare r text; begin execute 'select (' || p_sql || ')::text' into r; return r; end $$;
grant execute on function pg_temp.q(text) to authenticated;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated;

-- Dos empresas y una cuenta de otro producto.
select privado.alta_empresa_timon('Conserjería A', 'conserjeria-a', ' Dueno.A@Prueba.es. ', 'Ana');
select privado.alta_empresa_timon('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto');
select pg_temp.falla($$select privado.alta_empresa_timon('X', 'conserjeria-a', 'x@prueba.es', 'X')$$, 'SLUG_EN_USO');
select pg_temp.falla($$select privado.alta_empresa_timon('X', 'otra', 'dueno.a@prueba.es', 'X')$$, 'EMAIL_EN_USO');
insert into comun.negocios (slug, nombre, tipo) values ('bar-x', 'Bar X', 'multibar');
insert into comun.usuarios (negocio_id, email, name, password_hash) values ((select id from comun.negocios where slug = 'bar-x'), 'camarero@prueba.es', 'Camarero', 'x');

set role authenticated;

-- Sin sesión y con cuenta de otro producto.
select pg_temp.como('nadie');
select pg_temp.ok(public.yo_timon() is null, 'sin sesión: null');
select pg_temp.falla($$select public.datos_timon(current_date, current_date)$$, 'SESION_CADUCADA');
select pg_temp.como('camarero@prueba.es');
select pg_temp.ok((public.yo_timon()->>'otra_cuenta')::boolean, 'otra cuenta');
select pg_temp.falla($$select public.datos_timon(current_date, current_date)$$, 'SESION_CADUCADA');

-- Dueño de A: el correo dictado se limpió, tiene todos los permisos y carga el ejemplo.
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok(public.yo_timon()->>'rol' = 'Dueño' and jsonb_array_length(public.yo_timon()->'permisos') = 4, 'dueño A');
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'comunidades') = 0, 'A vacía');
select public.cargar_ejemplo_timon();
select pg_temp.falla($$select public.cargar_ejemplo_timon()$$, 'YA_HAY_DATOS');
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'comunidades') = 5, 'A 5 comunidades');
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'trabajadores') = 10, 'A 10 personas');
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'fijos') = 15, 'A 15 fijos');
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'cambios') = 4, 'A 4 cambios');
select pg_temp.falla($$select public.datos_timon(current_date, current_date + 100)$$, 'DATOS_NO_VALIDOS');

-- Altas y cambios.
select public.guardar_comunidad_timon('{"nombre":"  Bellavista ","alias":"bella vista, BELLAVISTA","direccion":"calle Sur 1"}');
select pg_temp.ok((pg_temp.q($q$select alias from timon.comunidades_timon where nombre = 'Bellavista'$q$))::text[] = array['bella vista','bellavista'], 'alias limpios');
select pg_temp.falla($$select public.guardar_comunidad_timon('{"nombre":"  "}')$$, 'FALTAN_DATOS');
select public.guardar_trabajador_timon('{"nombre":"Pedro Sanz"}');
select public.guardar_turno_fijo_timon(jsonb_build_object('comunidad_id', (pg_temp.q($q$select id from timon.comunidades_timon where nombre = 'Bellavista'$q$)),
  'franja', 'tarde', 'dias', '[1,3,5,5]'::jsonb, 'trabajador_id', (pg_temp.q($q$select id from timon.trabajadores_timon where nombre = 'Pedro Sanz'$q$))));
select pg_temp.ok((pg_temp.q($q$select dias from timon.turnos_fijos_timon where franja = 'tarde' order by id desc limit 1$q$))::smallint[] = '{1,3,5}', 'días ordenados');
select pg_temp.falla($$select public.guardar_turno_fijo_timon('{"comunidad_id":1,"franja":"siesta","dias":[1]}')$$, 'DATOS_NO_VALIDOS');
select public.guardar_cambio_timon(jsonb_build_object('tipo', 'ausencia', 'trabajador_id', (pg_temp.q($q$select id from timon.trabajadores_timon where nombre = 'Pedro Sanz'$q$)),
  'motivo', 'baja médica', 'desde', current_date));
select pg_temp.ok((pg_temp.q($q$select motivo from timon.cambios_timon order by id desc limit 1$q$)) = 'ausencia', 'baja se guarda como ausencia, sin motivo');
select pg_temp.falla($$select public.guardar_cambio_timon('{"tipo":"cubre","desde":"2026-12-14"}')$$, 'FALTAN_DATOS');
select public.anular_cambio_timon((pg_temp.q($q$select max(id) from timon.cambios_timon$q$))::bigint);
select pg_temp.falla($$select public.anular_cambio_timon((pg_temp.q($q$select max(id) from timon.cambios_timon$q$))::bigint)$$, 'DATOS_NO_VALIDOS');
select public.quitar_turno_fijo_timon((pg_temp.q($q$select max(id) from timon.turnos_fijos_timon$q$))::bigint);
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'fijos') = 15, 'fijo quitado no sale');

-- Equipo y roles.
select pg_temp.ok(jsonb_array_length(public.equipo_timon()->'roles') = 2, 'roles por defecto');
select public.alta_miembro_timon('Encargado.A@prueba.es.', 'Paco', 'clave-segura-1',
  (pg_temp.q($q$select r.id from timon.roles_timon r join comun.negocios n on n.id = r.negocio_id where n.slug = 'conserjeria-a' and r.nombre = 'Encargado'$q$))::bigint);
select pg_temp.falla($$select public.alta_miembro_timon('otro@prueba.es', 'X', 'corta', 1)$$, 'PASSWORD_CORTA');
select pg_temp.falla($$select public.alta_miembro_timon('dueno.b@prueba.es', 'X', 'clave-segura-1',
  (pg_temp.q($q$select r.id from timon.roles_timon r join comun.negocios n on n.id = r.negocio_id where n.slug = 'conserjeria-a' and r.nombre = 'Encargado'$q$))::bigint)$$, 'EMAIL_EN_USO');
select public.guardar_rol_timon('{"nombre":"Jefe de equipo","permisos":["preguntar","editar_cuadrante","borrar_todo"]}');
select pg_temp.ok((pg_temp.q($q$select permisos from timon.roles_timon where nombre = 'Jefe de equipo'$q$))::jsonb = '["preguntar","editar_cuadrante"]'::jsonb
  or (pg_temp.q($q$select permisos from timon.roles_timon where nombre = 'Jefe de equipo'$q$))::jsonb = '["editar_cuadrante","preguntar"]'::jsonb, 'permiso inventado fuera');
select pg_temp.falla($$select public.guardar_rol_timon('{"nombre":"encargado"}')$$, 'NOMBRE_EN_USO');
select pg_temp.falla($$select public.cambiar_miembro_timon((pg_temp.q($q$select id from comun.usuarios where email = 'dueno.a@prueba.es'$q$))::integer, null, false)$$, 'SIN_PERMISO');

-- El encargado de A pregunta y ve, pero no cambia nada ni ve el equipo.
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(public.yo_timon()->>'rol' = 'Encargado', 'encargado');
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'comunidades') = 6, 'encargado ve A');
select pg_temp.falla($$select public.guardar_comunidad_timon('{"nombre":"X"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_cambio_timon('{"tipo":"sin_turno","comunidad_id":1,"desde":"2026-12-14"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.equipo_timon()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.cargar_ejemplo_timon()$$, 'SIN_PERMISO');

-- El dueño desactiva al encargado: ya no entra.
select pg_temp.como('dueno.a@prueba.es');
select public.cambiar_miembro_timon((pg_temp.q($q$select id from comun.usuarios where email = 'encargado.a@prueba.es'$q$))::integer, null, false);
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.falla($$select public.datos_timon(current_date, current_date)$$, 'CUENTA_DESACTIVADA');

-- B no ve nada de A ni puede tocarlo.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_timon(current_date, current_date + 7)->'comunidades') = 0, 'B no ve A');
select pg_temp.falla($$select public.guardar_comunidad_timon(jsonb_build_object('id', (pg_temp.q($q$select min(id) from timon.comunidades_timon$q$)), 'nombre', 'Robada'))$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla(format($$select public.guardar_comunidad_timon('{"id":%s,"nombre":"Robada"}')$$,
  (select min(id) from (values (1)) t(id))), 'DATOS_NO_VALIDOS');
select public.guardar_comunidad_timon('{"nombre":"Centro B"}');
select pg_temp.falla(format($$select public.guardar_turno_fijo_timon('{"comunidad_id":%s,"franja":"manana","dias":[1]}')$$, 1), 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.anular_cambio_timon(1)$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.quitar_turno_fijo_timon(1)$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.cambiar_miembro_timon(4, null, true)$$, 'DATOS_NO_VALIDOS');
select pg_temp.ok(jsonb_array_length(public.equipo_timon()->'miembros') = 1, 'B solo ve su equipo');

-- La web no llega a las tablas ni a las ayudas.
select pg_temp.falla($$select * from timon.comunidades_timon$$, 'permission denied for schema timon');
select pg_temp.falla($$select privado.alta_empresa_timon('X', 'xx', 'x@x.es', 'X')$$, 'permission denied for schema privado');
select pg_temp.falla($$select public.es_dueno_timon(1)$$, 'permission denied for function es_dueno_timon');
select pg_temp.falla($$select public.plataforma_alta_empresa_timon('{}')$$, 'SIN_PERMISO');
reset role;
select pg_temp.ok(public.es_dueno_timon((select id from comun.usuarios where email = 'dueno.a@prueba.es')), 'es dueño A');
select pg_temp.ok(not public.es_dueno_timon((select id from comun.usuarios where email = 'encargado.a@prueba.es')), 'encargado no es dueño');
select 'BASE_OK';

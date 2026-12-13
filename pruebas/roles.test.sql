-- Pruebas de la v0.9: roles Conserje y Administración, «mis turnos» y la ubicación de cada cliente.
-- Dos empresas con el ejemplo cargado (Postgres local: ver pruebas/base.sh).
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
create function pg_temp.persona(p_slug text, p_nombre text) returns bigint language sql security definer as $$
  select t.id from turnos.trabajadores_turnos t join comun.negocios n on n.id = t.negocio_id where n.slug = p_slug and t.nombre = p_nombre $$;
grant execute on function pg_temp.persona(text, text) to authenticated;

-- Dos empresas (una nueva y otra que ya existía antes de este cambio: también recibe los roles).
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana');
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto');
select pg_temp.ok((select count(*) from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id
                    where n.slug = 'conserjeria-a' and r.nombre in ('Administración', 'Conserje')) = 2, 'roles nuevos en A');

set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.cargar_ejemplo_turnos();
select pg_temp.ok(jsonb_array_length(public.yo_turnos()->'permisos') = 5, 'el dueño tiene los 5 permisos');
select pg_temp.como('dueno.b@prueba.es');
select public.cargar_ejemplo_turnos();

-- Dar acceso: el conserje necesita su persona del cuadrante, de su empresa y sin otra cuenta.
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.falla(format($$select public.dar_acceso_turnos('{"email":"luis@prueba.es","rol_id":%s}')$$, pg_temp.rol('conserjeria-a', 'Conserje')), 'FALTA_PERSONA');
select pg_temp.falla(format($$select public.dar_acceso_turnos('{"email":"luis@prueba.es","rol_id":%s,"trabajador_id":%s}')$$,
  pg_temp.rol('conserjeria-a', 'Conserje'), pg_temp.persona('conserjeria-b', 'Luis Moreno')), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format($$select public.dar_acceso_turnos('{"email":"luis@prueba.es","rol_id":%s}')$$, pg_temp.rol('conserjeria-b', 'Conserje')), 'DATOS_NO_VALIDOS');
select public.dar_acceso_turnos(jsonb_build_object('email', ' Luis@Prueba.es. ', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'),
  'trabajador_id', pg_temp.persona('conserjeria-a', 'Luis Moreno')));
select pg_temp.ok(pg_temp.q($q$select name from comun.usuarios where email = 'luis@prueba.es'$q$) = 'Luis Moreno', 'nombre de su persona');
select pg_temp.falla(format($$select public.dar_acceso_turnos('{"email":"otro@prueba.es","rol_id":%s,"trabajador_id":%s}')$$,
  pg_temp.rol('conserjeria-a', 'Conserje'), pg_temp.persona('conserjeria-a', 'Luis Moreno')), 'PERSONA_CON_CUENTA');
select pg_temp.falla(format($$select public.dar_acceso_turnos('{"email":"luis@prueba.es","rol_id":%s,"trabajador_id":%s}')$$,
  pg_temp.rol('conserjeria-a', 'Conserje'), pg_temp.persona('conserjeria-a', 'Pepa Romero')), 'EMAIL_EN_USO');
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'nombre', 'Pilar', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración')));
select pg_temp.ok((select count(*) from jsonb_array_elements(public.equipo_turnos()->'miembros') m
                    where m->>'email' = 'luis@prueba.es' and (m->>'trabajador_id')::bigint = pg_temp.persona('conserjeria-a', 'Luis Moreno')) = 1,
  'el equipo dice quién es en el cuadrante');

-- El conserje: solo sus turnos.
select pg_temp.como('luis@prueba.es');
select pg_temp.ok(public.yo_turnos()->>'rol' = 'Conserje' and public.yo_turnos()->'permisos' = '["mis_turnos"]', 'conserje');
select pg_temp.falla($$select public.datos_turnos(current_date, current_date)$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.equipo_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_cambio_turnos('{"tipo":"sin_turno","comunidad_id":1,"desde":"2026-12-14"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_comunidad_turnos('{"nombre":"X"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.dar_acceso_turnos('{"email":"x@prueba.es"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_miembro_turnos('{"id":1}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.cargar_ejemplo_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_marca_turnos('{"color":"#000000"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.mis_turnos_turnos(current_date, current_date + 40)$$, 'DATOS_NO_VALIDOS');
do $$
declare r jsonb := public.mis_turnos_turnos(current_date, current_date + 30); t jsonb;
begin
  perform pg_temp.ok(r->>'persona' = 'Luis Moreno', 'su nombre');
  perform pg_temp.ok(jsonb_array_length(r->'turnos') > 10, 'tiene turnos');
  for t in select * from jsonb_array_elements(r->'turnos') loop
    perform pg_temp.ok(t->>'comunidad' = 'Los Remedios' and t->>'franja' = 'manana'
                       and extract(isodow from (t->>'fecha')::date) between 1 and 5, 'solo su turno de Los Remedios: ' || t::text);
  end loop;
  -- Nada de nadie más: ni nombres de compañeros, ni otras comunidades.
  perform pg_temp.ok(r::text !~ '(Pepa|Antonio|Rocío|Manuel|Javier|Paco|Carmen|Lola|Rafael|Triana|Nervión|Heliópolis|Porvenir)', 'no sale nadie más: ' || r::text);
  perform pg_temp.ok(r - array['marca', 'hoy', 'franjas', 'persona', 'turnos', 'ausencias'] = '{}', 'solo esas claves');
end $$;

-- Lo que apunta el dueño le llega al conserje: sus vacaciones y un turno que cubre en Triana.
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_cambio_turnos(jsonb_build_object('tipo', 'ausencia', 'trabajador_id', pg_temp.persona('conserjeria-a', 'Luis Moreno'),
  'motivo', 'vacaciones', 'desde', current_date + 20, 'hasta', current_date + 25));
select public.guardar_cambio_turnos(jsonb_build_object('tipo', 'cubre', 'trabajador_id', pg_temp.persona('conserjeria-a', 'Luis Moreno'),
  'comunidad_id', pg_temp.q($q$select c.id from turnos.comunidades_turnos c join comun.negocios n on n.id = c.negocio_id where n.slug = 'conserjeria-a' and c.nombre = 'Triana'$q$),
  'franja', 'tarde', 'desde', current_date + 3 + (case when extract(isodow from current_date + 3) > 5 then 2 else 0 end)));
select pg_temp.como('luis@prueba.es');
do $$
declare r jsonb := public.mis_turnos_turnos(current_date, current_date + 30);
begin
  perform pg_temp.ok(jsonb_array_length(r->'ausencias') = 1 and r->'ausencias'->0->>'motivo' = 'vacaciones', 've sus vacaciones');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r->'turnos') t where (t->>'fecha')::date between current_date + 20 and current_date + 25),
    'de vacaciones no tiene turno');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r->'turnos') t where t->>'comunidad' = 'Triana' and t->>'franja' = 'tarde') = 1, 'cubre Triana');
  perform pg_temp.ok(r::text !~ 'Rocío', 'no dice a quién cubre');
end $$;

-- Administración: cambia el cuadrante, pero no el equipo.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos(current_date, current_date)->'comunidades') = 5, 'admin ve A');
select public.guardar_comunidad_turnos('{"nombre":"Polígono San Juan","direccion":"Calle Industria 7","lat":"37.371234567","lng":-6.0123}');
select pg_temp.ok(pg_temp.q($q$select lat::text || ',' || lng::text from turnos.comunidades_turnos where nombre = 'Polígono San Juan'$q$) = '37.371235,-6.012300', 'ubicación');
select public.guardar_comunidad_turnos(jsonb_build_object('id', pg_temp.q($q$select id from turnos.comunidades_turnos where nombre = 'Polígono San Juan'$q$),
  'nombre', 'Polígono San Juan', 'direccion', 'Calle Industria 9'));
select pg_temp.ok(pg_temp.q($q$select lat from turnos.comunidades_turnos where nombre = 'Polígono San Juan'$q$) = '37.371235', 'sin ubicación en el envío: se queda la que había');
select pg_temp.falla($$select public.guardar_comunidad_turnos('{"nombre":"X","lat":95,"lng":1}')$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.guardar_comunidad_turnos('{"nombre":"X","lat":37}')$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.guardar_comunidad_turnos('{"nombre":"X","lat":"norte","lng":1}')$$, 'DATOS_NO_VALIDOS');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.datos_turnos(current_date, current_date)->'comunidades') c where c ? 'lat') = 6, 'la ubicación sale en los datos');
select pg_temp.falla($$select public.equipo_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.dar_acceso_turnos('{"email":"x@prueba.es"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.mis_turnos_turnos(current_date, current_date)$$, 'SIN_PERMISO');

-- Cambiar a alguien: rol, persona y acceso (nunca a uno mismo ni al dueño).
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.falla(format($$select public.guardar_miembro_turnos('{"id":%s,"rol_id":%s}')$$,
  pg_temp.q($q$select id from comun.usuarios where email = 'admin.a@prueba.es'$q$), pg_temp.rol('conserjeria-a', 'Conserje')), 'FALTA_PERSONA');
select pg_temp.falla(format($$select public.guardar_miembro_turnos('{"id":%s,"rol_id":%s,"trabajador_id":%s}')$$,
  pg_temp.q($q$select id from comun.usuarios where email = 'admin.a@prueba.es'$q$), pg_temp.rol('conserjeria-a', 'Conserje'),
  pg_temp.persona('conserjeria-a', 'Luis Moreno')), 'PERSONA_CON_CUENTA');
select pg_temp.falla(format($$select public.guardar_miembro_turnos('{"id":%s}')$$, pg_temp.q($q$select id from comun.usuarios where email = 'dueno.a@prueba.es'$q$)), 'SIN_PERMISO');
select public.guardar_miembro_turnos(jsonb_build_object('id', pg_temp.q($q$select id from comun.usuarios where email = 'luis@prueba.es'$q$),
  'trabajador_id', pg_temp.persona('conserjeria-a', 'Luis Moreno'), 'activo', false));
select pg_temp.como('luis@prueba.es');
select pg_temp.falla($$select public.mis_turnos_turnos(current_date, current_date)$$, 'CUENTA_DESACTIVADA');

-- B no puede tocar a la gente de A.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.falla(format($$select public.guardar_miembro_turnos('{"id":%s,"activo":true}')$$, pg_temp.q($q$select id from comun.usuarios where email = 'luis@prueba.es'$q$)), 'DATOS_NO_VALIDOS');
select pg_temp.ok(jsonb_array_length(public.equipo_turnos()->'miembros') = 1, 'B solo ve su equipo');
select pg_temp.ok(public.mis_turnos_turnos(current_date, current_date)->>'persona' is null, 'el dueño sin persona no tiene turnos propios');

-- Sin cuenta, nada.
reset role;
set role anon;
select pg_temp.como('nadie');
select pg_temp.falla($$select public.mis_turnos_turnos(current_date, current_date)$$, 'permission denied for function mis_turnos_turnos');
select pg_temp.falla($$select public.dar_acceso_turnos('{}')$$, 'permission denied for function dar_acceso_turnos');
reset role;
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.mis_turnos_calc(integer, bigint, date, date)', 'execute'), 'ayuda cerrada');
select 'ROLES_OK';

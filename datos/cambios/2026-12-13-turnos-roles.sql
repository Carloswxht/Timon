-- Turnos · una sola app con roles (13 dic 2026, v0.9).
-- Carlos: «Una sola app con roles»; el conserje solo ve sus turnos (hoy, mañana y los 7 días
-- siguientes), con la dirección y «Cómo llegar»; el dueño y Administración ven sus clientes
-- con la dirección y la ubicación.
--   · Permiso nuevo `mis_turnos`: solo los turnos de la persona del cuadrante unida a la cuenta.
--     La base calcula esos turnos y no devuelve nada de nadie más (ni compañeros, ni huecos).
--   · Roles por defecto nuevos en todas las empresas: «Administración» (todo menos el equipo)
--     y «Conserje» (solo sus turnos). Los que ya había no se tocan.
--   · Cada cuenta puede estar unida a su persona del cuadrante (miembros_turnos.trabajador_id).
--   · Cada cliente (comunidad) puede guardar su ubicación (latitud y longitud) para «Cómo llegar».
-- Las funciones de antes siguen igual para la web anterior (solo se añaden datos a lo que devuelven).
-- Se puede pegar entero en Supabase → SQL Editor → Run. Si se pega dos veces, no rompe nada.
-- Sin DELETE ni DROP.

begin;

-- ---------------------------------------------------------------- tablas
alter table turnos.miembros_turnos add column if not exists trabajador_id bigint references turnos.trabajadores_turnos(id);
alter table turnos.comunidades_turnos add column if not exists lat numeric(9, 6);
alter table turnos.comunidades_turnos add column if not exists lng numeric(9, 6);
do $$ begin
  alter table turnos.comunidades_turnos add constraint comunidades_turnos_ubicacion
    check ((lat is null) = (lng is null) and (lat is null or (lat between -90 and 90 and lng between -180 and 180)));
exception when duplicate_object then null; end $$;
create index if not exists miembros_turnos_trabajador on turnos.miembros_turnos (trabajador_id);

-- ---------------------------------------------------------------- permisos y roles
create or replace function privado.permisos_turnos() returns text[]
language sql immutable set search_path = '' as
$$ select array['preguntar', 'ver_cuadrante', 'editar_cuadrante', 'gestionar_equipo', 'mis_turnos'] $$;

create or replace function privado.roles_por_defecto_turnos(p_negocio integer) returns void
language sql security definer set search_path = '' as $$
  insert into turnos.roles_turnos (negocio_id, nombre, permisos) values
    (p_negocio, 'Encargado', '["preguntar","ver_cuadrante"]'),
    (p_negocio, 'Solo preguntar', '["preguntar"]'),
    (p_negocio, 'Administración', '["preguntar","ver_cuadrante","editar_cuadrante"]'),
    (p_negocio, 'Conserje', '["mis_turnos"]')
  on conflict (negocio_id, nombre) do nothing;
$$;

-- Las empresas que ya existen reciben los dos roles nuevos (si ya tienen uno con ese nombre, se queda el suyo).
do $$ begin perform privado.roles_por_defecto_turnos(n.id) from comun.negocios n where n.tipo = 'turnos'; end $$;

-- ---------------------------------------------------------------- mis turnos (cálculo en la base)
-- Los turnos de UNA persona entre dos fechas, con la misma regla que js/cuadrante.js:
-- horario fijo → días sin turno → ausencias (dejan hueco) → quién cubre → extras, en el orden apuntado.
-- Devuelve solo los suyos: fecha, franja y comunidad (nombre, dirección y ubicación).
create or replace function privado.mis_turnos_calc(p_negocio integer, p_trabajador bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c record; d date; i integer; v_n integer;
  v_fecha date[]; v_com bigint[]; v_franja text[]; v_tra bigint[];
begin
  -- 1) horario fijo (comunidades en uso), 2) sin los días sin turno y 3) quien falta deja el turno sin cubrir
  select coalesce(array_agg(x.fecha order by x.fecha, x.fid), '{}'), coalesce(array_agg(x.com order by x.fecha, x.fid), '{}'),
         coalesce(array_agg(x.franja order by x.fecha, x.fid), '{}'), coalesce(array_agg(x.tra order by x.fecha, x.fid), '{}')
    into v_fecha, v_com, v_franja, v_tra
    from (select g::date fecha, f.id fid, f.comunidad_id com, f.franja,
                 case when exists (select 1 from turnos.cambios_turnos a
                                    where a.negocio_id = p_negocio and not a.anulado and a.tipo = 'ausencia'
                                      and a.trabajador_id = f.trabajador_id and g::date between a.desde and a.hasta)
                      then null else f.trabajador_id end tra
            from generate_series(p_desde, p_hasta, interval '1 day') g
            join turnos.turnos_fijos_turnos f on f.negocio_id = p_negocio and f.activo
             and extract(isodow from g)::smallint = any (f.dias) and f.desde <= g::date and (f.hasta is null or f.hasta >= g::date)
            join turnos.comunidades_turnos co on co.id = f.comunidad_id and co.activo
           where not exists (select 1 from turnos.cambios_turnos s
                              where s.negocio_id = p_negocio and not s.anulado and s.tipo = 'sin_turno' and s.comunidad_id = f.comunidad_id
                                and (s.franja is null or s.franja = f.franja) and g::date between s.desde and s.hasta)) x;
  -- 4 y 5) quién cubre y turnos extra, en el orden en que se apuntaron
  for c in select x.* from turnos.cambios_turnos x join turnos.comunidades_turnos co on co.id = x.comunidad_id and co.activo
            where x.negocio_id = p_negocio and not x.anulado and x.tipo in ('cubre', 'extra')
              and x.desde <= p_hasta and x.hasta >= p_desde
            order by x.created_at, x.id loop
    d := greatest(c.desde, p_desde);
    while d <= least(c.hasta, p_hasta) loop
      v_n := null;
      for i in 1 .. coalesce(array_length(v_fecha, 1), 0) loop
        if v_fecha[i] = d and v_com[i] = c.comunidad_id and v_franja[i] = c.franja then v_n := i; exit; end if;
      end loop;
      if v_n is not null and (c.tipo = 'cubre' or v_tra[v_n] is null) then
        v_tra[v_n] := c.trabajador_id;
      elsif c.tipo = 'extra' then
        v_fecha := v_fecha || d; v_com := v_com || c.comunidad_id; v_franja := v_franja || c.franja; v_tra := v_tra || c.trabajador_id;
      end if;
      d := d + 1;
    end loop;
  end loop;
  return (select coalesce(jsonb_agg(jsonb_build_object('fecha', t.fecha, 'franja', t.franja,
                                     'comunidad', co.nombre, 'direccion', co.direccion, 'lat', co.lat, 'lng', co.lng)
                                     order by t.fecha, case t.franja when 'manana' then 1 when 'tarde' then 2 else 3 end), '[]')
            from (select distinct u.fecha, u.com, u.franja
                    from unnest(v_fecha, v_com, v_franja, v_tra) as u(fecha, com, franja, tra)
                   where u.tra = p_trabajador) t
            join turnos.comunidades_turnos co on co.id = t.com);
end $$;

-- Lo que ve la cuenta de un conserje: sus turnos y sus ausencias, y nada más (como mucho 31 días).
create or replace function public.mis_turnos_turnos(p_desde date, p_hasta date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['mis_turnos']);
        v_tra bigint; v_nombre text;
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 31 then raise exception 'DATOS_NO_VALIDOS'; end if;
  select t.id, t.nombre into v_tra, v_nombre
    from turnos.miembros_turnos m join turnos.trabajadores_turnos t on t.id = m.trabajador_id and t.negocio_id = m.negocio_id
   where m.usuario_id = y.usuario_id and m.negocio_id = y.negocio_id;
  return jsonb_build_object(
    'marca', privado.marca_turnos(y.negocio_id),
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'franjas', coalesce((select a.franjas from turnos.ajustes_turnos a where a.negocio_id = y.negocio_id), '{}'::jsonb),
    'persona', v_nombre,
    'turnos', case when v_tra is null then '[]'::jsonb else privado.mis_turnos_calc(y.negocio_id, v_tra, p_desde, p_hasta) end,
    'ausencias', (select coalesce(jsonb_agg(jsonb_build_object('motivo', x.motivo, 'desde', x.desde, 'hasta', x.hasta) order by x.desde), '[]')
                    from turnos.cambios_turnos x
                   where v_tra is not null and x.negocio_id = y.negocio_id and not x.anulado and x.tipo = 'ausencia'
                     and x.trabajador_id = v_tra and x.desde <= p_hasta and x.hasta >= p_desde));
end $$;

-- ---------------------------------------------------------------- equipo: dar acceso y unir a su persona
-- Comprueba que la persona es de la empresa y que no tiene ya otra cuenta.
create or replace function privado.persona_libre_turnos(p_negocio integer, p_trabajador bigint, p_usuario integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_trabajador is null then return; end if;
  if not exists (select 1 from turnos.trabajadores_turnos where id = p_trabajador and negocio_id = p_negocio) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if exists (select 1 from turnos.miembros_turnos where negocio_id = p_negocio and trabajador_id = p_trabajador
              and usuario_id is distinct from p_usuario) then raise exception 'PERSONA_CON_CUENTA'; end if;
end $$;

-- Da acceso a alguien: nombre, correo, rol y (para «solo sus turnos») quién es en el cuadrante.
-- La contraseña la pone él con el correo que le llega (la web pide ese correo justo después).
create or replace function public.dar_acceso_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo']);
        v_email text := privado.limpiar_correo(p->>'email');
        v_nombre text := privado.texto_turnos(p->>'nombre', 60);
        v_rol bigint := nullif(p->>'rol_id', '')::bigint;
        v_tra bigint := nullif(p->>'trabajador_id', '')::bigint;
        v_permisos jsonb; v_id integer;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 254 then raise exception 'EMAIL_NO_VALIDO'; end if;
  select permisos into v_permisos from turnos.roles_turnos where id = v_rol and negocio_id = y.negocio_id;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_permisos ? 'mis_turnos' and v_tra is null then raise exception 'FALTA_PERSONA'; end if;
  perform privado.persona_libre_turnos(y.negocio_id, v_tra, null);
  if v_nombre is null and v_tra is not null then v_nombre := (select nombre from turnos.trabajadores_turnos where id = v_tra); end if;
  if v_nombre is null then v_nombre := split_part(v_email, '@', 1); end if;
  if (select count(*) from turnos.miembros_turnos where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'DEMASIADOS_INTENTOS';
  end if;
  if exists (select 1 from comun.usuarios where lower(email) = v_email) then raise exception 'EMAIL_EN_USO'; end if;
  begin
    insert into comun.usuarios (negocio_id, email, name, password_hash, must_change_password)
    values (y.negocio_id, v_email, v_nombre, privado.crypt(encode(privado.gen_random_bytes(24), 'hex'), privado.gen_salt('bf', 10)), false)
    returning id into v_id;
  exception when raise_exception then
    if sqlerrm = 'CORREO_EN_USO' then raise exception 'EMAIL_EN_USO'; end if;
    raise;
  end;
  insert into turnos.miembros_turnos (usuario_id, negocio_id, rol_id, trabajador_id) values (v_id, y.negocio_id, v_rol, v_tra);
  return jsonb_build_object('id', v_id, 'email', v_email);
end $$;

-- Cambia el rol, quién es en el cuadrante o si puede entrar (nunca al dueño ni a uno mismo).
create or replace function public.guardar_miembro_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo']);
        v_id integer := nullif(p->>'id', '')::integer;
        v_rol bigint := nullif(p->>'rol_id', '')::bigint;
        v_tra bigint := nullif(p->>'trabajador_id', '')::bigint;
        v_permisos jsonb;
begin
  if v_id is null or v_id = y.usuario_id then raise exception 'SIN_PERMISO'; end if;
  if not exists (select 1 from turnos.miembros_turnos where usuario_id = v_id and negocio_id = y.negocio_id and not es_dueno) then
    raise exception 'DATOS_NO_VALIDOS';
  end if;
  if v_rol is null then v_rol := (select rol_id from turnos.miembros_turnos where usuario_id = v_id); end if;
  select permisos into v_permisos from turnos.roles_turnos where id = v_rol and negocio_id = y.negocio_id;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_permisos ? 'mis_turnos' and v_tra is null then raise exception 'FALTA_PERSONA'; end if;
  perform privado.persona_libre_turnos(y.negocio_id, v_tra, v_id);
  update turnos.miembros_turnos
     set rol_id = v_rol, trabajador_id = v_tra, activo = coalesce((p->>'activo')::boolean, activo)
   where usuario_id = v_id and negocio_id = y.negocio_id and not es_dueno;
  return jsonb_build_object('id', v_id);
end $$;

-- Igual que antes, y además quién es cada cuenta en el cuadrante.
create or replace function public.equipo_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo']);
begin
  return jsonb_build_object(
    'permisos', to_jsonb(privado.permisos_turnos()),
    'roles', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre, 'permisos', r.permisos, 'activo', r.activo)
                                         order by r.id), '[]')
                from turnos.roles_turnos r where r.negocio_id = y.negocio_id),
    'miembros', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nombre', u.name, 'email', u.email, 'rol_id', m.rol_id,
                                            'trabajador_id', m.trabajador_id,
                                            'es_dueno', m.es_dueno, 'activo', (m.activo and u.active), 'yo', u.id = y.usuario_id)
                                            order by m.es_dueno desc, lower(u.name)), '[]')
                   from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id
                  where m.negocio_id = y.negocio_id));
end $$;

-- ---------------------------------------------------------------- clientes con ubicación
create or replace function public.guardar_comunidad_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_nombre text := privado.texto_turnos(p->>'nombre', 80);
        v_lat numeric; v_lng numeric;
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  begin
    v_lat := round(nullif(p->>'lat', '')::numeric, 6); v_lng := round(nullif(p->>'lng', '')::numeric, 6);
  exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if (v_lat is null) <> (v_lng is null) or v_lat not between -90 and 90 or v_lng not between -180 and 180 then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_id is null then
    if (select count(*) from turnos.comunidades_turnos where negocio_id = y.negocio_id) >= 500 then raise exception 'DEMASIADOS'; end if;
    insert into turnos.comunidades_turnos (negocio_id, nombre, alias, direccion, lat, lng)
    values (y.negocio_id, v_nombre, privado.alias_turnos(p->'alias'), privado.texto_turnos(p->>'direccion', 160), v_lat, v_lng)
    returning id into v_id;
  else
    update turnos.comunidades_turnos
       set nombre = v_nombre, alias = privado.alias_turnos(p->'alias'), direccion = privado.texto_turnos(p->>'direccion', 160),
           -- la web anterior no manda la ubicación: entonces se queda la que había
           lat = case when p ? 'lat' then v_lat else lat end, lng = case when p ? 'lat' then v_lng else lng end,
           activo = coalesce((p->>'activo')::boolean, activo), updated_at = now()
     where id = v_id and negocio_id = y.negocio_id;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- Igual que antes, y además la ubicación de cada cliente.
create or replace function public.datos_turnos(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['preguntar', 'ver_cuadrante', 'editar_cuadrante']);
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 93 then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object(
    'negocio', (select n.nombre from comun.negocios n where n.id = y.negocio_id),
    'marca', privado.marca_turnos(y.negocio_id),
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'franjas', coalesce((select a.franjas from turnos.ajustes_turnos a where a.negocio_id = y.negocio_id), '{}'::jsonb),
    'comunidades', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'alias', c.alias,
                                    'direccion', c.direccion, 'lat', c.lat, 'lng', c.lng, 'activo', c.activo) order by c.nombre), '[]')
                      from turnos.comunidades_turnos c where c.negocio_id = y.negocio_id),
    'trabajadores', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'alias', t.alias,
                                     'activo', t.activo) order by t.nombre), '[]')
                       from turnos.trabajadores_turnos t where t.negocio_id = y.negocio_id),
    'fijos', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'comunidad_id', f.comunidad_id, 'franja', f.franja,
                              'dias', f.dias, 'trabajador_id', f.trabajador_id, 'desde', f.desde, 'hasta', f.hasta) order by f.id), '[]')
                from turnos.turnos_fijos_turnos f
               where f.negocio_id = y.negocio_id and f.activo and f.desde <= p_hasta and (f.hasta is null or f.hasta >= p_desde)),
    'cambios', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'trabajador_id', x.trabajador_id,
                                'comunidad_id', x.comunidad_id, 'franja', x.franja, 'motivo', x.motivo,
                                'desde', x.desde, 'hasta', x.hasta) order by x.created_at, x.id), '[]')
                  from turnos.cambios_turnos x
                 where x.negocio_id = y.negocio_id and not x.anulado and x.desde <= p_hasta and x.hasta >= p_desde));
end $$;

-- ---------------------------------------------------------------- permisos de ejecución
do $$
declare f text;
begin
  foreach f in array array[
    'privado.permisos_turnos()', 'privado.roles_por_defecto_turnos(integer)', 'privado.mis_turnos_calc(integer, bigint, date, date)',
    'privado.persona_libre_turnos(integer, bigint, integer)',
    'public.mis_turnos_turnos(date, date)', 'public.dar_acceso_turnos(jsonb)', 'public.guardar_miembro_turnos(jsonb)',
    'public.equipo_turnos()', 'public.guardar_comunidad_turnos(jsonb)', 'public.datos_turnos(date, date)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.mis_turnos_turnos(date, date)', 'public.dar_acceso_turnos(jsonb)', 'public.guardar_miembro_turnos(jsonb)',
    'public.equipo_turnos()', 'public.guardar_comunidad_turnos(jsonb)', 'public.datos_turnos(date, date)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

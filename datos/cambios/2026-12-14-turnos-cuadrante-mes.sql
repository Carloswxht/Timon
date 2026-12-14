-- Turnos · cuadrante del mes, con las horas reales de cada comunidad (14 dic 2026, v0.10).
-- Carlos: los cuadrantes reales del primer cliente tienen horas propias en cada
-- comunidad (7–19, 17:30–22:30, 0–8…) y se hacen mes a mes. «Hazlo así con usar horario habitual,
-- que sea ese el botón».
--   · Cada comunidad tiene sus turnos («puestos»): hora de entrada y de salida, qué días se hacen
--     y quién lo hace normalmente cada día de la semana. Los festivos se hacen como un domingo.
--   · Cada mes se prepara con un botón («Usar el horario habitual»): crea los turnos de cada día
--     con su hora y su persona. Lo que ya estaba preparado no se toca.
--   · Después se cambia quién hace cada turno (un día, varios o ninguno = sin cubrir), o se quita un
--     turno de un día (se anula, no se borra).
--   · Las vacaciones y permisos apuntados en «Cambios» dejan el turno del día sin cubrir, como siempre.
-- El horario semanal de antes (mañana, tarde y noche) sigue igual para quien lo use.
-- Las funciones de antes siguen funcionando: solo se añaden datos a lo que devuelven.
-- Se puede pegar entero en Supabase → SQL Editor → Run. Si se pega dos veces, no rompe nada.
-- Sin DELETE ni DROP.

begin;

-- ---------------------------------------------------------------- tablas
create table if not exists turnos.puestos_turnos (
  id           bigint generated always as identity primary key,
  negocio_id   integer not null references comun.negocios(id),
  comunidad_id bigint not null references turnos.comunidades_turnos(id),
  nombre       text check (length(nombre) <= 40),          -- opcional: «Portería», «Garaje»… si hay dos iguales
  desde        time not null,
  hasta        time not null,
  dias         smallint[] not null check (cardinality(dias) between 1 and 7 and dias <@ array[1,2,3,4,5,6,7]::smallint[]), -- 1 lunes … 7 domingo y festivos
  personas     jsonb not null default '{}',                -- quién lo hace normalmente: {"1": id, …, "7": id}
  orden        smallint not null default 0,
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (desde <> hasta)
);

create table if not exists turnos.turnos_dia_turnos (
  id            bigint generated always as identity primary key,
  negocio_id    integer not null references comun.negocios(id),
  comunidad_id  bigint not null references turnos.comunidades_turnos(id),
  puesto_id     bigint references turnos.puestos_turnos(id),
  fecha         date not null,
  desde         time not null,
  hasta         time not null,
  trabajador_id bigint references turnos.trabajadores_turnos(id),   -- vacío: sin cubrir
  anulado       boolean not null default false,                       -- «quitar» un turno de un día
  creado_por    integer references comun.usuarios(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (desde <> hasta)
);

create table if not exists turnos.festivos_turnos (
  negocio_id integer not null references comun.negocios(id),
  fecha      date not null,
  nombre     text check (length(nombre) <= 60),
  activo     boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (negocio_id, fecha)
);

create index if not exists puestos_turnos_comunidad on turnos.puestos_turnos (negocio_id, comunidad_id);
create index if not exists turnos_dia_turnos_fecha on turnos.turnos_dia_turnos (negocio_id, fecha);
create unique index if not exists turnos_dia_turnos_uno on turnos.turnos_dia_turnos (puesto_id, fecha) where not anulado and puesto_id is not null;

alter table turnos.puestos_turnos    enable row level security;
alter table turnos.turnos_dia_turnos enable row level security;
alter table turnos.festivos_turnos   enable row level security;
revoke all on turnos.puestos_turnos, turnos.turnos_dia_turnos, turnos.festivos_turnos from public;
do $$ begin
  execute 'revoke all on turnos.puestos_turnos, turnos.turnos_dia_turnos, turnos.festivos_turnos from anon, authenticated';
exception when undefined_object then null; end $$;

-- ---------------------------------------------------------------- ayudas
-- La franja de un turno por su hora (para las preguntas por voz: «por la mañana», «por la noche»…):
-- empieza de 5:00 a 12:59 → mañana; de 13:00 a 19:59 sin pasar de medianoche → tarde; el resto → noche.
-- La misma regla que js/cuadrante.js.
create or replace function privado.franja_hora_turnos(p_desde time, p_hasta time) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_desde >= time '05:00' and p_desde < time '13:00' then 'manana'
    when p_desde >= time '13:00' and p_desde < time '20:00' and (p_hasta > p_desde or p_hasta = time '00:00') then 'tarde'
    else 'noche' end
$$;

create or replace function privado.hora_turnos(p text) returns time
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^\d{1,2}:\d{2}$' then raise exception 'DATOS_NO_VALIDOS'; end if;
  return p::time;
exception when invalid_datetime_format or datetime_field_overflow then raise exception 'DATOS_NO_VALIDOS';
end $$;

-- Quién hace normalmente el puesto cada día: solo personas de la empresa.
create or replace function privado.personas_puesto_turnos(p_negocio integer, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := '{}'; k text; v bigint;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return '{}'; end if;
  for k in select jsonb_object_keys(p) loop
    if k !~ '^[1-7]$' then raise exception 'DATOS_NO_VALIDOS'; end if;
    v := nullif(p->>k, '')::bigint;
    if v is null then continue; end if;
    if not exists (select 1 from turnos.trabajadores_turnos where id = v and negocio_id = p_negocio) then raise exception 'DATOS_NO_VALIDOS'; end if;
    r := r || jsonb_build_object(k, v);
  end loop;
  return r;
end $$;

-- ---------------------------------------------------------------- funciones de la web
-- Un turno de una comunidad (nuevo o cambiado): horas, días y quién lo hace normalmente.
create or replace function public.guardar_puesto_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_com bigint := nullif(p->>'comunidad_id', '')::bigint;
        v_desde time := privado.hora_turnos(p->>'desde'); v_hasta time := privado.hora_turnos(p->>'hasta');
        v_dias smallint[];
begin
  begin
    select coalesce(array_agg(distinct x::smallint order by x::smallint), '{}') into v_dias from jsonb_array_elements_text(p->'dias') x;
  exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if v_com is null or v_desde = v_hasta or cardinality(v_dias) = 0 or not v_dias <@ array[1,2,3,4,5,6,7]::smallint[] then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not exists (select 1 from turnos.comunidades_turnos where id = v_com and negocio_id = y.negocio_id) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_id is null then
    if (select count(*) from turnos.puestos_turnos where negocio_id = y.negocio_id and comunidad_id = v_com) >= 40 then raise exception 'DEMASIADOS'; end if;
    insert into turnos.puestos_turnos (negocio_id, comunidad_id, nombre, desde, hasta, dias, personas, orden)
    values (y.negocio_id, v_com, privado.texto_turnos(p->>'nombre', 40), v_desde, v_hasta, v_dias,
            privado.personas_puesto_turnos(y.negocio_id, p->'personas'), coalesce(nullif(p->>'orden', '')::smallint, 0))
    returning id into v_id;
  else
    update turnos.puestos_turnos
       set nombre = privado.texto_turnos(p->>'nombre', 40), desde = v_desde, hasta = v_hasta, dias = v_dias,
           personas = privado.personas_puesto_turnos(y.negocio_id, p->'personas'),
           orden = coalesce(nullif(p->>'orden', '')::smallint, orden),
           activo = coalesce((p->>'activo')::boolean, activo), updated_at = now()
     where id = v_id and negocio_id = y.negocio_id and comunidad_id = v_com;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- «Usar el horario habitual»: prepara un mes (de una comunidad o de todas) con los turnos habituales.
-- p_festivos: los festivos de ese mes, [{"fecha":"2027-01-01","nombre":"Año Nuevo"}…] (se hacen como domingo).
-- No toca los turnos que ya estaban preparados (ni los cambiados ni los quitados).
create or replace function public.preparar_mes_turnos(p_mes date, p_comunidad bigint, p_festivos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_ini date; v_fin date; v_n integer := 0; v_ya integer := 0; f jsonb; v_f date;
        pu record; d date; v_dia smallint; v_tra bigint;
begin
  if p_mes is null then raise exception 'DATOS_NO_VALIDOS'; end if;
  v_ini := date_trunc('month', p_mes)::date; v_fin := (v_ini + interval '1 month - 1 day')::date;
  if p_comunidad is not null and not exists (select 1 from turnos.comunidades_turnos where id = p_comunidad and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  -- Festivos del mes: los marcados quedan; los de ese mes que no vienen, se apagan.
  if p_festivos is not null then
    if jsonb_typeof(p_festivos) <> 'array' then raise exception 'DATOS_NO_VALIDOS'; end if;
    update turnos.festivos_turnos set activo = false, updated_at = now()
     where negocio_id = y.negocio_id and fecha between v_ini and v_fin and activo;
    for f in select * from jsonb_array_elements(p_festivos) loop
      begin v_f := (f->>'fecha')::date; exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
      if v_f is null or v_f not between v_ini and v_fin then raise exception 'DATOS_NO_VALIDOS'; end if;
      insert into turnos.festivos_turnos (negocio_id, fecha, nombre) values (y.negocio_id, v_f, privado.texto_turnos(f->>'nombre', 60))
      on conflict (negocio_id, fecha) do update set nombre = excluded.nombre, activo = true, updated_at = now();
    end loop;
  end if;
  for pu in select p.* from turnos.puestos_turnos p join turnos.comunidades_turnos c on c.id = p.comunidad_id and c.activo
             where p.negocio_id = y.negocio_id and p.activo and (p_comunidad is null or p.comunidad_id = p_comunidad)
             order by p.comunidad_id, p.orden, p.desde, p.id loop
    d := v_ini;
    while d <= v_fin loop
      v_dia := case when exists (select 1 from turnos.festivos_turnos x where x.negocio_id = y.negocio_id and x.fecha = d and x.activo)
                    then 7 else extract(isodow from d)::smallint end;
      if v_dia = any (pu.dias) then
        if exists (select 1 from turnos.turnos_dia_turnos t where t.puesto_id = pu.id and t.fecha = d) then
          v_ya := v_ya + 1;
        else
          v_tra := nullif(pu.personas->>v_dia::text, '')::bigint;
          if v_tra is not null and not exists (select 1 from turnos.trabajadores_turnos w where w.id = v_tra and w.activo) then v_tra := null; end if;
          insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, puesto_id, fecha, desde, hasta, trabajador_id, creado_por)
          values (y.negocio_id, pu.comunidad_id, pu.id, d, pu.desde, pu.hasta, v_tra, y.usuario_id);
          v_n := v_n + 1;
        end if;
      end if;
      d := d + 1;
    end loop;
  end loop;
  return jsonb_build_object('creados', v_n, 'ya_estaban', v_ya);
end $$;

-- Quién hace uno o varios turnos de un día (vacío = sin cubrir). Como mucho 62 de una vez.
create or replace function public.cambiar_turnos_dia_turnos(p_ids bigint[], p_trabajador bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); v_n integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 62 then raise exception 'DATOS_NO_VALIDOS'; end if;
  if p_trabajador is not null and not exists (select 1 from turnos.trabajadores_turnos where id = p_trabajador and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  if exists (select 1 from unnest(p_ids) i where not exists (select 1 from turnos.turnos_dia_turnos t
              where t.id = i and t.negocio_id = y.negocio_id and not t.anulado)) then raise exception 'DATOS_NO_VALIDOS'; end if;
  update turnos.turnos_dia_turnos set trabajador_id = p_trabajador, updated_at = now()
   where id = any (p_ids) and negocio_id = y.negocio_id and not anulado;
  get diagnostics v_n = row_count;
  return jsonb_build_object('cambiados', v_n);
end $$;

-- Quitar un turno de un día (ese día no se hace). Se anula, no se borra.
create or replace function public.quitar_turnos_dia_turnos(p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); v_n integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 62 then raise exception 'DATOS_NO_VALIDOS'; end if;
  update turnos.turnos_dia_turnos set anulado = true, updated_at = now()
   where id = any (p_ids) and negocio_id = y.negocio_id and not anulado;
  get diagnostics v_n = row_count;
  if v_n <> cardinality(p_ids) then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object('quitados', v_n);
end $$;

-- Igual que antes, y además los turnos de cada comunidad, los turnos de cada día y los festivos.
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
                 where x.negocio_id = y.negocio_id and not x.anulado and x.desde <= p_hasta and x.hasta >= p_desde),
    'puestos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'comunidad_id', p.comunidad_id, 'nombre', p.nombre,
                                'desde', to_char(p.desde, 'FMHH24:MI'), 'hasta', to_char(p.hasta, 'FMHH24:MI'),
                                'dias', p.dias, 'personas', p.personas, 'orden', p.orden) order by p.comunidad_id, p.orden, p.desde, p.id), '[]')
                  from turnos.puestos_turnos p where p.negocio_id = y.negocio_id and p.activo),
    'dia', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'comunidad_id', t.comunidad_id, 'puesto_id', t.puesto_id,
                            'fecha', t.fecha, 'desde', to_char(t.desde, 'FMHH24:MI'), 'hasta', to_char(t.hasta, 'FMHH24:MI'),
                            'trabajador_id', t.trabajador_id) order by t.fecha, t.desde, t.id), '[]')
              from turnos.turnos_dia_turnos t
             where t.negocio_id = y.negocio_id and not t.anulado and t.fecha between p_desde and p_hasta),
    'festivos', (select coalesce(jsonb_agg(jsonb_build_object('fecha', f.fecha, 'nombre', f.nombre) order by f.fecha), '[]')
                   from turnos.festivos_turnos f
                  where f.negocio_id = y.negocio_id and f.activo and f.fecha between p_desde - 31 and p_hasta + 62));
end $$;

-- Los turnos de UNA persona: lo de antes (horario semanal y cambios) y además sus turnos del cuadrante
-- del mes, con su hora real. Las vacaciones y permisos le quitan el turno del día (queda sin cubrir).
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
                                     'desde', t.desde, 'hasta', t.hasta,
                                     'comunidad', co.nombre, 'direccion', co.direccion, 'lat', co.lat, 'lng', co.lng)
                                     order by t.fecha, case t.franja when 'manana' then 1 when 'tarde' then 2 else 3 end, t.desde nulls first), '[]')
            from (select distinct u.fecha, u.com, u.franja, null::text desde, null::text hasta
                    from unnest(v_fecha, v_com, v_franja, v_tra) as u(fecha, com, franja, tra)
                   where u.tra = p_trabajador
                  union all
                  select t.fecha, t.comunidad_id, privado.franja_hora_turnos(t.desde, t.hasta),
                         to_char(t.desde, 'FMHH24:MI'), to_char(t.hasta, 'FMHH24:MI')
                    from turnos.turnos_dia_turnos t join turnos.comunidades_turnos co on co.id = t.comunidad_id and co.activo
                   where t.negocio_id = p_negocio and not t.anulado and t.trabajador_id = p_trabajador
                     and t.fecha between p_desde and p_hasta
                     and not exists (select 1 from turnos.cambios_turnos a
                                      where a.negocio_id = p_negocio and not a.anulado and a.tipo = 'ausencia'
                                        and a.trabajador_id = p_trabajador and t.fecha between a.desde and a.hasta)) t
            join turnos.comunidades_turnos co on co.id = t.com);
end $$;

-- ---------------------------------------------------------------- permisos de ejecución
do $$
declare f text;
begin
  foreach f in array array[
    'privado.franja_hora_turnos(time, time)', 'privado.hora_turnos(text)', 'privado.personas_puesto_turnos(integer, jsonb)',
    'privado.mis_turnos_calc(integer, bigint, date, date)',
    'public.guardar_puesto_turnos(jsonb)', 'public.preparar_mes_turnos(date, bigint, jsonb)',
    'public.cambiar_turnos_dia_turnos(bigint[], bigint)', 'public.quitar_turnos_dia_turnos(bigint[])',
    'public.datos_turnos(date, date)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.guardar_puesto_turnos(jsonb)', 'public.preparar_mes_turnos(date, bigint, jsonb)',
    'public.cambiar_turnos_dia_turnos(bigint[], bigint)', 'public.quitar_turnos_dia_turnos(bigint[])',
    'public.datos_turnos(date, date)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

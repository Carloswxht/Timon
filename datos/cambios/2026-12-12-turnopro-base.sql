-- TurnoPro · carpeta `turnopro` en autonomialab-db (12 dic 2026, Fase 2).
-- Comunidades, personas, turnos fijos y cambios de cada empresa, con equipo y roles.
-- Tablas cerradas: la web solo llega por las funciones public.*_turnopro, que comprueban
-- la cuenta (Supabase Auth), su empresa y su permiso. Sin DELETE ni DROP: lo que se quita
-- se archiva (activo = false) o se anula.
-- Antes se llamaba Timón (carpeta `timon`): en esa base, primero 2026-12-12-timon-a-turnopro.sql.
-- Se puede pegar entero en Supabase → SQL Editor → Run. Si se pega dos veces, no rompe nada.

begin;

create schema if not exists turnopro;
revoke all on schema turnopro from public;
do $$ begin
  execute 'revoke all on schema turnopro from anon, authenticated';
exception when undefined_object then null; end $$;

-- ---------------------------------------------------------------- tablas
create table if not exists turnopro.ajustes_turnopro (
  negocio_id integer primary key references comun.negocios(id),
  -- Horas de cada franja (la empresa las puede cambiar). La noche termina al día siguiente.
  franjas    jsonb not null default '{"manana":{"desde":"07:00","hasta":"15:00"},"tarde":{"desde":"15:00","hasta":"23:00"},"noche":{"desde":"23:00","hasta":"07:00"}}',
  opciones   jsonb not null default '{}',   -- opciones futuras, apagadas por defecto
  updated_at timestamptz not null default now()
);
-- Aspecto de la app de cada empresa: {"nombre": "...", "color": "#1F4E99", "logo": "https://..."}.
-- Sin nada, la app lleva el nombre de la empresa y el azul de TurnoPro.
alter table turnopro.ajustes_turnopro add column if not exists marca jsonb not null default '{}';

create table if not exists turnopro.roles_turnopro (
  id         bigint generated always as identity primary key,
  negocio_id integer not null references comun.negocios(id),
  nombre     text not null check (length(btrim(nombre)) between 1 and 40),
  -- preguntar | ver_cuadrante | editar_cuadrante | gestionar_equipo
  permisos   jsonb not null default '[]',
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (negocio_id, nombre)
);

create table if not exists turnopro.miembros_turnopro (
  usuario_id integer primary key references comun.usuarios(id),
  negocio_id integer not null references comun.negocios(id),
  rol_id     bigint references turnopro.roles_turnopro(id),
  es_dueno   boolean not null default false,   -- el dueño puede todo
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists turnopro.comunidades_turnopro (
  id         bigint generated always as identity primary key,
  negocio_id integer not null references comun.negocios(id),
  nombre     text not null check (length(btrim(nombre)) between 1 and 80),
  alias      text[] not null default '{}',     -- otros nombres con los que la llaman
  direccion  text check (length(direccion) <= 160),
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Solo el nombre: ni DNI ni datos de salud (RGPD: lo mínimo).
create table if not exists turnopro.trabajadores_turnopro (
  id         bigint generated always as identity primary key,
  negocio_id integer not null references comun.negocios(id),
  nombre     text not null check (length(btrim(nombre)) between 1 and 80),
  alias      text[] not null default '{}',
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- El cuadrante de siempre: «Luis, Los Remedios, mañanas de lunes a viernes».
create table if not exists turnopro.turnos_fijos_turnopro (
  id            bigint generated always as identity primary key,
  negocio_id    integer not null references comun.negocios(id),
  comunidad_id  bigint not null references turnopro.comunidades_turnopro(id),
  franja        text not null check (franja in ('manana', 'tarde', 'noche')),
  dias          smallint[] not null check (cardinality(dias) between 1 and 7 and dias <@ array[1,2,3,4,5,6,7]::smallint[]), -- 1 lunes … 7 domingo
  trabajador_id bigint references turnopro.trabajadores_turnopro(id),   -- vacío: puesto sin asignar (hueco)
  desde         date not null default current_date,
  hasta         date,
  activo        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (hasta is null or hasta >= desde)
);

-- Los cambios sobre el cuadrante de siempre:
--   ausencia : trabajador falta de «desde» a «hasta» (vacaciones, permiso u otra ausencia; nunca el motivo médico)
--   cubre    : trabajador hace el turno de comunidad + franja esos días (sustituye al que toque)
--   extra    : turno añadido de trabajador en comunidad + franja esos días
--   sin_turno: esos días no hay turno en comunidad (en una franja o en todas)
create table if not exists turnopro.cambios_turnopro (
  id            bigint generated always as identity primary key,
  negocio_id    integer not null references comun.negocios(id),
  tipo          text not null check (tipo in ('ausencia', 'cubre', 'extra', 'sin_turno')),
  trabajador_id bigint references turnopro.trabajadores_turnopro(id),
  comunidad_id  bigint references turnopro.comunidades_turnopro(id),
  franja        text check (franja in ('manana', 'tarde', 'noche')),
  motivo        text check (motivo in ('vacaciones', 'permiso', 'ausencia')),
  desde         date not null,
  hasta         date not null,
  anulado       boolean not null default false,
  creado_por    integer references comun.usuarios(id),
  anulado_por   integer references comun.usuarios(id),
  created_at    timestamptz not null default now(),
  anulado_at    timestamptz,
  check (hasta >= desde and hasta - desde <= 366)
);

create index if not exists comunidades_turnopro_negocio on turnopro.comunidades_turnopro (negocio_id);
create index if not exists trabajadores_turnopro_negocio on turnopro.trabajadores_turnopro (negocio_id);
create index if not exists turnos_fijos_turnopro_negocio on turnopro.turnos_fijos_turnopro (negocio_id);
create index if not exists cambios_turnopro_negocio_fechas on turnopro.cambios_turnopro (negocio_id, hasta, desde);
create index if not exists miembros_turnopro_negocio on turnopro.miembros_turnopro (negocio_id);
create index if not exists roles_turnopro_negocio on turnopro.roles_turnopro (negocio_id);

-- Cerradas a la web (sin reglas = nadie entra; las funciones entran como su dueño).
alter table turnopro.ajustes_turnopro      enable row level security;
alter table turnopro.roles_turnopro        enable row level security;
alter table turnopro.miembros_turnopro     enable row level security;
alter table turnopro.comunidades_turnopro  enable row level security;
alter table turnopro.trabajadores_turnopro enable row level security;
alter table turnopro.turnos_fijos_turnopro enable row level security;
alter table turnopro.cambios_turnopro      enable row level security;
revoke all on all tables in schema turnopro from public;
do $$ begin
  execute 'revoke all on all tables in schema turnopro from anon, authenticated';
exception when undefined_object then null; end $$;

do $$ begin
  create type turnopro.yo_turnopro as (negocio_id integer, usuario_id integer, es_dueno boolean, permisos jsonb);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- ayudas (privado)
create or replace function privado.permisos_turnopro() returns text[]
language sql immutable set search_path = '' as
$$ select array['preguntar', 'ver_cuadrante', 'editar_cuadrante', 'gestionar_equipo'] $$;

-- Quién soy en TurnoPro (o error). Comprueba cuenta activa, empresa activa de tipo turnopro y rol.
create or replace function privado.yo_turnopro() returns turnopro.yo_turnopro
language plpgsql stable security definer set search_path = '' as $$
declare y turnopro.yo_turnopro; v_activo boolean; v_rol_ok boolean;
begin
  if auth.uid() is null then raise exception 'SESION_CADUCADA'; end if;
  select m.negocio_id, m.usuario_id, m.es_dueno,
         case when m.es_dueno then to_jsonb(privado.permisos_turnopro())
              else coalesce(case when r.activo then r.permisos end, '[]'::jsonb) end,
         (m.activo and u.active), (m.es_dueno or r.id is not null)
    into y.negocio_id, y.usuario_id, y.es_dueno, y.permisos, v_activo, v_rol_ok
    from comun.usuarios u
    join turnopro.miembros_turnopro m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
    left join turnopro.roles_turnopro r on r.id = m.rol_id and r.negocio_id = m.negocio_id
   where u.auth_id = auth.uid() and n.activo and n.tipo = 'turnopro';
  if not found then raise exception 'SESION_CADUCADA'; end if;
  if not v_activo then raise exception 'CUENTA_DESACTIVADA'; end if;
  if not v_rol_ok then raise exception 'SIN_ROL'; end if;
  return y;
end $$;

-- Exige uno de los permisos (el dueño tiene todos).
create or replace function privado.exigir_turnopro(p_permisos text[]) returns turnopro.yo_turnopro
language plpgsql stable security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.yo_turnopro();
begin
  if not (y.es_dueno or y.permisos ?| p_permisos) then raise exception 'SIN_PERMISO'; end if;
  return y;
end $$;

create or replace function privado.texto_turnopro(p text, p_max integer) returns text
language sql immutable set search_path = '' as
$$ select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:]]+', ' ', 'g')), p_max), '') $$;

-- Lista de otros nombres: admite ["a","b"] o "a, b". Minúsculas, sin repetir, como mucho 10.
create or replace function privado.alias_turnopro(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct a) filter (where a is not null), '{}')
    from (select privado.texto_turnopro(lower(x), 60) a
            from unnest(case when jsonb_typeof(p) = 'array' then array(select jsonb_array_elements_text(p))
                             when jsonb_typeof(p) = 'string' then string_to_array(p #>> '{}', ',')
                             else '{}'::text[] end) with ordinality as t(x, n)
           where n <= 10) s
$$;

create or replace function privado.roles_por_defecto_turnopro(p_negocio integer) returns void
language sql security definer set search_path = '' as $$
  insert into turnopro.roles_turnopro (negocio_id, nombre, permisos) values
    (p_negocio, 'Encargado', '["preguntar","ver_cuadrante"]'),
    (p_negocio, 'Solo preguntar', '["preguntar"]')
  on conflict (negocio_id, nombre) do nothing;
$$;

-- Alta de una empresa de TurnoPro con su dueño (contraseña al azar: la pone él con «He olvidado mi contraseña»).
-- No la llama la web: la usa public.plataforma_alta_empresa_turnopro y los archivos de datos/cambios.
create or replace function privado.alta_empresa_turnopro(p_nombre text, p_slug text, p_email text, p_dueno text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_nombre text := privado.texto_turnopro(p_nombre, 60);
  v_slug   text := lower(btrim(coalesce(p_slug, '')));
  v_email  text := privado.limpiar_correo(p_email);
  v_id integer; v_uid integer;
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{1,39}$' or v_slug in ('autonomialab', 'plataforma', 'panel', 'admin', 'www', 'api', 'turnopro') then
    raise exception 'SLUG_NO_VALIDO';
  end if;
  if exists (select 1 from comun.negocios where slug = v_slug) then raise exception 'SLUG_EN_USO'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 254 then raise exception 'EMAIL_NO_VALIDO'; end if;
  if exists (select 1 from comun.usuarios where lower(email) = v_email) then raise exception 'EMAIL_EN_USO'; end if;
  insert into comun.negocios (slug, nombre, tipo, correo_legal) values (v_slug, v_nombre, 'turnopro', v_email) returning id into v_id;
  insert into comun.productos_contratados (negocio_id, producto) values (v_id, 'turnopro');
  insert into turnopro.ajustes_turnopro (negocio_id) values (v_id);
  perform privado.roles_por_defecto_turnopro(v_id);
  insert into comun.usuarios (negocio_id, email, name, password_hash, must_change_password)
  values (v_id, v_email, coalesce(privado.texto_turnopro(p_dueno, 60), 'Dueño'),
          privado.crypt(encode(privado.gen_random_bytes(24), 'hex'), privado.gen_salt('bf', 10)), false)
  returning id into v_uid;
  insert into turnopro.miembros_turnopro (usuario_id, negocio_id, es_dueno) values (v_uid, v_id, true);
  return v_id;
end $$;

-- Cuadrante de ejemplo (el mismo de la demostración), para enseñar TurnoPro con datos.
create or replace function privado.cargar_ejemplo_turnopro(p_negocio integer, p_usuario integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c record; v_c jsonb := '{}'; v_t jsonb := '{}'; v_id bigint;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_hueco date;
begin
  for c in select * from (values ('remedios', 'Los Remedios', 'calle Asunción, 40', 'asuncion'),
                                 ('triana', 'Triana', 'calle Pagés del Corro, 90', 'pages del corro'),
                                 ('nervion', 'Nervión', 'calle Luis de Morales, 12', 'luis de morales'),
                                 ('heliopolis', 'Heliópolis', 'avenida de la Palmera, 51', null),
                                 ('porvenir', 'El Porvenir', 'calle Felipe II, 8', null)) t(k, nombre, dir, alias) loop
    insert into turnopro.comunidades_turnopro (negocio_id, nombre, direccion, alias)
    values (p_negocio, c.nombre, c.dir, case when c.alias is null then '{}' else array[c.alias] end) returning id into v_id;
    v_c := v_c || jsonb_build_object(c.k, v_id);
  end loop;
  for c in select * from (values ('luis', 'Luis Moreno', null), ('pepa', 'Pepa Romero', 'josefa'), ('antonio', 'Antonio Ruiz', null),
                                 ('rocio', 'Rocío Navarro', null), ('manuel', 'Manuel Díaz', 'manolo'), ('javier', 'Javier Prieto', 'javi'),
                                 ('paco', 'Paco Mena', 'francisco'), ('carmen', 'Carmen Vega', null), ('lola', 'Lola Gil', 'dolores'),
                                 ('rafael', 'Rafael Ortiz', 'rafa')) t(k, nombre, alias) loop
    insert into turnopro.trabajadores_turnopro (negocio_id, nombre, alias)
    values (p_negocio, c.nombre, case when c.alias is null then '{}' else array[c.alias] end) returning id into v_id;
    v_t := v_t || jsonb_build_object(c.k, v_id);
  end loop;
  insert into turnopro.turnos_fijos_turnopro (negocio_id, comunidad_id, franja, dias, trabajador_id, desde)
  select p_negocio, (v_c->>com)::bigint, fr, d::smallint[], (v_t->>tra)::bigint, v_hoy - 30
    from (values ('remedios', 'manana', '{1,2,3,4,5}', 'luis'), ('remedios', 'tarde', '{1,2,3,4,5}', 'pepa'),
                 ('triana', 'manana', '{1,2,3,4,5}', 'antonio'), ('triana', 'tarde', '{1,2,3,4,5}', 'rocio'),
                 ('nervion', 'manana', '{1,2,3,4,5}', 'manuel'), ('nervion', 'tarde', '{1,2,3,4,5}', 'javier'),
                 ('nervion', 'noche', '{1,2,3,4,5}', 'paco'), ('heliopolis', 'manana', '{1,2,3,4,5}', 'carmen'),
                 ('porvenir', 'manana', '{1,2,3,4,5}', 'lola'),
                 ('remedios', 'manana', '{6,7}', 'rafael'), ('remedios', 'tarde', '{6,7}', 'lola'),
                 ('triana', 'manana', '{6,7}', 'pepa'), ('nervion', 'manana', '{6,7}', 'javier'),
                 ('nervion', 'tarde', '{6,7}', 'antonio'), ('nervion', 'noche', '{6,7}', 'manuel')) t(com, fr, d, tra);
  -- Carmen de vacaciones y Rafael la cubre; Rocío y Paco con permiso un día (quedan dos huecos).
  v_hueco := v_hoy + 1;
  while extract(isodow from v_hueco) > 5 loop v_hueco := v_hueco + 1; end loop;
  insert into turnopro.cambios_turnopro (negocio_id, tipo, trabajador_id, comunidad_id, franja, motivo, desde, hasta, creado_por) values
    (p_negocio, 'ausencia', (v_t->>'carmen')::bigint, null, null, 'vacaciones', v_hoy - 2, v_hoy + 8, p_usuario),
    (p_negocio, 'cubre', (v_t->>'rafael')::bigint, (v_c->>'heliopolis')::bigint, 'manana', null, v_hoy - 2, v_hoy + 8, p_usuario),
    (p_negocio, 'ausencia', (v_t->>'rocio')::bigint, null, null, 'permiso', v_hueco, v_hueco, p_usuario),
    (p_negocio, 'ausencia', (v_t->>'paco')::bigint, null, null, 'permiso', v_hueco + 2, v_hueco + 2, p_usuario);
end $$;

-- Aspecto de una empresa, siempre completo (nombre, color y logo o null).
create or replace function privado.marca_turnopro(p_negocio integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'nombre', coalesce(nullif(btrim(a.marca->>'nombre'), ''), n.nombre),
    'color',  coalesce(a.marca->>'color', '#1F4E99'),
    'logo',   a.marca->>'logo')
    from comun.negocios n left join turnopro.ajustes_turnopro a on a.negocio_id = n.id
   where n.id = p_negocio
$$;

-- ---------------------------------------------------------------- funciones de la web
-- Quién soy: null sin sesión; {otra_cuenta:true} si la cuenta es de otro producto.
create or replace function public.yo_turnopro() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_res jsonb;
begin
  if auth.uid() is null then return null; end if;
  select jsonb_build_object(
           'nombre', u.name, 'email', u.email, 'es_dueno', m.es_dueno,
           'activo', (m.activo and u.active),
           'rol', case when m.es_dueno then 'Dueño' else r.nombre end,
           'permisos', case when m.es_dueno then to_jsonb(privado.permisos_turnopro())
                            when r.activo then r.permisos else '[]'::jsonb end,
           'empresa', jsonb_build_object('nombre', n.nombre, 'slug', n.slug),
           'marca', privado.marca_turnopro(n.id))
    into v_res
    from comun.usuarios u
    join turnopro.miembros_turnopro m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
    left join turnopro.roles_turnopro r on r.id = m.rol_id and r.negocio_id = m.negocio_id
   where u.auth_id = auth.uid() and n.activo and n.tipo = 'turnopro';
  if v_res is not null then return v_res; end if;
  if exists (select 1 from comun.usuarios u where u.auth_id = auth.uid()) then
    return jsonb_build_object('otra_cuenta', true);
  end if;
  return null;
end $$;

-- Todo lo que TurnoPro necesita para contestar entre dos fechas (como mucho 93 días).
create or replace function public.datos_turnopro(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['preguntar', 'ver_cuadrante', 'editar_cuadrante']);
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 93 then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object(
    'negocio', (select n.nombre from comun.negocios n where n.id = y.negocio_id),
    'marca', privado.marca_turnopro(y.negocio_id),
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'franjas', coalesce((select a.franjas from turnopro.ajustes_turnopro a where a.negocio_id = y.negocio_id), '{}'::jsonb),
    'comunidades', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'alias', c.alias,
                                    'direccion', c.direccion, 'activo', c.activo) order by c.nombre), '[]')
                      from turnopro.comunidades_turnopro c where c.negocio_id = y.negocio_id),
    'trabajadores', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'alias', t.alias,
                                     'activo', t.activo) order by t.nombre), '[]')
                       from turnopro.trabajadores_turnopro t where t.negocio_id = y.negocio_id),
    'fijos', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'comunidad_id', f.comunidad_id, 'franja', f.franja,
                              'dias', f.dias, 'trabajador_id', f.trabajador_id, 'desde', f.desde, 'hasta', f.hasta) order by f.id), '[]')
                from turnopro.turnos_fijos_turnopro f
               where f.negocio_id = y.negocio_id and f.activo and f.desde <= p_hasta and (f.hasta is null or f.hasta >= p_desde)),
    'cambios', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'trabajador_id', x.trabajador_id,
                                'comunidad_id', x.comunidad_id, 'franja', x.franja, 'motivo', x.motivo,
                                'desde', x.desde, 'hasta', x.hasta) order by x.created_at, x.id), '[]')
                  from turnopro.cambios_turnopro x
                 where x.negocio_id = y.negocio_id and not x.anulado and x.desde <= p_hasta and x.hasta >= p_desde));
end $$;

create or replace function public.guardar_comunidad_turnopro(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_nombre text := privado.texto_turnopro(p->>'nombre', 80);
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  if v_id is null then
    if (select count(*) from turnopro.comunidades_turnopro where negocio_id = y.negocio_id) >= 500 then raise exception 'DEMASIADOS'; end if;
    insert into turnopro.comunidades_turnopro (negocio_id, nombre, alias, direccion)
    values (y.negocio_id, v_nombre, privado.alias_turnopro(p->'alias'), privado.texto_turnopro(p->>'direccion', 160))
    returning id into v_id;
  else
    update turnopro.comunidades_turnopro
       set nombre = v_nombre, alias = privado.alias_turnopro(p->'alias'), direccion = privado.texto_turnopro(p->>'direccion', 160),
           activo = coalesce((p->>'activo')::boolean, activo), updated_at = now()
     where id = v_id and negocio_id = y.negocio_id;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.guardar_trabajador_turnopro(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_nombre text := privado.texto_turnopro(p->>'nombre', 80);
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  if v_id is null then
    if (select count(*) from turnopro.trabajadores_turnopro where negocio_id = y.negocio_id) >= 1000 then raise exception 'DEMASIADOS'; end if;
    insert into turnopro.trabajadores_turnopro (negocio_id, nombre, alias)
    values (y.negocio_id, v_nombre, privado.alias_turnopro(p->'alias')) returning id into v_id;
  else
    update turnopro.trabajadores_turnopro
       set nombre = v_nombre, alias = privado.alias_turnopro(p->'alias'),
           activo = coalesce((p->>'activo')::boolean, activo), updated_at = now()
     where id = v_id and negocio_id = y.negocio_id;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.guardar_turno_fijo_turnopro(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint;
        v_com bigint := nullif(p->>'comunidad_id', '')::bigint;
        v_tra bigint := nullif(p->>'trabajador_id', '')::bigint;
        v_franja text := p->>'franja';
        v_dias smallint[];
        v_desde date := coalesce(nullif(p->>'desde', '')::date, (now() at time zone 'Europe/Madrid')::date);
        v_hasta date := nullif(p->>'hasta', '')::date;
begin
  select array_agg(distinct d::smallint order by d::smallint) into v_dias
    from jsonb_array_elements_text(case when jsonb_typeof(p->'dias') = 'array' then p->'dias' else '[]' end) d;
  if v_franja not in ('manana', 'tarde', 'noche') or v_dias is null or not (v_dias <@ array[1,2,3,4,5,6,7]::smallint[])
     or (v_hasta is not null and v_hasta < v_desde) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not exists (select 1 from turnopro.comunidades_turnopro where id = v_com and negocio_id = y.negocio_id) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_tra is not null and not exists (select 1 from turnopro.trabajadores_turnopro where id = v_tra and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS';
  end if;
  if v_id is null then
    if (select count(*) from turnopro.turnos_fijos_turnopro where negocio_id = y.negocio_id and activo) >= 3000 then raise exception 'DEMASIADOS'; end if;
    insert into turnopro.turnos_fijos_turnopro (negocio_id, comunidad_id, franja, dias, trabajador_id, desde, hasta)
    values (y.negocio_id, v_com, v_franja, v_dias, v_tra, v_desde, v_hasta) returning id into v_id;
  else
    update turnopro.turnos_fijos_turnopro
       set comunidad_id = v_com, franja = v_franja, dias = v_dias, trabajador_id = v_tra, desde = v_desde, hasta = v_hasta,
           activo = coalesce((p->>'activo')::boolean, activo), updated_at = now()
     where id = v_id and negocio_id = y.negocio_id;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.quitar_turno_fijo_turnopro(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['editar_cuadrante']);
begin
  update turnopro.turnos_fijos_turnopro set activo = false, updated_at = now() where id = p_id and negocio_id = y.negocio_id;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object('id', p_id);
end $$;

create or replace function public.guardar_cambio_turnopro(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['editar_cuadrante']);
        v_tipo text := p->>'tipo';
        v_tra bigint := nullif(p->>'trabajador_id', '')::bigint;
        v_com bigint := nullif(p->>'comunidad_id', '')::bigint;
        v_franja text := nullif(p->>'franja', '');
        v_motivo text := nullif(p->>'motivo', '');
        v_desde date := nullif(p->>'desde', '')::date;
        v_hasta date := coalesce(nullif(p->>'hasta', '')::date, nullif(p->>'desde', '')::date);
        v_id bigint;
begin
  if v_tipo not in ('ausencia', 'cubre', 'extra', 'sin_turno') or v_desde is null or v_hasta < v_desde or v_hasta - v_desde > 366
     or (v_franja is not null and v_franja not in ('manana', 'tarde', 'noche')) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_tipo = 'ausencia' then
    v_com := null; v_franja := null;
    v_motivo := case when v_motivo in ('vacaciones', 'permiso') then v_motivo else 'ausencia' end;
    if v_tra is null then raise exception 'FALTAN_DATOS'; end if;
  else
    v_motivo := null;
    if v_com is null then raise exception 'FALTAN_DATOS'; end if;
    if v_tipo = 'sin_turno' then v_tra := null;
    elsif v_tra is null or v_franja is null then raise exception 'FALTAN_DATOS'; end if;
  end if;
  if v_com is not null and not exists (select 1 from turnopro.comunidades_turnopro where id = v_com and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS';
  end if;
  if v_tra is not null and not exists (select 1 from turnopro.trabajadores_turnopro where id = v_tra and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS';
  end if;
  if (select count(*) from turnopro.cambios_turnopro where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 300 then
    raise exception 'DEMASIADOS_INTENTOS';
  end if;
  insert into turnopro.cambios_turnopro (negocio_id, tipo, trabajador_id, comunidad_id, franja, motivo, desde, hasta, creado_por)
  values (y.negocio_id, v_tipo, v_tra, v_com, v_franja, v_motivo, v_desde, v_hasta, y.usuario_id) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.anular_cambio_turnopro(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['editar_cuadrante']);
begin
  update turnopro.cambios_turnopro set anulado = true, anulado_por = y.usuario_id, anulado_at = now()
   where id = p_id and negocio_id = y.negocio_id and not anulado;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object('id', p_id);
end $$;

-- Rellena la empresa con el cuadrante de ejemplo (solo el dueño y solo si aún no tiene comunidades).
create or replace function public.cargar_ejemplo_turnopro() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.yo_turnopro();
begin
  if not y.es_dueno then raise exception 'SIN_PERMISO'; end if;
  if exists (select 1 from turnopro.comunidades_turnopro where negocio_id = y.negocio_id) then raise exception 'YA_HAY_DATOS'; end if;
  perform privado.cargar_ejemplo_turnopro(y.negocio_id, y.usuario_id);
  return jsonb_build_object('ok', true);
end $$;

-- El dueño cambia el aspecto de la app de su empresa: nombre, color y logo (dirección https de una imagen).
create or replace function public.guardar_marca_turnopro(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.yo_turnopro();
        v_nombre text := privado.texto_turnopro(p->>'nombre', 40);
        v_color  text := lower(btrim(coalesce(p->>'color', '')));
        v_logo   text := nullif(btrim(coalesce(p->>'logo', '')), '');
begin
  if not y.es_dueno then raise exception 'SIN_PERMISO'; end if;
  if v_color !~ '^#[0-9a-f]{6}$' then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_logo is not null and (v_logo !~ '^https://[^[:space:]"<>]+$' or length(v_logo) > 500) then raise exception 'LOGO_NO_VALIDO'; end if;
  insert into turnopro.ajustes_turnopro (negocio_id) values (y.negocio_id) on conflict (negocio_id) do nothing;
  update turnopro.ajustes_turnopro
     set marca = jsonb_strip_nulls(jsonb_build_object('nombre', v_nombre, 'color', v_color, 'logo', v_logo)), updated_at = now()
   where negocio_id = y.negocio_id;
  return privado.marca_turnopro(y.negocio_id);
end $$;

-- ---------------------------------------------------------------- equipo y roles
create or replace function public.equipo_turnopro() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['gestionar_equipo']);
begin
  return jsonb_build_object(
    'permisos', to_jsonb(privado.permisos_turnopro()),
    'roles', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre, 'permisos', r.permisos, 'activo', r.activo)
                                         order by r.id), '[]')
                from turnopro.roles_turnopro r where r.negocio_id = y.negocio_id),
    'miembros', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nombre', u.name, 'email', u.email, 'rol_id', m.rol_id,
                                            'es_dueno', m.es_dueno, 'activo', (m.activo and u.active), 'yo', u.id = y.usuario_id)
                                            order by m.es_dueno desc, lower(u.name)), '[]')
                   from turnopro.miembros_turnopro m join comun.usuarios u on u.id = m.usuario_id
                  where m.negocio_id = y.negocio_id));
end $$;

create or replace function public.guardar_rol_turnopro(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['gestionar_equipo']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_nombre text := privado.texto_turnopro(p->>'nombre', 40); v_perm jsonb;
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  select coalesce(jsonb_agg(distinct x), '[]') into v_perm
    from jsonb_array_elements_text(case when jsonb_typeof(p->'permisos') = 'array' then p->'permisos' else '[]' end) x
   where x = any (privado.permisos_turnopro());
  if exists (select 1 from turnopro.roles_turnopro where negocio_id = y.negocio_id and lower(nombre) = lower(v_nombre)
              and id is distinct from v_id) then raise exception 'NOMBRE_EN_USO'; end if;
  if v_id is null then
    if (select count(*) from turnopro.roles_turnopro where negocio_id = y.negocio_id) >= 30 then raise exception 'DEMASIADOS'; end if;
    insert into turnopro.roles_turnopro (negocio_id, nombre, permisos) values (y.negocio_id, v_nombre, v_perm) returning id into v_id;
  else
    update turnopro.roles_turnopro set nombre = v_nombre, permisos = v_perm, activo = coalesce((p->>'activo')::boolean, activo)
     where id = v_id and negocio_id = y.negocio_id;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- Da de alta a una persona del equipo con la contraseña que le pone el dueño (se la dice él).
create or replace function public.alta_miembro_turnopro(p_email text, p_nombre text, p_password text, p_rol bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['gestionar_equipo']);
        v_email text := privado.limpiar_correo(p_email); v_nombre text := privado.texto_turnopro(p_nombre, 60); v_id integer;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 254 then raise exception 'EMAIL_NO_VALIDO'; end if;
  if length(coalesce(p_password, '')) < 8 or length(p_password) > 72 then raise exception 'PASSWORD_CORTA'; end if;
  if v_nombre is null then v_nombre := split_part(v_email, '@', 1); end if;
  if not exists (select 1 from turnopro.roles_turnopro where id = p_rol and negocio_id = y.negocio_id) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if (select count(*) from turnopro.miembros_turnopro where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'DEMASIADOS_INTENTOS';
  end if;
  if exists (select 1 from comun.usuarios where lower(email) = v_email) then raise exception 'EMAIL_EN_USO'; end if;
  begin
    insert into comun.usuarios (negocio_id, email, name, password_hash, must_change_password)
    values (y.negocio_id, v_email, v_nombre, privado.crypt(p_password, privado.gen_salt('bf', 10)), false)
    returning id into v_id;
  exception when raise_exception then
    if sqlerrm = 'CORREO_EN_USO' then raise exception 'EMAIL_EN_USO'; end if;
    raise;
  end;
  insert into turnopro.miembros_turnopro (usuario_id, negocio_id, rol_id) values (v_id, y.negocio_id, p_rol);
  return jsonb_build_object('id', v_id, 'email', v_email);
end $$;

-- Cambia el rol o desactiva / reactiva a alguien (nunca al dueño ni a uno mismo).
create or replace function public.cambiar_miembro_turnopro(p_usuario integer, p_rol bigint, p_activo boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnopro.yo_turnopro := privado.exigir_turnopro(array['gestionar_equipo']);
begin
  if p_usuario = y.usuario_id then raise exception 'SIN_PERMISO'; end if;
  if p_rol is not null and not exists (select 1 from turnopro.roles_turnopro where id = p_rol and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS';
  end if;
  update turnopro.miembros_turnopro set rol_id = coalesce(p_rol, rol_id), activo = coalesce(p_activo, activo)
   where usuario_id = p_usuario and negocio_id = y.negocio_id and not es_dueno;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object('id', p_usuario);
end $$;

-- ---------------------------------------------------------------- plataforma y web común
create or replace function public.plataforma_alta_empresa_turnopro(p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id integer;
begin
  if not privado.es_plataforma() then raise exception 'SIN_PERMISO'; end if;
  v_id := privado.alta_empresa_turnopro(p_datos->>'nombre', p_datos->>'slug', p_datos->>'email', p_datos->>'dueno');
  return jsonb_build_object('id', v_id);
end $$;

-- La base común pregunta si una cuenta es dueña de su empresa (entra en autonomialab.es).
create or replace function public.es_dueno_turnopro(p_usuario integer) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from turnopro.miembros_turnopro m where m.usuario_id = p_usuario and m.es_dueno and m.activo) $$;

-- ---------------------------------------------------------------- permisos de ejecución
do $$
declare f text;
begin
  foreach f in array array[
    'privado.permisos_turnopro()', 'privado.yo_turnopro()', 'privado.exigir_turnopro(text[])', 'privado.texto_turnopro(text, integer)',
    'privado.alias_turnopro(jsonb)', 'privado.roles_por_defecto_turnopro(integer)', 'privado.alta_empresa_turnopro(text, text, text, text)',
    'privado.cargar_ejemplo_turnopro(integer, integer)', 'privado.marca_turnopro(integer)', 'public.es_dueno_turnopro(integer)',
    'public.guardar_marca_turnopro(jsonb)',
    'public.yo_turnopro()', 'public.datos_turnopro(date, date)', 'public.guardar_comunidad_turnopro(jsonb)',
    'public.guardar_trabajador_turnopro(jsonb)', 'public.guardar_turno_fijo_turnopro(jsonb)', 'public.quitar_turno_fijo_turnopro(bigint)',
    'public.guardar_cambio_turnopro(jsonb)', 'public.anular_cambio_turnopro(bigint)', 'public.cargar_ejemplo_turnopro()',
    'public.equipo_turnopro()', 'public.guardar_rol_turnopro(jsonb)', 'public.alta_miembro_turnopro(text, text, text, bigint)',
    'public.cambiar_miembro_turnopro(integer, bigint, boolean)', 'public.plataforma_alta_empresa_turnopro(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.yo_turnopro()', 'public.datos_turnopro(date, date)', 'public.guardar_comunidad_turnopro(jsonb)',
    'public.guardar_trabajador_turnopro(jsonb)', 'public.guardar_turno_fijo_turnopro(jsonb)', 'public.quitar_turno_fijo_turnopro(bigint)',
    'public.guardar_cambio_turnopro(jsonb)', 'public.anular_cambio_turnopro(bigint)', 'public.cargar_ejemplo_turnopro()',
    'public.equipo_turnopro()', 'public.guardar_rol_turnopro(jsonb)', 'public.alta_miembro_turnopro(text, text, text, bigint)',
    'public.cambiar_miembro_turnopro(integer, bigint, boolean)', 'public.plataforma_alta_empresa_turnopro(jsonb)',
    'public.guardar_marca_turnopro(jsonb)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'grant execute on function public.es_dueno_turnopro(integer) to service_role';
end $$;

commit;

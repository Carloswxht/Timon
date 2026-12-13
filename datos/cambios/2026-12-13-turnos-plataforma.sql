-- Turnos · panel de plataforma (alta de empresas) y correos con la imagen de cada empresa.
-- Va después de 2026-12-12-turnos-base.sql. Se puede aplicar varias veces. Sin DELETE ni DROP.
--  · Cuenta de plataforma de Carlos (privado.es_plataforma): ver, dar de alta, cambiar y dar de baja empresas de Turnos.
--  · public.marca_correo_turnos: la base común (public.marca_correo) la usa para los correos del login.
--  · Cliente de muestra: la empresa de prueba pasa a llamarse «Timón», con su color y su logo.
begin;

-- ---------------------------------------------------------------- ayudas
create or replace function privado.exigir_plataforma_turnos() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.es_plataforma() then raise exception 'SIN_PERMISO'; end if;
end $$;

-- El color si se lee bien con texto blanco encima (contraste >= 4,5); si no, el azul de Turnos.
create or replace function privado.color_legible_turnos(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare v double precision[] := '{}'; c double precision; i integer; l double precision;
begin
  if p is null or p !~ '^#[0-9A-Fa-f]{6}$' then return '#1F4E99'; end if;
  for i in 0..2 loop
    c := (('x' || substr(p, 2 + i * 2, 2))::bit(8)::integer) / 255.0;
    v := v || case when c <= 0.03928 then c / 12.92 else power((c + 0.055) / 1.055, 2.4) end;
  end loop;
  l := 0.2126 * v[1] + 0.7152 * v[2] + 0.0722 * v[3];
  return case when 1.05 / (l + 0.05) >= 4.5 then lower(p) else '#1F4E99' end;
end $$;

-- Pone el aspecto de una empresa (nombre de la app, color y logo). La usan el dueño y la plataforma.
create or replace function privado.poner_marca_turnos(p_negocio integer, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_nombre text := privado.texto_turnos(p->>'nombre', 40);
        v_color  text := lower(btrim(coalesce(p->>'color', '')));
        v_logo   text := nullif(btrim(coalesce(p->>'logo', '')), '');
begin
  if v_color !~ '^#[0-9a-f]{6}$' then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_logo is not null and (v_logo !~ '^https://[^[:space:]"<>]+$' or length(v_logo) > 500) then raise exception 'LOGO_NO_VALIDO'; end if;
  insert into turnos.ajustes_turnos (negocio_id) values (p_negocio) on conflict (negocio_id) do nothing;
  update turnos.ajustes_turnos
     set marca = jsonb_strip_nulls(jsonb_build_object('nombre', v_nombre, 'color', v_color, 'logo', v_logo)), updated_at = now()
   where negocio_id = p_negocio;
  return privado.marca_turnos(p_negocio);
end $$;

-- Ficha de una empresa para el panel de plataforma.
create or replace function privado.ficha_empresa_turnos(p_id integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', n.id, 'nombre', n.nombre, 'slug', n.slug, 'activo', n.activo, 'alta', n.created_at, 'correo', n.correo_legal,
    'marca', privado.marca_turnos(n.id),
    'dueno', (select jsonb_build_object('nombre', u.name, 'email', u.email, 'activo', (u.active and m.activo))
                from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id
               where m.negocio_id = n.id and m.es_dueno order by m.usuario_id limit 1),
    'cuentas', (select count(*) from turnos.miembros_turnos m where m.negocio_id = n.id),
    'comunidades', (select count(*) from turnos.comunidades_turnos c where c.negocio_id = n.id and c.activo),
    'personas', (select count(*) from turnos.trabajadores_turnos t where t.negocio_id = n.id and t.activo))
  from comun.negocios n where n.id = p_id and n.tipo = 'turnos'
$$;

-- ---------------------------------------------------------------- funciones del panel de plataforma
create or replace function public.plataforma_yo_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_plataforma_turnos();
  return (select jsonb_build_object('nombre', u.name, 'email', u.email) from comun.usuarios u where u.auth_id = auth.uid() limit 1);
end $$;

create or replace function public.plataforma_empresas_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_plataforma_turnos();
  return coalesce((select jsonb_agg(privado.ficha_empresa_turnos(n.id) order by n.activo desc, lower(n.nombre))
                     from comun.negocios n where n.tipo = 'turnos'), '[]'::jsonb);
end $$;

-- Alta: nombre, slug, correo y nombre del dueño; opcional, su aspecto (marca: nombre, color, logo).
-- El dueño pone su contraseña con «He olvidado mi contraseña» (el panel le manda ese correo).
create or replace function public.plataforma_alta_empresa_turnos(p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id integer;
begin
  perform privado.exigir_plataforma_turnos();
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'FALTAN_DATOS'; end if;
  v_id := privado.alta_empresa_turnos(p_datos->>'nombre', p_datos->>'slug', p_datos->>'email', p_datos->>'dueno');
  if jsonb_typeof(p_datos->'marca') = 'object' then perform privado.poner_marca_turnos(v_id, p_datos->'marca'); end if;
  return privado.ficha_empresa_turnos(v_id);
end $$;

-- Cambia la ficha (nombre, correo para respuestas) y el aspecto (marca) de una empresa.
create or replace function public.plataforma_guardar_empresa_turnos(p_id integer, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  perform privado.exigir_plataforma_turnos();
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'FALTAN_DATOS'; end if;
  if not exists (select 1 from comun.negocios where id = p_id and tipo = 'turnos') then raise exception 'NO_EXISTE'; end if;
  if p ? 'nombre' then
    v := privado.texto_turnos(p->>'nombre', 60);
    if v is null then raise exception 'FALTAN_DATOS'; end if;
    update comun.negocios set nombre = v where id = p_id;
  end if;
  if p ? 'correo' then
    v := privado.limpiar_correo(p->>'correo');
    if v <> '' and (v !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v) > 254) then raise exception 'EMAIL_NO_VALIDO'; end if;
    update comun.negocios set correo_legal = nullif(v, '') where id = p_id;
  end if;
  if jsonb_typeof(p->'marca') = 'object' then perform privado.poner_marca_turnos(p_id, p->'marca'); end if;
  return privado.ficha_empresa_turnos(p_id);
end $$;

-- Baja y vuelta de una empresa: de baja, nadie de ella entra (yo_turnos exige la empresa activa). No se borra nada.
create or replace function public.plataforma_estado_empresa_turnos(p_id integer, p_activo boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_plataforma_turnos();
  if p_activo is null then raise exception 'FALTAN_DATOS'; end if;
  if not exists (select 1 from comun.negocios where id = p_id and tipo = 'turnos') then raise exception 'NO_EXISTE'; end if;
  update comun.negocios set activo = p_activo, baja_at = case when p_activo then null else now() end where id = p_id;
  update comun.productos_contratados set activo = p_activo where negocio_id = p_id and producto = 'turnos';
  return privado.ficha_empresa_turnos(p_id);
end $$;

-- ---------------------------------------------------------------- correos con la imagen de cada empresa
-- La llama public.marca_correo (de AutonomIA-Lab) para los correos del login: nombre, logo y colores de la empresa.
create or replace function public.marca_correo_turnos(p_negocio integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'nombre', m->>'nombre',
    'logo', case when m->>'logo' ~ '^https://' then m->>'logo' end,
    'fondo', privado.color_legible_turnos(m->>'color'), 'tarjeta', '#FFFFFF', 'texto', '#15171A',
    'acento', privado.color_legible_turnos(m->>'color'),
    'responder_a', nullif(btrim(n.correo_legal), '')))
  from comun.negocios n cross join lateral (select privado.marca_turnos(n.id) as m) x
  where n.id = p_negocio and n.tipo = 'turnos'
$$;

-- ---------------------------------------------------------------- permisos de ejecución
do $$
declare f text;
begin
  foreach f in array array[
    'privado.exigir_plataforma_turnos()', 'privado.color_legible_turnos(text)', 'privado.poner_marca_turnos(integer, jsonb)',
    'privado.ficha_empresa_turnos(integer)', 'public.marca_correo_turnos(integer)',
    'public.plataforma_yo_turnos()', 'public.plataforma_empresas_turnos()', 'public.plataforma_alta_empresa_turnos(jsonb)',
    'public.plataforma_guardar_empresa_turnos(integer, jsonb)', 'public.plataforma_estado_empresa_turnos(integer, boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.plataforma_yo_turnos()', 'public.plataforma_empresas_turnos()', 'public.plataforma_alta_empresa_turnos(jsonb)',
    'public.plataforma_guardar_empresa_turnos(integer, jsonb)', 'public.plataforma_estado_empresa_turnos(integer, boolean)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'grant execute on function public.marca_correo_turnos(integer) to service_role';
end $$;

-- ---------------------------------------------------------------- cliente de muestra: Timón
-- La empresa de prueba («Conserjería de prueba») pasa a ser «Timón», azul marino y su timón dorado de logo.
-- Las respuestas a los correos van al correo de su dueño.
update comun.negocios n
   set nombre = 'Timón', slug = 'timon',
       correo_legal = coalesce((select u.email from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id
                                 where m.negocio_id = n.id and m.es_dueno order by m.usuario_id limit 1), n.correo_legal)
 where n.slug = 'conserjeria-prueba' and n.tipo = 'turnos'
   and not exists (select 1 from comun.negocios o where o.slug = 'timon');
update turnos.ajustes_turnos a
   set marca = '{"color":"#0e3a5f","logo":"https://turnos.autonomialab.es/datos/clientes/timon/logo.png"}'::jsonb, updated_at = now()
  from comun.negocios n
 where n.id = a.negocio_id and n.slug = 'timon' and n.tipo = 'turnos' and coalesce(a.marca, '{}'::jsonb) = '{}'::jsonb;

commit;

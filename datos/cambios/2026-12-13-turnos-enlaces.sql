-- Turnos · enlace de cada empresa (v0.8, 13 dic 2026).
-- Como en Gymbro (negocio_gymbro, logo_gymbro) y SueloPro (empresa_publica_suelos): cada empresa tiene su enlace
-- (https://turnos.autonomialab.es/?e=SLUG y /panel/?e=SLUG) y la app abre ya con su nombre, color y logo, antes de entrar.
-- Esta función se puede llamar sin cuenta (anon) y devuelve SOLO esa imagen: nada de personas, correos ni turnos.
-- Si la dirección no existe, no es de Turnos o la empresa está de baja: null (siempre igual).
-- Entrar no depende del enlace: la base solo deja a cada cuenta entrar en su empresa.
-- Se puede aplicar varias veces. Sin DELETE ni DROP.

create or replace function public.marca_publica_turnos(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
           'nombre', m->>'nombre',
           'color',  m->>'color',
           'logo',   case when m->>'logo' ~ '^https://' then m->>'logo' end))
    from comun.negocios n
    join comun.productos_contratados p on p.negocio_id = n.id and p.producto = 'turnos' and p.activo
    cross join lateral (select privado.marca_turnos(n.id) as m) x
   where n.slug = lower(btrim(p_slug)) and n.tipo = 'turnos' and n.activo
   limit 1
$$;

revoke all on function public.marca_publica_turnos(text) from public, anon, authenticated;
grant execute on function public.marca_publica_turnos(text) to anon, authenticated;

-- Correos: además de la imagen, la página donde entran sus cuentas (clave «entrar» de public.marca_correo).
-- Si alguien de una empresa pide el correo de contraseña desde autonomialab.es, el botón le lleva al panel de su empresa.
create or replace function public.marca_correo_turnos(p_negocio integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'nombre', m->>'nombre',
    'logo', case when m->>'logo' ~ '^https://' then m->>'logo' end,
    'fondo', privado.color_legible_turnos(m->>'color'), 'tarjeta', '#FFFFFF', 'texto', '#15171A',
    'acento', privado.color_legible_turnos(m->>'color'),
    'responder_a', nullif(btrim(n.correo_legal), ''),
    'entrar', case when n.slug ~ '^[a-z0-9][a-z0-9-]{1,39}$' then 'https://turnos.autonomialab.es/panel/?e=' || n.slug end))
  from comun.negocios n cross join lateral (select privado.marca_turnos(n.id) as m) x
  where n.id = p_negocio and n.tipo = 'turnos'
$$;
revoke all on function public.marca_correo_turnos(integer) from public, anon, authenticated;
grant execute on function public.marca_correo_turnos(integer) to service_role;

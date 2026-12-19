-- Turnos v0.17 · El archivo de app (manifiesto) de cada empresa, servido de verdad por la base.
-- Carlos, 19 dic 2026: en la vista de ventanas de Android, La Giralda enseña su contenido y Turnos no;
-- «prepáralo así y pruébalo con Timón».
-- Antes (v0.9.1) la web hacía el manifiesto al momento como dirección «data:» y Chrome no puede instalar eso
-- como app de verdad (WebAPK). Ahora la web apunta a esta función, que cualquiera puede leer con la clave pública:
--   https://dorunbacwnkwdatfscri.supabase.co/rest/v1/rpc/manifiesto_turnos?p_slug=SLUG&apikey=<clave publicable>
-- Solo da lo que ya es público (lo mismo que marca_publica_turnos): nombre, color e icono de la empresa.
-- Si el enlace no existe, la empresa está de baja o no tiene Turnos, da el manifiesto de Turnos (misma forma, sin datos).
-- El icono: el de la empresa si tiene uno puesto (`ajustes_turnos.icono`: PNG cuadrado de 512 px, solo https);
-- si no, la «T» de Turnos. Una empresa nueva no necesita nada más: su manifiesto sale solo con su nombre y su color.
-- No cambia ninguna función de antes; la web de antes sigue funcionando.

alter table turnos.ajustes_turnos add column if not exists icono text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ajustes_turnos_icono_https') then
    alter table turnos.ajustes_turnos add constraint ajustes_turnos_icono_https
      check (icono is null or (icono ~ '^https://[^[:space:]"<>]+$' and length(icono) <= 500));
  end if;
end $$;

create or replace function public.manifiesto_turnos(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with base as (select 'https://turnos.autonomialab.es/'::text as b),
  emp as (
    select n.slug, privado.marca_turnos(n.id) as m, a.icono
      from comun.negocios n
      join comun.productos_contratados p on p.negocio_id = n.id and p.producto = 'turnos' and p.activo
      left join turnos.ajustes_turnos a on a.negocio_id = n.id
     where n.slug = lower(btrim(coalesce(p_slug, ''))) and n.tipo = 'turnos' and n.activo
     limit 1),
  datos as (
    select coalesce(e.m->>'nombre', 'Turnos') as nombre,
           case when e.m->>'color' ~ '^#[0-9a-fA-F]{6}$' then e.m->>'color' else '#1F4E99' end as color,
           case when e.slug is not null then base.b || '?e=' || e.slug else base.b end as inicio,
           e.icono, base.b
      from base left join emp e on true)
  select jsonb_build_object(
    'id', d.inicio,
    'name', d.nombre,
    'short_name', case when length(d.nombre) > 12 then left(coalesce(nullif(split_part(d.nombre, ' ', 1), ''), d.nombre), 12) else d.nombre end,
    'description', 'Los turnos de ' || d.nombre || ', en el móvil.',
    'lang', 'es',
    'start_url', d.inicio,
    'scope', d.b,
    'display', 'standalone',
    'orientation', 'portrait',
    'background_color', '#F3F4F6',
    'theme_color', d.color,
    'icons', case when d.icono is not null
      then jsonb_build_array(jsonb_build_object('src', d.icono, 'sizes', '512x512', 'type', 'image/png', 'purpose', 'any'))
      else jsonb_build_array(
        jsonb_build_object('src', d.b || 'icons/icono-192.png', 'sizes', '192x192', 'type', 'image/png', 'purpose', 'any'),
        jsonb_build_object('src', d.b || 'icons/icono-512.png', 'sizes', '512x512', 'type', 'image/png', 'purpose', 'any'),
        jsonb_build_object('src', d.b || 'icons/icono-maskable-512.png', 'sizes', '512x512', 'type', 'image/png', 'purpose', 'maskable'))
      end)
  from datos d
$$;

revoke all on function public.manifiesto_turnos(text) from public, anon, authenticated;
grant execute on function public.manifiesto_turnos(text) to anon, authenticated;

-- Timón (la empresa de muestra) estrena el icono con su logo, que ya es cuadrado y de 512 px.
update turnos.ajustes_turnos a set icono = 'https://turnos.autonomialab.es/datos/clientes/timon/logo.png'
  from comun.negocios n where n.id = a.negocio_id and n.slug = 'timon' and a.icono is null;

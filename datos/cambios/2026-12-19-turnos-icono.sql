-- Turnos v0.18 · El dueño sube el icono de la app desde Ajustes.
-- Carlos, 19 dic 2026: «haz en ajuste la opción de subir el ícono».
-- Igual que SueloPro (Regla 2 de las bases): la web nunca sube directamente al almacén. Manda la imagen a la
-- Edge Function «archivos-turnos» (supabase/functions/archivos-turnos), que comprueba la sesión, pregunta aquí si
-- puede (public.archivo_permiso_turnos, solo service_role), comprueba que es un PNG de verdad y lo guarda con un
-- nombre al azar en el almacén «turnos» (público, solo PNG, como mucho 1 MB). Después la web guarda la dirección
-- con public.guardar_icono_turnos (solo el dueño). «Quitar» deja el icono vacío: vuelve el icono de Turnos
-- (no se borra ningún archivo). El manifiesto de la v0.17 (manifiesto_turnos) ya usa ajustes_turnos.icono.
-- No cambia ninguna función de antes; la web de antes sigue funcionando.

-- Almacén «turnos» (solo si existe el almacén de Supabase; en la base de pruebas no está).
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('turnos', 'turnos', true, 1048576, array['image/png'])
    on conflict (id) do nothing;
  end if;
end $$;

-- ¿Puede esta cuenta subir este tipo de archivo? Devuelve su empresa. Solo la llama la Edge Function (service_role).
create or replace function public.archivo_permiso_turnos(p_auth uuid, p_tipo text) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare v_neg integer; v_dueno boolean; v_activo boolean;
begin
  if p_tipo is distinct from 'icono' then raise exception 'DATOS_NO_VALIDOS'; end if;
  select m.negocio_id, m.es_dueno, (m.activo and u.active)
    into v_neg, v_dueno, v_activo
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
   where p_auth is not null and u.auth_id = p_auth and n.activo and n.tipo = 'turnos';
  if not found then raise exception 'SESION_CADUCADA'; end if;
  if not v_activo then raise exception 'CUENTA_DESACTIVADA'; end if;
  if not v_dueno then raise exception 'SIN_PERMISO'; end if;
  return v_neg;
end $$;

-- El icono que tiene puesto la empresa (o null). Solo el dueño.
create or replace function public.icono_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.yo_turnos();
begin
  if not y.es_dueno then raise exception 'SIN_PERMISO'; end if;
  return jsonb_build_object('icono', (select a.icono from turnos.ajustes_turnos a where a.negocio_id = y.negocio_id));
end $$;

-- El dueño pone (dirección https de un PNG cuadrado) o quita (vacío, vuelve el de Turnos) el icono de la app de su empresa.
create or replace function public.guardar_icono_turnos(p_icono text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.yo_turnos();
        v text := nullif(btrim(coalesce(p_icono, '')), '');
begin
  if not y.es_dueno then raise exception 'SIN_PERMISO'; end if;
  if v is not null and (v !~ '^https://[^[:space:]"<>]+$' or length(v) > 500) then raise exception 'ICONO_NO_VALIDO'; end if;
  insert into turnos.ajustes_turnos (negocio_id) values (y.negocio_id) on conflict (negocio_id) do nothing;
  update turnos.ajustes_turnos set icono = v, updated_at = now() where negocio_id = y.negocio_id;
  return jsonb_build_object('icono', v);
end $$;

revoke all on function public.archivo_permiso_turnos(uuid, text) from public, anon, authenticated;
revoke all on function public.icono_turnos() from public, anon, authenticated;
revoke all on function public.guardar_icono_turnos(text) from public, anon, authenticated;
grant execute on function public.archivo_permiso_turnos(uuid, text) to service_role;
grant execute on function public.icono_turnos() to authenticated;
grant execute on function public.guardar_icono_turnos(text) to authenticated;

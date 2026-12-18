-- Turnos · Novedades del personal (18 dic 2026, v0.12).
-- Carlos: «un apartado de novedades… enfermedad, baja por enfermedad, vacaciones, permiso… de tal fecha a tal
-- fecha. Ahí Administración puede ver con quién cuenta y con quién no. Cuando se vaya a hacer un horario de forma
-- habitual, tiene que revisar primero las novedades, y el que no pueda, quitarlo y dejarlo sin cubrir, y avisar».
--   · Una novedad es una ausencia de cambios_turnos (tipo 'ausencia') con su clase en la columna nueva «novedad»:
--     vacaciones, baja (enfermedad o accidente, NUNCA el diagnóstico), permiso, asuntos propios, formación u otra.
--     «motivo» sigue como antes (vacaciones / permiso / ausencia), así lo de antes no cambia.
--   · «sin_fin»: una baja que aún no tiene fecha de vuelta (se guarda hasta un año; se cambia cuando vuelva).
--   · La clase de la novedad solo la ven el dueño y quien cambia el cuadrante; el encargado ve «ausencia» como antes.
--   · Quien tiene una novedad deja sus turnos sin cubrir (como ya hacían las vacaciones) y vuelven solos si la
--     novedad se anula o se acorta. guardar_novedad_turnos dice cuántos turnos del cuadrante deja sin cubrir.
-- Las funciones de antes siguen funcionando: mismas firmas; datos_turnos solo añade 'novedad' y 'sin_fin'.
-- Se puede pegar entero en Supabase → SQL Editor → Run. Si se pega dos veces, no rompe nada.
-- Sin DELETE ni DROP.

begin;

alter table turnos.cambios_turnos add column if not exists novedad text
  check (novedad in ('vacaciones', 'baja', 'permiso', 'asuntos_propios', 'formacion', 'otra'));
alter table turnos.cambios_turnos add column if not exists sin_fin boolean not null default false;

-- Apuntar o cambiar una novedad. Devuelve cuántos turnos del cuadrante del mes deja sin cubrir.
create or replace function public.guardar_novedad_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint;
        v_tra bigint := nullif(p->>'trabajador_id', '')::bigint;
        v_nov text := nullif(p->>'novedad', '');
        v_sin boolean := coalesce((p->>'sin_fin')::boolean, false);
        v_desde date; v_hasta date; v_mot text; v_n integer;
begin
  begin
    v_desde := nullif(p->>'desde', '')::date;
    v_hasta := coalesce(nullif(p->>'hasta', '')::date, v_desde);
  exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if v_tra is null or v_desde is null then raise exception 'FALTAN_DATOS'; end if;
  if v_sin then v_hasta := v_desde + 365; end if;
  if v_nov is null or v_nov not in ('vacaciones', 'baja', 'permiso', 'asuntos_propios', 'formacion', 'otra')
     or v_hasta < v_desde or v_hasta - v_desde > 366 then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not exists (select 1 from turnos.trabajadores_turnos where id = v_tra and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_id is not null and not exists (select 1 from turnos.cambios_turnos where id = v_id and negocio_id = y.negocio_id
                                          and tipo = 'ausencia' and not anulado) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if exists (select 1 from turnos.cambios_turnos a where a.negocio_id = y.negocio_id and not a.anulado and a.tipo = 'ausencia'
               and a.trabajador_id = v_tra and a.desde <= v_hasta and a.hasta >= v_desde and a.id is distinct from v_id) then
    raise exception 'NOVEDAD_SOLAPADA'; end if;
  v_mot := case v_nov when 'vacaciones' then 'vacaciones' when 'permiso' then 'permiso' when 'asuntos_propios' then 'permiso' else 'ausencia' end;
  if v_id is null then
    if (select count(*) from turnos.cambios_turnos where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 300 then
      raise exception 'DEMASIADOS_INTENTOS'; end if;
    insert into turnos.cambios_turnos (negocio_id, tipo, trabajador_id, motivo, novedad, sin_fin, desde, hasta, creado_por)
    values (y.negocio_id, 'ausencia', v_tra, v_mot, v_nov, v_sin, v_desde, v_hasta, y.usuario_id) returning id into v_id;
  else
    update turnos.cambios_turnos set trabajador_id = v_tra, motivo = v_mot, novedad = v_nov, sin_fin = v_sin, desde = v_desde, hasta = v_hasta
     where id = v_id and negocio_id = y.negocio_id;
  end if;
  select count(*) into v_n from turnos.turnos_dia_turnos t join turnos.comunidades_turnos c on c.id = t.comunidad_id and c.activo
   where t.negocio_id = y.negocio_id and not t.anulado and t.trabajador_id = v_tra and t.fecha between v_desde and v_hasta;
  return jsonb_build_object('id', v_id, 'sin_cubrir', v_n, 'desde', v_desde, 'hasta', v_hasta);
end $$;

-- Igual que antes; además, en cada cambio, la clase de la novedad y si no tiene fecha de vuelta
-- (solo para el dueño y quien cambia el cuadrante).
create or replace function public.datos_turnos(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['preguntar', 'ver_cuadrante', 'editar_cuadrante']);
        v_borr boolean;
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 93 then raise exception 'DATOS_NO_VALIDOS'; end if;
  v_borr := y.es_dueno or y.permisos ? 'editar_cuadrante';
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
                                'novedad', case when v_borr then coalesce(x.novedad, x.motivo) end,
                                'sin_fin', case when v_borr then x.sin_fin end,
                                'desde', x.desde, 'hasta', x.hasta) order by x.created_at, x.id), '[]')
                  from turnos.cambios_turnos x
                 where x.negocio_id = y.negocio_id and not x.anulado and x.desde <= p_hasta and x.hasta >= p_desde),
    'puestos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'comunidad_id', p.comunidad_id, 'nombre', p.nombre,
                                'desde', to_char(p.desde, 'FMHH24:MI'), 'hasta', to_char(p.hasta, 'FMHH24:MI'),
                                'dias', p.dias, 'personas', p.personas, 'orden', p.orden) order by p.comunidad_id, p.orden, p.desde, p.id), '[]')
                  from turnos.puestos_turnos p where p.negocio_id = y.negocio_id and p.activo),
    'dia', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'comunidad_id', t.comunidad_id, 'puesto_id', t.puesto_id,
                            'fecha', t.fecha, 'desde', to_char(t.desde, 'FMHH24:MI'), 'hasta', to_char(t.hasta, 'FMHH24:MI'),
                            'trabajador_id', t.trabajador_id, 'borrador', not t.env) order by t.fecha, t.desde, t.id), '[]')
              from (select x.*, privado.mes_enviado_turnos(x.negocio_id, x.fecha) env from turnos.turnos_dia_turnos x
                     where x.negocio_id = y.negocio_id and not x.anulado and x.fecha between p_desde and p_hasta) t
             where v_borr or t.env),
    'meses', (select coalesce(jsonb_agg(jsonb_build_object('mes', m.mes, 'enviado_en', m.enviado_en) order by m.mes), '[]')
                from turnos.meses_turnos m
               where m.negocio_id = y.negocio_id and m.enviado and m.mes between date_trunc('month', p_desde)::date - 31 and p_hasta + 62),
    'festivos', (select coalesce(jsonb_agg(jsonb_build_object('fecha', f.fecha, 'nombre', f.nombre) order by f.fecha), '[]')
                   from turnos.festivos_turnos f
                  where f.negocio_id = y.negocio_id and f.activo and f.fecha between p_desde - 31 and p_hasta + 62));
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.guardar_novedad_turnos(jsonb)', 'public.datos_turnos(date, date)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

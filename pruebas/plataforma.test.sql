-- Pruebas del panel de plataforma y de los correos de Turnos (Postgres local: ver pruebas/base.sh).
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
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon;

-- Cuenta de plataforma (como la de Carlos), una empresa de Turnos y un dueño.
insert into comun.negocios (slug, nombre, tipo) values ('autonomialab', 'autonomIA Lab', 'plataforma');
insert into comun.usuarios (negocio_id, email, name, password_hash)
  values ((select id from comun.negocios where slug = 'autonomialab'), 'plataforma@prueba.es', 'Carlos', 'x');
select privado.alta_empresa_turnos('Conserjería de prueba', 'conserjeria-prueba', 'dueno@prueba.es', 'Carlos');

-- Colores: legibles con texto blanco o, si no, el azul de Turnos.
select pg_temp.ok(privado.color_legible_turnos('#0E3A5F') = '#0e3a5f', 'marino legible');
select pg_temp.ok(privado.color_legible_turnos('#F5D547') = '#1F4E99', 'amarillo no: azul');
select pg_temp.ok(privado.color_legible_turnos(null) = '#1F4E99', 'sin color: azul');
select pg_temp.ok(privado.color_legible_turnos('rojo') = '#1F4E99', 'color raro: azul');

-- Correo antes del aspecto: nombre de la ficha, azul y respuestas al correo de la ficha.
select pg_temp.ok(public.marca_correo_turnos((select id from comun.negocios where slug = 'conserjeria-prueba'))
  = '{"nombre":"Conserjería de prueba","fondo":"#1f4e99","tarjeta":"#FFFFFF","texto":"#15171A","acento":"#1f4e99","responder_a":"dueno@prueba.es","entrar":"https://turnos.autonomialab.es/panel/?e=conserjeria-prueba"}'::jsonb,
  'correo por defecto');
select pg_temp.ok(public.marca_correo_turnos((select id from comun.negocios where slug = 'autonomialab')) is null, 'solo empresas de turnos');

set role authenticated;

-- Nadie que no sea la plataforma: ni sin sesión, ni el dueño de una empresa.
select pg_temp.como('nadie');
select pg_temp.falla($$select public.plataforma_empresas_turnos()$$, 'SIN_PERMISO');
select pg_temp.como('dueno@prueba.es');
select pg_temp.falla($$select public.plataforma_yo_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.plataforma_empresas_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.plataforma_alta_empresa_turnos('{"nombre":"X","slug":"xx","email":"x@x.es","dueno":"X"}')$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.plataforma_estado_empresa_turnos(1, false)$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.plataforma_guardar_empresa_turnos(1, '{"nombre":"X"}')$$, 'SIN_PERMISO');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.marca_correo_turnos(integer)', 'execute'), 'correo solo service_role');

-- La plataforma ve, da de alta y cambia.
select pg_temp.como('plataforma@prueba.es');
select pg_temp.ok(public.plataforma_yo_turnos()->>'email' = 'plataforma@prueba.es', 'yo plataforma');
select pg_temp.ok(jsonb_array_length(public.plataforma_empresas_turnos()) = 1, 'una empresa');
select pg_temp.ok(public.plataforma_empresas_turnos()->0->'dueno'->>'email' = 'dueno@prueba.es', 'su dueño');
select pg_temp.ok(public.plataforma_alta_empresa_turnos(
  '{"nombre":"  Limpiezas Sur ","slug":"limpiezas-sur","email":" Jefa@Sur.es. ","dueno":"Marta","marca":{"color":"#8A1C2B"}}')->'marca'->>'color' = '#8a1c2b',
  'alta con color');
select pg_temp.falla($$select public.plataforma_alta_empresa_turnos('{"nombre":"Otra","slug":"limpiezas-sur","email":"o@o.es","dueno":"O"}')$$, 'SLUG_EN_USO');
select pg_temp.falla($$select public.plataforma_alta_empresa_turnos('{"nombre":"Otra","slug":"otra","email":"jefa@sur.es","dueno":"O"}')$$, 'EMAIL_EN_USO');
select pg_temp.falla($$select public.plataforma_alta_empresa_turnos('{"nombre":"Otra","slug":"Mal Slug","email":"o@o.es","dueno":"O"}')$$, 'SLUG_NO_VALIDO');
select pg_temp.falla($$select public.plataforma_alta_empresa_turnos('{"nombre":"Otra","slug":"otra2","email":"o2@o.es","dueno":"O","marca":{"color":"rojo"}}')$$, 'DATOS_NO_VALIDOS');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'otra2'), 'alta fallida no deja nada');
select pg_temp.ok(jsonb_array_length(public.plataforma_empresas_turnos()) = 2, 'dos empresas');
select pg_temp.ok((select (e->'dueno'->>'email') = 'jefa@sur.es' and (e->>'cuentas')::int = 1 and (e->>'comunidades')::int = 0
                     from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'limpiezas-sur'), 'ficha nueva');

-- Cambiar ficha y aspecto de la primera.
select public.plataforma_guardar_empresa_turnos((select (e->>'id')::int from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'conserjeria-prueba'),
  '{"nombre":"Timón","correo":"Avisos@Timon.es. ","marca":{"color":"#0E3A5F","logo":"https://turnos.autonomialab.es/datos/clientes/timon/logo.png"}}');
select pg_temp.falla($$select public.plataforma_guardar_empresa_turnos(999999, '{"nombre":"X"}')$$, 'NO_EXISTE');
select pg_temp.falla($$select public.plataforma_guardar_empresa_turnos((select (e->>'id')::int from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'conserjeria-prueba'), '{"nombre":"  "}')$$, 'FALTAN_DATOS');
select pg_temp.falla($$select public.plataforma_guardar_empresa_turnos((select (e->>'id')::int from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'conserjeria-prueba'), '{"correo":"no-es-correo"}')$$, 'EMAIL_NO_VALIDO');
select pg_temp.falla($$select public.plataforma_guardar_empresa_turnos((select (e->>'id')::int from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'conserjeria-prueba'), '{"marca":{"color":"#0e3a5f","logo":"http://x.es/l.png"}}')$$, 'LOGO_NO_VALIDO');

-- El dueño de esa empresa ve el aspecto nuevo; el de la otra, el suyo.
select pg_temp.como('dueno@prueba.es');
select pg_temp.ok(public.yo_turnos()->'marca'->>'nombre' = 'Timón' and public.yo_turnos()->'marca'->>'color' = '#0e3a5f', 'dueño ve Timón');
select pg_temp.como('jefa@sur.es');
select pg_temp.ok(public.yo_turnos()->'marca'->>'nombre' = 'Limpiezas Sur' and public.yo_turnos()->'marca'->>'color' = '#8a1c2b', 'otra empresa, lo suyo');

-- Baja: nadie de esa empresa entra; vuelta: otra vez dentro.
select pg_temp.como('plataforma@prueba.es');
select pg_temp.ok(public.plataforma_estado_empresa_turnos((select (e->>'id')::int from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'limpiezas-sur'), false)->>'activo' = 'false', 'de baja');
select pg_temp.como('jefa@sur.es');
select pg_temp.ok(public.yo_turnos()->>'activo' is null, 'de baja no entra');
select pg_temp.falla($$select public.datos_turnos(current_date, current_date)$$, 'SESION_CADUCADA');
select pg_temp.como('plataforma@prueba.es');
select public.plataforma_estado_empresa_turnos((select (e->>'id')::int from jsonb_array_elements(public.plataforma_empresas_turnos()) e where e->>'slug' = 'limpiezas-sur'), true);
select pg_temp.como('jefa@sur.es');
select pg_temp.ok((public.yo_turnos()->>'activo')::boolean, 'vuelve a entrar');

reset role;
-- Correo de la empresa con su aspecto.
select pg_temp.ok(public.marca_correo_turnos((select id from comun.negocios where slug = 'conserjeria-prueba'))
  = '{"nombre":"Timón","logo":"https://turnos.autonomialab.es/datos/clientes/timon/logo.png","fondo":"#0e3a5f","tarjeta":"#FFFFFF","texto":"#15171A","acento":"#0e3a5f","responder_a":"avisos@timon.es","entrar":"https://turnos.autonomialab.es/panel/?e=conserjeria-prueba"}'::jsonb,
  'correo con su aspecto');

-- Enlace de cada empresa: sin cuenta (anon), solo nombre, color y logo.
set role anon;
select pg_temp.ok(public.marca_publica_turnos('conserjeria-prueba')
  = '{"nombre":"Timón","color":"#0e3a5f","logo":"https://turnos.autonomialab.es/datos/clientes/timon/logo.png"}'::jsonb, 'enlace: su imagen');
select pg_temp.ok(public.marca_publica_turnos('  Conserjeria-Prueba ')->>'nombre' = 'Timón', 'enlace: mayúsculas y espacios');
select pg_temp.ok(public.marca_publica_turnos('limpiezas-sur') = '{"nombre":"Limpiezas Sur","color":"#8a1c2b"}'::jsonb, 'enlace: otra empresa, sin logo');
select pg_temp.ok(public.marca_publica_turnos('no-existe') is null, 'enlace: no existe');
select pg_temp.ok(public.marca_publica_turnos('autonomialab') is null, 'enlace: no es de turnos');
select pg_temp.ok(public.marca_publica_turnos(null) is null, 'enlace: vacío');
select pg_temp.ok(not has_function_privilege('anon', 'public.datos_turnos(date, date)', 'execute')
  and not has_function_privilege('anon', 'public.plataforma_empresas_turnos()', 'execute')
  and not has_function_privilege('anon', 'public.yo_turnos()', 'execute'), 'anon solo el enlace');
reset role;
update comun.negocios set activo = false where slug = 'limpiezas-sur';
set role anon;
select pg_temp.ok(public.marca_publica_turnos('limpiezas-sur') is null, 'enlace: de baja, nada');
reset role;
update comun.negocios set activo = true where slug = 'limpiezas-sur';
update comun.productos_contratados set activo = false where producto = 'turnos' and negocio_id = (select id from comun.negocios where slug = 'limpiezas-sur');
set role anon;
select pg_temp.ok(public.marca_publica_turnos('limpiezas-sur') is null, 'enlace: sin el producto, nada');
reset role;
update comun.productos_contratados set activo = true where producto = 'turnos' and negocio_id = (select id from comun.negocios where slug = 'limpiezas-sur');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname ~ '_turnos$' and has_function_privilege('anon', p.oid, 'execute')) = 1, 'anon: una sola función');
select 'PLATAFORMA_OK';

-- v0.17 · El manifiesto de cada empresa (Postgres local: ver pruebas/base.sh).
\set ON_ERROR_STOP on
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon;

-- Timón (la empresa de prueba, ya con su icono), una empresa nueva sin icono y otra de baja.
select privado.alta_empresa_turnos('Limpiezas del Sur Andaluz', 'limpiezas-sur', 'sur@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('De Baja', 'de-baja', 'baja@prueba.es', 'Luis') is not null;
update comun.negocios set activo = false where slug = 'de-baja';
create temp table m as
  select s, public.manifiesto_turnos(s) as j from unnest(array['timon', 'TIMON ', 'limpiezas-sur', 'no-existe', 'de-baja', null, '']) s;
grant select on m to anon;

set role anon;
select pg_temp.ok(j->>'name' = 'Timón' and j->>'short_name' = 'Timón', 'Timón: nombre') from m where s = 'timon';
select pg_temp.ok(j->>'start_url' = 'https://turnos.autonomialab.es/?e=timon' and j->>'id' = j->>'start_url'
  and j->>'scope' = 'https://turnos.autonomialab.es/' and j->>'theme_color' = '#0e3a5f' and j->>'display' = 'standalone', 'Timón: enlace y color') from m where s = 'timon';
select pg_temp.ok(jsonb_array_length(j->'icons') = 1 and j->'icons'->0->>'src' = 'https://turnos.autonomialab.es/datos/clientes/timon/logo.png'
  and j->'icons'->0->>'purpose' = 'any', 'Timón: su logo de icono') from m where s = 'timon';
select pg_temp.ok(j = (select j from m where s = 'timon'), 'mayúsculas y espacios: igual') from m where s = 'TIMON ';
select pg_temp.ok(j->>'name' = 'Limpiezas del Sur Andaluz' and j->>'short_name' = 'Limpiezas' and j->>'start_url' = 'https://turnos.autonomialab.es/?e=limpiezas-sur'
  and jsonb_array_length(j->'icons') = 3 and j->'icons'->2->>'purpose' = 'maskable' and j->>'theme_color' = '#1F4E99', 'empresa nueva: sale sola, con la T') from m where s = 'limpiezas-sur';
select pg_temp.ok(j->>'name' = 'Turnos' and j->>'start_url' = 'https://turnos.autonomialab.es/' and jsonb_array_length(j->'icons') = 3, 'sin empresa: Turnos: ' || coalesce(s, 'null'))
  from m where s is null or s in ('no-existe', 'de-baja', '');
select pg_temp.ok(not (j::text ~ 'sur@prueba|baja@prueba|dueno@prueba|Ana|Luis'), 'nada privado') from m;
reset role;

-- Solo dos funciones para anon: la imagen y el manifiesto.
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
-- El icono, solo https.
do $$ begin
  begin update turnos.ajustes_turnos set icono = 'http://mal.es/x.png'; raise exception 'dejó http';
  exception when check_violation then null; end;
end $$;
select 'MANIFIESTO_OK';

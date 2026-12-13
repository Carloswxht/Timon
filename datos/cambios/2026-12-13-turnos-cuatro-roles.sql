-- Turnos · cuatro roles (13 dic 2026, v0.9.1).
-- Carlos: Conserje (solo sus turnos), Encargado (solo preguntar, por todos los turnos),
-- Administración (hace los cuadrantes en la app, en vez de en Excel) y Dueño.
--   · «Solo preguntar» hacía lo mismo que Encargado: deja de crearse en las empresas nuevas
--     y se apaga en las que ya hay, solo si ninguna cuenta lo usa. No se borra.
-- Se puede pegar entero en Supabase → SQL Editor → Run. Si se pega dos veces, no rompe nada.

begin;

create or replace function privado.roles_por_defecto_turnos(p_negocio integer) returns void
language sql security definer set search_path = '' as $$
  insert into turnos.roles_turnos (negocio_id, nombre, permisos) values
    (p_negocio, 'Encargado', '["preguntar","ver_cuadrante"]'),
    (p_negocio, 'Administración', '["preguntar","ver_cuadrante","editar_cuadrante"]'),
    (p_negocio, 'Conserje', '["mis_turnos"]')
  on conflict (negocio_id, nombre) do nothing;
$$;
revoke all on function privado.roles_por_defecto_turnos(integer) from public, anon, authenticated;

update turnos.roles_turnos r set activo = false
 where r.nombre = 'Solo preguntar' and r.permisos = '["preguntar"]'::jsonb and r.activo
   and not exists (select 1 from turnos.miembros_turnos m where m.rol_id = r.id);

commit;

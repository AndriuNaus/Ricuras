-- =============================================================================
-- Migración 004 — Zonas (tareas) reales de Ricuras de Sal y Dulce
--
-- Cómo ejecutarla: Supabase → SQL Editor → pegar todo → Run.
-- Se puede ejecutar más de una vez sin romper nada.
--
-- Qué hace:
--   1. Crea las zonas: Juguería, Barra, Runner, Patio y Padel (si no existen).
--   2. DESACTIVA las demás zonas antiguas (no las borra: los turnos viejos
--      siguen mostrando su zona en el historial).
-- =============================================================================

-- 1. Zonas nuevas (solo si todavía no existe una con ese nombre) --------------
insert into public.zones (name, color_hex, description, sort_order, is_active)
select v.name, v.color_hex, v.description, v.sort_order, true
from (values
  ('Juguería', '#024B38', 'Jugos y batidos',                1),
  ('Barra',    '#7A4E2D', 'Café y bebidas en la barra',     2),
  ('Runner',   '#8C3D5E', 'Lleva los pedidos a las mesas',  3),
  ('Patio',    '#3E7CB1', 'Atención de las mesas del patio',4),
  ('Padel',    '#CAA256', 'Sucursal Loja Padel Club',       5)
) as v(name, color_hex, description, sort_order)
where not exists (
  select 1 from public.zones z where lower(z.name) = lower(v.name)
);

-- Si alguna ya existía, se reactiva y se ordena
update public.zones z
set is_active = true,
    sort_order = case lower(z.name)
      when 'juguería' then 1 when 'barra' then 2 when 'runner' then 3
      when 'patio' then 4 when 'padel' then 5 end
where lower(z.name) in ('juguería', 'barra', 'runner', 'patio', 'padel');

-- 2. Desactivar las zonas antiguas -------------------------------------------
update public.zones
set is_active = false
where lower(name) not in ('juguería', 'barra', 'runner', 'patio', 'padel');

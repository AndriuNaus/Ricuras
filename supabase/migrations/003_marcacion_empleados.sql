-- =============================================================================
-- Migración 003 — Marcación de empleados desde el celular + horas extra
-- Ricuras de Sal y Dulce
--
-- Cómo ejecutarla: Supabase → SQL Editor → pegar todo → Run.
-- Se puede ejecutar más de una vez sin romper nada (usa IF NOT EXISTS).
--
-- Qué hace:
--   1. Vincula cada empleado con su usuario (para que marque desde su celular).
--   2. Permite el método "app" en las marcaciones.
--   3. Crea la tabla de horas extra (el empleado la envía, la supervisora la aprueba).
--
-- Después de ejecutarla, en Vercel → Settings → Environment Variables agregar:
--   SUPABASE_SERVICE_ROLE_KEY  (Supabase → Project Settings → API → service_role)
--   LOCALES_JSON               (coordenadas de los locales, ver .env.example)
-- =============================================================================

-- 1. Empleado ↔ usuario ------------------------------------------------------
alter table public.employees
  add column if not exists user_id uuid unique references auth.users(id) on delete set null,
  add column if not exists username text unique;

-- 2. Método "app" en attendance_records.method -------------------------------
-- La columna puede ser texto con CHECK o un tipo ENUM; se cubren los dos casos.
do $$
declare
  restriccion text;
  tipo text;
begin
  select udt_name into tipo
  from information_schema.columns
  where table_schema = 'public' and table_name = 'attendance_records' and column_name = 'method';

  if tipo is not null and tipo not in ('text', 'varchar') then
    -- Es un ENUM: se agrega el valor si falta
    execute format('alter type %I add value if not exists %L', tipo, 'app');
  else
    -- Es texto: se reemplaza el CHECK que limite los valores de method
    for restriccion in
      select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      where rel.relname = 'attendance_records'
        and con.contype = 'c'
        and pg_get_constraintdef(con.oid) ilike '%method%'
    loop
      execute format('alter table public.attendance_records drop constraint %I', restriccion);
    end loop;
    alter table public.attendance_records
      add constraint attendance_records_method_check
      check (method in ('manual', 'camara', 'whatsapp', 'app'));
  end if;
end $$;

-- 3. Horas extra --------------------------------------------------------------
create table if not exists public.overtime_requests (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees(id) on delete cascade,
  work_date    date not null,                       -- día de trabajo
  minutes      integer not null check (minutes > 0), -- calculado por el servidor
  reason       text not null,                       -- motivo que escribe el empleado
  status       text not null default 'pendiente'
               check (status in ('pendiente', 'aprobada', 'rechazada')),
  reviewed_by  uuid references auth.users(id),
  reviewed_at  timestamptz,
  review_note  text,
  created_at   timestamptz not null default now(),
  unique (employee_id, work_date)                   -- una solicitud por día
);

create index if not exists overtime_requests_status_idx on public.overtime_requests (status, work_date desc);

-- Seguridad (RLS): los empleados NO leen la tabla directamente; lo hacen a través
-- del servidor (/api/mi/...) con la llave de servicio, que comprueba quién es.
-- Los admins sí pueden leer y revisar desde el panel.
alter table public.overtime_requests enable row level security;

drop policy if exists "admins leen horas extra" on public.overtime_requests;
create policy "admins leen horas extra" on public.overtime_requests
  for select using (
    exists (select 1 from public.profiles p
            where p.id = auth.uid() and p.role in ('admin', 'superadmin') and p.is_active)
  );

drop policy if exists "admins revisan horas extra" on public.overtime_requests;
create policy "admins revisan horas extra" on public.overtime_requests
  for update using (
    exists (select 1 from public.profiles p
            where p.id = auth.uid() and p.role in ('admin', 'superadmin') and p.is_active)
  );

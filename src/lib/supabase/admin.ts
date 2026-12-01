import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { DEMO_ACTIVO, crearClienteDemo } from "@/lib/demo/mock-supabase";

/**
 * Cliente con la llave de servicio (service role). SOLO para el servidor.
 *
 * Se usa para:
 *  - crear las cuentas de los empleados (usuario + contraseña),
 *  - guardar las marcaciones y horas extra de un empleado DESPUÉS de comprobar
 *    en el servidor quién es (así no hace falta abrir permisos en la base).
 *
 * Necesita la variable SUPABASE_SERVICE_ROLE_KEY (nunca con NEXT_PUBLIC_,
 * porque esa llave no debe llegar al navegador).
 */
export function createAdminClient() {
  if (DEMO_ACTIVO) return crearClienteDemo();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en el servidor.");
  }
  return createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

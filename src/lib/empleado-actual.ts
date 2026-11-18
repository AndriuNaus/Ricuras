import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Devuelve el empleado vinculado al usuario que inició sesión.
 * Se comprueba la sesión con el cliente normal y luego se lee con el cliente
 * de servidor (así el empleado solo puede tocar SUS propios datos).
 */
export async function requireEmpleado() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 }) };

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { error: NextResponse.json({ error: "El sistema de marcación aún no está configurado (falta la llave del servidor)." }, { status: 503 }) };
  }
  const { data: empleado } = await admin
    .from("employees")
    .select("id, full_name, position, is_active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!empleado) {
    return { error: NextResponse.json({ error: "Tu usuario no está vinculado a ningún empleado. Habla con la supervisora." }, { status: 403 }) };
  }
  if (!empleado.is_active) {
    return { error: NextResponse.json({ error: "Tu cuenta está inactiva. Habla con la supervisora." }, { status: 403 }) };
  }
  return { error: null, admin, empleado: empleado as { id: string; full_name: string; position: string } };
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * GET /api/sesion → rol del usuario conectado.
 * El login lo usa para saber a dónde mandar a cada persona:
 *  - admin / superadmin → panel (/admin)
 *  - empleado (usuario) → su página para marcar (/marcar)
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  // Con la llave de servidor si existe; si no, con la sesión del propio usuario
  let lector;
  try {
    lector = createAdminClient();
  } catch {
    lector = supabase;
  }
  const { data: profile } = await lector
    .from("profiles")
    .select("role, is_active, full_name")
    .eq("id", user.id)
    .maybeSingle();

  return NextResponse.json({
    role: profile?.role ?? "usuario",
    isActive: profile?.is_active ?? true,
    fullName: profile?.full_name ?? null,
  });
}

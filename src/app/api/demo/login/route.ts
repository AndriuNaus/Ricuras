import { NextResponse } from "next/server";
import { DEMO_ACTIVO, DEMO_COOKIE, crearClienteDemo } from "@/lib/demo/mock-supabase";

/**
 * Login de la DEMO local (no existe en producción).
 * Valida usuario y contraseña contra los datos de ejemplo y deja la cookie de sesión.
 */
export async function POST(request: Request) {
  if (!DEMO_ACTIVO) return NextResponse.json({ error: "No disponible" }, { status: 404 });

  const { email, password } = await request.json();
  const { data, error } = await crearClienteDemo("anon").auth.signInWithPassword({ email, password });
  if (error || !data.user) return NextResponse.json({ error: error?.message ?? "Error" }, { status: 401 });

  const res = NextResponse.json({ user: data.user });
  res.cookies.set(DEMO_COOKIE, data.user.id, { path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}

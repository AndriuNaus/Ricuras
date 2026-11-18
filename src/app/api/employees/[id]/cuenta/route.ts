import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, authErrorResponse } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizarUsuario, usuarioACorreo } from "@/lib/usuarios";

const cuentaSchema = z.object({
  usuario: z.string().trim().min(3, "El usuario debe tener al menos 3 letras").max(30),
  password: z.string().min(4, "La contraseña debe tener al menos 4 caracteres").max(72),
});

/**
 * POST /api/employees/:id/cuenta  { usuario, password }
 * Crea el usuario del empleado para que marque desde su celular.
 * Si ya tiene usuario, solo cambia la contraseña.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const { error } = await requireAdmin();
  if (error) return authErrorResponse(error);

  const parsed = cuentaSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Configuración incompleta" }, { status: 503 });
  }

  const { data: empleado } = await admin
    .from("employees")
    .select("id, full_name, user_id, username")
    .eq("id", params.id)
    .maybeSingle();
  if (!empleado) return NextResponse.json({ error: "Empleado no encontrado." }, { status: 404 });

  // Ya tiene cuenta → solo se cambia la contraseña
  if (empleado.user_id) {
    const { error: authError } = await admin.auth.admin.updateUserById(empleado.user_id, {
      password: parsed.data.password,
    });
    if (authError) return NextResponse.json({ error: authError.message }, { status: 400 });
    return NextResponse.json({ usuario: empleado.username, cambiada: true });
  }

  const usuario = normalizarUsuario(parsed.data.usuario);
  if (usuario.length < 3) return NextResponse.json({ error: "Usa solo letras y números en el usuario." }, { status: 400 });

  const { data: creado, error: authError } = await admin.auth.admin.createUser({
    email: usuarioACorreo(usuario),
    password: parsed.data.password,
    email_confirm: true, // correo interno: no se envía ningún mensaje
    user_metadata: { full_name: empleado.full_name },
  });
  if (authError || !creado?.user) {
    const msg = authError?.message?.includes("already") ? "Ese usuario ya existe. Elige otro." : authError?.message;
    return NextResponse.json({ error: msg ?? "No se pudo crear el usuario." }, { status: 400 });
  }

  // Perfil con rol "usuario" (empleado) y vínculo con su ficha
  await admin.from("profiles").upsert({
    id: creado.user.id,
    email: usuarioACorreo(usuario),
    full_name: empleado.full_name,
    role: "usuario",
    is_active: true,
  });
  const { error: linkError } = await admin
    .from("employees")
    .update({ user_id: creado.user.id, username: usuario })
    .eq("id", empleado.id);
  if (linkError) {
    console.error("DB error:", linkError);
    return NextResponse.json({ error: "Se creó el usuario pero no se pudo vincular. Revisa la migración 003." }, { status: 500 });
  }

  return NextResponse.json({ usuario, cambiada: false }, { status: 201 });
}

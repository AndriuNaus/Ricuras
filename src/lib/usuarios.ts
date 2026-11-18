/**
 * Usuarios de los empleados.
 *
 * Supabase necesita un correo para cada cuenta, pero los empleados entran solo
 * con un usuario (ej. "camila"). Por eso, por dentro, el usuario se convierte en
 * un correo interno "camila@empleados.ricuras.ec" que nunca recibe mensajes.
 */
export const DOMINIO_EMPLEADOS = "empleados.ricuras.ec";

/** "Camila" → "camila". Solo letras, números, punto y guion. */
export function normalizarUsuario(usuario: string): string {
  return usuario
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "");
}

/** Lo que escribe la persona en el login → correo de Supabase. */
export function usuarioACorreo(entrada: string): string {
  const limpio = entrada.trim().toLowerCase();
  return limpio.includes("@") ? limpio : `${normalizarUsuario(limpio)}@${DOMINIO_EMPLEADOS}`;
}

/** Correo interno → usuario visible ("camila@empleados.ricuras.ec" → "camila"). */
export function correoAUsuario(correo: string | null | undefined): string {
  if (!correo) return "";
  return correo.endsWith(`@${DOMINIO_EMPLEADOS}`) ? correo.split("@")[0] : correo;
}

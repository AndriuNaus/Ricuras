import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { DEMO_ACTIVO, DEMO_COOKIE, crearClienteDemo } from "@/lib/demo/mock-supabase";

export async function createClient() {
  // Modo demo local: datos de ejemplo en memoria, sin conectarse a Supabase
  if (DEMO_ACTIVO) return crearClienteDemo(cookies().get(DEMO_COOKIE)?.value);

  const cookieStore = cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key",
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch {
            // Ignorado en Server Components de solo lectura
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: "", ...options });
          } catch {
            // Ignorado en Server Components de solo lectura
          }
        },
      },
    }
  );
}

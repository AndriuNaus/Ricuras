import { createBrowserClient } from "@supabase/ssr";
import { DEMO_ACTIVO, crearClienteDemo } from "@/lib/demo/mock-supabase";

export function createClient() {
  // Modo demo local: datos de ejemplo en memoria, sin conectarse a Supabase
  if (DEMO_ACTIVO) return crearClienteDemo();
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key"
  );
}

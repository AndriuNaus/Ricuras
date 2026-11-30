import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { DEMO_ACTIVO, DEMO_COOKIE } from "@/lib/demo/mock-supabase";

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Modo demo local: la sesion es la cookie "demo_usuario" ("anon" = cerro sesion)
  if (DEMO_ACTIVO) {
    const sinSesion = request.cookies.get(DEMO_COOKIE)?.value === "anon";
    if (sinSesion && (pathname.startsWith("/admin") || pathname.startsWith("/marcar"))) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      // Se guarda también ?nfc=... para que la marca se haga al volver del login
      url.searchParams.set("redirect", pathname + request.nextUrl.search);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    if (pathname.startsWith("/api")) {
      return NextResponse.json({ error: "Servicio no disponible." }, { status: 503 });
    }
    if (pathname === "/login") {
      return new NextResponse("Configuración del servidor incompleta. Contacta al administrador.", { status: 503 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      get(name: string) {
        return request.cookies.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        request.cookies.set({
          name,
          value,
          ...options,
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        response.cookies.set({
          name,
          value,
          ...options,
        });
      },
      remove(name: string, options: CookieOptions) {
        request.cookies.set({
          name,
          value: "",
          ...options,
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        response.cookies.set({
          name,
          value: "",
          ...options,
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Pagina de marcacion de los empleados: basta con haber iniciado sesion
  if (pathname.startsWith("/marcar") && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    // Se guarda también ?nfc=... (etiqueta NFC) para marcar al volver del login
    url.searchParams.set("redirect", pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  // Proteccion de rutas de administracion
  if (pathname.startsWith("/admin") || pathname.startsWith("/dashboard")) {
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("redirect", pathname);
      return NextResponse.redirect(url);
    }

    // Consulta de rol del usuario
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .single();

    if (!profile || !profile.is_active || (profile.role !== "admin" && profile.role !== "superadmin")) {
      const url = request.nextUrl.clone();
      url.pathname = "/unauthorized";
      return NextResponse.redirect(url);
    }

    // Rutas exclusivas de superadmin
    if (pathname.startsWith("/admin/configuracion") && profile.role !== "superadmin") {
      const url = request.nextUrl.clone();
      url.pathname = "/unauthorized";
      return NextResponse.redirect(url);
    }
  }

  // Redireccion si el usuario ya esta autenticado e intenta acceder al login
  if (pathname === "/login" && user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    const url = request.nextUrl.clone();
    url.pathname = profile?.role === "admin" || profile?.role === "superadmin" ? "/admin" : "/marcar";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

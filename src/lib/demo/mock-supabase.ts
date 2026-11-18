/**
 * MODO DEMO (solo para ver el panel en tu computadora).
 *
 * Reemplaza a Supabase por una "base de datos" falsa en memoria con empleados,
 * zonas, marcaciones y turnos inventados. Se activa con NEXT_PUBLIC_DEMO_MODE=1
 * y NUNCA en producción (Vercel compila con NODE_ENV=production).
 *
 * Los cambios que hagas en el panel (crear empleado, marcar asistencia...) se
 * guardan solo mientras el servidor esté encendido; al reiniciarlo vuelven los
 * datos de ejemplo.
 */

import { resumirJornada, type Marca } from "@/lib/jornada";

export const DEMO_ACTIVO =
  process.env.NEXT_PUBLIC_DEMO_MODE === "1" && process.env.NODE_ENV !== "production";

type Fila = Record<string, any>;
type Tablas = Record<string, Fila[]>;

// ---------------------------------------------------------------------------
// Datos de ejemplo
// ---------------------------------------------------------------------------

/** Números "aleatorios" siempre iguales, para que la demo se vea igual cada vez. */
function crearAleatorio(semilla: number) {
  let s = semilla;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

/** UUID falso pero con formato válido (las rutas /api validan que sea uuid). */
function uuid(n: number, prefijo = "0000"): string {
  const hex = n.toString(16).padStart(12, "0");
  return `${prefijo.padStart(8, "0")}-0000-4000-8000-${hex}`;
}

// El contador vive en globalThis: Next carga cada ruta por separado y, si fuera una
// variable del módulo, dos rutas podrían generar el mismo id.
const nuevoId = () => {
  const g = globalThis as any;
  g.__ricurasDemoId = (g.__ricurasDemoId ?? 10_000) + 1;
  return uuid(g.__ricurasDemoId, "dddd");
};

/** Foto de ejemplo: círculo con las iniciales (no hay selfies reales en la demo). */
function fotoIniciales(nombre: string, color: string): string {
  const ini = nombre.split(" ").slice(0, 2).map((p) => p[0]).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="${color}"/><text x="50%" y="54%" font-family="Arial" font-size="96" fill="#fff" text-anchor="middle" dominant-baseline="middle">${ini}</text><text x="50%" y="88%" font-family="Arial" font-size="18" fill="#fff" text-anchor="middle">FOTO DEMO</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Fecha YYYY-MM-DD en Ecuador (UTC-5 fijo). */
function diaEC(d: Date): string {
  return new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}

/** Instante ISO para una fecha y hora de Ecuador. */
function instanteEC(fecha: string, hhmm: string, minutosExtra = 0): string {
  const base = new Date(`${fecha}T${hhmm}:00-05:00`).getTime();
  return new Date(base + minutosExtra * 60_000).toISOString();
}

function generarDatos(): Tablas {
  const rnd = crearAleatorio(2026);
  const ahora = new Date();
  const creado = new Date(ahora.getTime() - 90 * 86400_000).toISOString();
  const hoy = diaEC(ahora);

  // Nombres del grupo "Area de Salon" (apellidos inventados para la demo)
  const empleados: Fila[] = [
    { nombre: "Shirley Paredes", cargo: "Mesera", color: "#024B38" },
    { nombre: "Rocío Vélez", cargo: "Mesera", color: "#7A4E2D" },
    { nombre: "Santiago Ramón", cargo: "Mesero", color: "#CAA256" },
    { nombre: "Erick Jiménez", cargo: "Mesero", color: "#3D6B8C" },
    { nombre: "Jenny Ordóñez", cargo: "Supervisora de salón", color: "#8C3D5E" },
    { nombre: "Camila Torres", cargo: "Mesera", color: "#4F7A3D" },
    { nombre: "Alexandra Cueva", cargo: "Mesera", color: "#6B5B95" },
    { nombre: "José Celi", cargo: "Mesero", color: "#B5651D" },
    { nombre: "Amir Salinas", cargo: "Mesero", color: "#2E8B57" },
    { nombre: "Carolina Paz", cargo: "Cajera", color: "#A0522D" },
    { nombre: "Bryan León", cargo: "Mesero", color: "#4682B4" },
    { nombre: "Josué Ríos", cargo: "Ayudante de cocina", color: "#8B4513" },
  ].map((e, i) => ({
    id: uuid(i + 1, "e"),
    full_name: e.nombre,
    phone: `+593 99 ${String(100 + i * 37).padStart(3, "0")} ${String(4000 + i * 211)}`,
    document_id: `110${String(4567890 + i * 1311).padStart(7, "0")}`,
    position: e.cargo,
    photo_url: null,
    is_active: true,
    status: "activo",
    // Cuenta del empleado: usuario = primer nombre (contraseña de la demo: 1234)
    user_id: uuid(i + 1, "u"),
    username: e.nombre.split(" ")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(),
    created_at: creado,
    updated_at: creado,
    _color: e.color,
  }));

  const zonas: Fila[] = [
    ["Salón principal", "#024B38", "Cafetería principal (Olmedo)"],
    ["Padel", "#CAA256", "Sucursal Loja Padel Club"],
    ["Cocina", "#7A4E2D", "Preparación de platos manabitas y ecuatorianos"],
    ["Caja", "#8C3D5E", "Cobros y pedidos para llevar"],
  ].map(([name, color_hex, description], i) => ({
    id: uuid(i + 1, "a"),
    name,
    color_hex,
    description,
    sort_order: i + 1,
    is_active: true,
    created_at: creado,
  }));

  // Plan de cada día (como el mensaje de WhatsApp): hora de entrada o día libre.
  // Turnos partidos: [entrada, sale a descanso, regresa]. El de las 10 del domingo va seguido.
  // Meta: 10 h en el local (9 de trabajo + 1 de limpieza) sumando los tramos.
  const TURNOS_SEMANA: Record<string, [number, number | null, number | null]> = {
    "07:00": [7, 13, 19], "08:00": [8, 12, 17], "09:00": [9, 13, 17],
  };
  const TURNOS_DOMINGO: Record<string, [number, number | null, number | null]> = {
    "07:00": [7, 12.5, 15], "08:00": [8, 13, 15.5], "09:00": [9, 13, 15], "10:00": [10, null, null],
  };
  const turnosDe = (fecha: string) =>
    new Date(`${fecha}T12:00:00-05:00`).getUTCDay() === 0 ? TURNOS_DOMINGO : TURNOS_SEMANA;
  const plan = (fecha: string, i: number) => {
    const diaSemana = new Date(`${fecha}T12:00:00-05:00`).getUTCDay();
    if (diaSemana === (i % 7)) return null; // un día libre por semana, distinto para cada uno
    const r = crearAleatorio(Number(fecha.replace(/-/g, "")) * 31 + i)();
    const entradas = Object.keys(turnosDe(fecha));
    return { entrada: entradas[Math.floor(r * entradas.length)], local: r < 0.25 ? 1 : 0 };
  };

  // Marcaciones de los últimos 21 días
  const marcaciones: Fila[] = [];
  const ahoraMs = ahora.getTime();

  for (let d = 21; d >= 0; d--) {
    const fecha = diaEC(new Date(ahora.getTime() - d * 86400_000));

    empleados.forEach((emp, i) => {
      const p = plan(fecha, i);
      if (!p) return; // día libre
      if (rnd() < 0.05) return; // falta

      const [ent, desc, regreso] = turnosDe(fecha)[p.entrada];
      const llegada = rnd() < 0.2 ? Math.round(5 + rnd() * 25) : -Math.round(rnd() * 8);
      const ajuste = rnd() < 0.15 ? -Math.round(20 + rnd() * 55) : rnd() < 0.3 ? Math.round(20 + rnd() * 70) : Math.round(rnd() * 12);
      const minutos = (h: number, extra = 0) => instanteEC(fecha, "00:00", h * 60 + extra);

      const t1 = minutos(ent, llegada);
      let horas: string[];
      if (desc === null || regreso === null) {
        horas = [t1, minutos(ent, llegada + 10 * 60 + ajuste)];
      } else {
        const flex = Math.round(rnd() * 75) - 30; // descanso flexible según la gente
        const t2 = minutos(desc, flex);
        const t3 = minutos(regreso, flex + Math.round(rnd() * 25) - 10);
        const trabajadoAntes = (Date.parse(t2) - Date.parse(t1)) / 60000;
        horas = [t1, t2, t3, new Date(Date.parse(t3) + (10 * 60 - trabajadoAntes + ajuste) * 60000).toISOString()];
      }

      const base = {
        employee_id: emp.id,
        method: "whatsapp",
        registered_by: null,
        photo_url: fotoIniciales(emp.full_name, emp._color),
        rejection_reason: null,
        notes: null,
      };
      horas.forEach((t, k) => {
        if (Date.parse(t) > ahoraMs) return; // todavía no ocurre
        if (k === 0 && rnd() < 0.04) {
          // Intento fuera de la geocerca (rechazado)
          const antes = new Date(Date.parse(t) - 3 * 60000).toISOString();
          marcaciones.push({
            ...base, id: nuevoId(), record_type: "entrada", timestamp: antes, created_at: antes,
            latitude: -3.9985, longitude: -79.2101, status: "rechazado",
            rejection_reason: "Fuera del radio del local (820 m)",
          });
        }
        marcaciones.push({
          ...base, id: nuevoId(), record_type: k % 2 === 0 ? "entrada" : "salida",
          timestamp: t, created_at: t, status: "valido",
          latitude: -3.99313 + (rnd() - 0.5) * 0.0006,
          longitude: -79.20422 + (rnd() - 0.5) * 0.0006,
        });
      });
    });
  }

  // Turnos en el calendario de Tareas: los mismos del plan, de hace 21 días a mañana
  const asignaciones: Fila[] = [];
  for (let d = -21; d <= 1; d++) {
    const fecha = diaEC(new Date(ahora.getTime() + d * 86400_000));
    empleados.forEach((emp, i) => {
      const p = plan(fecha, i);
      const zona = zonas[p?.local ?? 0];
      asignaciones.push({
        id: nuevoId(),
        employee_id: emp.id,
        zone_id: p ? zona.id : null,
        assignment_date: fecha,
        start_time: p ? `${p.entrada}:00` : null,
        end_time: null, // solo se conoce la entrada
        color_hex: p ? zona.color_hex : "#9CA3AF",
        is_day_off: !p,
        shift: "completo",
        notes: p ? `${zona.name} · desde WhatsApp` : "Día libre",
        created_by: DEMO_USER.id,
        created_at: creado,
      });
    });
  }

  // Horas extra de ejemplo: días que pasaron de la meta (10 h) por 15 min o más
  const solicitudes: Fila[] = [];
  const porDia = new Map<string, Fila[]>();
  for (const m of marcaciones) {
    if (m.status !== "valido") continue;
    const clave = `${m.employee_id}|${diaEC(new Date(m.timestamp))}`;
    porDia.set(clave, [...(porDia.get(clave) ?? []), m]);
  }
  const MOTIVOS = ["Evento de cumpleaños en el salón", "Mucha gente a la hora del cierre", "Inventario de cocina",
    "Pedido grande para llevar", "Cubrí a un compañero que salió temprano"];
  porDia.forEach((marcas, clave) => {
    const [employee_id, fecha] = clave.split("|");
    if (fecha === hoy) return;
    const r = resumirJornada(marcas as Marca[]);
    if (r.enCurso || r.minutosExtra < 15 || rnd() > 0.6) return;
    const diasAtras = (Date.parse(`${hoy}T12:00:00Z`) - Date.parse(`${fecha}T12:00:00Z`)) / 86400_000;
    const estado = diasAtras <= 3 ? "pendiente" : rnd() < 0.8 ? "aprobada" : "rechazada";
    const pedida = new Date(Date.parse(`${fecha}T23:30:00-05:00`)).toISOString();
    solicitudes.push({
      id: nuevoId(), employee_id, work_date: fecha, minutes: r.minutosExtra,
      reason: MOTIVOS[Math.floor(rnd() * MOTIVOS.length)], status: estado,
      reviewed_by: estado === "pendiente" ? null : DEMO_USER.id,
      reviewed_at: estado === "pendiente" ? null : new Date(Date.parse(pedida) + 10 * 3600_000).toISOString(),
      review_note: estado === "rechazada" ? "No estaba autorizada" : null,
      created_at: pedida,
    });
  });

  return {
    overtime_requests: solicitudes,
    employees: empleados.map(({ _color, ...e }) => e),
    zones: zonas,
    attendance_records: marcaciones,
    task_assignments: asignaciones,
    profiles: [
      {
        id: DEMO_USER.id, email: DEMO_USER.email, full_name: "Administrador Demo", phone: null,
        role: "superadmin", avatar_url: null, is_active: true, created_at: creado, updated_at: creado,
      },
      ...empleados.map((e) => ({
        id: e.user_id, email: `${e.username}@empleados.ricuras.ec`, full_name: e.full_name, phone: null,
        role: "usuario", avatar_url: null, is_active: true, created_at: creado, updated_at: creado,
      })),
    ],
  };
}

/** Supervisora/admin de la demo: usuario "admin", contraseña "1234". */
export const DEMO_USER = { id: uuid(1, "ad"), email: "admin@empleados.ricuras.ec" };
export const DEMO_PASSWORD = "1234";
export const DEMO_COOKIE = "demo_usuario";

/** La base vive en globalThis para que no se borre cuando Next recarga módulos. */
function db(): Tablas {
  const g = globalThis as any;
  if (!g.__ricurasDemoDB) g.__ricurasDemoDB = generarDatos();
  return g.__ricurasDemoDB;
}

// ---------------------------------------------------------------------------
// Imitación mínima del cliente de Supabase (solo lo que usa el panel)
// ---------------------------------------------------------------------------

/** Compara fechas como instantes (los filtros usan -05:00 y los datos UTC). */
function comparar(a: any, b: any): number {
  if (typeof a === "string" && typeof b === "string" && a.includes("T") && b.includes("T")) {
    return Date.parse(a) - Date.parse(b);
  }
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Aplica el texto de select(): columnas y relaciones employees(...) / zones(...). */
function proyectar(fila: Fila, columnas: string): Fila {
  const tablas = db();
  const partes = columnas.match(/(\w+\([^)]*\)|[^,\s]+)/g) ?? ["*"];
  const salida: Fila = {};
  for (const p of partes) {
    const rel = p.match(/^(\w+)\(([^)]*)\)$/);
    if (rel) {
      const [, tabla, campos] = rel;
      const clave = tabla === "employees" ? "employee_id" : tabla === "zones" ? "zone_id" : `${tabla}_id`;
      const relacionada = (tablas[tabla] ?? []).find((r) => r.id === fila[clave]);
      salida[tabla] = relacionada ? proyectar(relacionada, campos) : null;
    } else if (p === "*") {
      Object.assign(salida, fila);
    } else {
      salida[p] = fila[p];
    }
  }
  return salida;
}

class Consulta implements PromiseLike<any> {
  private filtros: ((f: Fila) => boolean)[] = [];
  private orden: { col: string; asc: boolean }[] = [];
  private limite: number | null = null;
  private columnas: string | null = null;
  private opcionesConteo: { count?: string; head?: boolean } = {};
  private accion: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private datos: any = null;
  private unico: "single" | "maybe" | null = null;

  constructor(private tabla: string) {}

  select(columnas = "*", opciones: { count?: string; head?: boolean } = {}) {
    this.columnas = columnas;
    this.opcionesConteo = opciones;
    return this;
  }
  insert(datos: any) { this.accion = "insert"; this.datos = datos; return this; }
  upsert(datos: any) { this.accion = "upsert"; this.datos = datos; return this; }
  update(datos: any) { this.accion = "update"; this.datos = datos; return this; }
  delete() { this.accion = "delete"; return this; }

  eq(c: string, v: any) { this.filtros.push((f) => f[c] === v); return this; }
  neq(c: string, v: any) { this.filtros.push((f) => f[c] !== v); return this; }
  gte(c: string, v: any) { this.filtros.push((f) => comparar(f[c], v) >= 0); return this; }
  lte(c: string, v: any) { this.filtros.push((f) => comparar(f[c], v) <= 0); return this; }
  gt(c: string, v: any) { this.filtros.push((f) => comparar(f[c], v) > 0); return this; }
  lt(c: string, v: any) { this.filtros.push((f) => comparar(f[c], v) < 0); return this; }
  in(c: string, vs: any[]) { this.filtros.push((f) => vs.includes(f[c])); return this; }
  is(c: string, v: any) { this.filtros.push((f) => (f[c] ?? null) === v); return this; }
  order(col: string, op: { ascending?: boolean } = {}) {
    this.orden.push({ col, asc: op.ascending !== false });
    return this;
  }
  limit(n: number) { this.limite = n; return this; }
  single() { this.unico = "single"; return this; }
  maybeSingle() { this.unico = "maybe"; return this; }

  private ejecutar() {
    const tablas = db();
    const filas = (tablas[this.tabla] ??= []);
    const ahora = new Date().toISOString();
    let resultado: Fila[];

    if (this.accion === "insert" || this.accion === "upsert") {
      const nuevas = (Array.isArray(this.datos) ? this.datos : [this.datos]).map((d: Fila) => ({
        id: nuevoId(),
        created_at: ahora,
        ...(this.tabla === "employees" ? { updated_at: ahora, is_active: true, photo_url: null } : {}),
        ...(this.tabla === "attendance_records"
          ? { timestamp: ahora, status: "valido", rejection_reason: null, method: "manual" }
          : {}),
        ...d,
      }));
      if (this.accion === "upsert") {
        resultado = nuevas.map((n: Fila) => {
          const existente = filas.find((f) => f.id === n.id);
          if (existente) return Object.assign(existente, n);
          filas.push(n);
          return n;
        });
      } else {
        filas.push(...nuevas);
        resultado = nuevas;
      }
    } else {
      resultado = filas.filter((f) => this.filtros.every((fn) => fn(f)));
      if (this.accion === "update") {
        resultado.forEach((f) => Object.assign(f, this.datos, f.updated_at ? { updated_at: ahora } : {}));
      } else if (this.accion === "delete") {
        tablas[this.tabla] = filas.filter((f) => !resultado.includes(f));
      }
    }

    if (this.orden.length) {
      resultado = [...resultado].sort((a, b) => {
        for (const o of this.orden) {
          const c = comparar(a[o.col], b[o.col]);
          if (c !== 0) return o.asc ? c : -c;
        }
        return 0;
      });
    }
    if (this.limite != null) resultado = resultado.slice(0, this.limite);

    const total = resultado.length;
    if (this.opcionesConteo.head) return { data: null, count: total, error: null };

    // Sin select() tras insert/update/delete, Supabase no devuelve filas
    const devolverFilas = this.accion === "select" || this.columnas !== null;
    let data: any = devolverFilas ? resultado.map((f) => proyectar(f, this.columnas ?? "*")) : null;

    if (this.unico) {
      if (data?.length === 1) data = data[0];
      else if (this.unico === "maybe" && (!data || data.length === 0)) data = null;
      else return { data: null, count: null, error: { message: "No se encontró la fila", code: "PGRST116" } };
    }
    return { data, count: this.opcionesConteo.count ? total : null, error: null };
  }

  then<A = any, B = never>(ok?: ((v: any) => A | PromiseLike<A>) | null, err?: ((e: any) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.ejecutar()).then(ok, err);
  }
}

/** Lee la cookie de la demo en el navegador. */
function cookieNavegador(): string | undefined {
  if (typeof document === "undefined") return undefined;
  return document.cookie.split("; ").find((c) => c.startsWith(`${DEMO_COOKIE}=`))?.split("=")[1];
}

function ponerCookie(valor: string) {
  if (typeof document !== "undefined") document.cookie = `${DEMO_COOKIE}=${valor}; path=/; max-age=2592000`;
}

/**
 * Cliente falso con la misma forma que el de Supabase.
 * El usuario conectado sale de la cookie "demo_usuario":
 *  - sin cookie → admin (para que el panel abra directo, como antes)
 *  - "anon"     → nadie (cerró sesión)
 *  - un id      → ese usuario (empleado o admin)
 */
export function crearClienteDemo(cookie?: string): any {
  const valor = cookie ?? cookieNavegador();
  const tablas = db();
  const contrasenas: Record<string, string> = ((globalThis as any).__ricurasDemoPass ??= {});
  const perfil = valor === "anon" ? null : tablas.profiles.find((p) => p.id === (valor ?? DEMO_USER.id));
  const usuario = perfil ? { id: perfil.id, email: perfil.email } : null;

  return {
    from: (tabla: string) => new Consulta(tabla),
    auth: {
      getUser: async () => ({ data: { user: usuario }, error: null }),
      getSession: async () => ({ data: { session: usuario ? { user: usuario } : null }, error: null }),
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        // En el navegador se valida en el servidor de la demo (ahí viven las cuentas)
        if (typeof window !== "undefined") {
          const res = await fetch("/api/demo/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
          });
          const json = await res.json();
          if (!res.ok) return { data: { user: null, session: null }, error: { message: json.error } };
          return { data: { user: json.user, session: {} }, error: null };
        }
        const p = tablas.profiles.find((x) => x.email === email?.toLowerCase());
        if (!p || password !== (contrasenas[p.id] ?? DEMO_PASSWORD)) {
          return { data: { user: null, session: null }, error: { message: "Usuario o contraseña incorrectos." } };
        }
        ponerCookie(p.id);
        return { data: { user: { id: p.id, email: p.email }, session: {} }, error: null };
      },
      signOut: async () => {
        ponerCookie("anon");
        return { error: null };
      },
      admin: {
        // Crear cuenta de empleado (en la demo solo se guarda el correo y la contraseña)
        createUser: async ({ email, password }: { email: string; password: string }) => {
          if (tablas.profiles.some((x) => x.email === email)) {
            return { data: { user: null }, error: { message: "Ese usuario ya existe." } };
          }
          const id = nuevoId();
          contrasenas[id] = password;
          tablas.profiles.push({ id, email, role: "usuario", is_active: true, created_at: new Date().toISOString() });
          return { data: { user: { id, email } }, error: null };
        },
        updateUserById: async (id: string, { password }: { password?: string }) => {
          if (password) contrasenas[id] = password;
          return { data: { user: { id } }, error: null };
        },
      },
    },
    storage: {
      from: () => ({
        // En la demo la foto tomada con la cámara no se sube a ningún lado
        upload: async (path: string) => ({ data: { path }, error: null }),
        createSignedUrl: async () => ({ data: null, error: { message: "Sin fotos en modo demo" } }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
      }),
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
  };
}

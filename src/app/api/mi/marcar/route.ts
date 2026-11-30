import { NextResponse } from "next/server";
import { z } from "zod";
import { requireEmpleado } from "@/lib/empleado-actual";
import { localPorEtiqueta, nfcActivo, revisarUbicacion, RADIO_M } from "@/lib/geocerca";
import { agruparPorJornada, resumirJornada } from "@/lib/jornada";
import { fechaEC, hoyEC } from "@/lib/fecha";

/** Horas máximas de un tramo abierto: si pasó más, la llegada se considera de otro día. */
const MAX_TRAMO_HORAS = 18;

/**
 * GET /api/mi/marcar
 * Marcaciones del día de trabajo actual del empleado conectado + su resumen.
 */
export async function GET() {
  const { error, admin, empleado } = await requireEmpleado();
  if (error) return error;

  // Últimas 36 h para incluir una llegada de ayer que siga abierta
  const desde = new Date(Date.now() - 36 * 3600_000).toISOString();
  const { data, error: dbError } = await admin
    .from("attendance_records")
    .select("id, record_type, timestamp")
    .eq("employee_id", empleado.id)
    .eq("status", "valido")
    .gte("timestamp", desde)
    .order("timestamp", { ascending: true });
  if (dbError) return NextResponse.json({ error: "No se pudieron cargar tus marcaciones." }, { status: 500 });

  const grupos = agruparPorJornada(data ?? [], fechaEC);
  // Día actual: el de hoy, o el de ayer si quedó un tramo abierto (salida después de medianoche)
  const hoy = hoyEC();
  const fechas = Array.from(grupos.keys()).sort();
  const ultima = fechas[fechas.length - 1];
  const abiertaAyer = ultima && ultima !== hoy && resumirJornada(grupos.get(ultima)!).enCurso;
  const fecha = abiertaAyer ? ultima : hoy;
  const marcas = grupos.get(fecha) ?? [];

  const { data: solicitud } = await admin
    .from("overtime_requests")
    .select("id, minutes, reason, status, review_note")
    .eq("employee_id", empleado.id)
    .eq("work_date", fecha)
    .maybeSingle();

  return NextResponse.json({
    empleado: { nombre: empleado.full_name, cargo: empleado.position },
    fecha,
    marcas,
    resumen: resumirJornada(marcas),
    solicitud: solicitud ?? null,
    // true → no hay botón: se marca tocando la etiqueta NFC del local
    soloNfc: nfcActivo(),
  });
}

const marcarSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  precision: z.number().min(0).optional(),
  /** Código de la etiqueta NFC (viene del enlace /marcar?nfc=...). */
  etiqueta: z.string().max(100).optional(),
});

/**
 * POST /api/mi/marcar  { latitude, longitude, precision, etiqueta? }
 * Guarda una LLEGADA o una SALIDA con la hora del servidor.
 * El tipo lo decide el servidor (alterna con la última marcación válida).
 * Si hay etiquetas NFC configuradas, la marca solo vale con el código de una etiqueta.
 */
export async function POST(request: Request) {
  const { error, admin, empleado } = await requireEmpleado();
  if (error) return error;

  const parsed = marcarSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Activa la ubicación del celular para poder marcar." }, { status: 400 });
  }
  const { latitude, longitude, precision, etiqueta } = parsed.data;

  // Etiqueta NFC: ¿de qué local es? (si hay etiquetas configuradas, es obligatoria)
  const localEtiqueta = etiqueta ? localPorEtiqueta(etiqueta) : null;
  if (etiqueta && !localEtiqueta) {
    return NextResponse.json({ error: "Esta etiqueta no es del restaurante. Usa la etiqueta del local." }, { status: 400 });
  }
  if (!localEtiqueta && nfcActivo()) {
    return NextResponse.json({ error: "Para marcar, acerca tu celular a la etiqueta NFC del local." }, { status: 400 });
  }

  // ¿Qué toca ahora? Si la última válida es una llegada reciente → salida; si no → llegada
  const { data: ultima } = await admin
    .from("attendance_records")
    .select("record_type, timestamp")
    .eq("employee_id", empleado.id)
    .eq("status", "valido")
    .order("timestamp", { ascending: false })
    .limit(1)
    .maybeSingle();

  const ahora = new Date();
  if (ultima && ahora.getTime() - Date.parse(ultima.timestamp) < 60_000) {
    return NextResponse.json({ error: "Ya marcaste hace un momento. Espera un minuto." }, { status: 429 });
  }
  const tramoAbierto =
    ultima?.record_type === "entrada" && ahora.getTime() - Date.parse(ultima.timestamp) < MAX_TRAMO_HORAS * 3600_000;
  const tipo = tramoAbierto ? "salida" : "entrada";

  // Geocerca: lejos del local → se guarda como RECHAZADO (queda constancia) y se avisa
  const geo = revisarUbicacion(latitude, longitude, precision, localEtiqueta ?? undefined);
  const base = {
    employee_id: empleado.id,
    record_type: tipo,
    method: "app",
    timestamp: ahora.toISOString(),
    latitude,
    longitude,
    photo_url: null,
    registered_by: null,
  };

  if (!geo.dentro) {
    await admin.from("attendance_records").insert({
      ...base,
      status: "rechazado",
      rejection_reason: `Fuera del local: a ${geo.distancia} m de ${geo.local} (máximo ${RADIO_M} m)`,
    });
    return NextResponse.json(
      { error: `Estás a ${geo.distancia} m del local ${geo.local}. Debes estar en el restaurante para marcar.` },
      { status: 403 }
    );
  }

  const { error: dbError } = await admin.from("attendance_records").insert({
    ...base,
    status: "valido",
    rejection_reason: null,
    notes: [
      geo.local ? `Local: ${geo.local}${geo.distancia !== null ? ` (${geo.distancia} m)` : ""}` : null,
      localEtiqueta ? "Etiqueta NFC" : null,
    ].filter(Boolean).join(" · ") || null,
  });
  if (dbError) {
    console.error("DB error:", dbError);
    return NextResponse.json({ error: "No se pudo guardar. Intenta de nuevo." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, tipo, hora: ahora.toISOString(), local: geo.local });
}

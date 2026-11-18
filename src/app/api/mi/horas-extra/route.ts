import { NextResponse } from "next/server";
import { z } from "zod";
import { requireEmpleado } from "@/lib/empleado-actual";
import { agruparPorJornada, resumirJornada, MIN_EXTRA_MINUTOS } from "@/lib/jornada";
import { fechaEC, hoyEC } from "@/lib/fecha";

/** Días hacia atrás en los que todavía se puede pedir una hora extra. */
const DIAS_PARA_PEDIR = 7;

/** GET /api/mi/horas-extra → historial de solicitudes del empleado conectado. */
export async function GET() {
  const { error, admin, empleado } = await requireEmpleado();
  if (error) return error;

  const { data, error: dbError } = await admin
    .from("overtime_requests")
    .select("id, work_date, minutes, reason, status, review_note, created_at")
    .eq("employee_id", empleado.id)
    .order("work_date", { ascending: false })
    .limit(30);
  if (dbError) return NextResponse.json({ error: "No se pudo cargar tu historial." }, { status: 500 });
  return NextResponse.json({ data: data ?? [] });
}

const pedirSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  motivo: z.string().trim().min(3, "Escribe el motivo").max(300),
});

/**
 * POST /api/mi/horas-extra  { fecha, motivo }
 * El empleado envía su hora extra a la supervisora. Los minutos NO los manda
 * el celular: el servidor los calcula con las marcaciones de ese día.
 */
export async function POST(request: Request) {
  const { error, admin, empleado } = await requireEmpleado();
  if (error) return error;

  const parsed = pedirSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
  }
  const { fecha, motivo } = parsed.data;

  const diasAtras = (Date.parse(`${hoyEC()}T12:00:00Z`) - Date.parse(`${fecha}T12:00:00Z`)) / 86400_000;
  if (diasAtras < 0 || diasAtras > DIAS_PARA_PEDIR) {
    return NextResponse.json({ error: `Solo puedes pedir horas extra de los últimos ${DIAS_PARA_PEDIR} días.` }, { status: 400 });
  }

  const { data: existente } = await admin
    .from("overtime_requests")
    .select("id, status")
    .eq("employee_id", empleado.id)
    .eq("work_date", fecha)
    .maybeSingle();
  if (existente) {
    return NextResponse.json({ error: "Ya enviaste la hora extra de ese día." }, { status: 409 });
  }

  // Marcaciones de ese día de trabajo (se amplía 1 día por la salida después de medianoche)
  const desde = new Date(Date.parse(`${fecha}T00:00:00-05:00`)).toISOString();
  const hasta = new Date(Date.parse(`${fecha}T00:00:00-05:00`) + 2 * 86400_000).toISOString();
  const { data: marcas } = await admin
    .from("attendance_records")
    .select("record_type, timestamp")
    .eq("employee_id", empleado.id)
    .eq("status", "valido")
    .gte("timestamp", desde)
    .lt("timestamp", hasta)
    .order("timestamp", { ascending: true });

  const resumen = resumirJornada(agruparPorJornada(marcas ?? [], fechaEC).get(fecha) ?? []);
  if (resumen.enCurso) {
    return NextResponse.json({ error: "Primero marca tu salida para calcular la hora extra." }, { status: 400 });
  }
  if (resumen.minutosExtra < MIN_EXTRA_MINUTOS) {
    return NextResponse.json(
      { error: `Ese día no pasaste de la meta (o fueron menos de ${MIN_EXTRA_MINUTOS} min).` },
      { status: 400 }
    );
  }

  const { data, error: dbError } = await admin
    .from("overtime_requests")
    .insert({
      employee_id: empleado.id,
      work_date: fecha,
      minutes: resumen.minutosExtra,
      reason: motivo,
      status: "pendiente",
    })
    .select()
    .single();
  if (dbError) {
    console.error("DB error:", dbError);
    return NextResponse.json({ error: "No se pudo enviar. Intenta de nuevo." }, { status: 500 });
  }
  return NextResponse.json({ data }, { status: 201 });
}

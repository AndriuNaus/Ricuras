import { NextResponse } from "next/server";
import { requireEmpleado } from "@/lib/empleado-actual";
import { agruparPorJornada, resumirJornada, MIN_EXTRA_MINUTOS } from "@/lib/jornada";
import { fechaEC, hoyEC } from "@/lib/fecha";

/** Días hacia atrás y hacia adelante que ve el empleado. */
const DIAS_ATRAS = 7;
const DIAS_ADELANTE = 7;

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * GET /api/mi/semana
 * Horario del empleado conectado (lo que se programó desde el mensaje de WhatsApp)
 * y lo que trabajó cada día: de hace 7 días hasta dentro de 7 días.
 * También dice qué días puede pedir hora extra.
 */
export async function GET() {
  const { error, admin, empleado } = await requireEmpleado();
  if (error) return error;

  const hoy = hoyEC();
  const desde = sumarDias(hoy, -DIAS_ATRAS);
  const hasta = sumarDias(hoy, DIAS_ADELANTE);

  const [turnos, marcas, solicitudes] = await Promise.all([
    admin
      .from("task_assignments")
      .select("assignment_date, start_time, end_time, is_day_off, notes, zones(name)")
      .eq("employee_id", empleado.id)
      .gte("assignment_date", desde)
      .lte("assignment_date", hasta)
      .order("assignment_date", { ascending: true }),
    admin
      .from("attendance_records")
      .select("record_type, timestamp")
      .eq("employee_id", empleado.id)
      .eq("status", "valido")
      .gte("timestamp", new Date(`${desde}T00:00:00-05:00`).toISOString())
      .order("timestamp", { ascending: true }),
    admin
      .from("overtime_requests")
      .select("work_date, minutes, reason, status, review_note")
      .eq("employee_id", empleado.id)
      .gte("work_date", desde),
  ]);

  const grupos = agruparPorJornada(marcas.data ?? [], fechaEC);
  const pedidas = new Map((solicitudes.data ?? []).map((s: { work_date: string }) => [s.work_date, s]));

  const dias = [];
  for (let i = -DIAS_ATRAS; i <= DIAS_ADELANTE; i++) {
    const fecha = sumarDias(hoy, i);
    const turno = (turnos.data ?? []).find((t: { assignment_date: string }) => t.assignment_date === fecha) as
      | { start_time: string | null; is_day_off: boolean; notes: string | null; zones: { name: string } | null }
      | undefined;
    const delDia = grupos.get(fecha) ?? [];
    const r = delDia.length ? resumirJornada(delDia) : null;
    const solicitud = pedidas.get(fecha) ?? null;

    dias.push({
      fecha,
      esHoy: fecha === hoy,
      programado: turno
        ? {
            libre: Boolean(turno.is_day_off),
            entrada: turno.start_time ? String(turno.start_time).slice(0, 5) : null,
            local: turno.zones?.name ?? (turno.notes?.split(" · ")[0] || null),
          }
        : null,
      trabajado: r
        ? { minutos: r.minutosTrabajados, cumplio: r.cumplio, enCurso: r.enCurso, extra: r.minutosExtra, marcas: delDia.length }
        : null,
      solicitud,
      // Puede pedir hora extra: día ya terminado, pasó de la meta y aún no la envió
      puedePedirExtra: Boolean(r && !r.enCurso && r.minutosExtra >= MIN_EXTRA_MINUTOS && !solicitud && fecha <= hoy),
    });
  }

  return NextResponse.json({ hoy, dias });
}

import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requireAdmin, authErrorResponse } from "@/lib/auth";
import { agruparPorJornada, resumirJornada, HORAS_META, HORAS_TRABAJO, HORAS_LIMPIEZA } from "@/lib/jornada";
import { fechaEC, hoyEC, ultimoDiaMes, ZONA_HORARIA } from "@/lib/fecha";

/**
 * GET /api/reportes/excel?month=YYYY-MM
 * Descarga el Excel del mes con tres hojas:
 *  - Resumen:      por empleado (días, cumplimiento, horas extra aprobadas)
 *  - Asistencia:   cada día de cada empleado con sus marcaciones y si cumplió la meta
 *  - Horas extra:  solo las APROBADAS por la supervisora, con su fecha
 */

const VERDE = "FF024B38";
const DORADO = "FFCAA256";
const FUENTE = "Arial";

interface Marca { employee_id: string; record_type: "entrada" | "salida"; timestamp: string; }
interface EmpleadoFila { id: string; full_name: string; position: string; is_active: boolean; }
interface PerfilFila { id: string; full_name: string | null; email: string | null; }
interface TurnoFila { employee_id: string; assignment_date: string; start_time: string | null; is_day_off: boolean | null; }
interface ExtraFila {
  employee_id: string; work_date: string; minutes: number; reason: string; status: string;
  reviewed_by: string | null; reviewed_at: string | null; review_note: string | null;
}

/** Hora de Ecuador como fracción del día (lo que Excel entiende como hora). */
function horaExcel(iso: string): number {
  const [h, m] = new Date(iso)
    .toLocaleTimeString("en-GB", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hour12: false })
    .split(":")
    .map(Number);
  return (h * 60 + m) / 1440;
}

/** "2026-10-05" → fecha de Excel (sin desfase de zona horaria). */
function fechaExcel(f: string): Date {
  const [y, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function encabezado(ws: ExcelJS.Worksheet, fila: number, titulos: string[], anchos: number[]) {
  const r = ws.getRow(fila);
  titulos.forEach((t, i) => {
    const c = r.getCell(i + 1);
    c.value = t;
    c.font = { name: FUENTE, bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    ws.getColumn(i + 1).width = anchos[i];
  });
  r.height = 32;
}

function titulo(ws: ExcelJS.Worksheet, texto: string, sub: string) {
  ws.getCell("A1").value = texto;
  ws.getCell("A1").font = { name: FUENTE, bold: true, size: 14, color: { argb: VERDE } };
  ws.getCell("A2").value = sub;
  ws.getCell("A2").font = { name: FUENTE, italic: true, size: 9, color: { argb: "FF666666" } };
}

export async function GET(request: Request) {
  const { supabase, error } = await requireAdmin();
  if (error) return authErrorResponse(error);

  const mes = new URL(request.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(mes)) return NextResponse.json({ error: "Mes inválido (YYYY-MM)" }, { status: 400 });
  const desde = `${mes}-01`;
  const hasta = ultimoDiaMes(mes);

  // Marcaciones del mes (+1 día al final por las salidas después de medianoche)
  const inicio = new Date(`${desde}T00:00:00-05:00`).toISOString();
  const fin = new Date(Date.parse(`${hasta}T00:00:00-05:00`) + 2 * 86400_000).toISOString();

  const [emp, marc, turnos, extras, perfiles] = await Promise.all([
    supabase.from("employees").select("id, full_name, position, is_active").order("full_name", { ascending: true }),
    supabase
      .from("attendance_records")
      .select("employee_id, record_type, timestamp")
      .eq("status", "valido")
      .gte("timestamp", inicio)
      .lt("timestamp", fin)
      .order("timestamp", { ascending: true }),
    supabase
      .from("task_assignments")
      .select("employee_id, assignment_date, start_time, is_day_off")
      .gte("assignment_date", desde)
      .lte("assignment_date", hasta),
    supabase
      .from("overtime_requests")
      .select("employee_id, work_date, minutes, reason, status, reviewed_by, reviewed_at, review_note")
      .gte("work_date", desde)
      .lte("work_date", hasta)
      .order("work_date", { ascending: true }),
    supabase.from("profiles").select("id, full_name, email"),
  ]);

  if (emp.error || marc.error) {
    console.error("DB error:", emp.error ?? marc.error);
    return NextResponse.json({ error: "No se pudieron leer los datos del mes." }, { status: 500 });
  }

  const empleados = (emp.data ?? []) as EmpleadoFila[];
  const nombre = new Map(empleados.map((e) => [e.id, e.full_name as string]));
  const nombrePerfil = new Map(((perfiles.data ?? []) as PerfilFila[]).map((p) => [p.id, p.full_name || p.email || "—"]));
  // Si la tabla de horas extra aún no existe (migración 003 sin correr) se sigue sin ella
  const solicitudes = (extras.error ? [] : extras.data ?? []) as ExtraFila[];

  // Turno programado (hora de entrada del mensaje de WhatsApp) por empleado y día
  const programado = new Map<string, { entrada: string | null; libre: boolean }>();
  for (const t of (turnos.data ?? []) as TurnoFila[]) {
    programado.set(`${t.employee_id}|${t.assignment_date}`, {
      entrada: t.start_time ? String(t.start_time).slice(0, 5) : null,
      libre: Boolean(t.is_day_off),
    });
  }

  // Marcaciones agrupadas por empleado y por día de trabajo
  const porEmpleado = new Map<string, Marca[]>();
  for (const m of (marc.data ?? []) as Marca[]) {
    porEmpleado.set(m.employee_id, [...(porEmpleado.get(m.employee_id) ?? []), m]);
  }

  // ------------------------------------------------------------------ Libro
  const wb = new ExcelJS.Workbook();
  wb.creator = "Ricuras de Sal y Dulce";
  wb.calcProperties.fullCalcOnLoad = true; // Excel recalcula el Resumen al abrir

  const nombreMes = new Date(`${desde}T12:00:00`).toLocaleDateString("es-EC", { month: "long", year: "numeric" });
  const resumen = wb.addWorksheet("Resumen", { views: [{ state: "frozen", xSplit: 1, ySplit: 4 }] });
  const asis = wb.addWorksheet("Asistencia", { views: [{ state: "frozen", xSplit: 2, ySplit: 3 }] });
  const hx = wb.addWorksheet("Horas extra", { views: [{ state: "frozen", ySplit: 3 }] });

  // ------------------------------------------------------------------ Asistencia
  titulo(asis, `Asistencia — ${nombreMes}`,
    `Meta diaria: ${HORAS_META} h en el local (${HORAS_TRABAJO} h de trabajo + ${HORAS_LIMPIEZA} h de limpieza). Horas = suma real de los tramos.`);
  encabezado(asis, 3,
    ["Fecha", "Empleado", "Entrada programada", "Llegada", "Salida a descanso", "Regreso", "Salida final",
      "Otras marcaciones", "Horas en el local", "Meta (h)", "Diferencia (h)", "¿Cumplió?", "Estado"],
    [11, 22, 11, 9, 10, 9, 10, 16, 10, 8, 10, 10, 18]);

  const hoy = hoyEC();
  const filasAsis: { fecha: string; empleado: string; valores: (string | number | Date | null)[]; estado: string }[] = [];
  for (const e of empleados) {
    const grupos = agruparPorJornada(porEmpleado.get(e.id) ?? [], fechaEC);
    // Días del mes con marcaciones o con turno programado
    const dias = new Set<string>(Array.from(grupos.keys()).filter((f) => f >= desde && f <= hasta));
    programado.forEach((_, clave) => {
      const [id, f] = clave.split("|");
      if (id === e.id) dias.add(f);
    });

    for (const f of Array.from(dias).sort()) {
      const marcas = grupos.get(f) ?? [];
      // Días que todavía no pasan (o hoy sin marcar aún): no son falta, se omiten
      if (marcas.length === 0 && f >= hoy) continue;
      const plan = programado.get(`${e.id}|${f}`);
      const r = resumirJornada(marcas);
      const horas = Math.round((r.minutosTrabajados / 60) * 100) / 100;
      const estado =
        marcas.length === 0
          ? plan?.libre ? "LIBRE" : "FALTA"
          : r.enCurso ? (f === hoy ? "EN CURSO" : "FALTA MARCACIÓN")
          : r.cumplio ? "CUMPLIÓ" : "NO CUMPLIÓ";
      if (estado === "LIBRE") continue; // los días libres no se listan
      const t = (i: number) => (marcas[i] ? horaExcel(marcas[i].timestamp) : null);
      const otras = marcas.slice(4).map((m) => `${m.record_type === "entrada" ? "Llegada" : "Salida"} ${new Date(m.timestamp).toLocaleTimeString("es-EC", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit" })}`).join(", ");
      const completo = marcas.length > 0 && !r.enCurso;
      filasAsis.push({
        fecha: f,
        empleado: e.full_name,
        estado,
        valores: [
          fechaExcel(f), e.full_name,
          plan?.entrada ? (Number(plan.entrada.slice(0, 2)) * 60 + Number(plan.entrada.slice(3))) / 1440 : null,
          t(0), t(1), t(2), t(3), otras || null,
          completo ? horas : null, HORAS_META,
          completo ? Math.round((horas - HORAS_META) * 100) / 100 : null,
          completo ? (r.cumplio ? "SÍ" : "NO") : null,
          estado,
        ],
      });
    }
  }
  filasAsis.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.empleado.localeCompare(b.empleado));
  const COLOR_ESTADO: Record<string, string> = {
    "CUMPLIÓ": "FF008000", "NO CUMPLIÓ": "FFC00000", "FALTA": "FFC55A11", "FALTA MARCACIÓN": "FFC55A11",
  };
  filasAsis.forEach((fila, i) => {
    const r = asis.getRow(4 + i);
    r.values = fila.valores;
    r.font = { name: FUENTE, size: 10 };
    r.getCell(1).numFmt = "dd/mm/yyyy";
    [3, 4, 5, 6, 7].forEach((c) => (r.getCell(c).numFmt = "hh:mm"));
    r.getCell(9).numFmt = "0.00";
    r.getCell(11).numFmt = "+0.00;-0.00;0.00";
    r.getCell(13).font = { name: FUENTE, size: 10, bold: true, color: { argb: COLOR_ESTADO[fila.estado] ?? "FF000000" } };
    if (fila.estado !== "CUMPLIÓ") {
      r.getCell(12).font = { name: FUENTE, size: 10, bold: true, color: { argb: "FFC00000" } };
    }
  });
  const finAsis = 3 + Math.max(filasAsis.length, 1);
  asis.autoFilter = { from: "A3", to: `M${finAsis}` };

  // ------------------------------------------------------------------ Horas extra (aprobadas)
  titulo(hx, `Horas extra aprobadas — ${nombreMes}`,
    "Solo las que la supervisora ACEPTÓ. Tiempo por encima de la meta del día, calculado con las marcaciones.");
  encabezado(hx, 3, ["Fecha", "Empleado", "Tiempo extra", "Horas (decimal)", "Motivo del empleado", "Aprobada por", "Fecha de aprobación", "Nota"],
    [11, 22, 11, 11, 40, 20, 14, 30]);
  const aprobadas = solicitudes.filter((s) => s.status === "aprobada");
  aprobadas.forEach((s, i) => {
    const r = hx.getRow(4 + i);
    r.values = [
      fechaExcel(s.work_date), nombre.get(s.employee_id) ?? "—",
      s.minutes / 1440, Math.round((s.minutes / 60) * 100) / 100,
      s.reason, s.reviewed_by ? nombrePerfil.get(s.reviewed_by) ?? "—" : "—",
      s.reviewed_at ? fechaExcel(fechaEC(s.reviewed_at)) : null, s.review_note ?? null,
    ];
    r.font = { name: FUENTE, size: 10 };
    r.getCell(1).numFmt = "dd/mm/yyyy";
    r.getCell(3).numFmt = "[h]:mm";
    r.getCell(4).numFmt = "0.00";
    r.getCell(5).alignment = { wrapText: true, vertical: "top" };
    r.getCell(7).numFmt = "dd/mm/yyyy";
  });
  const finHx = 3 + Math.max(aprobadas.length, 1);
  if (aprobadas.length === 0) hx.getCell("A4").value = "No hay horas extra aprobadas en este mes.";
  const totHx = hx.getRow(finHx + 1);
  totHx.getCell(2).value = "TOTAL";
  totHx.getCell(3).value = { formula: `SUM(C4:C${finHx})` };
  totHx.getCell(3).numFmt = "[h]:mm";
  totHx.getCell(4).value = { formula: `SUM(D4:D${finHx})` };
  totHx.getCell(4).numFmt = "0.00";
  totHx.font = { name: FUENTE, size: 10, bold: true };

  // ------------------------------------------------------------------ Resumen (fórmulas)
  titulo(resumen, `Resumen de asistencia — ${nombreMes}`,
    `Ricuras de Sal y Dulce · Generado el ${new Date().toLocaleString("es-EC", { timeZone: ZONA_HORARIA })}. Calculado desde las hojas Asistencia y Horas extra.`);
  encabezado(resumen, 4,
    ["Empleado", "Días trabajados", "Cumplió la meta", "No cumplió", "Faltas", "Falta una marcación",
      "Horas en el local", "% días que cumplió", "Horas extra aprobadas", "Horas extra pendientes de revisar"],
    [24, 11, 11, 10, 8, 12, 12, 11, 13, 14]);
  const A = `Asistencia!$B$4:$B$${finAsis}`;
  const E = `Asistencia!$M$4:$M$${finAsis}`;
  const conActividad = empleados.filter((e) => e.is_active || filasAsis.some((f) => f.empleado === e.full_name));
  conActividad.forEach((e, i) => {
    const n = 5 + i;
    const pendientes = solicitudes.filter((s) => s.employee_id === e.id && s.status === "pendiente").length;
    const r = resumen.getRow(n);
    r.values = [
      e.full_name,
      { formula: `C${n}+D${n}+F${n}` },
      { formula: `COUNTIFS(${A},$A${n},${E},"CUMPLIÓ")` },
      { formula: `COUNTIFS(${A},$A${n},${E},"NO CUMPLIÓ")` },
      { formula: `COUNTIFS(${A},$A${n},${E},"FALTA")` },
      { formula: `COUNTIFS(${A},$A${n},${E},"FALTA MARCACIÓN")` },
      { formula: `SUMIFS(Asistencia!$I$4:$I$${finAsis},${A},$A${n})` },
      { formula: `IF((C${n}+D${n})=0,0,C${n}/(C${n}+D${n}))` },
      { formula: `SUMIFS('Horas extra'!$D$4:$D$${finHx},'Horas extra'!$B$4:$B$${finHx},$A${n})` },
      pendientes,
    ];
    r.font = { name: FUENTE, size: 10 };
    r.getCell(1).font = { name: FUENTE, size: 10, bold: true };
    r.getCell(7).numFmt = "0.0";
    r.getCell(8).numFmt = "0%";
    r.getCell(9).numFmt = "0.00";
  });
  const tot = 5 + conActividad.length;
  const rt = resumen.getRow(tot);
  rt.getCell(1).value = "TOTAL";
  for (let c = 2; c <= 10; c++) {
    const L = String.fromCharCode(64 + c);
    rt.getCell(c).value = c === 8
      ? { formula: `IF((C${tot}+D${tot})=0,0,C${tot}/(C${tot}+D${tot}))` }
      : { formula: `SUM(${L}5:${L}${tot - 1})` };
    rt.getCell(c).numFmt = resumen.getRow(5).getCell(c).numFmt;
  }
  rt.eachCell((c) => {
    c.font = { name: FUENTE, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } };
  });
  resumen.getCell(`A${tot + 2}`).value =
    "Horas extra: solo cuentan las aprobadas por la supervisora. Las pendientes se muestran para que se revisen en el panel.";
  resumen.getCell(`A${tot + 2}`).font = { name: FUENTE, italic: true, size: 9, color: { argb: "FF666666" } };
  resumen.getRow(4).getCell(9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: DORADO } };

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Asistencia_Ricuras_${mes}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

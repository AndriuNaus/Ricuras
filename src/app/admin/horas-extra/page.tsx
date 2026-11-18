"use client";

/**
 * Horas extra (supervisora).
 * Los empleados envían desde su celular el tiempo que trabajaron por encima de la
 * meta del día, con un motivo. Aquí se aceptan o se rechazan. Solo las aceptadas
 * se cuentan en el reporte del mes.
 */

import { useCallback, useEffect, useState } from "react";
import { Check, Hourglass, Loader2, X } from "lucide-react";
import { formatoHoras } from "@/lib/jornada";

interface Solicitud {
  id: string;
  work_date: string;
  minutes: number;
  reason: string;
  status: "pendiente" | "aprobada" | "rechazada";
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  employees: { full_name: string; position: string } | null;
}

type Filtro = "pendiente" | "aprobada" | "rechazada" | "todas";

const fechaCorta = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString("es-EC", { weekday: "short", day: "2-digit", month: "short" });

/** Avisa al menú lateral que cambió el número de pendientes. */
const avisarMenu = () => window.dispatchEvent(new Event("horas-extra-cambio"));

export default function HorasExtraPage() {
  const [filtro, setFiltro] = useState<Filtro>("pendiente");
  const [lista, setLista] = useState<Solicitud[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const qs = filtro === "todas" ? "" : `?estado=${filtro}`;
      const res = await fetch(`/api/horas-extra${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setLista(json.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar.");
    } finally {
      setCargando(false);
    }
  }, [filtro]);

  useEffect(() => { cargar(); }, [cargar]);

  const decidir = async (id: string, estado: "aprobada" | "rechazada") => {
    setGuardando(id);
    try {
      const res = await fetch("/api/horas-extra", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, estado, nota: notas[id] ?? null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      // En "pendientes" la fila desaparece; en las otras vistas se actualiza
      setLista((prev) => (filtro === "pendiente" ? prev.filter((s) => s.id !== id) : prev.map((s) => (s.id === id ? json.data : s))));
      avisarMenu();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(null);
    }
  };

  const totalAprobado = lista.filter((s) => s.status === "aprobada").reduce((t, s) => t + s.minutes, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-brand-latte-border">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-brand-espresso">Horas extra</h1>
          <p className="text-xs sm:text-sm text-brand-espresso/70 mt-0.5">
            Tiempo que cada empleado trabajó por encima de la meta del día (9 h + 1 h de limpieza). Solo las aprobadas cuentan en el reporte.
          </p>
        </div>
        <div className="inline-flex p-1 rounded-xl bg-brand-latte border border-brand-latte-border">
          {(["pendiente", "aprobada", "rechazada", "todas"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold transition-all ${filtro === f ? "bg-white text-brand-espresso shadow-sm" : "text-brand-espresso/60"}`}
            >
              {f === "pendiente" ? "Pendientes" : f === "aprobada" ? "Aprobadas" : f === "rechazada" ? "Rechazadas" : "Todas"}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

      {filtro !== "pendiente" && filtro !== "rechazada" && lista.length > 0 && (
        <p className="text-sm text-brand-espresso/80">
          Total aprobado en la lista: <strong>{formatoHoras(totalAprobado)}</strong>
        </p>
      )}

      {cargando ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-brand-terracotta" /></div>
      ) : lista.length === 0 ? (
        <div className="rounded-3xl bg-white border border-brand-latte-border p-10 text-center text-sm text-brand-espresso/60">
          <Hourglass className="w-8 h-8 mx-auto mb-3 text-brand-espresso/30" />
          {filtro === "pendiente" ? "No hay horas extra por revisar." : "No hay registros."}
        </div>
      ) : (
        <ul className="space-y-3">
          {lista.map((s) => (
            <li key={s.id} className="rounded-2xl bg-white border border-brand-latte-border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-bold text-brand-espresso">{s.employees?.full_name ?? "Empleado"}</span>
                  <span className="text-xs text-brand-espresso/60 capitalize">{fechaCorta(s.work_date)}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-brand-latte text-sm font-bold text-brand-espresso">+{formatoHoras(s.minutes)}</span>
                </div>
                <p className="text-sm text-brand-espresso/80 mt-1.5">“{s.reason}”</p>
                {s.status !== "pendiente" && (
                  <p className={`text-xs mt-1.5 font-semibold ${s.status === "aprobada" ? "text-emerald-700" : "text-red-700"}`}>
                    {s.status === "aprobada" ? "Aprobada" : "Rechazada"}
                    {s.review_note ? ` · ${s.review_note}` : ""}
                  </p>
                )}
              </div>

              {s.status === "pendiente" && (
                <div className="flex flex-col sm:flex-row gap-2 lg:w-[420px]">
                  <input
                    value={notas[s.id] ?? ""}
                    onChange={(e) => setNotas((n) => ({ ...n, [s.id]: e.target.value }))}
                    placeholder="Nota (opcional)"
                    className="flex-1 p-2.5 rounded-lg border border-brand-latte-border text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => decidir(s.id, "aprobada")}
                      disabled={guardando === s.id}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Check className="w-4 h-4" /> Aceptar
                    </button>
                    <button
                      onClick={() => decidir(s.id, "rechazada")}
                      disabled={guardando === s.id}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg border border-red-300 text-red-700 text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <X className="w-4 h-4" /> Rechazar
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

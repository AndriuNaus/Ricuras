"use client";

/**
 * Registro de Asistencia (administrador).
 *
 *  - Historial de marcaciones: todas las llegadas y salidas. Los empleados marcan
 *    tocando la ETIQUETA NFC del local con su celular (método "NFC").
 *  - Marcación manual: solo como RESPALDO, cuando un empleado no puede marcar
 *    (celular sin batería, sin internet...). Queda registrada como "Manual".
 */

import { useState, useEffect } from "react";
import { ZONA_HORARIA } from "@/lib/fecha";
import {
  Clock,
  SmartphoneNfc,
  Table as TableIcon,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Filter,
  UserCheck,
} from "lucide-react";

interface Empleado {
  id: string;
  name: string;
  position: string;
  lastStatus: "entrada" | "salida" | "ninguno";
  lastTime?: string;
}

interface Registro {
  id: string;
  employeeId: string;
  employeeName: string;
  type: "entrada" | "salida";
  method: string;
  timestamp: string;
  date: string;
  time: string;
  status: "valido" | "rechazado";
  notes: string | null;
  rejectionReason: string | null;
}

/** Nombre del método para mostrar: las marcas desde el celular son con la etiqueta NFC. */
function nombreMetodo(metodo: string): { texto: string; nfc: boolean } {
  if (metodo === "app") return { texto: "NFC", nfc: true };
  if (metodo === "manual") return { texto: "Manual (admin)", nfc: false };
  return { texto: metodo, nfc: false }; // registros antiguos (cámara, WhatsApp)
}

/** Saca el local de la nota guardada ("Local: Principal (12 m) · Etiqueta NFC" → "Principal"). */
function localDeNota(nota: string | null): string | null {
  const m = nota?.match(/Local:\s*([^(·]+)/);
  return m ? m[1].trim() : null;
}

export default function AsistenciaPage() {
  const [activeTab, setActiveTab] = useState<"tabla" | "manual">("tabla");
  const [employees, setEmployees] = useState<Empleado[]>([]);
  const [records, setRecords] = useState<Registro[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [feedback, setFeedback] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const loadEmployees = async () => {
    const res = await fetch("/api/employees", { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) return;
    // Solo el personal activo puede marcar; los desactivados conservan su historial
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mapped: Empleado[] = (json.data ?? []).filter((e: any) => e.is_active).map((e: any) => ({
      id: e.id,
      name: e.full_name,
      position: e.position,
      lastStatus: "salida",
    }));
    setEmployees(mapped);
  };

  const loadRecords = async () => {
    const res = await fetch("/api/attendance", { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mapped: Registro[] = (json.data ?? []).map((r: any) => {
      const d = new Date(r.timestamp);
      return {
        id: r.id,
        employeeId: r.employee_id,
        employeeName: r.employees?.full_name ?? "Empleado",
        type: r.record_type,
        method: r.method,
        timestamp: r.timestamp,
        date: d.toLocaleDateString("es-EC", { timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit" }),
        time: d.toLocaleTimeString("es-EC", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        status: r.status,
        notes: r.notes ?? null,
        rejectionReason: r.rejection_reason ?? null,
      };
    });
    setRecords(mapped);

    // Estado real de cada empleado según su última marcación válida
    // (los registros llegan del más reciente al más antiguo).
    // Si no es de hoy se muestra también la fecha, para detectar salidas olvidadas.
    const hoy = new Date().toLocaleDateString("es-EC", { timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit" });
    setEmployees((prev) =>
      prev.map((emp) => {
        const ultima = mapped.find((r) => r.employeeId === emp.id && r.status === "valido");
        if (!ultima) return emp;
        const lastTime = ultima.date === hoy ? ultima.time : `${ultima.time} del ${ultima.date}`;
        return { ...emp, lastStatus: ultima.type, lastTime };
      })
    );
  };

  useEffect(() => {
    (async () => {
      setIsLoadingData(true);
      await loadEmployees();
      await loadRecords();
      setIsLoadingData(false);
    })();
  }, []);

  const avisar = (message: string, type: "success" | "error") => {
    setFeedback({ message, type });
    setTimeout(() => setFeedback(null), 4500);
  };

  // Marcación manual de respaldo (la hace el administrador por el empleado)
  const handleRegister = async (employeeId: string, type: "entrada" | "salida") => {
    const employee = employees.find((e) => e.id === employeeId);
    if (!employee) return;
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employee_id: employeeId, record_type: type, method: "manual" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "No se pudo guardar la marcación");
      await loadRecords();
      const hora = new Date(json.data.timestamp).toLocaleTimeString("es-EC", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit" });
      avisar(`Marcación manual registrada: ${employee.name} (${type.toUpperCase()} a las ${hora}).`, "success");
    } catch (err) {
      avisar(err instanceof Error ? err.message : "Error al guardar la marcación", "error");
    }
  };

  const pestana = (id: "tabla" | "manual", texto: string, Icono: typeof Clock) => (
    <button
      onClick={() => setActiveTab(id)}
      type="button"
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
        activeTab === id ? "bg-brand-espresso text-white shadow-sm" : "text-brand-espresso/70 hover:text-brand-espresso"
      }`}
    >
      <Icono className="w-3.5 h-3.5 text-brand-amber" />
      <span>{texto}</span>
    </button>
  );

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-brand-latte-border">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-brand-espresso">Control de Asistencia</h1>
          <p className="text-xs sm:text-sm text-brand-espresso/70 mt-0.5">
            Los colaboradores marcan su llegada y salida tocando la etiqueta NFC del local con su celular.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-white border border-brand-latte-border shadow-sm">
          {pestana("tabla", "Historial de Marcaciones", TableIcon)}
          {pestana("manual", "Marcación manual", UserCheck)}
        </div>
      </div>

      {/* Alerta de confirmación o error */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 text-xs ${
            feedback.type === "success" ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span className="font-medium">{feedback.message}</span>
        </div>
      )}

      {/* PESTAÑA: HISTORIAL */}
      {activeTab === "tabla" && (
        <div className="p-6 rounded-3xl bg-white border border-brand-latte-border shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-serif font-bold text-xl text-brand-espresso">Historial Detallado de Marcaciones</h3>
              <p className="text-xs text-brand-espresso/60 mt-0.5">
                Entradas y salidas con fecha, hora, local y si fueron aceptadas o rechazadas.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-brand-espresso/70">
              <Filter className="w-4 h-4 text-brand-terracotta" />
              <span>{records.length} registros en total</span>
            </div>
          </div>

          {isLoadingData ? (
            <p className="text-xs text-brand-espresso/60">Cargando marcaciones…</p>
          ) : records.length === 0 ? (
            <div className="p-12 text-center border border-dashed border-brand-latte-border rounded-2xl space-y-3">
              <Clock className="w-8 h-8 mx-auto text-brand-espresso/30" />
              <p className="font-serif font-bold text-base text-brand-espresso">Todavía no hay marcaciones</p>
              <p className="text-xs text-brand-espresso/60 max-w-sm mx-auto">
                Aparecerán aquí cuando los colaboradores toquen la etiqueta NFC del local.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-brand-latte-border bg-brand-latte/40 text-brand-espresso/70 uppercase tracking-wider font-semibold text-[11px]">
                    <th className="py-3 px-4">Colaborador</th>
                    <th className="py-3 px-4">Acción</th>
                    <th className="py-3 px-4">Método</th>
                    <th className="py-3 px-4">Local</th>
                    <th className="py-3 px-4">Fecha</th>
                    <th className="py-3 px-4">Hora</th>
                    <th className="py-3 px-4">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-latte-border">
                  {records.map((rec) => {
                    const metodo = nombreMetodo(rec.method);
                    return (
                      <tr key={rec.id} className="hover:bg-brand-latte/20 transition-colors">
                        <td className="py-3.5 px-4 font-semibold text-brand-espresso">{rec.employeeName}</td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              rec.type === "entrada"
                                ? "bg-green-50 text-green-700 border border-green-200"
                                : "bg-orange-50 text-orange-700 border border-orange-200"
                            }`}
                          >
                            {rec.type}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-brand-espresso/70">
                          <span className="inline-flex items-center gap-1">
                            {metodo.nfc && <SmartphoneNfc className="w-3.5 h-3.5 text-brand-botanical" />}
                            {metodo.texto}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-brand-espresso/70">{localDeNota(rec.notes) ?? "—"}</td>
                        <td className="py-3.5 px-4 text-brand-espresso/70">{rec.date}</td>
                        <td className="py-3.5 px-4 font-mono text-brand-espresso">{rec.time}</td>
                        <td className="py-3.5 px-4">
                          {rec.status === "rechazado" ? (
                            <span className="inline-flex items-start gap-1 text-red-700 font-semibold text-[11px]" title={rec.rejectionReason ?? ""}>
                              <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                              <span>
                                Rechazado
                                {rec.rejectionReason && (
                                  <span className="block font-normal text-red-700/80">{rec.rejectionReason}</span>
                                )}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-green-700 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
                              Válido
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA: MARCACIÓN MANUAL (respaldo) */}
      {activeTab === "manual" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <p className="text-amber-900">
              <strong>Solo como respaldo:</strong> úsalo si un colaborador no puede marcar con la etiqueta (celular sin batería o
              sin internet). La marca queda como &quot;Manual (admin)&quot; en el historial.
            </p>
            <span className="font-semibold text-brand-espresso shrink-0">{employees.length} colaboradores activos</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {employees.map((emp) => {
              const isInShift = emp.lastStatus === "entrada";
              return (
                <div
                  key={emp.id}
                  className="p-5 rounded-2xl bg-white border border-brand-latte-border shadow-sm flex flex-col justify-between space-y-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-serif font-bold text-base text-brand-espresso">{emp.name}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          isInShift
                            ? "bg-green-50 text-green-700 border border-green-200"
                            : "bg-brand-latte text-brand-espresso/60 border border-brand-latte-border"
                        }`}
                      >
                        {isInShift ? "En Turno" : "Fuera"}
                      </span>
                    </div>
                    <p className="text-xs text-brand-espresso/60 mt-1">{emp.position}</p>
                    {emp.lastTime && (
                      <p className="text-[11px] text-brand-espresso/50 mt-2">
                        Última acción: {emp.lastStatus.toUpperCase()} a las {emp.lastTime}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-brand-latte-border">
                    <button
                      onClick={() => handleRegister(emp.id, "entrada")}
                      type="button"
                      disabled={isInShift}
                      className="py-2.5 px-3 rounded-lg text-xs font-semibold text-white bg-brand-botanical hover:bg-brand-botanical-hover disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm"
                    >
                      Marcar Entrada
                    </button>
                    <button
                      onClick={() => handleRegister(emp.id, "salida")}
                      type="button"
                      disabled={!isInShift}
                      className="py-2.5 px-3 rounded-lg text-xs font-semibold text-white bg-brand-espresso hover:bg-brand-espresso-light disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm"
                    >
                      Marcar Salida
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

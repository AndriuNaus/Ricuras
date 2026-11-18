"use client";

/**
 * Ventana para pegar el mensaje de horarios del grupo de WhatsApp.
 *
 * Pasos:
 *  1. El admin pega el mensaje y elige la fecha (por defecto mañana, porque el
 *     mensaje se manda la noche anterior).
 *  2. Se muestra una vista previa: cada persona con su hora de entrada y su
 *     local. Lo que no se entiende aparece en rojo para corregirlo.
 *  3. Al guardar se reemplazan los turnos de ese día por los del mensaje.
 */

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardPaste, Loader2, X } from "lucide-react";
import { leerMensajeHorario, revisarAvisos, type LineaHorario, type Local } from "@/lib/horario-whatsapp";
import { HORAS_TRABAJO } from "@/lib/jornada";
import { hoyEC } from "@/lib/fecha";
import { fetchAssignments, toDbPayload } from "@/lib/assignments";

interface Employee { id: string; full_name: string; }
interface Zone { id: string; name: string; color_hex: string; }

interface Props {
  employees: Employee[];
  zones: Zone[];
  onClose: () => void;
  /** Se llama después de guardar, con la fecha guardada, para recargar el calendario. */
  onSaved: (fecha: string) => void;
}

const NOMBRE_LOCAL: Record<Local, string> = { principal: "Cafetería principal", padel: "Padel" };

/** Fecha de mañana (YYYY-MM-DD) en Ecuador. */
function mananaEC(): string {
  const d = new Date(`${hoyEC()}T12:00:00-05:00`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Zona por defecto para cada local, buscando por nombre ("Padel", "Salón"...). */
function zonaPorDefecto(zones: Zone[], local: Local): string {
  const buscar = (re: RegExp) => zones.find((z) => re.test(z.name.normalize("NFD").replace(/[̀-ͯ]/g, "")))?.id;
  if (local === "padel") return buscar(/padel/i) ?? "";
  return buscar(/principal|cafeteria|salon|matriz/i) ?? zones.find((z) => !/padel/i.test(z.name))?.id ?? "";
}

export function PegarHorarioModal({ employees, zones, onClose, onSaved }: Props) {
  const [texto, setTexto] = useState("");
  const [fecha, setFecha] = useState(mananaEC);
  const [paso, setPaso] = useState<"pegar" | "revisar">("pegar");
  const [lineas, setLineas] = useState<LineaHorario[]>([]);
  const [ignoradas, setIgnoradas] = useState<string[]>([]);
  const [zonaLocal, setZonaLocal] = useState<Record<Local, string>>(() => ({
    principal: zonaPorDefecto(zones, "principal"),
    padel: zonaPorDefecto(zones, "padel"),
  }));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leer = () => {
    const r = leerMensajeHorario(texto, employees);
    setLineas(r.lineas);
    setIgnoradas(r.ignoradas);
    setError(null);
    setPaso("revisar");
  };

  /** Cambia un dato de una fila de la vista previa y vuelve a revisar todas las filas. */
  const editar = (i: number, cambios: Partial<LineaHorario>) => {
    setLineas((prev) =>
      revisarAvisos(
        prev.map((l, idx) => {
          if (idx !== i) return l;
          return { ...l, ...cambios };
        })
      )
    );
  };

  const quitar = (i: number) => setLineas((prev) => revisarAvisos(prev.filter((_, idx) => idx !== i)));

  // Solo se guardan turnos y días libres; "a disposición" es informativo
  const aGuardar = lineas.filter((l) => l.tipo !== "disposicion");
  const pendientes = aGuardar.filter((l) => !l.employeeId || (l.tipo === "turno" && !l.entrada));
  const faltaZona = aGuardar.some((l) => l.tipo === "turno" && !zonaLocal[l.local]);
  const localesUsados = useMemo(
    () => Array.from(new Set(lineas.filter((l) => l.tipo === "turno").map((l) => l.local))),
    [lineas]
  );

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      // 1. Borrar los turnos que ya había ese día (el mensaje es la versión final)
      const existentes = await fetchAssignments({ day: fecha });
      for (const a of existentes) {
        const res = await fetch(`/api/assignments?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
        if (!res.ok) throw new Error("No se pudieron reemplazar los turnos anteriores de ese día");
      }

      // 2. Guardar los turnos del mensaje
      const payload = aGuardar.map((l) => {
        const zona = zones.find((z) => z.id === zonaLocal[l.local]);
        return toDbPayload({
          assignmentDate: fecha,
          employeeId: l.employeeId!,
          zoneId: zona?.id,
          startTime: l.entrada ?? undefined,
          color: zona?.color_hex,
          isDayOff: l.tipo === "libre",
          notes: l.tipo === "libre" ? "Día libre" : `${NOMBRE_LOCAL[l.local]} · desde WhatsApp`,
        });
      });
      if (payload.length) {
        const res = await fetch("/api/assignments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignments: payload }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "No se pudieron guardar los turnos");
      }
      onSaved(fecha);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setGuardando(false);
    }
  };

  const fechaLarga = new Date(`${fecha}T12:00:00`).toLocaleDateString("es-EC", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-3xl bg-white rounded-3xl border border-brand-latte-border shadow-2xl p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-bold text-brand-espresso">Pegar horario de WhatsApp</h2>
            <p className="text-xs text-brand-espresso/60 mt-1">
              Solo se guarda la hora de entrada. Cada persona debe completar {HORAS_TRABAJO} h trabajadas en el día (sumando sus tramos).
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-brand-espresso/60 hover:bg-brand-latte" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="fecha-horario" className="text-xs font-semibold uppercase tracking-wider text-brand-espresso">
            Horario para el día
          </label>
          <input
            id="fecha-horario"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className="text-sm p-2 rounded-lg border border-brand-latte-border bg-brand-latte text-brand-espresso"
          />
          <span className="text-xs text-brand-espresso/60 first-letter:uppercase">{fechaLarga}</span>
        </div>

        {paso === "pegar" ? (
          <>
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={12}
              autoFocus
              placeholder={"Pega aquí el mensaje del grupo, por ejemplo:\n\nCamila 07h00\nJenny 08h00\nSantiago 13h00\n\nPadel\nAmir 07h00\n\nErick libre"}
              className="w-full p-3 rounded-xl border border-brand-latte-border bg-brand-latte/30 text-sm font-mono text-brand-espresso focus:outline-none focus:ring-2 focus:ring-brand-terracotta"
            />
            <div className="flex justify-end gap-3">
              <button onClick={onClose} className="btn-secondary text-sm py-2.5 px-5">Cancelar</button>
              <button
                onClick={leer}
                disabled={!texto.trim()}
                className="btn-primary text-sm py-2.5 px-5 flex items-center gap-2 disabled:opacity-50"
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>Leer mensaje</span>
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Zona del calendario para cada local */}
            {localesUsados.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3">
                {localesUsados.map((loc) => (
                  <label key={loc} className="text-xs text-brand-espresso">
                    <span className="font-semibold uppercase tracking-wider">Zona para {NOMBRE_LOCAL[loc]}</span>
                    <select
                      value={zonaLocal[loc]}
                      onChange={(e) => setZonaLocal((z) => ({ ...z, [loc]: e.target.value }))}
                      className={`mt-1 w-full p-2 rounded-lg border text-sm ${zonaLocal[loc] ? "border-brand-latte-border" : "border-red-400 bg-red-50"}`}
                    >
                      <option value="">— Elige una zona —</option>
                      {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-brand-latte-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-brand-latte/50 text-xs uppercase tracking-wider text-brand-espresso/70">
                  <tr>
                    <th className="text-left p-2.5">Mensaje</th>
                    <th className="text-left p-2.5">Empleado</th>
                    <th className="text-left p-2.5">Entrada</th>
                    <th className="text-left p-2.5">Local</th>
                    <th className="p-2.5" aria-label="Quitar" />
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((l, i) => {
                    const conProblema = l.avisos.length > 0;
                    const opciones = l.candidatos.length > 1 ? employees.filter((e) => l.candidatos.includes(e.id)) : employees;
                    return (
                      <tr key={i} className={`border-t border-brand-latte-border align-top ${conProblema ? "bg-red-50" : ""}`}>
                        <td className="p-2.5 text-xs text-brand-espresso/60 font-mono whitespace-nowrap">{l.original}</td>
                        <td className="p-2.5">
                          <select
                            value={l.employeeId ?? ""}
                            onChange={(e) => editar(i, { employeeId: e.target.value || null })}
                            className={`w-full min-w-[150px] p-1.5 rounded-lg border text-sm ${l.employeeId ? "border-brand-latte-border" : "border-red-400"}`}
                          >
                            <option value="">¿Quién es "{l.nombre}"?</option>
                            {opciones.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                          </select>
                          {l.avisos.map((a) => (
                            <p key={a} className="mt-1 text-[11px] text-red-700 flex items-start gap-1">
                              <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />{a}
                            </p>
                          ))}
                        </td>
                        {l.tipo === "turno" ? (
                          <>
                            <td className="p-2.5">
                              <input
                                type="time"
                                value={l.entrada ?? ""}
                                onChange={(e) => editar(i, { entrada: e.target.value || null })}
                                className={`p-1.5 rounded-lg border text-sm ${l.entrada ? "border-brand-latte-border" : "border-red-400"}`}
                              />
                            </td>
                            <td className="p-2.5">
                              <select
                                value={l.local}
                                onChange={(e) => editar(i, { local: e.target.value as Local })}
                                className="p-1.5 rounded-lg border border-brand-latte-border text-sm"
                              >
                                <option value="principal">Principal</option>
                                <option value="padel">Padel</option>
                              </select>
                            </td>
                          </>
                        ) : (
                          <td colSpan={2} className="p-2.5">
                            <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${l.tipo === "libre" ? "bg-gray-100 text-gray-700" : "bg-amber-100 text-amber-800"}`}>
                              {l.tipo === "libre" ? "Día libre" : "A disposición (no se guarda turno)"}
                            </span>
                          </td>
                        )}
                        <td className="p-2.5">
                          <button onClick={() => quitar(i)} className="p-1 rounded text-brand-espresso/40 hover:text-red-600" aria-label={`Quitar ${l.nombre}`}>
                            <X className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {lineas.length === 0 && (
                    <tr><td colSpan={5} className="p-4 text-center text-sm text-brand-espresso/60">No se encontró ningún horario en el mensaje.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {ignoradas.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <p className="font-semibold mb-1">Líneas que no se entendieron (no se guardan):</p>
                <ul className="list-disc pl-5 font-mono">{ignoradas.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            )}

            {error && <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-brand-latte-border">
              <p className="text-xs text-brand-espresso/70">
                {pendientes.length > 0
                  ? `Corrige ${pendientes.length} fila(s) en rojo antes de guardar.`
                  : faltaZona
                    ? "Elige la zona de cada local."
                    : <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-4 h-4" />Todo listo. Reemplaza los turnos del {fechaLarga}.</span>}
              </p>
              <div className="flex gap-3">
                <button onClick={() => setPaso("pegar")} className="btn-secondary text-sm py-2.5 px-5">Volver</button>
                <button
                  onClick={guardar}
                  disabled={guardando || pendientes.length > 0 || faltaZona || aGuardar.length === 0}
                  className="btn-primary text-sm py-2.5 px-5 flex items-center gap-2 disabled:opacity-50"
                >
                  {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Guardar {aGuardar.length} turno(s)</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

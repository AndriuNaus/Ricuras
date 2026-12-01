"use client";

/**
 * Página del EMPLEADO (desde su celular). Tres pestañas:
 *
 *  - Marcar:      alterna LLEGADA → SALIDA → LLEGADA → SALIDA (hora del servidor +
 *                 ubicación del celular) y muestra el avance del día.
 *                 Con ETIQUETAS NFC: el empleado acerca el celular a la etiqueta del
 *                 local, se abre /marcar?nfc=<código> y la marca se hace sola (sin botón).
 *  - Mi horario:  sus horas de entrada programadas (del mensaje de WhatsApp) y lo
 *                 que trabajó cada día.
 *  - Horas extra: los días en que pasó de la meta (9 h + 1 h de limpieza); ahí
 *                 escribe el motivo y la envía a la supervisora. También ve si se
 *                 la aprobaron.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays, CheckCircle2, Clock, Fingerprint, Hourglass, Loader2, LogIn, LogOut, MapPin, Send, SmartphoneNfc, XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { HORAS_LIMPIEZA, HORAS_META, HORAS_TRABAJO, MIN_EXTRA_MINUTOS, formatoHoras, type ResumenJornada } from "@/lib/jornada";
import { ZONA_HORARIA } from "@/lib/fecha";

interface Marca { id: string; record_type: "entrada" | "salida"; timestamp: string; }
interface Solicitud { work_date?: string; minutes: number; reason: string; status: string; review_note: string | null; }
interface Hoy {
  empleado: { nombre: string; cargo: string };
  fecha: string;
  marcas: Marca[];
  resumen: ResumenJornada;
  solicitud: Solicitud | null;
  /** true → se marca solo tocando la etiqueta NFC (no hay botón). */
  soloNfc?: boolean;
}
interface Dia {
  fecha: string;
  esHoy: boolean;
  programado: { libre: boolean; entrada: string | null; local: string | null } | null;
  trabajado: { minutos: number; cumplio: boolean; enCurso: boolean; extra: number; marcas: number } | null;
  solicitud: Solicitud | null;
  puedePedirExtra: boolean;
}
type Pestana = "marcar" | "horario" | "extra";

const ETIQUETAS = ["Llegada", "Salida a descanso", "Regreso", "Salida final"];

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-EC", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit" });

const fechaLarga = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" });

const fechaCorta = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString("es-EC", { weekday: "short", day: "numeric", month: "short" });

/** Pide la ubicación al celular (con un tiempo límite). */
function obtenerUbicacion(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Este celular no permite compartir la ubicación."));
    navigator.geolocation.getCurrentPosition(resolve, (e) => {
      reject(new Error(e.code === 1
        ? "Debes permitir la ubicación para marcar. Revisa los permisos del navegador."
        : "No se pudo obtener tu ubicación. Activa el GPS e intenta de nuevo."));
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}

export default function MarcarPage() {
  const router = useRouter();
  const [pestana, setPestana] = useState<Pestana>("marcar");
  const [hoy, setHoy] = useState<Hoy | null>(null);
  const [dias, setDias] = useState<Dia[]>([]);
  const [historial, setHistorial] = useState<Solicitud[]>([]);
  const [cargando, setCargando] = useState(true);
  const [marcando, setMarcando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [, setReloj] = useState(0);
  // Evita marcar dos veces con el mismo toque de etiqueta (React puede montar dos veces)
  const etiquetaUsada = useRef(false);

  /** Carga los datos del empleado. Devuelve true si todo salió bien. */
  const cargar = useCallback(async (): Promise<boolean> => {
    try {
      const [r1, r2, r3] = await Promise.all([
        fetch("/api/mi/marcar", { cache: "no-store" }),
        fetch("/api/mi/semana", { cache: "no-store" }),
        fetch("/api/mi/horas-extra", { cache: "no-store" }),
      ]);
      if (r1.status === 401) {
        // Conserva el código de la etiqueta para marcar al volver del login
        router.push(`/login?redirect=${encodeURIComponent("/marcar" + window.location.search)}`);
        return false;
      }
      const j1 = await r1.json();
      if (!r1.ok) throw new Error(j1.error);
      setHoy(j1);
      const j2 = await r2.json();
      setDias(j2.dias ?? []);
      const j3 = await r3.json();
      setHistorial(j3.data ?? []);
      return true;
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo cargar." });
      return false;
    } finally {
      setCargando(false);
    }
  }, [router]);

  useEffect(() => {
    // ¿Se abrió desde una etiqueta NFC? (/marcar?nfc=<código>) → marcar automáticamente
    const etiqueta = new URLSearchParams(window.location.search).get("nfc");
    cargar().then((ok) => {
      if (!ok || !etiqueta || etiquetaUsada.current) return;
      etiquetaUsada.current = true;
      // Se quita el código de la barra de direcciones: si recarga la página no vuelve a marcar
      window.history.replaceState(null, "", "/marcar");
      marcar(etiqueta);
    });
    // Actualiza el contador de horas cada minuto mientras está en el local
    const t = setInterval(() => setReloj((n) => n + 1), 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargar]);

  const marcar = async (etiqueta?: string) => {
    setMarcando(true);
    setMensaje(null);
    try {
      const pos = await obtenerUbicacion();
      const res = await fetch("/api/mi/marcar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          precision: pos.coords.accuracy,
          etiqueta,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setMensaje({ tipo: "ok", texto: `${json.tipo === "entrada" ? "Llegada" : "Salida"} registrada a las ${hora(json.hora)}` });
      await cargar();
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo marcar." });
    } finally {
      setMarcando(false);
    }
  };

  const salir = async () => {
    await createClient().auth.signOut();
    // Si todavía está el código de una etiqueta en la dirección (no se pudo marcar),
    // el login lo conserva para marcar al volver
    const etiqueta = new URLSearchParams(window.location.search).get("nfc");
    router.push(etiqueta ? `/login?redirect=${encodeURIComponent(`/marcar?nfc=${etiqueta}`)}` : "/login");
  };

  if (cargando) {
    return (
      <main className="min-h-screen bg-ricuras-crema flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-ricuras-verde" />
      </main>
    );
  }

  if (!hoy) {
    return (
      <main className="min-h-screen bg-ricuras-crema flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-ricuras-carbon">{mensaje?.texto ?? "No se pudo cargar tu información."}</p>
        <button onClick={salir} className="underline text-ricuras-verde">Entrar con otro usuario</button>
      </main>
    );
  }

  const extrasPorPedir = dias.filter((d) => d.puedePedirExtra);
  const titulos: Record<Pestana, string> = { marcar: fechaLarga(hoy.fecha), horario: "Mi horario", extra: "Mis horas extra" };

  return (
    <main className="min-h-screen bg-ricuras-crema text-ricuras-carbon font-body pb-24">
      <header className="bg-ricuras-verde text-ricuras-crema px-4 pt-6 pb-16">
        <div className="max-w-md mx-auto flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-ricuras-dorado-claro">Ricuras de Sal y Dulce</p>
            <h1 className="text-2xl font-bold mt-1">Hola, {hoy.empleado.nombre.split(" ")[0]}</h1>
            <p className="text-sm text-ricuras-crema/80 first-letter:uppercase">{titulos[pestana]}</p>
          </div>
          <button onClick={salir} className="text-xs underline underline-offset-4 text-ricuras-crema/80 mt-1">Salir</button>
        </div>
      </header>

      <div className="max-w-md mx-auto px-4 -mt-10 space-y-4">
        {mensaje && (
          <div className={`rounded-xl p-3 text-sm flex items-start gap-2 shadow-sm ${mensaje.tipo === "ok" ? "bg-ricuras-menta text-ricuras-verde" : "bg-red-50 text-red-700"}`}>
            {mensaje.tipo === "ok" ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>{mensaje.texto}</span>
          </div>
        )}

        {pestana === "marcar" && (
          <PestanaMarcar
            hoy={hoy}
            programadoHoy={dias.find((d) => d.esHoy)?.programado ?? null}
            marcando={marcando}
            onMarcar={() => marcar()}
            extrasPorPedir={extrasPorPedir.length}
            irAExtras={() => setPestana("extra")}
          />
        )}
        {pestana === "horario" && <PestanaHorario dias={dias} />}
        {pestana === "extra" && (
          <PestanaExtra
            porPedir={extrasPorPedir}
            historial={historial}
            onEnviado={async (texto) => {
              setMensaje({ tipo: "ok", texto });
              await cargar();
            }}
            onError={(texto) => setMensaje({ tipo: "error", texto })}
          />
        )}
      </div>

      {/* Pestañas abajo, como una app del celular */}
      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-ricuras-arena" aria-label="Secciones">
        <div className="max-w-md mx-auto grid grid-cols-3">
          {([
            ["marcar", "Marcar", Fingerprint],
            ["horario", "Mi horario", CalendarDays],
            ["extra", "Horas extra", Hourglass],
          ] as const).map(([id, texto, Icono]) => (
            <button
              key={id}
              onClick={() => { setPestana(id); setMensaje(null); }}
              className={`relative flex flex-col items-center gap-1 py-3 text-xs font-semibold ${pestana === id ? "text-ricuras-verde" : "text-ricuras-carbon/50"}`}
              aria-current={pestana === id ? "page" : undefined}
            >
              <Icono className="w-5 h-5" />
              {texto}
              {id === "extra" && extrasPorPedir.length > 0 && (
                <span className="absolute top-2 right-[calc(50%-20px)] min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center">
                  {extrasPorPedir.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>
    </main>
  );
}

/* ------------------------------------------------------------------ Marcar */

function PestanaMarcar({ hoy, programadoHoy, marcando, onMarcar, extrasPorPedir, irAExtras }: {
  hoy: Hoy;
  programadoHoy: Dia["programado"];
  marcando: boolean;
  onMarcar: () => void;
  extrasPorPedir: number;
  irAExtras: () => void;
}) {
  const { resumen, marcas } = hoy;
  // Minutos del tramo abierto hasta ahora (para mostrar el avance en vivo)
  const abierto = resumen.tramos.find((t) => !t.salida);
  const enVivo = abierto ? Math.round((Date.now() - Date.parse(abierto.entrada)) / 60000) : 0;
  const total = resumen.minutosTrabajados + enVivo;
  const meta = HORAS_META * 60;
  const avance = Math.min(100, Math.round((total / meta) * 100));
  const siguiente = resumen.enCurso ? "salida" : "entrada";

  return (
    <>
      <section className="bg-white rounded-3xl shadow-lg p-5 space-y-4">
        {programadoHoy && (
          <p className="text-sm text-center text-ricuras-carbon/70">
            {programadoHoy.libre
              ? "Hoy es tu día libre 🌿"
              : <>Hoy entras a las <strong>{programadoHoy.entrada}</strong>{programadoHoy.local ? ` · ${programadoHoy.local}` : ""}</>}
          </p>
        )}
        {hoy.soloNfc ? (
          // Con etiquetas NFC no hay botón: la marca se hace al tocar la etiqueta del local
          <div
            className={`w-full rounded-2xl py-6 px-4 flex flex-col items-center gap-2 text-center text-white ${
              siguiente === "entrada" ? "bg-ricuras-verde" : "bg-ricuras-tierra"
            }`}
            aria-live="polite"
          >
            {marcando ? <Loader2 className="w-10 h-10 animate-spin" /> : <SmartphoneNfc className="w-10 h-10" />}
            <span className="font-bold text-xl">
              {marcando ? "Marcando…" : siguiente === "entrada" ? "Toca la etiqueta para tu LLEGADA" : "Toca la etiqueta para tu SALIDA"}
            </span>
            {!marcando && (
              <span className="text-sm text-white/80">Acerca la parte de atrás de tu celular a la etiqueta NFC del local.</span>
            )}
          </div>
        ) : (
          <button
            onClick={onMarcar}
            disabled={marcando}
            className={`w-full rounded-2xl py-6 flex flex-col items-center gap-2 text-white font-bold text-xl transition-transform active:scale-[0.98] disabled:opacity-70 ${
              siguiente === "entrada" ? "bg-ricuras-verde" : "bg-ricuras-tierra"
            }`}
          >
            {marcando ? <Loader2 className="w-8 h-8 animate-spin" /> : siguiente === "entrada" ? <LogIn className="w-8 h-8" /> : <LogOut className="w-8 h-8" />}
            <span>{marcando ? "Marcando…" : siguiente === "entrada" ? "Marcar LLEGADA" : "Marcar SALIDA"}</span>
          </button>
        )}
        <p className="flex items-center justify-center gap-1.5 text-xs text-ricuras-carbon/60">
          <MapPin className="w-3.5 h-3.5" /> Se usa tu ubicación para comprobar que estás en el local
        </p>
      </section>

      <section className="bg-white rounded-3xl shadow-sm p-5 space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">Hoy llevas</h2>
          <span className="text-2xl font-bold text-ricuras-verde">{formatoHoras(total)}</span>
        </div>
        <div className="h-3 rounded-full bg-ricuras-arena overflow-hidden" role="progressbar" aria-valuenow={avance} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full rounded-full ${total >= meta ? "bg-ricuras-verde" : "bg-ricuras-dorado"}`} style={{ width: `${avance}%` }} />
        </div>
        <p className="text-sm text-ricuras-carbon/70">
          {total >= meta
            ? <>Meta cumplida ✔{total > meta && <> · <strong>{formatoHoras(total - meta)}</strong> de más</>}</>
            : <>Te faltan <strong>{formatoHoras(meta - total)}</strong> para la meta de {HORAS_META} h ({HORAS_TRABAJO} + {HORAS_LIMPIEZA} de limpieza)</>}
        </p>
        <ol className="divide-y divide-ricuras-arena">
          {Array.from({ length: Math.max(4, marcas.length) }).map((_, i) => {
            const m = marcas[i];
            return (
              <li key={i} className="flex items-center justify-between py-2.5 text-sm">
                <span className="flex items-center gap-2">
                  <Clock className={`w-4 h-4 ${m ? "text-ricuras-verde" : "text-ricuras-carbon/30"}`} />
                  {ETIQUETAS[i] ?? (i % 2 === 0 ? "Llegada" : "Salida")}
                </span>
                <span className={m ? "font-semibold" : "text-ricuras-carbon/40"}>{m ? hora(m.timestamp) : "—"}</span>
              </li>
            );
          })}
        </ol>
      </section>

      {extrasPorPedir > 0 && (
        <button onClick={irAExtras} className="w-full rounded-2xl bg-ricuras-dorado/20 border border-ricuras-dorado p-4 text-left text-sm flex items-center gap-3">
          <Hourglass className="w-5 h-5 text-ricuras-tierra shrink-0" />
          <span>
            Tienes <strong>{extrasPorPedir}</strong> {extrasPorPedir === 1 ? "día" : "días"} con hora extra sin enviar.{" "}
            <span className="underline">Escribir el motivo</span>
          </span>
        </button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ Mi horario */

function PestanaHorario({ dias }: { dias: Dia[] }) {
  const proximos = dias.filter((d) => d.fecha >= (dias.find((x) => x.esHoy)?.fecha ?? ""));
  const anteriores = dias.filter((d) => !proximos.includes(d)).reverse();

  return (
    <>
      <section className="bg-white rounded-3xl shadow-lg p-5 space-y-2">
        <h2 className="font-bold">Próximos días</h2>
        <p className="text-xs text-ricuras-carbon/60">
          Tu hora de entrada la publica la supervisora cada noche. Debes completar {HORAS_META} h en el día ({HORAS_TRABAJO} + {HORAS_LIMPIEZA} de limpieza).
        </p>
        <ul className="divide-y divide-ricuras-arena">
          {proximos.map((d) => (
            <li key={d.fecha} className={`py-3 flex items-center justify-between gap-3 ${d.esHoy ? "font-semibold" : ""}`}>
              <span className="text-sm first-letter:uppercase">
                {d.esHoy ? "Hoy" : fechaCorta(d.fecha)}
                {d.programado?.local && !d.programado.libre && (
                  <span className="block text-xs font-normal text-ricuras-carbon/60">{d.programado.local}</span>
                )}
              </span>
              {d.programado ? (
                d.programado.libre ? (
                  <span className="px-2.5 py-1 rounded-full bg-ricuras-menta text-ricuras-verde text-xs font-semibold">Libre</span>
                ) : (
                  <span className="text-sm">Entra <strong className="text-lg text-ricuras-verde">{d.programado.entrada}</strong></span>
                )
              ) : (
                <span className="text-xs text-ricuras-carbon/40">Aún sin publicar</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="bg-white rounded-3xl shadow-sm p-5 space-y-2">
        <h2 className="font-bold">Días anteriores</h2>
        <ul className="divide-y divide-ricuras-arena">
          {anteriores.map((d) => (
            <li key={d.fecha} className="py-3 flex items-center justify-between gap-3 text-sm">
              <span className="first-letter:uppercase">
                {fechaCorta(d.fecha)}
                {d.programado?.entrada && <span className="block text-xs text-ricuras-carbon/60">Entrada {d.programado.entrada}</span>}
              </span>
              {d.trabajado ? (
                <span className="text-right">
                  <strong>{formatoHoras(d.trabajado.minutos)}</strong>
                  <span className={`block text-xs ${d.trabajado.enCurso ? "text-amber-700" : d.trabajado.cumplio ? "text-ricuras-verde" : "text-red-700"}`}>
                    {d.trabajado.enCurso ? "Falta marcar salida" : d.trabajado.cumplio ? "Cumplió ✔" : `Faltó ${formatoHoras(HORAS_META * 60 - d.trabajado.minutos)}`}
                  </span>
                </span>
              ) : (
                <span className="text-xs text-ricuras-carbon/50">{d.programado?.libre ? "Libre" : d.programado ? "Sin marcaciones" : "—"}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ Horas extra */

function PestanaExtra({ porPedir, historial, onEnviado, onError }: {
  porPedir: Dia[];
  historial: Solicitud[];
  onEnviado: (texto: string) => Promise<void>;
  onError: (texto: string) => void;
}) {
  const [motivos, setMotivos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);

  const enviar = async (fecha: string) => {
    setEnviando(fecha);
    try {
      const res = await fetch("/api/mi/horas-extra", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fecha, motivo: motivos[fecha] ?? "" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      await onEnviado("Hora extra enviada a la supervisora.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "No se pudo enviar.");
    } finally {
      setEnviando(null);
    }
  };

  return (
    <>
      <section className="bg-white rounded-3xl shadow-lg p-5 space-y-3">
        <h2 className="font-bold flex items-center gap-2"><Hourglass className="w-4 h-4 text-ricuras-tierra" /> Enviar hora extra</h2>
        <p className="text-xs text-ricuras-carbon/60">
          Cuando un día trabajas más de {HORAS_META} h (marcando tu salida final), aparece aquí. Escribe por qué te quedaste y envíala:
          la supervisora la aprueba o la rechaza. Solo las aprobadas cuentan.
        </p>

        {porPedir.length === 0 ? (
          <p className="rounded-xl bg-ricuras-crema p-4 text-sm text-ricuras-carbon/70 text-center">
            No tienes horas extra por enviar. 👍
            <span className="block text-xs mt-1">Se cuentan desde {MIN_EXTRA_MINUTOS} min por encima de la meta.</span>
          </p>
        ) : (
          porPedir.map((d) => (
            <div key={d.fecha} className="rounded-2xl border border-ricuras-dorado p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold first-letter:uppercase">{d.esHoy ? "Hoy" : fechaLarga(d.fecha)}</span>
                <span className="px-2.5 py-1 rounded-full bg-ricuras-dorado/20 text-ricuras-tierra text-sm font-bold">
                  +{formatoHoras(d.trabajado?.extra ?? 0)}
                </span>
              </div>
              <p className="text-xs text-ricuras-carbon/60">Trabajaste {formatoHoras(d.trabajado?.minutos ?? 0)} ese día.</p>
              <textarea
                value={motivos[d.fecha] ?? ""}
                onChange={(e) => setMotivos((m) => ({ ...m, [d.fecha]: e.target.value }))}
                rows={3}
                maxLength={300}
                placeholder="¿Por qué te quedaste más? (ej. evento de cumpleaños, mucha gente al cierre…)"
                className="w-full rounded-xl border border-ricuras-arena p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ricuras-dorado"
              />
              <button
                onClick={() => enviar(d.fecha)}
                disabled={enviando === d.fecha || (motivos[d.fecha] ?? "").trim().length < 3}
                className="w-full rounded-xl bg-ricuras-dorado text-ricuras-noche font-bold py-3 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {enviando === d.fecha ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Enviar a la supervisora
              </button>
            </div>
          ))
        )}
      </section>

      <section className="bg-white rounded-3xl shadow-sm p-5 space-y-2">
        <h2 className="font-bold">Enviadas</h2>
        {historial.length === 0 ? (
          <p className="text-sm text-ricuras-carbon/60">Todavía no has enviado horas extra.</p>
        ) : (
          <ul className="divide-y divide-ricuras-arena">
            {historial.map((s) => (
              <li key={`${s.work_date}`} className="py-3 text-sm flex items-start justify-between gap-3">
                <span>
                  <span className="first-letter:uppercase inline-block font-semibold">{fechaCorta(s.work_date!)}</span>
                  <span className="block text-xs text-ricuras-carbon/60">+{formatoHoras(s.minutes)} · {s.reason}</span>
                  {s.review_note && <span className="block text-xs text-ricuras-carbon/60">Nota: {s.review_note}</span>}
                </span>
                <Insignia estado={s.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Insignia({ estado }: { estado: string }) {
  const estilos: Record<string, string> = {
    pendiente: "bg-amber-100 text-amber-800",
    aprobada: "bg-ricuras-menta text-ricuras-verde",
    rechazada: "bg-red-50 text-red-700",
  };
  const texto: Record<string, string> = { pendiente: "Pendiente", aprobada: "Aprobada", rechazada: "Rechazada" };
  return <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${estilos[estado] ?? ""}`}>{texto[estado] ?? estado}</span>;
}

/**
 * Reglas de la jornada diaria de Ricuras.
 *
 * - Cada noche se manda por WhatsApp la hora de ENTRADA de cada persona.
 * - Turnos partidos con descanso flexible: llegada → salida → llegada → salida.
 * - Meta del día: 9 h de trabajo + 1 h de limpieza = 10 h en el local
 *   (suma real de los tramos).
 * - Lo que pase de esa meta es HORA EXTRA: el empleado la envía con un motivo y
 *   la supervisora la acepta o la rechaza.
 *
 * Los valores se pueden cambiar con variables de entorno sin tocar el código.
 */

/** Horas de trabajo por día. */
export const HORAS_TRABAJO = Number(process.env.NEXT_PUBLIC_HORAS_TRABAJO ?? 9);

/** Hora de limpieza al final del día. */
export const HORAS_LIMPIEZA = Number(process.env.NEXT_PUBLIC_HORAS_LIMPIEZA ?? 1);

/** Horas que debe completar cada persona en el día (trabajo + limpieza). */
export const HORAS_META = HORAS_TRABAJO + HORAS_LIMPIEZA;

/** Minutos mínimos de exceso para poder pedir hora extra (evita pedir 2 minutos). */
export const MIN_EXTRA_MINUTOS = Number(process.env.NEXT_PUBLIC_MIN_EXTRA_MINUTOS ?? 15);

export interface Marca {
  record_type: "entrada" | "salida";
  timestamp: string;
}

export interface Tramo {
  entrada: string;
  salida: string | null;
  minutos: number;
}

export interface ResumenJornada {
  tramos: Tramo[];
  /** Minutos de los tramos cerrados (con salida). */
  minutosTrabajados: number;
  /** Hay una llegada sin su salida (la persona está en el local ahora). */
  enCurso: boolean;
  /** Minutos que faltan para la meta (0 si ya la cumplió). */
  minutosFaltantes: number;
  /** Minutos por encima de la meta (posible hora extra). */
  minutosExtra: number;
  cumplio: boolean;
}

/**
 * Arma los tramos del día a partir de las marcaciones válidas, en orden:
 * llegada → salida → llegada → salida.
 */
export function resumirJornada(marcas: Marca[]): ResumenJornada {
  const ordenadas = [...marcas].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const tramos: Tramo[] = [];
  for (const m of ordenadas) {
    const abierto = tramos[tramos.length - 1];
    if (m.record_type === "entrada") {
      if (!abierto || abierto.salida) tramos.push({ entrada: m.timestamp, salida: null, minutos: 0 });
    } else if (abierto && !abierto.salida) {
      abierto.salida = m.timestamp;
      abierto.minutos = Math.round((Date.parse(m.timestamp) - Date.parse(abierto.entrada)) / 60000);
    }
  }
  const minutosTrabajados = tramos.reduce((s, t) => s + t.minutos, 0);
  const meta = HORAS_META * 60;
  return {
    tramos,
    minutosTrabajados,
    enCurso: tramos.some((t) => !t.salida),
    minutosFaltantes: Math.max(0, meta - minutosTrabajados),
    minutosExtra: Math.max(0, minutosTrabajados - meta),
    cumplio: minutosTrabajados >= meta,
  };
}

/**
 * Agrupa marcaciones por día de trabajo (fecha de Ecuador, YYYY-MM-DD).
 * Una SALIDA después de medianoche que cierra una llegada del día anterior
 * pertenece al día en que empezó.
 */
export function agruparPorJornada<T extends Marca>(marcas: T[], fechaDe: (iso: string) => string): Map<string, T[]> {
  const ordenadas = [...marcas].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const grupos = new Map<string, T[]>();
  let abierta: string | null = null;
  for (const m of ordenadas) {
    let fecha: string;
    if (m.record_type === "entrada") {
      fecha = fechaDe(m.timestamp);
      abierta = fecha;
    } else {
      fecha = abierta ?? fechaDe(m.timestamp);
      abierta = null;
    }
    grupos.set(fecha, [...(grupos.get(fecha) ?? []), m]);
  }
  return grupos;
}

/** 570 → "9 h 30 min" */
export function formatoHoras(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

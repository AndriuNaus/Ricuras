/**
 * Lee el mensaje de horarios que se manda cada noche al grupo de WhatsApp.
 *
 * Formato real (ejemplo):
 *   Camila 07h00
 *   Jenny 08h00
 *   Santiago 13h00
 *
 *   Padel
 *   Amir 07h00
 *
 *   Erick libre
 *
 *   Libres            ← también como título, con los nombres debajo
 *   Erick - Camila
 *
 * - Todo lo que va antes de la línea "Padel" es la cafetería principal.
 * - "libre"/"libres" = día de descanso ("Jenny y Santiago libres"). Si "Libres" va
 *   solo en una línea, los nombres de las líneas siguientes (sin hora) están libres.
 * - "a disposición" = de reserva, sin hora (se muestra pero no se guarda turno).
 * - Horas aceptadas: 07h00, 7h00, 7h, 07:00, 7:30, 13H00...
 */

export type Local = "principal" | "padel";

export interface EmpleadoBasico {
  id: string;
  full_name: string;
}

export interface LineaHorario {
  /** Texto original de la línea, para mostrarlo en la vista previa. */
  original: string;
  /** Nombre tal como vino en el mensaje. */
  nombre: string;
  /** Empleado encontrado (null si no se encontró o hay varios con ese nombre). */
  employeeId: string | null;
  /** Posibles empleados cuando el nombre coincide con más de uno. */
  candidatos: string[];
  tipo: "turno" | "libre" | "disposicion";
  local: Local;
  /** Hora de entrada "HH:MM" (solo turnos). */
  entrada: string | null;
  /** Problemas que el admin debe revisar antes de guardar. */
  avisos: string[];
}

export interface ResultadoLectura {
  lineas: LineaHorario[];
  /** Líneas que no se pudieron entender. */
  ignoradas: string[];
}

/** Minúsculas y sin tildes, para comparar nombres ("Rocío" = "rocio"). */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-zñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Busca el empleado por nombre: primero por nombre completo, luego por primer nombre. */
export function buscarEmpleado(nombre: string, empleados: EmpleadoBasico[]) {
  const buscado = normalizar(nombre);
  if (!buscado) return { employeeId: null, candidatos: [] as string[] };

  const exactos = empleados.filter((e) => normalizar(e.full_name) === buscado);
  if (exactos.length === 1) return { employeeId: exactos[0].id, candidatos: [] };

  // "Camila" coincide con "Camila Torres"; "Camila T" con "Camila Torres"
  const palabras = buscado.split(" ");
  const parecidos = empleados.filter((e) => {
    const completo = normalizar(e.full_name).split(" ");
    return palabras.every((p, i) => completo[i]?.startsWith(p));
  });
  if (parecidos.length === 1) return { employeeId: parecidos[0].id, candidatos: [] };
  return { employeeId: null, candidatos: parecidos.map((e) => e.id) };
}

/** "07h00" | "7h" | "7:30" | "13H00" → "07:00". Devuelve null si no es una hora. */
function leerHora(texto: string): string | null {
  const m = texto.match(/^(\d{1,2})\s*(?:[hH:.]\s*(\d{2})?|\s*(?:am|pm))\s*$/i) ?? texto.match(/^(\d{1,2})(\d{2})$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (/pm/i.test(texto) && h < 12) h += 12;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Separa "Alexandra y Shirley" / "Jenny, Santiago" / "Erick - Camila" en nombres sueltos. */
function separarNombres(texto: string): string[] {
  return texto
    .split(/,|\sy\s|\se\s|\/|[-–]/i)
    .map((n) => n.trim())
    .filter(Boolean);
}

export function leerMensajeHorario(texto: string, empleados: EmpleadoBasico[]): ResultadoLectura {
  const lineas: LineaHorario[] = [];
  const ignoradas: string[] = [];
  let local: Local = "principal";
  // true después de una línea "Libres": los nombres que siguen descansan
  let enLibres = false;

  const agregar = (
    original: string,
    nombre: string,
    tipo: LineaHorario["tipo"],
    entrada: string | null,
    avisos: string[],
    localLinea: Local = local
  ) => {
    const { employeeId, candidatos } = buscarEmpleado(nombre, empleados);
    lineas.push({
      original,
      nombre,
      employeeId,
      candidatos,
      tipo,
      local: localLinea,
      entrada,
      avisos,
    });
  };

  for (const cruda of texto.split(/\r?\n/)) {
    // Quita marcas de WhatsApp (*negrita*, _cursiva_), viñetas y espacios raros
    const linea = cruda.replace(/[*_~•‪‬‎]/g, "").replace(/^\s*[-–]\s*/, "").trim();
    if (!linea) continue;
    const norm = normalizar(linea);

    // Encabezado de sección: "Padel", "PADEL", "Padel:" → lo que sigue es la sucursal
    // También tolera errores de tipeo como "PADELE"
    if (/^(sucursal\s+)?padel[a-z]?$/.test(norm)) {
      local = "padel";
      enLibres = false;
      continue;
    }
    if (/^(cafeteria|principal|local principal|matriz)$/.test(norm)) {
      local = "principal";
      enLibres = false;
      continue;
    }

    // Título "Libres" / "Libre:" / "Días libres" → los nombres de abajo descansan
    if (/^(dias?\s+)?libres?$/.test(norm)) {
      enLibres = true;
      continue;
    }

    // Debajo de "Libres", una línea solo con nombres ("Erick - Camila").
    // Quien descansa no está en ningún local: se deja en el principal (no hereda "Padel").
    if (enLibres && !/\d/.test(linea)) {
      separarNombres(linea).forEach((n) => agregar(linea, n, "libre", null, [], "principal"));
      continue;
    }

    // Días libres: "Erick libre", "Jenny y Santiago libres"
    const libre = linea.match(/^(.+?)\s+libres?\.?$/i);
    if (libre) {
      separarNombres(libre[1]).forEach((n) => agregar(linea, n, "libre", null, []));
      continue;
    }

    // De reserva: "Camila a disposición de ..."
    const disp = linea.match(/^(.+?)\s+(?:a\s+)?disposici[oó]n\b/i);
    if (disp) {
      separarNombres(disp[1]).forEach((n) => agregar(linea, n, "disposicion", null, []));
      continue;
    }

    // Turno: "Santiago 07h00" (también "Santiago Padel 07h00")
    const turno = linea.match(/^(.+?)\s+(\d{1,2}\s*(?:[hH:.]\s*\d{0,2}|am|pm)?)\s*\.?$/i);
    if (turno) {
      let nombre = turno[1].trim();
      let localLinea = local;
      if (/\bpadel\b/i.test(nombre)) {
        nombre = nombre.replace(/\bpadel\b\.?/i, "").trim();
        localLinea = "padel";
      }
      const hora = leerHora(turno[2].replace(/\s/g, ""));
      if (hora) {
        agregar(linea, nombre, "turno", hora, [], localLinea);
        continue;
      }
    }

    // "Santiago Padel." → va al Padel pero no dice la hora
    const sinHora = linea.match(/^([A-Za-zÁÉÍÓÚÑáéíóúñ]+)\s+padel\.?$/i);
    if (sinHora) {
      agregar(linea, sinHora[1], "turno", null, [], "padel");
      continue;
    }

    // Solo un nombre ("Santiago") que corresponde a un empleado → turno sin hora
    if (/^[A-Za-zÁÉÍÓÚÑáéíóúñ]+(\s[A-Za-zÁÉÍÓÚÑáéíóúñ]+)?$/.test(linea) && buscarEmpleado(linea, empleados).employeeId) {
      agregar(linea, linea, "turno", null, []);
      continue;
    }

    ignoradas.push(linea);
  }

  return { lineas: revisarAvisos(lineas), ignoradas };
}

/**
 * Calcula los avisos de cada fila desde cero (se usa al leer y cada vez que el
 * admin corrige algo en la vista previa).
 */
export function revisarAvisos(lineas: LineaHorario[]): LineaHorario[] {
  const veces = new Map<string, number>();
  lineas.forEach((l) => l.employeeId && veces.set(l.employeeId, (veces.get(l.employeeId) ?? 0) + 1));

  return lineas.map((l) => {
    const avisos: string[] = [];
    if (!l.employeeId) {
      avisos.push(
        l.candidatos.length > 1
          ? `Hay ${l.candidatos.length} empleados llamados "${l.nombre}": elige cuál`
          : `No hay ningún empleado llamado "${l.nombre}": elige uno o créalo en Empleados`
      );
    }
    if (l.tipo === "turno" && !l.entrada) avisos.push("No dice la hora de entrada: escríbela");
    // El restaurante abre a las 07:00: "3h00" casi seguro es un error (¿13h00?)
    if (l.tipo === "turno" && l.entrada && Number(l.entrada.slice(0, 2)) < 6) {
      avisos.push(`Entrada ${l.entrada} muy temprano: ¿quisiste decir ${Number(l.entrada.slice(0, 2)) + 10}:${l.entrada.slice(3)}?`);
    }
    if (l.employeeId && (veces.get(l.employeeId) ?? 0) > 1) avisos.push("Aparece más de una vez en el mensaje");
    return { ...l, avisos };
  });
}

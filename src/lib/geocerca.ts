/**
 * Geocerca: comprueba que el celular esté cerca de uno de los locales.
 *
 * Los locales se configuran en el servidor (variable LOCALES_JSON), por ejemplo:
 *   LOCALES_JSON=[{"nombre":"Principal","lat":-3.99313,"lon":-79.20422},
 *                 {"nombre":"Padel","lat":-3.97,"lon":-79.21}]
 *   GEOCERCA_RADIO_M=100
 *
 * Si no hay locales configurados, la marcación se acepta pero se guarda la
 * ubicación igual (así se puede empezar a usar antes de tener las coordenadas).
 *
 * ETIQUETAS NFC: cada local puede tener un código secreto ("nfc"). La etiqueta
 * pegada en el local guarda el enlace  https://<sitio>/marcar?nfc=<código>.
 *   LOCALES_JSON=[{"nombre":"Principal","lat":-3.99313,"lon":-79.20422,"nfc":"k7P2xQ9m"}]
 * Si algún local tiene código, ya no hay botón: se marca SOLO tocando la etiqueta.
 * (Un local con "nfc" pero sin lat/lon acepta la marca sin revisar la ubicación.)
 */

export interface Local {
  nombre: string;
  lat: number;
  lon: number;
  nfc?: string;
}

/** Lista cruda de LOCALES_JSON (con o sin coordenadas). */
function leerLocales(): Partial<Local>[] {
  try {
    const lista = JSON.parse(process.env.LOCALES_JSON ?? "[]");
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

/** true si hay al menos una etiqueta NFC configurada → se marca solo con la etiqueta. */
export function nfcActivo(): boolean {
  return leerLocales().some((l) => typeof l.nfc === "string" && l.nfc.length > 0);
}

/** Busca el local al que pertenece el código de una etiqueta (o null si no existe). */
export function localPorEtiqueta(codigo: string): Partial<Local> | null {
  return leerLocales().find((l) => typeof l.nfc === "string" && l.nfc.length > 0 && l.nfc === codigo) ?? null;
}

export const RADIO_M = Number(process.env.GEOCERCA_RADIO_M ?? 100);

export function localesConfigurados(): Local[] {
  return leerLocales().filter((l): l is Local => typeof l.lat === "number" && typeof l.lon === "number");
}

/** Distancia en metros entre dos puntos (fórmula de Haversine). */
export function distanciaMetros(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

export interface ResultadoGeocerca {
  dentro: boolean;
  local: string | null;
  distancia: number | null;
  /** true cuando todavía no hay locales configurados. */
  sinConfigurar: boolean;
}

/**
 * Busca el local más cercano y dice si el celular está dentro del radio.
 * Si se pasa `soloEn` (el local de la etiqueta NFC), se mide la distancia solo a ese local.
 */
export function revisarUbicacion(lat: number, lon: number, precision?: number, soloEn?: Partial<Local>): ResultadoGeocerca {
  if (soloEn && (typeof soloEn.lat !== "number" || typeof soloEn.lon !== "number")) {
    // Etiqueta de un local sin coordenadas todavía: se acepta (se guarda la ubicación igual)
    return { dentro: true, local: soloEn.nombre ?? null, distancia: null, sinConfigurar: true };
  }
  const locales = soloEn ? [soloEn as Local] : localesConfigurados();
  if (locales.length === 0) return { dentro: true, local: null, distancia: null, sinConfigurar: true };

  let mejor = { local: locales[0].nombre, distancia: Infinity };
  for (const l of locales) {
    const d = distanciaMetros(lat, lon, l.lat, l.lon);
    if (d < mejor.distancia) mejor = { local: l.nombre, distancia: d };
  }
  // El GPS del celular tiene margen de error: se le da hasta 50 m extra de tolerancia
  const margen = Math.min(precision ?? 0, 50);
  return { dentro: mejor.distancia <= RADIO_M + margen, ...mejor, sinConfigurar: false };
}

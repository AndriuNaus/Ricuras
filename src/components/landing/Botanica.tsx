import { ImageIcon } from "lucide-react";

/**
 * Elementos gráficos de la marca Ricuras: ramas de café en línea (como el logo
 * y los posts de Instagram), separadores y espacios para fotos reales.
 */

/** Rama de café dibujada en línea (hojas + granos). Solo decorativa. */
export function RamaCafe({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 240"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <path d="M60 238C56 180 64 120 60 6" />
      <path d="M59 206C40 203 25 190 20 170c19 3 34 16 39 36z" />
      <path d="M59 206L28 178" />
      <path d="M61 176c19-3 34-16 39-36-19 3-34 16-39 36z" />
      <path d="M61 176l31-28" />
      <path d="M60 142c-17-3-30-15-34-33 17 3 30 15 34 33z" />
      <path d="M60 142l-27-25" />
      <path d="M61 110c16-3 28-14 32-31-16 3-28 14-32 31z" />
      <path d="M61 110l25-23" />
      <path d="M60 78c-13-3-22-12-25-26 13 3 22 12 25 26z" />
      <path d="M61 52c11-2 19-10 21-21-11 2-19 10-21 21z" />
      <circle cx="52" cy="190" r="4.5" />
      <circle cx="46" cy="196" r="4.5" />
      <circle cx="68" cy="128" r="4" />
      <circle cx="73" cy="134" r="4" />
    </svg>
  );
}

/** Hojita usada en separadores y listas. */
export function Hojita({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 21V9" />
      <path d="M12 15c-3.5-.4-6-2.6-6.6-6 3.5.4 6 2.6 6.6 6z" />
      <path d="M12 12c3.5-.4 6-2.6 6.6-6-3.5.4-6 2.6-6.6 6z" />
    </svg>
  );
}

/** Separador dorado: línea – hojita – línea. */
export function Ornamento({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`flex items-center gap-2.5 text-ricuras-dorado ${className}`}>
      <span className="h-px w-11 bg-current" />
      <Hojita className="w-5 h-5" />
      <span className="h-px w-11 bg-current" />
    </div>
  );
}

/**
 * Logo de Ricuras (redibujado a partir de la foto de perfil de Instagram):
 * taza dorada con vapor y hojas. Las hojas y la taza usan `currentColor`
 * (dorado); las nervaduras usan el color del fondo (verde por defecto).
 * La versión completa con círculo está en /public/logo-ricuras.svg.
 */
export function MarcaRicuras({
  className = "",
  fondo = "#024B38",
}: {
  className?: string;
  fondo?: string;
}) {
  return (
    <svg viewBox="12 14 76 68" aria-hidden="true" className={className}>
      {/* Hojas */}
      <g fill="currentColor">
        <path d="M47 43Q35.3 34.5 21 37Q33.6 41.6 47 43Z" />
        <path d="M49 43Q63.4 40.5 77 35Q61.5 33.6 49 43Z" />
        <path d="M47 44Q44.8 30.9 33 25Q31.9 40.4 47 44Z" />
        <path d="M49 44Q65.1 42.1 67 26Q53.8 30.8 49 44Z" />
        <path d="M48 42Q49.9 32.1 44 24Q40.1 34.3 48 42Z" />
        <path d="M48 42Q57.1 34.6 55 23Q47.7 31.1 48 42Z" />
      </g>
      {/* Nervaduras de las hojas */}
      <g fill="none" stroke={fondo} strokeWidth="0.7" strokeLinecap="round">
        <path d="M47 43Q34.4 38.1 21 37" />
        <path d="M49 43Q62.5 37.1 77 35" />
        <path d="M47 44Q38.4 35.7 33 25" />
        <path d="M49 44Q59.4 36.4 67 26" />
        <path d="M48 42Q45 33.2 44 24" />
        <path d="M48 42Q52.4 32.8 55 23" />
      </g>
      {/* Vapor y taza */}
      <g fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M43 67c-6-5 5-9 0-15c-3-4 3-7 5-9" strokeWidth="3" />
        <path d="M34 50v12a8 8 0 0 0 16 0v-12" />
        <path d="M55.5 50v27" />
        <path d="M55.5 51h3a6 6 0 0 1 0 12h-3" />
      </g>
    </svg>
  );
}

/** Título de sección: frase a mano + titular grueso + separador. */
export function TituloSeccion({
  acento,
  titulo,
  oscuro = false,
  centrado = false,
}: {
  acento: string;
  titulo: string;
  oscuro?: boolean;
  centrado?: boolean;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${centrado ? "items-center text-center" : "items-start"}`}>
      <p className={`font-script text-2xl sm:text-[1.7rem] leading-tight ${oscuro ? "text-ricuras-dorado-claro" : "text-ricuras-tierra"}`}>
        {acento}
      </p>
      <h2
        className={`font-display font-normal uppercase leading-none text-[2.4rem] sm:text-5xl lg:text-[3.6rem] ${
          oscuro ? "text-ricuras-crema" : "text-ricuras-verde"
        }`}
      >
        {titulo}
      </h2>
      <Ornamento className="pt-2" />
    </div>
  );
}

/**
 * Espacio reservado para una foto real. Cuando lleguen las fotos del
 * restaurante, cambiar por <Image src="/fotos/..." /> de next/image.
 */
export function FotoPendiente({
  etiqueta,
  oscuro = false,
  className = "",
}: {
  etiqueta: string;
  oscuro?: boolean;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={`Foto pendiente: ${etiqueta}`}
      className={`flex flex-col items-center justify-center gap-2 text-center p-6 ${
        oscuro
          ? "bg-ricuras-noche border-[1.5px] border-dashed border-ricuras-dorado-claro/60 text-ricuras-crema"
          : "bg-ricuras-arena text-[#4A3F2A]"
      } ${className}`}
    >
      <ImageIcon className={`w-8 h-8 ${oscuro ? "text-ricuras-dorado-claro" : "text-[#6B5A3A]"}`} aria-hidden="true" />
      <span className="text-sm font-semibold">{etiqueta}</span>
    </div>
  );
}

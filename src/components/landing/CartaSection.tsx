"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import { RamaCafe, TituloSeccion, Foto } from "./Botanica";

/**
 * Carta completa del restaurante. Cada página del PDF "Menú Ricuras Sal y Dulce"
 * está convertida a imagen en public/menu/carta-01.webp … carta-20.webp.
 * Para actualizar la carta: reemplazar esas imágenes (mismo nombre y tamaño)
 * o cambiar TOTAL_PAGINAS si cambia el número de páginas.
 */
const TOTAL_PAGINAS = 20;
const ANCHO = 1152;
const ALTO = 1861;

const PAGINAS = Array.from({ length: TOTAL_PAGINAS }, (_, i) => ({
  src: `/menu/carta-${String(i + 1).padStart(2, "0")}.webp`,
  alt: `Carta de Ricuras de Sal y Dulce, página ${i + 1} de ${TOTAL_PAGINAS}`,
}));

// Atajos a cada sección de la carta (número de página, empezando en 1)
const SECCIONES = [
  { label: "Bebidas", pagina: 2 },
  { label: "Desayunos", pagina: 4 },
  { label: "Bolones", pagina: 8 },
  { label: "Patacones", pagina: 10 },
  { label: "Combos y empanadas", pagina: 12 },
  { label: "Sánduches", pagina: 14 },
  { label: "Ensaladas y wraps", pagina: 15 },
  { label: "Waffles", pagina: 16 },
  { label: "Postres", pagina: 18 },
];

// Platos destacados: foto y descripción tomadas de la carta. "pagina" = dónde aparece en la carta.
const DESTACADOS = [
  { nombre: "Tigrillo 1", tag: "Desayuno", foto: "tigrillo-1", pagina: 4, descripcion: "Verde revuelto con queso manaba y huevo, con chicharrón de El Prado o chorizo ahumado." },
  { nombre: "Tigresa 1", tag: "Desayuno", foto: "tigresa-1", pagina: 4, descripcion: "Yuca revuelta con queso manaba y huevo, con chicharrón de El Prado o chorizo ahumado." },
  { nombre: "Montubio 2", tag: "Desayuno", foto: "montubio-2", pagina: 4, descripcion: "Bolón de verde con chicharrón, chorizo ahumado, huevo frito, ensalada y salprieta manabita." },
  { nombre: "Bolón de verde con chicharrón", tag: "Bolones", foto: "bolon-verde-chicharron", pagina: 8, descripcion: "Tradicional crocante frito o suave cocinado." },
  { nombre: "Sango lojano", tag: "Desayuno", foto: "sango-lojano", pagina: 7, descripcion: "Ancestral sango de harina de maíz con queso, chicharrón de El Prado y ensalada." },
  { nombre: "Patacones con cheddar y chorizo", tag: "Patacones", foto: "patacones-cheddar-chorizo", pagina: 10, descripcion: "Acompañados de ensalada." },
  { nombre: "Canoa de maduro con carne", tag: "Canoas", foto: "canoa-maduro-carne", pagina: 13, descripcion: "Canoa de plátano maduro rellena de carne y queso, con salprieta y ensalada." },
  { nombre: "Corviche de camarón", tag: "Envueltos", foto: "corviche-camaron", pagina: 12, descripcion: "Corviche relleno de camarón." },
  { nombre: "Chicken and waffle", tag: "Waffles", foto: "chicken-and-waffle", pagina: 16, descripcion: "Waffle con fajitas de pollo crujientes y miel de maple." },
  { nombre: "Tres leches", tag: "Postres", foto: "tres-leches", pagina: 18, descripcion: "Cubierto con crema chantilly y decorado con frutas frescas." },
];

export function CartaSection() {
  const pista = useRef<HTMLDivElement>(null);
  // Página abierta en grande (índice desde 0) o null si está cerrada
  const [abierta, setAbierta] = useState<number | null>(null);

  /** Desliza la fila de páginas hasta la página indicada (índice desde 0). */
  const irA = (indice: number, comportamiento: ScrollBehavior = "smooth") => {
    const el = pista.current?.children[indice] as HTMLElement | undefined;
    if (el && pista.current) {
      pista.current.scrollTo({ left: el.offsetLeft - pista.current.offsetLeft, behavior: comportamiento });
    }
  };

  /** Desde un plato destacado: baja hasta la carta y muestra su página. */
  const verEnCarta = (pagina: number) => {
    // Primero se cambia la página al instante y luego se baja suave
    // (Chrome cancela uno de los dos si ambos desplazamientos son suaves a la vez)
    irA(pagina - 1, "instant");
    document.getElementById("carta-completa")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const mover = (direccion: 1 | -1) => {
    const p = pista.current;
    if (!p) return;
    const ancho = (p.children[0] as HTMLElement | undefined)?.offsetWidth ?? p.clientWidth;
    p.scrollBy({ left: direccion * (ancho + 16), behavior: "smooth" });
  };

  const cambiarAbierta = useCallback((direccion: 1 | -1) => {
    setAbierta((a) => (a === null ? a : Math.min(TOTAL_PAGINAS - 1, Math.max(0, a + direccion))));
  }, []);

  // Teclado en la vista ampliada: Esc cierra, flechas cambian de página
  useEffect(() => {
    if (abierta === null) return;
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierta(null);
      if (e.key === "ArrowRight") cambiarAbierta(1);
      if (e.key === "ArrowLeft") cambiarAbierta(-1);
    };
    document.addEventListener("keydown", alPresionar);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", alPresionar);
      document.body.style.overflow = "";
    };
  }, [abierta, cambiarAbierta]);

  return (
    <section id="menu" className="relative overflow-hidden py-20 md:py-24">
      <RamaCafe className="absolute -right-12 top-10 w-[260px] h-[520px] text-ricuras-verde opacity-[0.09] -rotate-[10deg]" />

      {/* Lo más pedido: platos con foto (de la carta) */}
      <div className="relative max-w-[1240px] mx-auto px-4 sm:px-6 flex flex-col gap-8">
        <TituloSeccion acento="Lo más pedido" titulo="Sal, dulce y café" />
        <div className="grid gap-5 grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-5">
          {DESTACADOS.map((p) => (
            <button
              key={p.foto}
              type="button"
              onClick={() => verEnCarta(p.pagina)}
              className="group text-left bg-white rounded-[22px] overflow-hidden flex flex-col shadow-[0_1px_0_rgba(2,75,56,0.08),0_12px_30px_rgba(2,75,56,0.08)] focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
            >
              <Foto
                src={`/fotos/platos/${p.foto}.webp`}
                alt={p.nombre}
                sizes="(max-width: 480px) 100vw, (max-width: 1024px) 50vw, 240px"
                className="w-full aspect-[4/3]"
              />
              <div className="px-4 pt-4 pb-5 flex flex-col gap-1.5 flex-1">
                <span className="self-start text-[10px] font-bold tracking-[0.12em] uppercase text-ricuras-verde bg-ricuras-menta px-2 py-0.5 rounded-full">
                  {p.tag}
                </span>
                <h3 className="font-display font-normal uppercase text-[21px] leading-tight text-ricuras-carbon">{p.nombre}</h3>
                <p className="text-[13px] text-[#4F4A40]">{p.descripcion}</p>
                <span className="mt-auto pt-2 text-xs font-bold text-ricuras-tierra group-hover:underline">Ver en la carta · pág. {p.pagina}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Carta completa */}
      <div id="carta-completa" className="relative max-w-[1240px] mx-auto px-4 sm:px-6 mt-16 flex flex-col gap-8 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <TituloSeccion acento="Nuestra carta" titulo="La carta completa" />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => mover(-1)}
              aria-label="Páginas anteriores"
              className="w-12 h-12 rounded-full border-[1.5px] border-ricuras-verde text-ricuras-verde flex items-center justify-center hover:bg-ricuras-menta transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => mover(1)}
              aria-label="Páginas siguientes"
              className="w-12 h-12 rounded-full bg-ricuras-verde text-ricuras-crema flex items-center justify-center hover:bg-ricuras-noche transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Atajos por sección */}
        <div role="group" aria-label="Secciones de la carta" className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
          {SECCIONES.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => irA(s.pagina - 1)}
              className="shrink-0 px-5 py-2.5 rounded-full border-[1.5px] border-ricuras-verde text-ricuras-verde text-sm font-semibold hover:bg-ricuras-menta transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Páginas de la carta: se deslizan de lado (con el dedo o las flechas) */}
      <div
        ref={pista}
        className="relative mt-8 flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-4"
        // Mismo margen que el resto de la página; scroll-padding hace que el "imán" respete ese margen
        style={{
          paddingInline: "max(1rem, calc((100vw - 1240px) / 2 + 1.5rem))",
          scrollPaddingInline: "max(1rem, calc((100vw - 1240px) / 2 + 1.5rem))",
        }}
      >
        {PAGINAS.map((p, i) => (
          <button
            key={p.src}
            type="button"
            onClick={() => setAbierta(i)}
            aria-label={`Ver en grande: página ${i + 1}`}
            className="group relative shrink-0 snap-start w-[78vw] sm:w-[340px] lg:w-[360px] rounded-[18px] overflow-hidden bg-white shadow-[0_12px_30px_rgba(2,75,56,0.12)] focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
          >
            <Image
              src={p.src}
              alt={p.alt}
              width={ANCHO}
              height={ALTO}
              sizes="(max-width: 640px) 78vw, 360px"
              priority={i < 2}
              className="w-full h-auto"
            />
            <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-ricuras-verde/90 text-ricuras-crema text-xs font-semibold px-3 py-1.5 opacity-90 group-hover:opacity-100">
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
              {i + 1}/{TOTAL_PAGINAS}
            </span>
          </button>
        ))}
      </div>

      <p className="relative max-w-[1240px] mx-auto px-4 sm:px-6 mt-3 text-sm text-[#4F4A40]">
        Toca una página para verla en grande. Precios en dólares.
      </p>

      {/* Vista ampliada de una página */}
      {abierta !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Carta, página ${abierta + 1} de ${TOTAL_PAGINAS}`}
          className="fixed inset-0 z-[60] bg-black/90 flex flex-col"
          onClick={() => setAbierta(null)}
        >
          <div className="flex items-center justify-between px-4 py-3 text-white" onClick={(e) => e.stopPropagation()}>
            <span className="text-sm font-semibold">
              Página {abierta + 1} de {TOTAL_PAGINAS}
            </span>
            <button
              type="button"
              onClick={() => setAbierta(null)}
              aria-label="Cerrar"
              className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* La página llena la altura; en celular se puede hacer zoom con los dedos */}
          <div className="relative flex-1 overflow-auto flex items-start justify-center px-2 pb-4">
            <Image
              key={abierta}
              src={PAGINAS[abierta].src}
              alt={PAGINAS[abierta].alt}
              width={ANCHO}
              height={ALTO}
              sizes="100vw"
              className="h-auto w-full max-w-[720px]"
              onClick={(e) => e.stopPropagation()}
            />
          </div>

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); cambiarAbierta(-1); }}
            disabled={abierta === 0}
            aria-label="Página anterior"
            className="absolute left-2 sm:left-6 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-ricuras-verde text-ricuras-crema flex items-center justify-center shadow-lg disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
          >
            <ChevronLeft className="w-6 h-6" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); cambiarAbierta(1); }}
            disabled={abierta === TOTAL_PAGINAS - 1}
            aria-label="Página siguiente"
            className="absolute right-2 sm:right-6 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-ricuras-verde text-ricuras-crema flex items-center justify-center shadow-lg disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
          >
            <ChevronRight className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}

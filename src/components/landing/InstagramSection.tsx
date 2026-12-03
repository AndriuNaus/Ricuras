import { Instagram } from "lucide-react";
import { TituloSeccion, Foto } from "./Botanica";

const INSTAGRAM_URL = "https://www.instagram.com/ricurasdesalydulce/";

// Fotos de la carta del restaurante (public/fotos/platos/); cada una lleva al Instagram
const POSTS = [
  { foto: "frappe-de-oreo", nombre: "Frappé de Oreo" },
  { foto: "sparkling-passion", nombre: "Sparkling passion" },
  { foto: "waffle-banana-caramelizada", nombre: "Waffle de banana caramelizada" },
  { foto: "emborrajados", nombre: "Emborrajados de la casa" },
  { foto: "ensalada-de-camaron", nombre: "Ensalada de camarón" },
  { foto: "lasagna-maduro-carne", nombre: "Lasaña de maduro con carne" },
];

export function InstagramSection() {
  return (
    <section id="instagram" className="py-20 md:py-24 px-4 sm:px-6">
      <div className="max-w-[1240px] mx-auto flex flex-col gap-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <TituloSeccion acento="Síguenos" titulo="@ricurasdesalydulce" />
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-ricuras-verde text-ricuras-crema text-sm font-bold hover:bg-ricuras-noche transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
          >
            <Instagram className="w-4 h-4" aria-hidden="true" />
            Ver en Instagram
          </a>
        </div>

        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
          {POSTS.map((p) => (
            <a
              key={p.foto}
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${p.nombre} — ver en Instagram`}
              className="group block w-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ricuras-dorado"
            >
              <Foto
                src={`/fotos/platos/${p.foto}.webp`}
                alt={p.nombre}
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 200px"
                className="w-full aspect-square rounded-2xl transition-opacity group-hover:opacity-90"
              />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

import { Navbar } from "@/components/landing/Navbar";
import { Hero } from "@/components/landing/Hero";
import { CartaSection } from "@/components/landing/CartaSection";
import { CoffeeSection } from "@/components/landing/CoffeeSection";
import { LocationsSection } from "@/components/landing/LocationsSection";
import { ReservasSection } from "@/components/landing/ReservasSection";
import { Reviews } from "@/components/landing/Reviews";
import { InstagramSection } from "@/components/landing/InstagramSection";
import { Footer } from "@/components/landing/Footer";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-ricuras-crema text-ricuras-carbon font-body">
      <Navbar />
      <main className="flex-1">
        <Hero />
        <CartaSection />
        <CoffeeSection />
        <LocationsSection />
        <ReservasSection />
        <Reviews />
        <InstagramSection />
      </main>
      <Footer />
    </div>
  );
}

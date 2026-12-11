import { StationAlive } from "@/components/alive/StationAlive";

// Strona główna to cała gra: żywe miasteczko Kepler Town. Komponent serwerowy, a interaktywność jest w StationAlive ("use client").
export default function HomePage() {
  return <StationAlive />;
}

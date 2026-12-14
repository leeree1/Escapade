import { Game } from "@/components/alive/Game";

// Strona główna to cała gra: kreator postaci, a potem życie w Kepler Town. Komponent serwerowy, a interaktywność jest w Game ("use client").
export default function HomePage() {
  return <Game />;
}

import { Game } from "@/components/alive/Game";

// Strona główna to cała gra: od razu życie w Kepler Town (ośmioro mieszkańców, bez kreatora postaci). Komponent serwerowy, a interaktywność jest w Game ("use client").
export default function HomePage() {
  return <Game />;
}

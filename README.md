# Escapade: Station Alive

> Dawniej **NaSpontanie** · Formerly **NaSpontanie**

[🇵🇱 Polski](#-polski) · [🇬🇧 English](#-english)

---

## 🇵🇱 Polski

### O grze

**Station Alive** to mała przeglądarkowa symulacja życia w stylu The Sims (cała gra jest po angielsku). Na stacji kosmicznej stoi miasteczko **Kepler Town** w kosmicznym stylu pixel-art: widok z góry na moduły stacji bez dachów, neonowy korytarz i otwarty kosmos dookoła (gwiazdy, planeta, satelita). Jest tu dziewięć miejsc (sypialnia, stołówka, klinika, sterownia, szklarnia, hangar, park, klub Nebula, podtrzymywanie życia) i ośmioro mieszkańców.

- Każdy mieszkaniec to **pikselowy ludzik** (sprite w SVG) z własnym wyglądem, pracą i charakterem. Ma miejsce pobytu, **nastrój, zmęczenie, głód, cel i krótką pamięć** (5 ostatnich zdarzeń).
- Mieszkańcy sami chodzą ulicami, pracują, jedzą w stołówce, śpią w kapsułach, spotykają się i rozmawiają. Nad głową każdego jest dymek z inicjałami i ikonką tego, co robi (🔧 🍜 💤 💬), a gdy ktoś mówi, w dymku pojawiają się jego słowa. Ważne zdarzenia trafiają do **dziennika stacji**.
- Jeden tick to 10 minut czasu w miasteczku. Grę można zatrzymać i przyspieszyć (1x/2x/4x).
- **Kliknięcie ludzika** pokazuje jego myśli, potrzeby i pamięć oraz otwiera jego **terminal**. Możesz napisać do mieszkańca, np. „go grab some food”, a on odpowie w swojej roli i zrobi to w miasteczku.

Projekt zaczynał jako zespołowa aplikacja **NaSpontanie** do planowania wycieczek (web w HTML/JS + aplikacja mobilna we Flutterze). Później był grą detektywistyczną, a teraz jest symulacją. Stack i dobre praktyki z migracji na Next.js zostały. Aplikacja mobilna i skrypty Supabase są na gałęzi `main`.

### Trzy „mózgi” za jednym interfejsem

Symulacja nie wie, kto podejmuje decyzję (`src/sim/brain.ts`):

1. **Reguły (zawsze, za darmo).** Maszyna stanów w `src/sim/rules.ts`: zmęczony idzie spać, głodny jeść, samotny szuka towarzystwa, a w innym wypadku pracuje albo idzie na spacer. Działa bez internetu i bez klucza. To też tryb awaryjny przy każdym błędzie AI.
2. **Terminal mieszkańca przez Claude Code CLI (bez płatnego API).** Serwer uruchamia na Twoim komputerze `claude -p` z personą mieszkańca (plik `CLAUDE.md` w jego folderze tymczasowym) i aktualnym stanem miasteczka. Claude odpowiada w roli i zwraca nowy cel (JSON walidowany zod), który ludzik wykonuje w następnym ticku. Rozmowa jest ciągła (`--resume`). Korzysta z subskrypcji, na którą zalogowane jest CLI.
3. **Klucz Gemini API (opcjonalnie, później).** Gdy ustawisz `GEMINI_API_KEY`, co 3 ticki jeden mieszkaniec dostaje decyzję z modelu (`/api/agent-think`): timeout 8 s, walidacja zod, limit 12 zapytań/min, a przy błędzie zostają reguły. Bez klucza nic się nie wysyła.

### Uruchomienie

Wymagany Node.js 24 (działa też na nowszym).

```bash
cd web
npm install
npm run dev          # http://localhost:3000
npm test             # testy Vitest
npm run typecheck    # sprawdzenie typów TypeScript
npm run storybook    # Storybook na http://localhost:6006
npm run build        # build produkcyjny
```

**Terminal z Claude:** zainstaluj Claude Code (`npm install -g @anthropic-ai/claude-code` albo instalator ze strony Claude Code), uruchom raz `claude` i zaloguj się. Potem `npm run dev`. Plakietka „Claude CLI … ready” w nagłówku znaczy, że terminal działa. Czerwona „Check Claude CLI” pokazuje po najechaniu dokładny powód (np. nie znaleziono programu, kod wyjścia i pierwsza linijka błędu, timeout).

Gdy nie działa: w tym samym terminalu, w którym uruchamiasz `npm run dev`, sprawdź `claude --version` (Windows: `where claude`), zaktualizuj przez `claude update` i zrestartuj `npm run dev`. Serwer szuka `claude` w PATH, a na Windowsie także w `%USERPROFILE%\.local\bin\claude.exe` i `%APPDATA%\npm\claude.cmd`. Możesz też podać pełną ścieżkę w zmiennej `CLAUDE_BIN`.

**API później:** dopisz `GEMINI_API_KEY=...` do `web/.env.local` (plik jest w `.gitignore`) albo w ustawieniach Vercel i uruchom serwer ponownie. Plakietka zmieni się na „Brain: AI + rules”. Opcjonalnie `GEMINI_MODEL` (domyślnie `gemini-3.8-flash`).

### Bezpieczeństwo terminala

Terminal uruchamia program na komputerze, więc jest zamknięty:

- działa tylko w trybie deweloperskim (`NODE_ENV !== "production"`), w produkcji zwraca 403,
- tylko dla `localhost`/`127.0.0.1`: sprawdzany jest nagłówek `Host` (ochrona przed DNS rebinding) i `Origin`,
- wymaga losowego tokenu sesji serwera (nagłówek `x-terminal-token`), którego obca strona nie może odczytać,
- wiadomość idzie do `claude` przez stdin, nigdy jako argument wiersza poleceń, a `--tools ""` wyłącza wszystkie narzędzia Claude (mieszkaniec tylko rozmawia, nie czyta plików i nie uruchamia komend),
- CLI działa w osobnym folderze tymczasowym, nie w repozytorium; limit 20 wiadomości/min, timeout 90 s, jedna rozmowa naraz na mieszkańca.

Nie wystawiaj `npm run dev` do sieci (np. `--hostname 0.0.0.0`).

### Stack

| Obszar | Technologia |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19 |
| Język | TypeScript (tryb `strict`) |
| Backend | Next.js Route Handlers (Node.js), Claude Code CLI, opcjonalnie Google Gemini API |
| Walidacja | zod (wejście z przeglądarki, odpowiedzi AI, odpowiedzi API po stronie klienta) |
| Style | Tailwind CSS 4, ikony `lucide-react`, fonty `next/font` |
| Testy | Vitest + Testing Library (jsdom) |
| Dokumentacja UI | Storybook 11 |

### Struktura

```
web/src/
├── app/
│   ├── page.tsx                     strona główna = gra
│   └── api/
│       ├── agent-terminal/route.ts  terminal mieszkańca przez lokalne Claude CLI (tylko localhost)
│       └── agent-think/route.ts     opcjonalna decyzja z Gemini (fallback: reguły)
├── sim/                             symulacja w czystych funkcjach (bez Reacta)
│   ├── types.ts                     typy: mieszkaniec, miejsce, decyzja, świat
│   ├── station.ts                   mapa miasteczka, ulice (BFS), mieszkańcy, zegar
│   ├── rules.ts                     darmowy mózg: maszyna stanów
│   ├── schedule.ts                  plan dnia: sen, śniadanie, praca, obiad, kolacja, wieczór
│   ├── engine.ts                    jeden tick: ruch, rozmowy, potrzeby, dziennik
│   ├── lines.ts, random.ts          zdania do rozmów, losowość z ziarnem
│   └── brain.ts                     interfejs mózgu: reguły albo serwer
├── server/                          tylko serwer
│   ├── claudeCli.ts                 uruchamianie `claude -p`, parsowanie odpowiedzi
│   ├── localOnly.ts                 strażnik: tylko dev + localhost + token
│   ├── agentBrain.ts                klient Gemini (timeout, walidacja zod)
│   └── rateLimit.ts, validation.ts  limiter zapytań, format błędów zod
├── lib/                             wywołania API terminala, `cn`
└── components/alive/                mapa pixel-art (TownArt, TownMap, Person), panel mieszkańca, terminal, dziennik
```

### Decyzje projektowe

- **Logika w czystych funkcjach.** `tick(world, overrides, rng)` dostaje stary świat i zwraca nowy, niczego nie mutując. React tylko odpala tick co kilka sekund i rysuje wynik, a całą symulację testuję bez przeglądarki.
- **Losowość z ziarnem** (`createRng`): ten sam seed daje ten sam przebieg, więc testy są powtarzalne.
- **AI tylko doradza.** Decyzja z Claude/Gemini to „cel na kilka ticków”. Reguły dalej pilnują potrzeb (bardzo zmęczony i tak pójdzie spać), a `normalizeDecision` poprawia nielogiczne cele (IRIS nie je i nie śpi).
- **Nie ufamy AI.** Każda odpowiedź modelu przechodzi przez schemat zod. Zła odpowiedź oznacza powrót do reguł, a nie błąd gry.
- **Pixel-art bez obrazków.** Ludziki, meble i podłogi to prostokąty SVG na siatce kafelków 16 px z `shape-rendering="crispEdges"`, bez plików graficznych i silnika gry. Wygląd ludzika to dane (kolory + znak rozpoznawczy), więc nowy mieszkaniec to kilka linijek w `station.ts`.
- **Mapa w procentach.** Miejsca mają pozycje w %, więc mapa skaluje się do każdej szerokości, a przejścia ludzików to zwykłe przejścia CSS (`left`/`top`).

---

## 🇬🇧 English

### About the game

**Station Alive** is a tiny browser life sim in the spirit of The Sims. On a space station sits **Kepler Town**, drawn in a top-down space pixel-art style (roofless station modules, a neon corridor, open space with stars, a planet and a satellite around it): nine places (Habitat, Canteen, Clinic, Command Room, Greenhouse, Shuttle Hangar, Star Park, Nebula Lounge, Life Support) and eight residents.

- Every resident is a **pixel-art little person** (an SVG sprite) with their own look, job and personality, plus a location, **mood, fatigue, hunger, a goal and a short memory** (last 5 events).
- They walk the streets, work, eat in the canteen, sleep in their pods, meet and chat; a bubble above each head shows their initials and an activity icon (🔧 🍜 💤 💬), or their words when they speak; notable events go to the **station log**.
- One tick is 10 minutes of town time, with pause and 1x/2x/4x speed.
- **Click a resident** to see their thoughts, needs and memory and open their **terminal**. Type e.g. "go grab some food"; they answer in character and do it in town.

The project started as the team app **NaSpontanie**, a trip planner (plain HTML/JS web app + Flutter mobile app), then became a detective game and is now a life sim. The stack and practices from the Next.js migration remain. The mobile app and Supabase scripts are on `main`.

### Three brains behind one interface (`src/sim/brain.ts`)

1. **Rules (always on, free).** A state machine in `src/sim/rules.ts`: tired → sleep, hungry → eat, lonely → find company, otherwise work or take a walk. No network, no key. Also the fallback on any AI error.
2. **Resident terminal via the Claude Code CLI (no paid API).** The server runs `claude -p` on your machine with the resident's persona (a `CLAUDE.md` in their temp folder) and the current town state. Claude answers in character and returns a new goal (zod-validated JSON) that the resident carries out on the next tick. Conversations continue via `--resume`. It uses the subscription the CLI is logged in with.
3. **Gemini API key (optional, later).** With `GEMINI_API_KEY` set, one resident gets a model decision every 3 ticks (`/api/agent-think`): 8 s timeout, zod validation, 12 requests/min, rules take over on any error. Without a key nothing is sent.

### Getting started

```bash
cd web
npm install
npm run dev          # http://localhost:3000
npm test             # Vitest
npm run typecheck    # TypeScript
npm run storybook    # Storybook at http://localhost:6006
npm run build        # production build
```

**Claude terminal:** install Claude Code, run `claude` once and log in, then `npm run dev`. The "Claude CLI … ready" badge means it works; a red "Check Claude CLI" badge shows the exact reason on hover (not found, exit code + first error line, timeout).

If it fails: in the same terminal where you run `npm run dev`, check `claude --version` (Windows: `where claude`), run `claude update` and restart `npm run dev`. The server looks for `claude` in PATH and, on Windows, also in `%USERPROFILE%\.local\bin\claude.exe` and `%APPDATA%\npm\claude.cmd`. You can also set the full path in `CLAUDE_BIN`.

**API later:** add `GEMINI_API_KEY=...` to `web/.env.local` (git-ignored) or Vercel settings and restart. The badge switches to "Brain: AI + rules". Optional `GEMINI_MODEL` (defaults to `gemini-3.8-flash`).

### Terminal security

It starts a program on your computer, so it is locked down: dev mode only (403 in production); `localhost` only, checking the `Host` header (DNS rebinding) and `Origin`; a random per-server token in `x-terminal-token`; the message goes to `claude` via stdin, never as a command-line argument, and `--tools ""` disables all Claude tools (residents can only talk); the CLI runs in a temp folder, not the repo; 20 messages/min, 90 s timeout, one conversation per resident at a time. Never expose `npm run dev` to a network.

### Tech stack

Next.js 16 (App Router), React 19, TypeScript (`strict`), Next.js Route Handlers, Claude Code CLI, optional Google Gemini API, zod, Tailwind CSS 4, Vitest + Testing Library, Storybook 11.

### Design decisions

- **A daily routine instead of dice rolls.** Every resident follows a schedule (`schedule.ts`, shifted by a few minutes per person): sleep in their own bed, morning coffee, breakfast, work, lunch, dinner, an evening of rest or chatting. Urgent needs can interrupt it.
- **Walking through doors, not walls.** `walk.ts` (pure, tested) turns "in the canteen, eating" into a specific chair and builds a route: door, corridor, target door. `TownMap` moves the residents with a `requestAnimationFrame` loop at a calm pace (~70 px/s), writing positions straight to the DOM so React doesn't re-render 60 times a second.
- **Logic lives in pure functions.** `tick(world, overrides, rng)` takes the old world and returns a new one without mutation. React only fires the tick every few seconds and renders the result; the whole simulation is tested without a browser.
- **Seeded randomness** (`createRng`) makes runs reproducible in tests.
- **The AI only advises.** A Claude/Gemini decision is a goal locked for a few ticks; rules still guard urgent needs, and `normalizeDecision` fixes illogical goals (IRIS never eats or sleeps).
- **AI output is untrusted.** Every model answer goes through a zod schema; a bad answer means falling back to rules, not a broken game.
- **Pixel art without images.** People, furniture and floors are SVG rectangles on a 16 px tile grid with `shape-rendering="crispEdges"`; no image files, no game engine. A resident's look is data (colours + one signature feature), so adding a resident is a few lines in `station.ts`.
- **Percent-based map.** Places are positioned in %, so the map scales to any width, and movement is a plain CSS transition on `left`/`top`.

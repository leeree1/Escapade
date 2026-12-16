# Escapade: Station Alive

[![CI](https://github.com/leeree1/Escapade/actions/workflows/ci.yml/badge.svg)](https://github.com/leeree1/Escapade/actions/workflows/ci.yml)

[🇵🇱 Polski](#-polski) · [🇬🇧 English](#-english)

---

## 🇵🇱 Polski

### O grze

**Station Alive** to mała przeglądarkowa symulacja życia w stylu The Sims (cała gra jest po angielsku). Akcja dzieje się w miasteczku **Kepler Town** na stacji kosmicznej, pokazanym w widoku 3D (three.js): moduły stacji, korytarz i otwarty kosmos dookoła (gwiazdy, planeta, satelita). Jest tu dziewięć miejsc (sypialnia, stołówka, klinika, sterownia, szklarnia, hangar, park, klub Nebula, podtrzymywanie życia) i ośmioro mieszkańców. Nie ma kreatora postaci ani dodatkowej postaci gracza — gra od razu zaczyna się od obserwowania załogi.

- Każdy mieszkaniec to **postać 3D** (z pikselowym portretem w panelach) z własnym wyglądem, pracą i charakterem. Ma miejsce pobytu, **nastrój, zmęczenie, głód, cel i krótką pamięć** (5 ostatnich zdarzeń).
- Mieszkańcy sami chodzą ulicami, pracują, jedzą w stołówce, śpią w kapsułach, spotykają się i rozmawiają. Nad głową każdego jest dymek z inicjałami i pikselową ikonką tego, co robi, a gdy ktoś mówi, w dymku pojawiają się jego słowa. Ważne zdarzenia trafiają do **dziennika stacji**.
- Jeden tick to 10 minut czasu w miasteczku. Grę można zatrzymać i przyspieszyć (1x/2x/4x).
- **Kliknięcie ludzika** pokazuje jego myśli, potrzeby i pamięć oraz otwiera jego **terminal**. Możesz napisać do mieszkańca, np. „go grab some food”, a on odpowie w swojej roli i zrobi to w miasteczku.
- **Polecenia w terminalu** (po polsku albo po angielsku) mieszkaniec naprawdę wykonuje w symulacji i w 3D:
  - „zbuduj nowy pokój” / „zbuduj siłownię” → idzie na miejsce, buduje przez ok. 2 godziny gry (rusztowanie rośnie, pasek postępu), a potem przy pokładzie pojawia się nowy moduł (obserwatorium, siłownia, biblioteka, warsztat, salon gier, ogród),
  - „postaw ławkę w parku” / „make a robot” → obiekt w pokoju (posąg, ławka, roślina, lampa, teleskop, robot, fontanna, szafa grająca),
  - „porozmawiaj z Sato” / „powiedz Kralowi "obiad gotowy"” → idzie do tej osoby i mówi to zdanie,
  - „zabij Krala” / „zabij inną postać” → umowna mechanika gry jak w The Sims, bez drastycznych scen: postać znika z gry, w jej miejscu staje pomnik ze świeczką, inni są smutni (nastrój, wspomnienia), świadkowie wiedzą, kto to zrobił, a reszta dowie się z plotek. Mieszkaniec może odmówić, np. gdy cel jest jego przyjacielem.
- **Mieszkańcy sami coś tworzą.** W wolnej chwili ktoś wpada na pomysł zgodny z charakterem (botanik sadzi roślinę albo buduje ogród, muzyk stawia szafę grającą, inżynier robota) i buduje go na oczach gracza. Bieżące zadanie widać na liście i w panelu mieszkańca (z przyciskiem „Cancel”).

Projekt zaczynał jako zespołowa aplikacja do planowania wycieczek (web w HTML/JS + aplikacja mobilna we Flutterze). Później był grą detektywistyczną, a teraz jest symulacją. Stack i dobre praktyki z migracji na Next.js zostały.

### Trzy „mózgi” za jednym interfejsem

Symulacja nie wie, kto podejmuje decyzję (`src/sim/brain.ts`):

1. **Reguły (zawsze, za darmo).** Maszyna stanów w `src/sim/rules.ts`: zmęczony idzie spać, głodny jeść, samotny szuka towarzystwa, a w innym wypadku pracuje albo idzie na spacer. Działa bez internetu i bez klucza. To też tryb awaryjny przy każdym błędzie AI.
2. **Terminal mieszkańca przez Claude Code CLI (bez płatnego API).** Serwer uruchamia na Twoim komputerze `claude -p` z personą mieszkańca (plik `CLAUDE.md` w jego folderze tymczasowym) i aktualnym stanem miasteczka. Claude odpowiada w roli i zwraca nowy cel oraz opcjonalną **akcję w grze** (`build_room`, `build_object`, `talk`, `eliminate`). Obie części walidujemy zodem (`src/sim/commands.ts`), a akcję wykonuje symulacja: model tylko wybiera, co zrobić. Rozmowa jest ciągła (`--resume`). Korzysta z subskrypcji, na którą zalogowane jest CLI. Bez CLI (np. na Vercel) albo po błędzie polecenia rozpoznaje darmowy parser reguł (`respondByRules`).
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

CI (GitHub Actions, `.github/workflows/ci.yml`) przy każdym pushu i pull requeście uruchamia w `web/`: `npm ci`, sprawdzenie typów, testy Vitest, build Next.js i build Storybooka.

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
| Grafika 3D | three.js, `@react-three/fiber`, `@react-three/drei` |
| Backend | Next.js Route Handlers (Node.js), Claude Code CLI, opcjonalnie Google Gemini API |
| Walidacja | zod (wejście z przeglądarki, odpowiedzi AI, odpowiedzi API po stronie klienta) |
| Style | Tailwind CSS 4, pikselowe ikony SVG (`PixelIcon`), fonty `next/font` |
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
│   ├── types.ts                     typy: mieszkaniec, miejsce, zadanie, budowa, świat
│   ├── station.ts                   mapa miasteczka, ulice (BFS), mieszkańcy, zegar
│   ├── rules.ts                     darmowy mózg: maszyna stanów (z zadaniami na górze)
│   ├── schedule.ts                  plan dnia: sen, śniadanie, praca, obiad, kolacja, wieczór
│   ├── engine.ts                    jeden tick: ruch, rozmowy, potrzeby, dziennik
│   ├── game.ts                      krok gry: tick → zadania → umysły
│   ├── commands.ts                  polecenia z terminala: schemat zod + parser PL/EN (reguły)
│   ├── projects.ts                  budowy, rozmowa na polecenie, eliminacja, pomniki, własne pomysły
│   ├── mind.ts, mindJobs.ts         pamięć, refleksje, plan dnia, plotki (+ zadania dla Claude)
│   ├── events.ts, relations.ts, mood.ts, personas.ts   zdarzenia, relacje, nastrój, osobowości
│   ├── save.ts                      zapis w localStorage (walidacja zod, migracja starych zapisów)
│   ├── lines.ts, random.ts, log.ts  zdania do rozmów, losowość z ziarnem, dziennik
│   └── brain.ts                     interfejs mózgu: reguły albo serwer
├── server/                          tylko serwer
│   ├── claudeCli.ts                 uruchamianie `claude -p`, parsowanie odpowiedzi i akcji
│   ├── mindPrompts.ts               prompty umysłów (plan, refleksja, dialog)
│   ├── localOnly.ts                 strażnik: tylko dev + localhost + token
│   ├── agentBrain.ts                klient Gemini (timeout, walidacja zod)
│   └── rateLimit.ts, validation.ts  limiter zapytań, format błędów zod
├── lib/                             wywołania API terminala i umysłów, `cn`
└── components/alive/                gra (Game, StationAlive), panel umysłu, lista, terminal, dziennik
    ├── walk.ts                      geometria chodzenia, działki i miejsca na budowy
    └── three/                       scena 3D: StationScene, Resident, meble, builds.ts (budowy i pomniki)
```

### Decyzje projektowe

- **Logika w czystych funkcjach.** `tick(world, overrides, rng)` dostaje stary świat i zwraca nowy, niczego nie mutując. React tylko odpala tick co kilka sekund i rysuje wynik, a całą symulację testuję bez przeglądarki.
- **Losowość z ziarnem** (`createRng`): ten sam seed daje ten sam przebieg, więc testy są powtarzalne.
- **AI tylko doradza.** Decyzja z Claude/Gemini to „cel na kilka ticków”. Reguły dalej pilnują potrzeb (bardzo zmęczony i tak pójdzie spać), a `normalizeDecision` poprawia nielogiczne cele (IRIS nie je i nie śpi).
- **Nie ufamy AI.** Każda odpowiedź modelu przechodzi przez schemat zod. Zła odpowiedź oznacza powrót do reguł, a nie błąd gry.
- **Jedna geometria dla symulacji i 3D.** Symulacja i meble używają planu w kafelkach 16 px, a scena 3D przelicza go na metry (`walk.ts` → `station3d.ts`). Dzięki temu drzwi, meble i ludzie są zawsze w tych samych miejscach. Portrety w panelach są nadal rysowane jako prostokąty SVG, bez plików graficznych.
- **Model wybiera, symulacja wykonuje.** Polecenie z terminala zamienia się w akcję ze ściśle określonego zbioru (schemat zod). Wykonuje ją czysty reducer (`applyCommand`), więc model nie może „wymyślić” niczego spoza gry, a wszystko da się przetestować bez Claude.
- **Autonomia bez psucia powtarzalności.** Własne pomysły mieszkańców losujemy funkcją `roll(tick, osoba)`, a nie wspólnym generatorem, więc reszta symulacji z tym samym ziarnem przebiega tak samo.
- **Zapis zgodny wstecz.** Nowe pola (`task`, `projects`, `fallen`) są opcjonalne w schemacie zapisu, a `addTown` dokłada je starym zapisom, więc nie trzeba podbijać wersji ani kasować gry.
- **Wygląd z danych.** Kolory, znak rozpoznawczy i zachowanie mieszkańca to kilka linijek w `station.ts`; scena 3D buduje z nich bryły, więc nie ma osobnych modeli ani assetów.

---

## 🇬🇧 English

### About the game

**Station Alive** is a tiny browser life sim in the spirit of The Sims. It is set in **Kepler Town**, a space-station town shown in 3D (three.js): station modules, a corridor and open space with stars, a planet and a satellite around it. There are nine places (Habitat, Canteen, Clinic, Command Room, Greenhouse, Shuttle Hangar, Star Park, Nebula Lounge, Life Support) and eight residents. There is no character creator and no separate player character — the game starts straight away with the crew.

- Every resident is a **3D character** (with a pixel portrait in the panels) with their own look, job and personality, plus a location, **mood, fatigue, hunger, a goal and a short memory** (last 5 events).
- They walk the streets, work, eat in the canteen, sleep in their pods, meet and chat; a bubble above each head shows their initials and a pixel activity icon, or their words when they speak; notable events go to the **station log**.
- One tick is 10 minutes of town time, with pause and 1x/2x/4x speed.
- **Click a resident** to see their thoughts, needs and memory and open their **terminal**. Type e.g. "go grab some food"; they answer in character and do it in town.
- **Terminal commands** (English or Polish) are carried out for real in the sim and in 3D: "build a new room" (they walk over, work for ~2 game hours while a scaffold grows, then a new module appears next to the deck), "make a statue in the park" (an object in a room), "talk to Sato" / "tell Kral "dinner is ready"" and "eliminate Kral" / "kill someone": a cartoon game mechanic like in The Sims, with no gore. The resident leaves the game, a memorial with a candle appears, the others mourn (mood, memories), witnesses know who did it and the rest learn it through gossip. A resident may refuse, e.g. to harm a close friend.
- **Residents create on their own.** In their free time someone gets an idea that fits their character (the botanist plants a tree or a garden dome, the musician a jukebox, the engineer a robot) and builds it in front of you. The current task shows in the list and in the resident panel (with a "Cancel" button).

The project started as a team trip-planner app (plain HTML/JS web app + Flutter mobile app), then became a detective game and is now a life sim. The stack and practices from the Next.js migration remain.

### Three brains behind one interface (`src/sim/brain.ts`)

1. **Rules (always on, free).** A state machine in `src/sim/rules.ts`: tired → sleep, hungry → eat, lonely → find company, otherwise work or take a walk. No network, no key. Also the fallback on any AI error.
2. **Resident terminal via the Claude Code CLI (no paid API).** The server runs `claude -p` on your machine with the resident's persona (a `CLAUDE.md` in their temp folder) and the current town state. Claude answers in character and returns a new goal (zod-validated JSON) that the resident carries out on the next tick. Conversations continue via `--resume`. It can also return an optional **game action** (`build_room`, `build_object`, `talk`, `eliminate`); both parts are zod-validated (`src/sim/commands.ts`) and the simulation carries the action out: the model only chooses. It uses the subscription the CLI is logged in with. Without the CLI (e.g. on Vercel) or after an error, a free rules parser (`respondByRules`) understands the commands.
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

CI (GitHub Actions, `.github/workflows/ci.yml`) runs on every push and pull request in `web/`: `npm ci`, typecheck, Vitest, the Next.js build and the Storybook build.

**Claude terminal:** install Claude Code, run `claude` once and log in, then `npm run dev`. The "Claude CLI … ready" badge means it works; a red "Check Claude CLI" badge shows the exact reason on hover (not found, exit code + first error line, timeout).

If it fails: in the same terminal where you run `npm run dev`, check `claude --version` (Windows: `where claude`), run `claude update` and restart `npm run dev`. The server looks for `claude` in PATH and, on Windows, also in `%USERPROFILE%\.local\bin\claude.exe` and `%APPDATA%\npm\claude.cmd`. You can also set the full path in `CLAUDE_BIN`.

**API later:** add `GEMINI_API_KEY=...` to `web/.env.local` (git-ignored) or Vercel settings and restart. The badge switches to "Brain: AI + rules". Optional `GEMINI_MODEL` (defaults to `gemini-3.8-flash`).

### Terminal security

It starts a program on your computer, so it is locked down: dev mode only (403 in production); `localhost` only, checking the `Host` header (DNS rebinding) and `Origin`; a random per-server token in `x-terminal-token`; the message goes to `claude` via stdin, never as a command-line argument, and `--tools ""` disables all Claude tools (residents can only talk); the CLI runs in a temp folder, not the repo; 20 messages/min, 90 s timeout, one conversation per resident at a time. Never expose `npm run dev` to a network.

### Tech stack

Next.js 16 (App Router), React 19, TypeScript (`strict`), three.js + React Three Fiber + drei, Next.js Route Handlers, Claude Code CLI, optional Google Gemini API, zod, Tailwind CSS 4, Vitest + Testing Library, Storybook 11. The project structure is listed in the Polish section above.

### Design decisions

- **A daily routine instead of dice rolls.** Every resident follows a schedule (`schedule.ts`, shifted by a few minutes per person): sleep in their own bed, morning coffee, breakfast, work, lunch, dinner, an evening of rest or chatting. Urgent needs can interrupt it.
- **Walking through doors, not walls.** `walk.ts` (pure, tested) turns "in the canteen, eating" into a specific chair and builds a route: door, corridor, target door. The 3D scene animates the residents every frame at a calm pace (~70 px/s) without re-rendering React state 60 times a second.
- **Logic lives in pure functions.** `tick(world, overrides, rng)` takes the old world and returns a new one without mutation. React only fires the tick every few seconds and renders the result; the whole simulation is tested without a browser.
- **Seeded randomness** (`createRng`) makes runs reproducible in tests.
- **The AI only advises.** A Claude/Gemini decision is a goal locked for a few ticks; rules still guard urgent needs, and `normalizeDecision` fixes illogical goals (IRIS never eats or sleeps).
- **AI output is untrusted.** Every model answer goes through a zod schema; a bad answer means falling back to rules, not a broken game.
- **One geometry for the simulation and 3D.** The simulation and furniture use a 16 px tile plan, and the 3D scene converts it to metres (`walk.ts` → `station3d.ts`). Doors, furniture and people therefore always line up. Panel portraits are still SVG rectangles, with no image files.
- **Looks from data.** A resident's colours, signature feature and behaviour are a few lines in `station.ts`; the 3D scene builds meshes from them, so there are no separate models or assets.

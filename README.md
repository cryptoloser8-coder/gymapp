# Dziennik siłowni

Aplikacja treningowa na telefon, tablet i komputer (PWA, działa offline, można „zainstalować” na ekranie głównym).

## Co umie
- **Cykl → treningi → ćwiczenia**: najpierw wybierasz lub tworzysz cykl treningowy (np. 3–4 treningi w tygodniu), w nim dodajesz treningi (A, B, C…), a w każdym treningu ćwiczenia. Ekran główny pokazuje wybrany cykl i następny trening w kolejności. Nowy cykl można utworzyć pusty albo skopiować treningi z poprzedniego (ciężar startowy = obecny ciężar).
- **Biblioteka ćwiczeń**: tylko opis ćwiczenia (partia, sprzęt), bez progresji.
- **Progresja w planie**: przy dodawaniu ćwiczenia do planu ustawiasz serie, powtórzenia, ciężar startowy, o ile podnosić (+1 / +1,25 / +2,5 / +5 kg) i kiedy (co tydzień, co trening, gdy zrobisz wszystkie serie) oraz przerwę.
- **Trening w toku**: odhaczanie serii, zmiana ciężaru/powtórzeń, dodawanie serii. Na tablecie i PC obok listy widać szczegóły ćwiczenia.
- **Pływający stoper przerwy**: włącza się sam po odhaczeniu serii, można go przeciągać po ekranie, zwinąć do kółka, pauzować, ±15 s. Na koniec dźwięk i wibracja.
- **Postępy**: siła i ciało, w zakresie **Całość**, osobno dla każdego **cyklu**, a w cyklu także dla pojedynczego treningu. Każdy cykl ma swój postęp od zera, a postęp całościowy zostaje.
- **Pomiary ciała**: szybki formularz, własne pomiary (np. przedramię).
- **Eksport / AI**: tekst do wklejenia w czat z AI, JSON (pełna kopia, można ją wczytać z powrotem), CSV (serie i pomiary).

## Dane
Baza jest w przeglądarce (IndexedDB, biblioteka Dexie), w 7 tabelach: `exercises`, `cycles` → `plans` (treningi w cyklu) → `planItems`, `workouts`, `sets`, `measurements`. Nic nie wychodzi na serwer. Rób czasem kopię JSON z ekranu Eksport.

### Synchronizacja między urządzeniami (Supabase)
Po zalogowaniu (Postępy → Eksport / Sync) dane synchronizują się w tle z Twoim projektem Supabase: przy starcie, co minutę, po powrocie internetu i kilka sekund po każdej zmianie. Apka dalej działa offline.

1. Supabase → SQL Editor: wklej i uruchom `supabase/schema.sql`.
2. Logowanie linkiem z maila (bez haseł). Authentication → URL Configuration: Site URL = adres apki (np. `https://LOGIN.github.io/gymapp/`), Redirect URLs: ten sam adres oraz `http://localhost:5173/**` do pracy lokalnej. Rejestracja nowych osób zostaje włączona; każdy widzi tylko swoje dane.
3. Opcjonalnie: własny SMTP (Authentication → Emails → SMTP Settings) zdejmuje mały limit maili na godzinę i pozwala dodać kod `{{ .Token }}` do szablonu, wtedy działa też logowanie kodem.
4. GitHub → Settings → Secrets and variables → Actions → New repository secret: `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY` (klucz anon/publishable, nie service_role).
5. Lokalnie: skopiuj `.env.example` do `.env.local` i uzupełnij.

Następny krok (planowany): MCP, żeby agent AI mógł czytać i za zgodą zmieniać plan.

## Uruchomienie lokalnie
Potrzebny Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173 (i adres w sieci lokalnej, żeby otworzyć na telefonie)
npm run build      # wersja produkcyjna do folderu dist/
```

## Publikacja na GitHub Pages
1. Wypchnij repo na GitHub (gałąź `main`).
2. W repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Każdy push na `main` sam zbuduje i opublikuje aplikację (workflow `.github/workflows/deploy.yml`).

## Stack
React 19 + TypeScript + Vite, Dexie (IndexedDB), vite-plugin-pwa. Bez backendu.

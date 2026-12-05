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

Następny krok (planowany): serwer z synchronizacją i MCP, żeby agent AI mógł czytać i za zgodą zmieniać plan.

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

# Elråd

En lille web-app, der viser elprisen lige nu (Danmark, DK1/DK2), finder det billigste tidspunkt at starte vaskemaskine, opvasker, tørretumbler og elbil, og analyserer husstandens eget forbrug ud fra CSV-filer.

**Privatliv:** Alt, brugeren taster ind, og alle filer, brugeren vælger, bliver i browseren på den enkelte enhed. Appen henter kun offentlige elpriser. Der er ingen login, ingen server og ingen sporing. Projektet må aldrig indeholde nøgler eller personlige oplysninger.

## Opbygning

| Sti | Indhold |
|---|---|
| `index.html`, `css/app.css` | Skal, faner og udseende |
| `js/main.js` | Starter appen, styrer faner og opdatering af priser |
| `js/lager.js` | Alt, der gemmes i browseren; sikkerhedskopi; overførsel fra "Min elrådgiver" |
| `js/tariffer.js` | Tariffer og afgifter efter dato – **opdatér satser her** |
| `js/priser.js` | Henter prisfilerne (eller Energi Data Service som sidste udvej) |
| `js/filer.js` | Læser forbrugsfiler (CSV) |
| `js/beregn.js` | Rene beregninger uden skærm og netværk |
| `js/visning/` | Én fil pr. fane: `nu`, `planlaeg`, `analyse`, `opsaetning` |
| `tests/` | Tests med opdigtede data: `node --test tests/*.test.js` |
| `sw.js` | Gør appen brugbar uden internet (kun appens egne filer) |
| `docs/beslutninger.md` | Arkitekturbeslutninger (ADR) |
| `priser-*.json` | Offentlige spotpriser, opdateres af `.github/workflows/priser.yml` |

Se også `js/README.md`.

Besparelser er skøn baseret på typiske værdier.

## Før hver udgivelse

1. `node --test tests/*.test.js` – alle tests skal bestå.
2. Privatlivsscan: søg koden igennem for navne, adresser, kunde- og målernumre og personlige satser. Intet personligt må ligge i projektet.
3. Tilgængelighed (WCAG 2.1 AA): automatisk scan af alle fire faner ved 320, 390 og 1440 px bredde, trykflader mindst 44 px, kontrast, tastatur og zoom 200 %.
4. Kodegennemgang: al tekst fra brugeren eller fra filer skal gennem `esc()`, og der må ikke komme nye netværksadresser.
5. Hæv versionsnummeret i `js/main.js`, `?v=` i `index.html` og `CACHE` i `sw.js`. Tilføj nye filer til `SHELL` i `sw.js`.

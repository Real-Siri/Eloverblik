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
| `priser-*.json` | Offentlige spotpriser, opdateres af `.github/workflows/priser.yml` |

Se også `js/README.md`.

Besparelser er skøn baseret på typiske værdier.

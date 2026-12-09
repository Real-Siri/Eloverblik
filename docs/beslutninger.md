# Beslutninger i Elråd

Arkitekturbeslutninger for Elråd, skrevet som korte beslutningsoptegnelser (ADR). Hver optegnelse siger, hvad der blev valgt, hvad der blev fravalgt, og hvad det koster. Ingen personlige data.

| Nr. | Beslutning | Status | Dato |
|---|---|---|---|
| 001 | Brugerens data bliver i browseren; projektet er offentligt | Gældende | 2026-12-09 |
| 002 | Statisk app på GitHub Pages | Gældende | 2026-12-09 |
| 003 | Priser hentes af en planlagt GitHub-opgave til filer i projektet | Gældende | 2026-12-09 |
| 004 | JavaScript-moduler uden byggetrin | Gældende | 2026-12-09 |
| 005 | Forbrugsfiler læses i browseren og gemmes ikke | Gældende | 2026-12-09 |
| 006 | Sikkerhedskopi som fil og import fra den tidligere lokale side | Gældende | 2026-12-09 |
| 007 | Appen virker uden internet med de senest hentede data | Gældende | 2026-12-09 |

---

## ADR-001: Brugerens data bliver i browseren; projektet er offentligt

**Status:** Gældende · **Dato:** 2026-12-09 · **Besluttet af:** projektets ejer

### Kontekst
Appen skal kende personlige forhold: elselskabets tillæg, faste udgifter, maskiner, elbil, fravær og husstandens forbrug time for time. Gratis hosting på GitHub Pages kræver et offentligt projekt. Kravet er, at der aldrig kommer nøgler eller identificerbare oplysninger i et offentligt projekt.

### Beslutning
Al kode og alle offentlige prisdata ligger i projektet. Alt personligt ligger kun i browserens lager (`localStorage`, nøglen `elraad-v2`) på den enkelte enhed. Ingen server, ingen login, ingen sporing.

### Muligheder
| | A: Data i browseren | B: Server med login | C: Privat projekt med betalt hosting |
|---|---|---|---|
| Kompleksitet | Lav | Høj | Lav |
| Pris | 0 kr. | Hosting og drift | Abonnement |
| Privatliv | Data forlader aldrig enheden | Data hos en tredjepart | Data i browseren, koden privat |
| Synkronisering mellem enheder | Nej (manuel overførsel) | Ja | Nej |

**Fordele ved A:** Intet at lække, intet at drive, gratis. **Ulemper ved A:** Ingen automatisk synkronisering mellem enheder. Browserens ryd-knap sletter data.

### Konsekvenser
- Lettere: privatliv er sikret af opbygningen, ikke af løfter.
- Sværere: data flyttes manuelt mellem enheder (sikkerhedskopi eller tekst, se ADR-006).
- Krav: før hver udgivelse søges koden igennem for personlige oplysninger. Tests bruger kun opdigtede data.

---

## ADR-002: Statisk app på GitHub Pages

**Status:** Gældende · **Dato:** 2026-12-09

### Kontekst
Appen skal virke på Android, iPhone og pc, kunne lægges på startskærmen og ikke koste noget. En første udgave var en lokal HTML-fil, og den kunne ikke bruges på telefonen. Sider hostet hos Claude må ikke hente data udefra.

### Beslutning
En statisk webapp (HTML, CSS og JavaScript) på GitHub Pages med et webmanifest, så den kan lægges på startskærmen.

### Fravalgt
- **Lokal HTML-fil:** kan ikke bruges på telefonen og har ingen fast adresse.
- **Side hostet hos Claude:** må ikke hente priser udefra.
- **Lovable:** bruger credits, og koden ligger hos en tredjepart.

### Konsekvenser
- Adressen indeholder ejerens GitHub-brugernavn.
- Hver ændring er en offentlig commit. Tjeklisten i README skal følges.

---

## ADR-003: Priser hentes af en planlagt GitHub-opgave til filer i projektet

**Status:** Gældende · **Dato:** 2026-12-09

### Kontekst
At hente priser direkte fra Energi Data Service i browseren fejlede i nogle browsere, og Energi Data Service anbefaler selv, at apps henter data og leverer dem fra egen kilde. Morgendagens priser kommer omkring kl. 13.

### Beslutning
Opgaven `.github/workflows/priser.yml` henter spotpriser for DK1 og DK2 ca. kl. 12, 13, 14 og 15 og efter midnat. Den gemmer `priser-<område>.json` (ca. 32 dage plus i morgen) og `priser-<område>-aar.json` (ca. 400 dage). Appen læser filerne fra sin egen adresse, derefter fra GitHub, og henter kun direkte som sidste udvej (`js/priser.js`).

### Sikring
Komponenten `actions/checkout` er låst til en bestemt version. Der er ingen rettigheder som udgangspunkt, og kun jobbet må skrive. Opgaven har en tidsgrænse på 10 minutter. Den gemmer ikke, hvis svaret har for få gyldige priser.

### Konsekvenser
- Lettere: appen virker i alle browsere og belaster ikke Energi Data Service.
- Sværere: projektets historik fyldes med "Opdater elpriser". Fejler opgaven, er priserne gamle. Appen viser, hvornår de er hentet.
- Skal genbesøges: hvis GitHub ændrer reglerne for planlagte opgaver i offentlige projekter.

---

## ADR-004: JavaScript-moduler uden byggetrin

**Status:** Gældende · **Dato:** 2026-12-09

### Kontekst
Den første udgave var én stor fil, der voksede hurtigt. Kode, der skal vedligeholdes over tid og udvides med fx et elbilmodul, skal kunne ændres ét sted ad gangen.

### Beslutning
ES-moduler, der indlæses direkte af browseren. Der er intet byggeværktøj og ingen eksterne biblioteker. Hver fil har én opgave (se `js/README.md`): `tariffer`, `priser`, `filer`, `beregn`, `lager`, `ui` og én fil pr. fane i `visning/`. Beregninger er rene funktioner, der testes i Node (`node --test tests/*.test.js`).

### Fravalgt
- **Ramme som React eller Vue med byggetrin:** mere at vedligeholde og flere afhængigheder, der skal holdes opdateret og sikre.
- **Én fil:** svær at teste og ændre.

### Konsekvenser
- Moduler kan ikke åbnes direkte fra disken. Appen skal serveres over http (se ADR-007 om brug uden net).
- Nye satser lægges kun ind i `tariffer.js`.

---

## ADR-005: Forbrugsfiler læses i browseren og gemmes ikke

**Status:** Gældende · **Dato:** 2026-12-09

### Kontekst
Husstandens forbrug time for time er personligt. Adgang via Eloverblik med nøgle virker ikke, når elaftalen står i en forenings navn. Filer fra elselskabet kommer som Excel, og når de gemmes som CSV, er tegnsættet ofte Windows-1252.

### Beslutning
Brugeren vælger CSV-filer. De læses i browseren (`js/filer.js`), og tegnsættet genkendes automatisk. Målepunkts- og aftagenumre springes over. Data ligger kun i hukommelsen, til fanen lukkes.

### Fravalgt
- **Eloverblik med nøgle:** kan ikke bruges uden virksomhedens MitID.
- **Læsning af Excel-filer med et eksternt bibliotek:** en ekstra afhængighed fra et CDN. Fravalgt for at holde appen fri for tredjepartskode.
- **Gemme forbrug i browseren:** mere bekvemt, men mere personligt data i lageret.

### Konsekvenser
- Filerne skal vælges igen ved hvert besøg.
- Kun det format, der er testet, er sikkert. Andre formater kan give forkerte tal, og testen dækker kun det kendte format.

---

## ADR-006: Sikkerhedskopi som fil og import fra den tidligere lokale side

**Status:** Gældende · **Dato:** 2026-12-09

### Kontekst
Data i browseren kan forsvinde, fx ved browserens ryd-knap, og de skal kunne flyttes mellem pc og telefon. Brugeren havde allerede tastet data ind i den tidligere lokale side.

### Beslutning
Opsætning kan gemme alt som en JSON-fil, læse den igen, og kopiere den som tekst til en anden enhed. Importen genkender også eksporten fra den tidligere lokale side og lægger regnskab, fravær og ændringer sammen uden dubletter. Alle felter bliver renset ved import, så en fil ikke kan smugle kode ind (`js/lager.js`).

### Konsekvenser
- Brugeren skal selv huske at gemme en sikkerhedskopi.
- Filer fra andre må gerne importeres, fordi indholdet bliver renset og altid vises som tekst.

---

## ADR-007: Appen virker uden internet med de senest hentede data

**Status:** Gældende · **Dato:** 2026-12-09

### Kontekst
ES-moduler kræver, at appen serveres over http, så uden net kunne appen slet ikke åbne.

### Beslutning
En service worker (`sw.js`) gemmer appens egne filer og den seneste prisfil. Den henter altid nyt først, når der er net, og falder tilbage til det gemte uden net. Den kontakter ingen andre adresser end appens egne.

### Konsekvenser
- Uden net viser appen de priser, der sidst blev hentet. Planlægning efter de kendte timer er umulig, og appen siger det.
- Efter en opdatering kan den gamle version blive vist én gang mere. Versionsnummeret står nederst på siden.

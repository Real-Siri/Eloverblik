# js – modulerne

Hver fil har én opgave. Afhængigheder går kun nedad: visning → beregn/priser/filer/lager → tariffer.

- **tariffer.js** – netselskabets tarif (Radius eller egne satser), Energinets tarif og elafgiften efter dato. Kender en sats ikke en dato, returneres et skøn med `known: false`, og appen viser en advarsel. Nye satser lægges ind i tabellerne øverst i filen.
- **priser.js** – henter `priser-DK1.json`/`priser-DK2.json` (ca. 32 dage + i morgen) og `-aar.json` (ca. 400 dage) fra appens egen adresse, derefter fra GitHub, til sidst direkte fra Energi Data Service. Husker den seneste korte fil i browseren.
- **filer.js** – læser CSV i UTF-8 eller Windows-1252, finder dato, time og kWh, springer målepunkts-/aftagenumre over.
- **beregn.js** – bedste starttidspunkt, årsskøn, tips, måneder, sammenligning, fravær, ændringer, nætter. Ingen DOM, ingen netværk – derfor testbar i Node.
- **lager.js** – ét objekt i `localStorage` under `elraad-v2`. Flytter automatisk data fra appens første version (`elraad-v1`). Læser sikkerhedskopier (`kilde: "elraad"`) og eksport fra den lokale side (`kilde: "min-elraadgiver"`).
- **ui.js** – formatering, sikker tekst (`esc`) og download.
- **visning/** – én fil pr. fane. Al tekst fra brugeren eller filer går gennem `esc()`.

Regler: ingen nye netværksadresser (testen `Koden kontakter kun prisernes adresser` fejler ellers), ingen personlige data i koden eller testene.

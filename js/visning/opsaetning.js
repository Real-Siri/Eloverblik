// Fanen "Opsætning": indstillinger, noter, sikkerhedskopi og overførsel af data fra den lokale side.
import { exportBackup, importData, normalizeSettings } from "../lager.js";
import { $, esc, pad, say, download } from "../ui.js";

let pending = null; // data læst fra en fil, som venter på bekræftelse

const num = (id, d) => { const v = parseFloat(String($(id)?.value ?? "").replace(",", ".")); return isFinite(v) ? v : d; };

export function render(el, app) {
  const st = app.st, S = st.settings;
  const mRow = (k, m) => `<div class="card" style="margin:10px 0">
    <div class="check"><input type="checkbox" id="on-${k}"${m.on ? " checked" : ""}><label for="on-${k}">${esc(m.name)}</label></div>
    ${k === "elbil" ? `<div class="row"><div><label for="bat">Batteri, kWh</label><input id="bat" type="number" inputmode="decimal" value="${m.battery}"></div>
      <div><label for="kw">Ladeboks, kW</label><input id="kw" type="number" inputmode="decimal" step="0.1" value="${m.kw}"></div></div>
      <label for="rf">Tilbagebetaling fra ladeoperatør, kr. pr. kWh (valgfrit)</label><input id="rf" type="number" inputmode="decimal" step="0.01" min="0" value="${m.refund || ""}">`
    : `<div class="row"><div><label for="kwh-${k}">kWh pr. gang</label><input id="kwh-${k}" type="number" inputmode="decimal" step="0.1" value="${m.kwh}"></div>
      <div><label for="min-${k}">Minutter pr. gang</label><input id="min-${k}" type="number" inputmode="numeric" step="15" value="${m.min}"></div></div>`}
    <div class="row"><div><label for="pw-${k}">${k === "elbil" ? "Opladninger" : "Gange"} pr. uge</label><input id="pw-${k}" type="number" inputmode="numeric" min="0" max="21" value="${m.perWeek}"></div>
      <div><label for="us-${k}">Starter normalt kl.</label><select id="us-${k}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === m.usual ? " selected" : ""}>${pad(h)}.00</option>`).join("")}</select></div></div>
    <div class="check"><input type="checkbox" id="nn-${k}"${m.noNight ? " checked" : ""}><label for="nn-${k}" style="font-weight:500">Må ikke køre kl. 23–6</label></div></div>`;

  el.innerHTML = `
  <h2>Sikkerhedskopi og overførsel</h2>
  <div class="card">
    <p>Alt, du taster ind, ligger kun i denne browser. <strong>Browserens ryd-knap (fx DuckDuckGos 🔥) sletter det.</strong> Gem derfor en sikkerhedskopi i en mappe på din computer, der ikke synkroniseres til skyen.</p>
    <div class="btns"><button type="button" id="bkSave" class="primary">Gem sikkerhedskopi som fil</button></div>
    <label for="bkFile">Hent en sikkerhedskopi – eller data eksporteret fra "Min elrådgiver"</label>
    <input type="file" id="bkFile" accept=".json,application/json">
    <div id="bkPending"></div>
    <details style="margin-top:10px"><summary>Flyt via tekst (fx til telefonen)</summary>
      <p class="help">Kopiér teksten her, send den til dig selv, og sæt den ind på den anden enhed. Teksten indeholder dine indstillinger og noter – send den ikke til andre.</p>
      <div class="btns"><button type="button" id="txtCopy">Kopiér alle mine data som tekst</button></div>
      <label for="txtIn">Indsæt tekst fra en anden enhed</label><textarea id="txtIn" rows="3"></textarea>
      <div class="btns"><button type="button" id="txtUse">Læs den indsatte tekst</button></div>
    </details>
    <p id="ioMsg" class="small" role="status" aria-live="polite"></p>
  </div>

  <form id="setup" novalidate>
  <h2>Indstillinger</h2>
  <fieldset class="card"><legend><strong>Hvor bor du?</strong></legend>
    <div class="check"><input type="radio" name="area" id="aDK2" value="DK2"${S.area === "DK2" ? " checked" : ""}><label for="aDK2">Øst for Storebælt</label></div>
    <div class="check"><input type="radio" name="area" id="aDK1" value="DK1"${S.area === "DK1" ? " checked" : ""}><label for="aDK1">Vest for Storebælt</label></div>
  </fieldset>
  <fieldset class="card"><legend><strong>Transport (netselskab)</strong></legend>
    <label for="net">Netselskab</label><select id="net"><option value="radius"${S.net === "radius" ? " selected" : ""}>Radius (almindelig husstand)</option><option value="manual"${S.net === "manual" ? " selected" : ""}>Andet – jeg taster selv</option></select>
    <div id="manualNet"${S.net === "manual" ? "" : " hidden"}>
      <p class="help">Øre pr. kWh uden moms.</p>
      <p style="font-weight:700;margin-top:10px">Vinter (oktober–marts)</p>
      <div class="row">${[["wl", "Kl. 0–6"], ["wh", "Dag og aften"], ["wp", "Kl. 17–21"]].map(([k, l]) => `<div><label for="${k}">${l}</label><input id="${k}" type="number" inputmode="decimal" step="0.01" value="${S.manual[k]}"></div>`).join("")}</div>
      <p style="font-weight:700;margin-top:10px">Sommer (april–september)</p>
      <div class="row">${[["sl", "Kl. 0–6"], ["sh", "Dag og aften"], ["sp", "Kl. 17–21"]].map(([k, l]) => `<div><label for="${k}">${l}</label><input id="${k}" type="number" inputmode="decimal" step="0.01" value="${S.manual[k]}"></div>`).join("")}</div>
    </div>
  </fieldset>
  <fieldset class="card"><legend><strong>Elselskab og afgifter</strong></legend>
    <label for="tillaeg">Tillæg, øre pr. kWh uden moms</label><input id="tillaeg" type="number" inputmode="decimal" step="0.1" min="0" value="${S.tillaeg}">
    <p class="help">Det, elselskabet lægger oven på spotprisen.</p>
    <label for="tol">Vis "Tænd nu", når prisen er højst så mange procent over den billigste</label><input id="tol" type="number" inputmode="numeric" min="0" value="${S.tolerance}">
    <details style="margin-top:10px"><summary>Egne satser for Energinet og elafgift</summary>
      <p class="help">Appen kender satserne for 2026–2027. Brug kun egne satser, hvis de har ændret sig.</p>
      <div class="check"><input type="checkbox" id="engO"${S.energinetOverride ? " checked" : ""}><label for="engO" style="font-weight:500">Brug min egen Energinet-sats</label></div>
      <label for="eng">Energinet, øre uden moms</label><input id="eng" type="number" inputmode="decimal" step="0.1" value="${S.energinet}">
      <div class="check"><input type="checkbox" id="afgO"${S.afgiftOverride ? " checked" : ""}><label for="afgO" style="font-weight:500">Brug min egen elafgift</label></div>
      <label for="afg">Elafgift, øre uden moms</label><input id="afg" type="number" inputmode="decimal" step="0.1" value="${S.afgift}">
    </details>
  </fieldset>
  <fieldset class="card"><legend><strong>Husstanden</strong></legend>
    <div class="check"><input type="checkbox" id="shared"${S.shared ? " checked" : ""}><label for="shared">Måleren deles af to husstande</label></div>
    <div class="row"><div><label for="nameA">Navn på husstand A</label><input id="nameA" type="text" value="${esc(S.names.A)}"></div><div><label for="nameB">Navn på husstand B</label><input id="nameB" type="text" value="${esc(S.names.B)}"></div></div>
    <div class="row"><div><label for="yearKwh">Forbrug pr. år, kWh (valgfrit)</label><input id="yearKwh" type="number" inputmode="numeric" step="100" min="0" value="${S.yearKwh || ""}"></div>
      <div><label for="fixed">Faste udgifter pr. måned, kr. med moms (valgfrit)</label><input id="fixed" type="number" inputmode="decimal" min="0" value="${S.fixed || ""}"></div></div>
    <div class="row"><div><label for="b1">Typisk forbrug, husstand A (kWh/år)</label><input id="b1" type="number" step="10" value="${S.bench.b1}"></div><div><label for="b2">Typisk forbrug, husstand B (kWh/år)</label><input id="b2" type="number" step="10" value="${S.bench.b2}"></div></div>
    <p class="help">Energistyrelsen: hus på ca. 150 m² med 2 beboere ≈ 3.679 kWh, med 4 beboere ≈ 4.570 kWh om året.</p>
  </fieldset>
  <fieldset class="card"><legend><strong>Maskiner</strong></legend>${Object.entries(S.machines).map(([k, m]) => mRow(k, m)).join("")}</fieldset>
  <fieldset class="card"><legend><strong>Mine noter</strong></legend>
    <label for="notes">Fx aftalevilkår, tillæg, binding, fordelingsnøgle</label><textarea id="notes" rows="6">${esc(st.notes)}</textarea>
    <p class="help">Noterne gemmes kun på denne enhed og kommer med i sikkerhedskopien.</p>
  </fieldset>
  <div class="btns" style="margin-bottom:30px"><button type="submit" class="primary">Gem indstillinger</button></div>
  </form>`;

  $("net").addEventListener("change", e => { $("manualNet").hidden = e.target.value !== "manual"; });
  $("setup").addEventListener("submit", e => { e.preventDefault(); readForm(app); app.st.configured = true; app.save(); say("Indstillingerne er gemt."); app.loadPrices(); app.go("nu"); });

  // Sikkerhedskopi
  $("bkSave").addEventListener("click", () => { const d = new Date(); download(`elraad-sikkerhedskopi-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`, exportBackup(app.st)); $("ioMsg").textContent = "Sikkerhedskopien er gemt i din mappe Overførsler. Flyt den til din lokale mappe."; });
  $("bkFile").addEventListener("change", async e => { const f = e.target.files[0]; if (!f) return; offer(await f.text(), app, el); });
  $("txtCopy").addEventListener("click", async () => { const t = exportBackup(app.st); try { await navigator.clipboard.writeText(t); $("ioMsg").textContent = "Kopieret."; } catch (err) { $("txtIn").value = t; $("txtIn").select(); $("ioMsg").textContent = "Kunne ikke kopiere automatisk – teksten står i feltet."; } });
  $("txtUse").addEventListener("click", () => offer($("txtIn").value, app, el));
  if (pending) showPending(app, el);
}

function offer(text, app, el) {
  try { pending = importData(text, app.st); showPending(app, el); }
  catch (err) { pending = null; $("bkPending").innerHTML = ""; $("ioMsg").textContent = err.message; }
}
function showPending(app, el) {
  $("bkPending").innerHTML = `<div class="note"><p>${esc(pending.summary)}</p><p class="small">Dine nuværende data på denne enhed bliver erstattet${pending.summary.startsWith("Fra Min") ? " (regnskab, fravær og ændringer bliver lagt sammen)" : ""}.</p>
    <div class="btns"><button type="button" class="primary" id="pYes">Brug disse data</button><button type="button" id="pNo">Annullér</button></div></div>`;
  $("pYes").addEventListener("click", () => { app.st = pending.store; app.st.settings = normalizeSettings(app.st.settings); pending = null; app.save(); render(el, app); $("ioMsg").textContent = "Data er hentet ind og gemt på denne enhed."; app.loadPrices(); });
  $("pNo").addEventListener("click", () => { pending = null; $("bkPending").innerHTML = ""; });
}

function readForm(app) {
  const S = app.st.settings;
  S.area = document.querySelector("input[name=area]:checked")?.value || "DK2"; S.net = $("net").value;
  for (const k of ["wl", "wh", "wp", "sl", "sh", "sp"]) S.manual[k] = num(k, S.manual[k]);
  S.tillaeg = num("tillaeg", 0); S.tolerance = num("tol", 10);
  S.energinetOverride = $("engO").checked; S.energinet = num("eng", 11.5); S.afgiftOverride = $("afgO").checked; S.afgift = num("afg", 0.8);
  S.shared = $("shared").checked; S.names = { A: $("nameA").value || "Husstand A", B: $("nameB").value || "Husstand B" };
  S.yearKwh = Math.max(0, num("yearKwh", 0)); S.fixed = Math.max(0, num("fixed", 0)); S.bench = { b1: num("b1", 3679), b2: num("b2", 4570) };
  for (const k of Object.keys(S.machines)) {
    const m = S.machines[k]; m.on = $("on-" + k).checked; m.noNight = $("nn-" + k).checked; m.perWeek = Math.max(0, num("pw-" + k, m.perWeek)); m.usual = +$("us-" + k).value;
    if (k === "elbil") { m.battery = num("bat", m.battery); m.kw = Math.max(1, num("kw", m.kw)); m.refund = Math.max(0, num("rf", 0)); }
    else { m.kwh = num("kwh-" + k, m.kwh); m.min = Math.max(15, num("min-" + k, m.min)); }
  }
  app.st.notes = $("notes").value;
}

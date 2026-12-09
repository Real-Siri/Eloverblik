// Fanen "Analyse": læser forbrugsfiler lokalt og viser måneder, sammenligninger, ændringer, fravær, dage, synderne og natten.
// Forbruget gemmes ikke – det ligger kun i hukommelsen, til fanen lukkes.
import { getPrices } from "../priser.js";
import { readText, csvRows, parseRows, toHourly } from "../filer.js";
import { costRows, days, daysFromDaily, months, benchmark, awayOn, awayStats, eventSegments, culprits, nights, NIGHT_HOURS, median, dateFromIso } from "../beregn.js";
import { $, esc, kr, krR, pad, dato, maaned, pct, say } from "../ui.js";

let longSlots = null, longArea = null, fileNotes = [];
const AWCOL = { A: "var(--awA)", B: "var(--awB)", AB: "var(--awAB)" };

export function render(el, app) {
  const S = app.st.settings;
  el.innerHTML = `
  <h2>Læs jeres forbrugsfiler</h2>
  <div class="card">
    <p class="note small">Filerne bliver læst i din browser og forlader aldrig din enhed. De gemmes heller ikke – vælg dem igen næste gang.</p>
    <ol class="small"><li>Hent timeforbruget fra dit elselskab (fx elselskabets app eller hjemmeside) og gem det som <strong>CSV</strong>. Har du en Excel-fil: <strong>Filer › Gem som › CSV (semikolonsepareret)</strong>.</li>
      <li>Læg filerne i en mappe, der kun ligger på din computer.</li><li>Vælg filerne her – gerne flere på én gang (hold Ctrl nede).</li></ol>
    <label for="csv">Forbrugsfiler (CSV)</label><input type="file" id="csv" multiple accept=".csv,text/csv,text/plain">
    <p id="csvMsg" class="small" role="status" aria-live="polite">${fileNotes.map(esc).join("<br>")}</p>
  </div>
  <div id="out"></div>`;
  $("csv").addEventListener("change", e => readFiles([...e.target.files], app, el));
  if ((app.usage || app.daily) && longSlots && longArea === S.area) draw(app, el);
}

async function readFiles(files, app, el) {
  if (!files.length) return;
  fileNotes = []; const all = [], dailyAll = [];
  for (const f of files) {
    try {
      const res = parseRows(csvRows(await readText(f)));
      if (res.daily) { dailyAll.push(...res.days); fileNotes.push(`${f.name}: ${res.days.length} dage med dagstal (${res.days[0].d.toLocaleDateString("da-DK")} – ${res.days[res.days.length - 1].d.toLocaleDateString("da-DK")}). Kroner bliver et skøn, og natten kan ikke ses.`); }
      else if (!res.data.length) fileNotes.push(`${f.name}: jeg kunne ikke finde tidspunkter og kWh.`);
      else { all.push(...res.data); fileNotes.push(`${f.name}: ${res.data.length} timer (${res.data[0].t.toLocaleDateString("da-DK")} – ${res.data[res.data.length - 1].t.toLocaleDateString("da-DK")}).`); }
    } catch (err) { fileNotes.push(`${f.name}: kunne ikke læses.`); }
  }
  $("csvMsg").innerHTML = fileNotes.map(esc).join("<br>");
  if (!all.length && !dailyAll.length) return;
  app.usage = toHourly(all); app.daily = dailyAll;
  if (!longSlots || longArea !== S0(app).area) {
    $("csvMsg").insertAdjacentHTML("beforeend", "<br>Henter priser for perioden …");
    try { longSlots = (await getPrices(S0(app).area, { long: true })).slots; longArea = S0(app).area; $("csvMsg").insertAdjacentHTML("beforeend", " færdig."); }
    catch (e) { $("csvMsg").insertAdjacentHTML("beforeend", `<br><strong>${esc(e.message)}</strong>`); return; }
  }
  draw(app, el);
}
const S0 = app => app.st.settings;

function draw(app, el) {
  const st = app.st, S = st.settings, out = $("out");
  const rows = costRows(app.usage, longSlots, S);
  if (app.usage.length && rows.length < app.usage.length * 0.9) $("csvMsg").insertAdjacentHTML("beforeend", `<br>Priser fundet for ${rows.length} af ${app.usage.length} timer. Resten er udeladt.`);
  // Dagstal bruges kun for dage, der ikke findes med timetal.
  const dlH = days(rows), haveH = new Set(dlH.map(d => d.d.getTime()));
  const dlD = daysFromDaily((app.daily || []).filter(x => !haveH.has(new Date(x.d).setHours(0, 0, 0, 0))), longSlots, S);
  const dl = [...dlH, ...dlD].sort((a, b) => a.d - b.d);
  if (!dl.length) { out.innerHTML = `<p class="warn">Filerne er læst, men der er ingen priser for de samme dage. Priserne går ca. 13 måneder tilbage.</p>`; return; }
  const estimated = dlD.length > 0, hasHourly = rows.length > 0;
  // Til ændringer og fravær: én række pr. dag med dagstal (kl. 12), så dage uden timetal også tæller.
  const evRows = [...rows, ...dlD.map(d => ({ t: new Date(new Date(d.d).setHours(12)), kwh: d.kwh, kr: d.kr }))].sort((a, b) => a.t - b.t);
  const ms = months(dl, S.fixed || 0), c = hasHourly ? culprits(rows, dlH) : null, bm = benchmark(ms, S.bench);
  const nmw = w => w === "AB" ? "Begge" : (S.names[w] || "Husstand " + w);

  // Måneder
  let h = `<h2>Måned for måned</h2><div class="card scroll" tabindex="0" role="region" aria-label="Tabel over måneder, kan rulles vandret"><table><thead><tr><th>Måned</th><th class="n">Dage</th><th class="n">kWh</th><th class="n">Timepris i alt</th><th class="n">Snitpris</th>${S.fixed ? `<th class="n">Med faste udgifter</th>` : ""}</tr></thead><tbody>
    ${ms.map(m => `<tr><td>${maaned(m.year, m.month)}${m.full ? "" : " *"}</td><td class="n">${m.days}</td><td class="n">${kr(m.kwh, 0)}</td><td class="n">${krR(m.kr)}</td><td class="n">${kr(m.kr / m.kwh)} kr.</td>${S.fixed ? `<td class="n">${krR(m.withFixed)}</td>` : ""}</tr>`).join("")}
    </tbody></table><p class="small muted">${estimated ? "<strong>Måneder med dagstal: kroner er et skøn</strong> (dagens forbrug × dagens gennemsnitlige timepris). " : ""}Timepriser med moms. ${S.fixed ? `"Med faste udgifter" lægger ${kr(S.fixed, 0)} kr. pr. hel måned oveni. ` : ""}* = filen dækker kun en del af måneden.${S.shared ? " Hele måleren – begge husstande." : ""}</p></div>`;

  // Sammenligning
  const maxBar = Math.max(bm.dayB, ...ms.map(m => m.perDay)) * 1.05;
  const bar = (v, col, label) => `<div class="hbar"><div style="width:${(v / maxBar * 70).toFixed(1)}%;background:${col}"></div><span class="small">${label}</span></div>`;
  h += `<h2>Sammenlignet med andre og med jer selv</h2><div class="card">
    ${bar(bm.dayB, "#8a8a8a", `Typisk: ${kr(bm.dayB, 1)} kWh pr. dag`)}${ms.map(m => bar(m.perDay, "var(--accent)", `${maaned(m.year, m.month)}: ${kr(m.perDay, 1)} kWh pr. dag`)).join("")}
    <div class="scroll" tabindex="0" role="region" aria-label="Tabel, kan rulles vandret"><table style="margin-top:10px"><thead><tr><th>Måned</th><th class="n">kWh pr. dag</th><th class="n">Af typisk</th><th>Mod jer selv</th></tr></thead><tbody>
    ${bm.rows.map(r => `<tr><td>${maaned(r.year, r.month)}</td><td class="n">${kr(r.perDay, 1)}</td><td class="n">${kr(r.pct, 0)} %</td><td>${r.vsPrev === null ? "første periode" : `${pct(r.vsPrev)} mod ${new Date(2000, r.prevMonth, 1).toLocaleDateString("da-DK", { month: "long" })}`}${r.vsLastYear !== null ? `; ${pct(r.vsLastYear)} mod samme måned sidste år` : ""}</td></tr>`).join("")}
    </tbody></table></div>
    <p><strong>Samlet ligger I på ${kr(bm.totPct, 0)} % af det typiske</strong> (${kr(bm.yearB, 0)} kWh om året – ret tallene under Opsætning).</p>
    <p class="small muted">Typiske tal gælder huse uden elvarme og uden elbil. Forbruget er normalt højest om vinteren.</p></div>`;

  // Ændringer
  const segs = eventSegments(evRows, st.events);
  h += `<h2>Før og efter ændringer i huset</h2><div class="card">
    <p class="small">Skriv datoen for hver ændring. Siden deler perioden op ved datoerne. Ændringerne vises også i "Natten under lup".</p>
    <ul style="padding-left:1.2em">${st.events.map((e, i) => `<li>${dateFromIso(e.date).toLocaleDateString("da-DK")}: ${esc(e.name)} <button type="button" class="slim" data-evdel="${i}" aria-label="Fjern ændringen ${esc(e.name)} ${dateFromIso(e.date).toLocaleDateString("da-DK")}">Fjern</button></li>`).join("") || '<li class="muted">Ingen ændringer endnu.</li>'}</ul>
    <div class="row" style="align-items:end"><div><label for="evD">Dato</label><input type="date" id="evD"></div><div style="flex:2 1 200px"><label for="evN">Hvad skete der?</label><input type="text" id="evN"></div><div><button type="button" class="primary" id="evAdd" style="width:100%">Tilføj</button></div></div>
    ${segs.length ? `<div class="scroll" tabindex="0" role="region" aria-label="Tabel, kan rulles vandret"><table style="margin-top:10px"><thead><tr><th>Periode</th><th class="n">Dage</th><th class="n">kWh pr. dag</th><th class="n">Om natten</th><th class="n">Nat, ændring</th></tr></thead><tbody>
      ${segs.map((s, i) => `<tr><td>${esc(s.label)}<br><span class="small muted">${dato(s.from)} – ${dato(s.to)}</span></td><td class="n">${s.days}</td><td class="n">${kr(s.perDay, 1)}</td><td class="n">${kr(s.night * 1000, 0)} W</td><td class="n">${i ? pct(s.night / segs[i - 1].night - 1) : ""}</td></tr>`).join("")}</tbody></table></div>
      <p class="small">Perioden før den første ændring er højst de 21 dage lige inden. ${segs.some(s => s.days < 7) ? "<strong>Mindst én periode er under 7 dage – tag tallet med et gran salt.</strong>" : ""}</p>` : ""}</div>`;

  // Fravær
  const as = awayStats(dl, evRows, st.away);
  const arow = (label, s, col) => s.n ? `<tr><td>${col ? `<i class="sw" style="background:${col}"></i>` : ""}${esc(label)}</td><td class="n">${s.n}</td><td class="n">${kr(s.perDay, 1)}</td><td class="n">${kr(s.night * 1000, 0)} W</td></tr>` : "";
  h += `<h2>Når nogen er væk</h2><div class="card">
    <div class="row" style="align-items:end"><div><label for="awF">Fra og med</label><input type="date" id="awF"></div><div><label for="awT">Til og med</label><input type="date" id="awT"></div>
      <div><label for="awW">Hvem var væk?</label><select id="awW"><option value="A">${esc(nmw("A"))}</option><option value="B">${esc(nmw("B"))}</option><option value="AB">Begge</option></select></div>
      <div><button type="button" class="primary" id="awAdd" style="width:100%">Tilføj</button></div></div>
    <ul style="padding-left:1.2em">${st.away.map((a, i) => `<li>${dateFromIso(a.from).toLocaleDateString("da-DK")} – ${dateFromIso(a.to).toLocaleDateString("da-DK")}: <strong>${esc(nmw(a.who))}</strong> væk <button type="button" class="slim" data-awdel="${i}" aria-label="Fjern fravær ${dateFromIso(a.from).toLocaleDateString("da-DK")} til ${dateFromIso(a.to).toLocaleDateString("da-DK")}">Fjern</button></li>`).join("") || '<li class="muted">Ingen fravær endnu.</li>'}</ul>
    ${as.A.n + as.B.n + as.AB.n ? `<div class="scroll" tabindex="0" role="region" aria-label="Tabel, kan rulles vandret"><table><thead><tr><th>Hvem var hjemme</th><th class="n">Dage</th><th class="n">kWh pr. dag</th><th class="n">Om natten</th></tr></thead><tbody>
      ${arow("Alle hjemme", as.home)}${arow(nmw("A") + " væk", as.A, AWCOL.A)}${arow(nmw("B") + " væk", as.B, AWCOL.B)}${arow("Begge væk", as.AB, AWCOL.AB)}</tbody></table></div>
      <ul>${["A", "B"].filter(k => as.estimate[k]).map(k => `<li>${esc(nmw(k))} bruger ca. <strong>${kr(as.estimate[k].use, 1)} kWh om dagen</strong>, når de er hjemme (alle hjemme i ugerne omkring: ${kr(as.estimate[k].home, 1)} kWh; de var væk: ${kr(as.estimate[k].away, 1)} kWh).</li>`).join("")}
      ${as.AB.n ? `<li>Når ingen er hjemme, bruger huset ca. <strong>${kr(as.AB.perDay, 1)} kWh om dagen</strong> – ca. ${krR(as.AB.perDay * 365 * (dl.reduce((s, d) => s + d.kr, 0) / dl.reduce((s, d) => s + d.kwh, 0)))} om året.</li>` : ""}</ul>
      <p class="small muted">Skøn. Få dage og forskellige ugedage kan skævvride tallene.</p>` : (st.away.length ? `<p class="small">Ingen af fraværsdagene ligger inden for filerne.</p>` : "")}</div>`;

  // Dage
  const maxK = Math.max(...dl.map(d => d.kwh));
  h += `<h2>Dag for dag</h2><div class="card">
    <div class="daybars" style="gap:${dl.length > 120 ? 0 : dl.length > 60 ? 1 : 2}px" role="img" aria-label="Forbrug pr. dag i ${dl.length} dage">${dl.map(d => { const w = awayOn(d.d, st.away); return `<div title="${dato(d.d)}: ${kr(d.kwh, 1)} kWh, ${kr(d.kr)} kr.${w ? " – " + esc(nmw(w)) + " væk" : ""}" style="height:${d.kwh / maxK * 100}%${w ? ";background:" + AWCOL[w] : ""}"></div>`; }).join("")}</div>
    <p class="small muted">${dl.length} dage: ${kr(dl.reduce((s, d) => s + d.kwh, 0), 0)} kWh, ca. ${krR(dl.reduce((s, d) => s + d.kr, 0))}${estimated ? " (delvis skøn)" : ""}. Fraværsdage har deres egen farve.</p>
    <details><summary>Vis tabellen dag for dag (${dl.length} dage)</summary><div class="scroll" tabindex="0" role="region" aria-label="Tabel, kan rulles vandret"><table><thead><tr><th>Dag</th><th class="n">kWh</th><th class="n">Kroner</th><th class="n">Snitpris</th><th>Væk</th></tr></thead><tbody>
    ${dl.map(d => { const w = awayOn(d.d, st.away); return `<tr><td>${dato(d.d)}</td><td class="n">${kr(d.kwh, 1)}</td><td class="n">${d.estimated ? "≈ " : ""}${kr(d.kr)}</td><td class="n">${kr(d.kr / d.kwh)}</td><td>${w ? esc(nmw(w)) : ""}</td></tr>`; }).join("")}</tbody></table></div></details></div>`;

  // Synderne (kræver timetal)
  if (!hasHourly) { h += `<h2>Synderne</h2><p class="note">Synderne og natten kræver forbrug time for time. Læs mindst én fil med timetal ind.</p>`; out.innerHTML = h; bindEvents(app, el, out); return; }
  const maxH = Math.max(...c.byHour.map(b => b.kwh));
  h += `<h2>Synderne</h2><p class="warn"><strong>Det følgende er gæt.</strong> Jeg kan kun se hele husets forbrug time for time – ikke hvilke apparater der kører.${S.shared ? " Det gælder begge husstande." : ""}</p>
  <div class="card"><h3>Når alle sover</h3><p>Mellem kl. 2 og 5 bruger huset typisk <strong>${kr(c.baseKw * 1000, 0)} watt</strong> – ca. ${kr(c.baseYearKwh, 0)} kWh og ${krR(c.baseYearKr)} om året.</p>
    <p class="small"><strong>Gæt:</strong> køleskabe og frysere, router, standby, cirkulationspumpe. ${c.baseKw > 0.3 ? "Over 300 watt om natten er højt – der kører sandsynligvis noget, I ikke ved af." : "Det er et normalt niveau."}</p></div>
  <div class="card"><h3>Store slugere i de dyre timer</h3><p>${kr(c.peakShare * 100, 0)} % af forbruget ligger kl. 17–21 (jævnt fordelt ville være 17 %). I snit ${kr(c.peakExtraPerDay, 1)} kWh pr. dag over natteniveauet, til ca. ${kr(c.peakP)} kr. mod ${kr(c.cheapP)} kr. om natten.</p>
    <p>Kunne I flytte halvdelen, er det ca. <strong>${krR(c.peakShiftYear)} om året</strong> (skøn).</p></div>
  <div class="card"><h3>Hvornår på døgnet</h3><div style="display:flex;align-items:flex-end;gap:2px;height:140px;border-bottom:2px solid var(--ink)" role="img" aria-label="Forbrug pr. time på døgnet i snit">
    ${c.byHour.map((b, hh) => `<div title="kl. ${pad(hh)}: ${kr(b.kwh, 2)} kWh" style="flex:1;height:${Math.max(2, b.kwh / maxH * 100)}%;background:${hh >= 17 && hh < 21 ? "var(--red)" : hh < 6 ? "var(--green)" : "var(--mid)"};border-radius:3px 3px 0 0"></div>`).join("")}</div>
    <div class="xl" aria-hidden="true">${Array.from({ length: 24 }, (_, hh) => `<span>${hh % 3 ? "" : hh}</span>`).join("")}</div>
    <p class="small">Grøn = nat, rød = kl. 17–21. I betalte i snit ${kr(c.avgP)} kr. pr. kWh – ${c.paidVsTypical >= 0 ? kr(c.paidVsTypical, 0) + " % mere" : kr(-c.paidVsTypical, 0) + " % mindre"} end den typiske timepris.</p></div>
  ${nightCard(rows, st, nmw)}`;

  out.innerHTML = h;
  bindEvents(app, el, out);
}

function bindEvents(app, el, out) {
  const st = app.st;
  $("evAdd").addEventListener("click", () => { const d = $("evD").value; if (!d) { $("evD").focus(); return; } st.events.push({ date: d, name: $("evN").value.trim() }); st.events.sort((a, b) => a.date.localeCompare(b.date)); app.save(); draw(app, el); });
  out.querySelectorAll("[data-evdel]").forEach(b => b.addEventListener("click", e => { st.events.splice(+e.currentTarget.dataset.evdel, 1); app.save(); draw(app, el); }));
  $("awAdd").addEventListener("click", () => { const f = $("awF").value, t = $("awT").value || f; if (!f) { $("awF").focus(); return; } st.away.push({ from: f <= t ? f : t, to: f <= t ? t : f, who: $("awW").value }); st.away.sort((a, b) => a.from.localeCompare(b.from)); app.save(); draw(app, el); say("Fravær tilføjet."); });
  out.querySelectorAll("[data-awdel]").forEach(b => b.addEventListener("click", e => { st.away.splice(+e.currentTarget.dataset.awdel, 1); app.save(); draw(app, el); }));
}

function nightCard(rows, st, nmw) {
  const n = nights(rows); if (!n) return "";
  const col = v => { if (v === undefined) return "#e6e6e6"; const x = Math.min(1, v / n.top), a = [238, 242, 251], b = [11, 42, 111]; return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * x)).join(",")})`; };
  let month = -1;
  const grid = n.list.map(nt => {
    let head = ""; if (nt.d.getMonth() !== month) { month = nt.d.getMonth(); head = `<div style="grid-column:1/-1;font-weight:700;margin-top:8px">${maaned(nt.d.getFullYear(), nt.d.getMonth())}</div>`; }
    const ev = st.events.filter(e => e.date && dateFromIso(e.date).toDateString() === nt.d.toDateString());
    if (ev.length) head += `<div class="small" style="grid-column:1/-1;border-top:3px solid var(--red);font-weight:700;color:var(--red)">▼ ${ev.map(e => esc(e.name)).join(", ")}</div>`;
    const w = awayOn(nt.d, st.away);
    return head + `<div class="small" style="white-space:nowrap;padding-right:6px">${dato(nt.d)}${w ? ` <span title="${esc(nmw(w))} væk">✈</span>` : ""}</div>` + nt.cells.map(cc => {
      const spike = cc.v !== undefined && cc.v > n.limit && cc.t.getHours() <= 6;
      return `<div class="cell" title="kl. ${pad(cc.t.getHours())}: ${cc.v === undefined ? "ingen data" : kr(cc.v, 2) + " kWh"}" style="background:${col(cc.v)};${spike ? "outline:3px solid var(--red);outline-offset:-3px" : ""}"></div>`; }).join("");
  }).join("");
  const vals = n.lows.filter(v => v !== null), mx = Math.max(...vals) * 1.15 || 1, W = 600, H = 120;
  const pts = n.lows.map((v, i) => v === null ? null : `${(i / Math.max(1, n.lows.length - 1) * W).toFixed(1)},${(H - v / mx * H).toFixed(1)}`).filter(Boolean).join(" ");
  const evLines = st.events.map(e => { const i = n.list.findIndex(x => x.d.toDateString() === dateFromIso(e.date).toDateString()); if (i < 0) return ""; const x = (i / Math.max(1, n.lows.length - 1) * W).toFixed(1); return `<line x1="${x}" x2="${x}" y1="0" y2="${H}" stroke="#b3261e" stroke-width="2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"><title>${esc(e.name)}</title></line>`; }).join("");
  return `<div class="card"><h3>Natten under lup</h3>
    <p class="small">Hver række er én nat fra kl. 22 til 7. Mørkere felt = mere strøm. <strong>Røde rammer</strong> er timer mellem kl. 0 og 7 tydeligt over det normale (over ${kr(n.limit, 2)} kWh; normalt ca. ${kr(n.base, 2)} kWh = ${kr(n.base * 1000, 0)} watt). ✈ = nogen var væk. Peg på et felt for tallet.</p>
    <div class="nightgrid" role="img" aria-label="Kort over ${n.list.length} nætter, kl. 22 til 7. Normalt natteforbrug ${kr(n.base * 1000, 0)} watt. ${n.spikes.length} timer lå tydeligt over det normale – se tabellen Nattens største udsving.">
    <div></div>${NIGHT_HOURS.map(hh => `<div class="small" style="text-align:center">${pad(hh)}</div>`).join("")}${grid}</div>
    <p class="small" style="margin-top:8px"><i class="sw" style="background:${col(0)}"></i>Lavt <i class="sw" style="background:${col(n.top)};margin-left:12px"></i>Højt (${kr(n.top, 2)} kWh+) <i class="sw" style="background:#e6e6e6;margin-left:12px"></i>Ingen data</p>
    <h3 style="margin-top:16px">Natteniveauet nat for nat</h3><p class="small">Laveste time mellem kl. 1 og 6. Røde stiplede streger er jeres ændringer.</p>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:140px;border-bottom:2px solid var(--ink);border-left:2px solid var(--ink)" role="img" aria-label="Laveste nattetime pr. nat fra ${kr(Math.min(...vals), 2)} til ${kr(Math.max(...vals), 2)} kWh">${evLines}<polyline points="${pts}" fill="none" stroke="#1d3f8f" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>
    <h3 style="margin-top:16px">Nattens største udsving</h3>
    ${n.spikes.length ? `<div class="scroll" tabindex="0" role="region" aria-label="Tabel, kan rulles vandret"><table><thead><tr><th>Nat og time</th><th class="n">kWh</th><th class="n">Over normalt</th></tr></thead><tbody>${n.spikes.slice(0, 10).map(s => `<tr><td>${dato(s.t)} kl. ${pad(s.t.getHours())}</td><td class="n">${kr(s.v, 2)}</td><td class="n">+${kr((s.v - n.base) * 1000, 0)} Wh</td></tr>`).join("")}</tbody></table></div>
      <p class="small muted">${n.spikes.length} timer i alt. Gæt: maskiner med udskudt start, varmekabler eller pumper.</p>` : "<p>Ingen tydelige udsving om natten.</p>"}
    <p class="small"><strong>Begrænsning:</strong> Med tal pr. time kan korte toppe gemme sig.</p></div>`;
}

// Fanen "Planlæg": bedste starttidspunkt pr. maskine, årsskøn, største besparelser og regnskab.
import { job, nowIndex, startOptions, cheapest, yearEstimate, tips } from "../beregn.js";
import { $, esc, kr, krR, hm, pad, relDay, say } from "../ui.js";

let confirmClear = false, yearMemo = { key: null, val: null };

export function render(el, app) {
  // Tegn ikke om, mens brugeren er ved at vælge et tidspunkt.
  if (el.querySelector('[data-plan]:not(.hidden)') || (el.contains(document.activeElement) && document.activeElement.tagName === "SELECT")) return;
  const S = app.st.settings, slots = app.slots, i0 = nowIndex(slots);
  let h = `<h2>Hvornår skal jeg tænde?</h2><p class="small muted">Bedste start inden for de priser, der er kendt nu, og hvad du sparer i forhold til at starte nu.</p><div class="cards">`;

  for (const k of Object.keys(S.machines)) {
    const m = S.machines[k]; if (!m.on) continue;
    const j = job(k, m), o = startOptions(slots, S, k, i0);
    h += `<section class="card" aria-labelledby="h-${k}"><h3 id="h-${k}">${esc(m.name)}</h3>`;
    if (k === "elbil") h += `<div class="row"><div><label for="ef">Batteri nu: <span id="efv">${m.from}</span> %</label><input id="ef" type="range" min="0" max="100" step="5" value="${m.from}"></div>
      <div><label for="et">Lad op til: <span id="etv">${m.to}</span> %</label><input id="et" type="range" min="10" max="100" step="5" value="${m.to}"></div></div>
      <p class="small muted">${kr(j.kwh, 1)} kWh, ca. ${kr(j.n / 4, 1)} timers opladning.</p>`;
    if (m.noNight) h += `<p class="small muted">Kører ikke mellem kl. 23 og 6.</p>`;
    if (!j.kwh) h += `<p>Der skal ikke lades.</p>`;
    else if (!o.length) h += `<p class="warn">Der er ikke kendte priser nok til en hel kørsel endnu. Morgendagens priser kommer ca. kl. 13.</p>`;
    else {
      const b = cheapest(o), nw = o.find(x => x.i === i0), bt = slots[b.i].t;
      h += `<p class="small muted" style="margin-top:8px">Bedste start</p><p class="best">${relDay(bt)} kl. ${hm(bt)}</p><p>Koster ${kr(b.cost)} kr.${nw ? ` Starter du nu: ${kr(nw.cost)} kr.` : ""}</p>`;
      if (nw) h += nw.cost - b.cost > 0.005 ? `<p class="save">Du sparer ${kr(nw.cost - b.cost)} kr. ved at vente.</p>` : `<p class="save">Nu er det bedste tidspunkt.</p>`;
      if (k === "elbil" && m.refund > 0) { const rf = j.kwh * m.refund, net = rf - b.cost; h += `<p>Du får ca. ${kr(rf)} kr. tilbage for opladningen. Ved bedste start er det <strong>${net >= 0 ? kr(net) + " kr. i plus" : kr(-net) + " kr. i minus"}</strong>.</p>`; }
      h += `<div class="btns"><button type="button" data-a="now" data-k="${k}">Jeg starter nu</button>
        <button type="button" class="primary" data-a="plan" data-k="${k}" aria-expanded="false" aria-controls="p-${k}">Planlæg et tidspunkt</button></div>
        <div id="p-${k}" class="hidden" data-plan><label for="s-${k}">Vælg starttidspunkt</label>
        <select id="s-${k}">${o.map(x => `<option value="${x.i}"${x.i === b.i ? " selected" : ""}>${relDay(slots[x.i].t)} kl. ${hm(slots[x.i].t)} – ${kr(x.cost)} kr.</option>`).join("")}</select>
        <div class="btns"><button type="button" class="primary" data-a="save" data-k="${k}">Gem planen</button></div></div>`;
    }
    h += `</section>`;
  }
  h += `</div>`;
  if (!Object.values(S.machines).some(m => m.on)) h += `<p>Ingen maskiner valgt. Gå til Opsætning.</p>`;

  // Årsskøn og tips
  const yKey = (slots.length ? slots[slots.length - 1].t.getTime() + ":" + slots.length : "0") + JSON.stringify(S) + new Date().toDateString();
  if (yearMemo.key !== yKey) yearMemo = { key: yKey, val: yearEstimate(slots, S) };
  const y = yearMemo.val;
  h += `<h2>Hvad kan vi spare på et år?</h2><div class="card">
    <p class="warn"><strong>Et skøn.</strong> Regnet på de faktiske priser de seneste 30 dage: start på jeres normale tidspunkt mod bedste start inden for et døgn. Halvdelen af året med vintertarif, halvdelen med sommertarif.</p>
    <div class="scroll" tabindex="0" role="region" aria-label="Tabel, kan rulles vandret"><table><thead><tr><th>Maskine</th><th class="n">Pr. gang</th><th class="n">Pr. år</th></tr></thead><tbody>
    ${Object.keys(S.machines).filter(k => S.machines[k].on).map(k => { const m = S.machines[k], r = y.per[k];
      return `<tr><td>${esc(m.name)}<br><span class="small muted">${m.perWeek} gange om ugen, normalt kl. ${pad(m.usual)}</span></td><td class="n">${r ? kr(r.perRun) + " kr." : "–"}</td><td class="n">${r ? krR(r.perYear) : "–"}</td></tr>`; }).join("")}
    </tbody><tfoot><tr><th>I alt</th><td></td><td class="n"><strong>${y.total ? krR(y.total) : "Mangler priser"}</strong></td></tr></tfoot></table></div>
    ${S.shared ? `<p class="small muted">Tallene gælder hele måleren, altså begge husstande tilsammen.</p>` : ""}</div>
    <h2>Største besparelser</h2><ol class="card" style="padding-left:2em">${tips(y, S).map(t => `<li style="margin-bottom:12px"><strong>${esc(t.title)}</strong> – ca. ${krR(t.kr)} om året (skøn)<br>${esc(t.how)}<br><span class="small muted">Sværhedsgrad: ${esc(t.hard)}</span></li>`).join("") || "<li>Vælg maskiner i Opsætning, så regner jeg det ud.</li>"}</ol>`;

  // Regnskab
  const log = app.st.log; let tot = 0, missed = 0; for (const r of log) { tot += r.saved; missed += r.missed || 0; }
  h += `<h2>Mit regnskab</h2><div class="card">
    <p style="font-size:20px"><strong>Sparet: ${kr(tot)} kr.</strong></p>
    <p class="small muted">${missed > 0.005 ? `Når du startede med det samme, kunne du have sparet ${kr(missed)} kr. mere ved at vente. ` : ""}${S.shared ? "Måleren er fælles, så besparelsen deles efter jeres fordelingsnøgle." : ""}</p>
    <div class="scroll" tabindex="0" role="region" aria-label="Tabel, kan rulles vandret"><table><caption class="small muted" style="text-align:left">Gemt kun på denne enhed</caption><thead><tr><th>Maskine og start</th><th class="n">Pris</th><th class="n">Sparet</th></tr></thead><tbody>
    ${log.slice(0, 50).map(r => { const st = new Date(r.start); return `<tr><td>${esc(r.name)}<br><span class="small muted">${esc(r.choice)}, ${st.toLocaleDateString("da-DK", { day: "numeric", month: "short" })} kl. ${hm(st)}</span></td><td class="n">${kr(r.cost)} kr.</td><td class="n">${kr(r.saved)} kr.</td></tr>`; }).join("") || `<tr><td colspan="3" class="muted">Ingen valg endnu.</td></tr>`}
    </tbody></table></div>
    ${confirmClear ? `<p class="warn">Slet hele regnskabet på denne enhed? <button type="button" id="yesClear">Ja, slet</button> <button type="button" id="noClear">Nej</button></p>` : `<div class="btns"><button type="button" id="clearLog">Nulstil regnskabet</button></div>`}
  </div>`;
  el.innerHTML = h;

  // Hændelser
  el.querySelectorAll("button[data-a]").forEach(b => b.addEventListener("click", e => onButton(e, app, el)));
  for (const [id, f] of [["ef", "from"], ["et", "to"]]) { const inp = $(id); if (!inp) continue;
    inp.addEventListener("input", e => { $(id + "v").textContent = e.target.value; });
    inp.addEventListener("change", e => { const m = S.machines.elbil; m[f] = +e.target.value; if (m.to < m.from) m.to = m.from; app.save(); render(el, app); $(id).focus(); }); }
  $("clearLog")?.addEventListener("click", () => { confirmClear = true; render(el, app); $("yesClear").focus(); });
  $("noClear")?.addEventListener("click", () => { confirmClear = false; render(el, app); $("clearLog").focus(); });
  $("yesClear")?.addEventListener("click", () => { app.st.log = []; app.save(); confirmClear = false; render(el, app); say("Regnskabet er nulstillet."); });
}

function onButton(e, app, el) {
  const S = app.st.settings, slots = app.slots, k = e.currentTarget.dataset.k, a = e.currentTarget.dataset.a, i0 = nowIndex(slots);
  const o = startOptions(slots, S, k, i0); if (!o.length) return;
  const b = cheapest(o), nw = o.find(x => x.i === i0);
  if (a === "plan") { const p = $("p-" + k), hidden = p.classList.toggle("hidden"); e.currentTarget.setAttribute("aria-expanded", String(!hidden)); if (!hidden) $("s-" + k).focus(); return; }
  let c; if (a === "now") { if (!nw) { say("Der er ikke priser nok til at regne en start nu."); return; } c = nw; } else { const i = +$("s-" + k).value; c = o.find(x => x.i === i); }
  const base = nw ? nw.cost : c.cost;
  app.st.log.unshift({ ts: Date.now(), name: S.machines[k].name, choice: a === "now" ? "Startet nu" : "Planlagt", start: slots[c.i].t.getTime(), cost: c.cost, saved: base - c.cost, missed: a === "now" ? nw.cost - b.cost : 0 });
  app.save();
  if (a === "save") $("p-" + k).classList.add("hidden");
  render(el, app);
  say(`${S.machines[k].name}: ${a === "now" ? "startet nu" : "planlagt til " + hm(slots[c.i].t)}. Skrevet i regnskabet.`);
}

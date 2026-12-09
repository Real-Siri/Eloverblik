// Fanen "Nu": prisen lige nu, tænd/vent, priserne time for time og hvad prisen består af.
import { priceParts, price } from "../tariffer.js";
import { nowIndex, hourly } from "../beregn.js";
import { kr, hm, pad, relDay } from "../ui.js";

const NAMES = { spot: "Strømmen (spotpris)", til: "Elselskabets tillæg", net: "Transport, netselskab", eng: "Transport, Energinet", afg: "Elafgift" };

export function render(el, app) {
  const S = app.st.settings, slots = app.slots, i = nowIndex(slots), now = new Date();
  if (i < 0) { el.innerHTML = `<div class="hero"><p>Der er ingen pris for lige nu endnu.</p></div>`; return; }
  const p = priceParts(slots[i], S);
  let mn = null; const lim = Date.now() + 12 * 36e5;
  for (let k = i; k < slots.length && slots[k].t.getTime() <= lim; k++) { const v = price(slots[k], S); if (!mn || v < mn.v) mn = { v, k }; }
  const go = p.total <= mn.v * (1 + (S.tolerance ?? 10) / 100);

  // Søjler: i dag og i morgen
  const a = new Date(); a.setHours(0, 0, 0, 0); const end = new Date(+a + 2 * 864e5);
  const hr = hourly(slots, S, a, end);
  const so = hr.map(x => x.v).sort((x, y) => x - y), t1 = so[Math.floor(so.length / 3)], t2 = so[Math.floor(so.length * 2 / 3)], mx = so[so.length - 1];
  const nh = new Date(); nh.setMinutes(0, 0, 0);
  const fut = hr.filter(x => x.t >= nh).sort((x, y) => x.v - y.v);
  const fmt = x => `${relDay(x.t)} kl. ${pad(x.t.getHours())}–${pad((x.t.getHours() + 1) % 24)} (${kr(x.v)} kr.)`;
  const tomorrow = new Date(+a + 864e5), hasTomorrow = slots.some(s => s.t.toDateString() === tomorrow.toDateString());
  const summary = (fut.length ? `Billigste timer frem: ${fut.slice(0, 3).map(fmt).join(", ")}. Dyreste: ${fmt(fut[fut.length - 1])}.` : "") + (hasTomorrow ? "" : " Morgendagens priser kommer ca. kl. 13.");
  const unknown = !p.known ? `<p class="warn">Mindst én tarif for i dag er et skøn, fordi satserne ikke er kendt endnu. Ret dem under Opsætning, når de kommer.</p>` : "";

  el.innerHTML = `<div class="nu-grid"><div>
  <section class="hero" aria-labelledby="nowLbl">
    <p id="nowLbl" class="small" style="font-weight:700">Prisen lige nu, alt inklusive</p>
    <p><span class="big">${kr(p.total)}</span> <span class="unit">kr. pr. kWh</span></p>
    <p class="verdict ${go ? "v-go" : "v-wait"}">${go ? "Tænd nu" : "Vent, hvis du kan"}</p>
    <p>${go ? "Prisen er tæt på den laveste i de næste 12 timer." : `Billigst ${relDay(slots[mn.k].t)} kl. ${hm(slots[mn.k].t)}: ${kr(mn.v)} kr. Det er ${kr(p.total - mn.v)} kr. mindre pr. kWh.`}</p>
  </section>
  ${unknown}
  </div><div>
  <h2 class="nu-h2">Hvad prisen består af lige nu</h2>
    <div class="card"><table><tbody>
    ${Object.entries(p.ex).map(([k, x]) => `<tr><th scope="row">${NAMES[k]}</th><td class="n">${kr(x)} kr.</td></tr>`).join("")}
    <tr><th scope="row">Moms 25 %</th><td class="n">${kr(p.moms)} kr.</td></tr>
    <tr><th scope="row">I alt pr. kWh</th><td class="n"><strong>${kr(p.total)} kr.</strong></td></tr>
  </tbody></table>
  <p class="small muted">${S.fixed > 0 ? `Faste udgifter er ikke med i timeprisen: ${kr(S.fixed, 0)} kr. om måneden, ca. ${kr(S.fixed * 12, 0)} kr. om året.` : "Faste abonnementer er ikke med, fordi du betaler dem uanset tidspunkt."}</p></div>
  </div></div>
  <h2>Priserne time for time</h2>
  <div class="card">
    <div class="chart" role="img" aria-label="Søjlediagram over elprisen time for time. ${summary}">
      ${hr.map(x => `<div class="bar${x.t.getTime() === nh.getTime() ? " now" : x.t < nh ? " past" : ""}" style="height:${Math.max(3, x.v / mx * 100)}%;background:${x.v < t1 ? "var(--green)" : x.v < t2 ? "var(--mid)" : "var(--red)"}"></div>`).join("")}
    </div>
    <div class="xl" aria-hidden="true">${hr.map(x => `<span>${x.t.getHours() === 0 ? relDay(x.t) : x.t.getHours() % 6 === 0 ? pad(x.t.getHours()) : ""}</span>`).join("")}</div>
    <div class="key" aria-hidden="true"><span><i class="sw" style="background:var(--green)"></i>Billig</span><span><i class="sw" style="background:var(--mid)"></i>Mellem</span><span><i class="sw" style="background:var(--red)"></i>Dyr</span><span><i class="sw" style="background:#fff;outline:3px solid var(--ink)"></i>Nu</span></div>
    <p class="small">${summary}</p>
  </div>
`;
}

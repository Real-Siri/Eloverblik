// Rene beregninger: ingen skærm, ingen netværk, intet lager. Kan testes med `node --test tests/`.
import { price, priceParts } from "./tariffer.js";

export const Q = 9e5; // et kvarter i millisekunder
export const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
export const isNight = t => { const h = t.getHours(); return h >= 23 || h < 6; };
export function dateFromIso(s) { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); }
const dayStart = t => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x; };

/* ---------- Maskiner og bedste start ---------- */

/** Energi (kWh) og antal kvarterer for en maskine. */
export function job(key, m) {
  if (key === "elbil") {
    const kwh = Math.max(0, m.battery * (m.to - m.from) / 100 / 0.9); // ca. 10 % ladetab
    return { kwh, n: kwh > 0 ? Math.max(1, Math.ceil(kwh / Math.max(0.1, m.kw) * 4)) : 0 };
  }
  return { kwh: m.kwh, n: Math.max(1, Math.round(m.min / 15)) };
}

export function nowIndex(slots, now = Date.now()) {
  let i = -1; for (let k = 0; k < slots.length; k++) { if (slots[k].t.getTime() <= now) i = k; else break; }
  return (i >= 0 && now - slots[i].t < Q) ? i : -1;
}

const contiguous = (slots, i, n) => !!slots[i + n - 1] && slots[i + n - 1].t - slots[i].t === (n - 1) * Q;
const hitsNight = (slots, i, n) => { for (let q = 0; q < n; q++) if (isNight(slots[i + q].t)) return true; return false; };
function cost(slots, S, i, j, season) { let c = 0; for (let q = 0; q < j.n; q++) c += price(slots[i + q], S, season); return c / j.n * j.kwh; }

/** Alle mulige starttidspunkter fra nu og frem: [{i, cost}]. */
export function startOptions(slots, S, key, i0) {
  const m = S.machines[key], j = job(key, m), out = [];
  if (i0 < 0 || !j.n) return out;
  for (let i = i0; i + j.n <= slots.length; i++) {
    if (!contiguous(slots, i, j.n)) continue;
    if (m.noNight && hitsNight(slots, i, j.n)) continue;
    out.push({ i, cost: cost(slots, S, i, j) });
  }
  return out;
}
export const cheapest = opts => opts.reduce((a, x) => x.cost < a.cost - 1e-9 ? x : a, opts[0]);

/** Gennemsnitlig besparelse pr. gang de seneste 30 dage: start på normalt tidspunkt mod bedste start inden for et døgn. */
export function yearSaving(slots, S, key, season, today = new Date()) {
  const m = S.machines[key], j = job(key, m); if (!j.kwh || !j.n) return null;
  const idx = new Map(slots.map((s, i) => [s.t.getTime(), i])), out = [];
  const t0 = dayStart(today);
  for (let d = 1; d <= 30; d++) {
    const st = new Date(t0); st.setDate(st.getDate() - d); st.setHours(m.usual, 0, 0, 0);
    const i = idx.get(st.getTime()), e = idx.get(st.getTime() + 864e5 - j.n * Q);
    if (i === undefined || e === undefined || !contiguous(slots, i, j.n)) continue;
    let best = Infinity;
    for (let x = i; x <= e; x++) {
      if (!contiguous(slots, x, j.n) || (m.noNight && hitsNight(slots, x, j.n))) continue;
      best = Math.min(best, cost(slots, S, x, j, season));
    }
    if (isFinite(best)) out.push(cost(slots, S, i, j, season) - best);
  }
  return out.length ? out.reduce((a, b) => a + b, 0) / out.length : null;
}

export function yearEstimate(slots, S, today) {
  const per = {}; let total = 0;
  for (const k of Object.keys(S.machines)) {
    const m = S.machines[k]; if (!m.on) continue;
    const w = yearSaving(slots, S, k, "w", today), s = yearSaving(slots, S, k, "s", today);
    if (w === null || s === null) { per[k] = null; continue; }
    const perRun = (w + s) / 2; per[k] = { perRun, perYear: perRun * m.perWeek * 52 }; total += per[k].perYear;
  }
  return { per, total };
}

export function tips(year, S) {
  const it = [], y = k => year.per[k] ? year.per[k].perYear : 0;
  if (y("elbil")) it.push({ kr: y("elbil"), title: "Lad elbilen om natten", how: "Brug smart opladning i ladeoperatørens app: skriv hvor meget strøm og hvornår bilen skal være klar. Så vælger den de billige timer.", hard: "Let – én indstilling." });
  const mk = y("vask") + y("opvask") + y("tumbler");
  if (mk) it.push({ kr: mk, title: "Flyt vask, opvask og tørretumbler væk fra kl. 17–21", how: "Brug udskudt start, så opvasker og vaskemaskine er færdige om morgenen. Tørretumbleren kører bedst om eftermiddagen eller efter kl. 21, mens I er vågne.", hard: "Let til mellem – en ny vane." });
  if (S.yearKwh > 0 && S.tillaeg > 5) it.push({ kr: S.yearKwh * (S.tillaeg - 5) / 100 * 1.25, title: "Se på elselskabets tillæg", how: `I betaler ${String(S.tillaeg).replace(".", ",")} øre i tillæg pr. kWh. Beløbet er, hvad I sparer med en aftale på ca. 5 øre – minus et evt. højere abonnement. Tjek binding først.`, hard: "Mellem – et opkald og en sammenligning." });
  return it.sort((a, b) => b.kr - a.kr).slice(0, 3);
}

/** Timepriser (gennemsnit af kvarterer). */
export function hourly(slots, S, from, to) {
  const map = new Map();
  for (const s of slots) {
    if ((from && s.t < from) || (to && s.t >= to)) continue;
    const t = new Date(s.t); t.setMinutes(0, 0, 0); const k = t.getTime();
    const e = map.get(k) || { t, sum: 0, n: 0, known: true }; const p = priceParts(s, S);
    e.sum += p.total; e.n++; e.known = e.known && p.known; map.set(k, e);
  }
  return [...map.values()].map(e => ({ t: e.t, v: e.sum / e.n, known: e.known }));
}

/* ---------- Analyse af forbrug ---------- */

/** Forbrug + timepris pr. time. usage = [{t, kwh}]. */
export function costRows(usage, slots, S) {
  const hp = new Map(hourly(slots, S).map(h => [h.t.getTime(), h.v]));
  return usage.filter(u => hp.has(u.t.getTime())).map(u => ({ t: u.t, kwh: u.kwh, p: hp.get(u.t.getTime()), kr: u.kwh * hp.get(u.t.getTime()) }));
}

/** Dage fra filer med dagstal. Kroner er et skøn: dagens forbrug gange dagens gennemsnitlige timepris. */
export function daysFromDaily(daily, slots, S) {
  const avg = new Map();
  for (const h of hourly(slots, S)) { const k = dayStart(h.t).getTime(); const e = avg.get(k) || { s: 0, n: 0 }; e.s += h.v; e.n++; avg.set(k, e); }
  return daily.filter(x => avg.has(dayStart(x.d).getTime())).map(x => { const e = avg.get(dayStart(x.d).getTime()); return { d: dayStart(x.d), kwh: x.kwh, kr: x.kwh * e.s / e.n, estimated: true }; });
}

export function days(rows) {
  const m = new Map();
  for (const r of rows) { const d = dayStart(r.t), k = d.getTime(); const e = m.get(k) || { d, kwh: 0, kr: 0 }; e.kwh += r.kwh; e.kr += r.kr; m.set(k, e); }
  return [...m.values()].sort((a, b) => a.d - b.d);
}

export function months(dl, fixedPerMonth = 0) {
  const m = new Map();
  for (const d of dl) { const k = d.d.getFullYear() * 100 + d.d.getMonth(); const e = m.get(k) || { k, days: 0, kwh: 0, kr: 0 }; e.days++; e.kwh += d.kwh; e.kr += d.kr; m.set(k, e); }
  return [...m.values()].sort((a, b) => a.k - b.k).map(e => {
    const y = Math.floor(e.k / 100), mo = e.k % 100, inMonth = new Date(y, mo + 1, 0).getDate();
    return { ...e, year: y, month: mo, full: e.days >= inMonth, withFixed: e.kr + fixedPerMonth * e.days / inMonth, perDay: e.kwh / e.days };
  });
}

export function culprits(rows, dl) {
  const nightVals = rows.filter(r => r.t.getHours() >= 2 && r.t.getHours() < 5).map(r => r.kwh);
  const baseKw = median(nightVals);
  const totKwh = dl.reduce((a, d) => a + d.kwh, 0), totKr = dl.reduce((a, d) => a + d.kr, 0), avgP = totKr / totKwh;
  const peak = rows.filter(r => r.t.getHours() >= 17 && r.t.getHours() < 21);
  const peakExtra = peak.reduce((a, r) => a + Math.max(0, r.kwh - baseKw), 0);
  const cheapP = median(rows.filter(r => r.t.getHours() < 6).map(r => r.p)), peakP = median(peak.map(r => r.p));
  const nDays = dl.length;
  const byHour = Array.from({ length: 24 }, (_, h) => { const x = rows.filter(r => r.t.getHours() === h); return { kwh: x.reduce((a, r) => a + r.kwh, 0) / Math.max(1, nDays), p: median(x.map(r => r.p)) }; });
  return {
    baseKw, avgP, totKwh, totKr, nDays, cheapP, peakP, byHour,
    baseYearKwh: baseKw * 8760, baseYearKr: baseKw * 8760 * avgP,
    peakExtraPerDay: peakExtra / nDays, peakShiftYear: peakExtra / nDays * 365 * 0.5 * (peakP - cheapP),
    peakShare: peak.reduce((a, r) => a + r.kwh, 0) / totKwh,
    heavy: rows.filter(r => r.kwh > baseKw + 2).sort((a, b) => b.kr - a.kr).slice(0, 5),
    paidVsTypical: (avgP / median(rows.map(r => r.p)) - 1) * 100,
  };
}

export function benchmark(ms, bench) {
  const yearB = bench.b1 + bench.b2, dayB = yearB / 365;
  let prev = null;
  const rows = ms.map(m => {
    const lastYear = ms.find(x => x.k === m.k - 100);
    const r = { ...m, pct: m.perDay / dayB * 100, vsPrev: prev ? m.perDay / prev.perDay - 1 : null, prevMonth: prev ? prev.month : null, vsLastYear: lastYear ? m.perDay / lastYear.perDay - 1 : null };
    prev = m; return r;
  });
  const totDays = ms.reduce((a, m) => a + m.days, 0), totPerDay = ms.reduce((a, m) => a + m.kwh, 0) / totDays;
  return { yearB, dayB, rows, totPct: totPerDay / dayB * 100 };
}

/** Hvem var væk en given dag: "", "A", "B" eller "AB". */
export function awayOn(date, away) {
  const d = dayStart(date), who = new Set();
  for (const a of away) { if (!a.from) continue; if (d >= dateFromIso(a.from) && d <= dateFromIso(a.to || a.from)) for (const c of a.who) who.add(c); }
  return who.has("A") && who.has("B") ? "AB" : who.has("A") ? "A" : who.has("B") ? "B" : "";
}

export function awayStats(dl, rows, away) {
  const g = { "": [], A: [], B: [], AB: [] };
  for (const d of dl) g[awayOn(d.d, away)].push(d);
  const nightOf = list => { const set = new Set(list.map(d => d.d.getTime())); return median(rows.filter(r => set.has(dayStart(r.t).getTime()) && r.t.getHours() >= 1 && r.t.getHours() < 5).map(r => r.kwh)); };
  const st = list => ({ n: list.length, perDay: list.reduce((s, d) => s + d.kwh, 0) / Math.max(1, list.length), night: nightOf(list) });
  const out = { home: st(g[""]), A: st(g.A), B: st(g.B), AB: st(g.AB), estimate: {} };
  for (const k of ["A", "B"]) {
    if (g[k].length < 2) continue;
    const near = g[""].filter(d => g[k].some(x => Math.abs(x.d - d.d) <= 14 * 864e5));
    if (near.length < 3) continue;
    const base = near.reduce((s, d) => s + d.kwh, 0) / near.length;
    out.estimate[k] = { home: base, away: out[k].perDay, use: Math.max(0, base - out[k].perDay) };
  }
  return out;
}

/** Deler perioden op ved ændringer i huset. Første periode bruger højst de 21 dage før første ændring. */
export function eventSegments(rows, events) {
  const evs = events.filter(e => e.date).map(e => ({ d: dateFromIso(e.date), name: e.name || "ændring" })).sort((a, b) => a.d - b.d);
  if (!evs.length || !rows.length) return [];
  const cuts = [rows[0].t, ...evs.map(e => e.d), new Date(+rows[rows.length - 1].t + 36e5)], segs = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    let use = rows.filter(r => r.t >= cuts[i] && r.t < cuts[i + 1]);
    if (i === 0) use = use.filter(r => r.t >= new Date(+cuts[1] - 21 * 864e5));
    const n = new Set(use.map(r => dayStart(r.t).getTime())).size; if (!n) continue;
    segs.push({ label: i === 0 ? `Før ${evs[0].name.toLowerCase()}` : `Efter ${evs[i - 1].name.toLowerCase()}`, from: use[0].t, to: use[use.length - 1].t, days: n,
      perDay: use.reduce((s, r) => s + r.kwh, 0) / n, night: median(use.filter(r => r.t.getHours() >= 1 && r.t.getHours() < 5).map(r => r.kwh)) });
  }
  return segs;
}

export const NIGHT_HOURS = [22, 23, 0, 1, 2, 3, 4, 5, 6];
/** Nætter fra kl. 22 til 7 med forbrug pr. time, normalniveau og udsving. */
export function nights(rows) {
  if (!rows.length) return null;
  const byT = new Map(rows.map(r => [r.t.getTime(), r.kwh]));
  const first = dayStart(rows[0].t), last = dayStart(rows[rows.length - 1].t), list = [];
  for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
    const cells = NIGHT_HOURS.map(h => { const x = new Date(d); if (h < 12) x.setDate(x.getDate() + 1); x.setHours(h, 0, 0, 0); return { t: x, v: byT.get(x.getTime()) }; });
    if (cells.filter(c => c.v !== undefined).length >= 6) list.push({ d: new Date(d), cells });
  }
  if (!list.length) return null;
  const deep = list.flatMap(n => n.cells.filter(c => c.v !== undefined && c.t.getHours() >= 1 && c.t.getHours() <= 5).map(c => c.v));
  const base = median(deep), dev = median(deep.map(v => Math.abs(v - base))) || 0.02, limit = base + Math.max(0.15, 4 * dev);
  const all = list.flatMap(n => n.cells.map(c => c.v).filter(v => v !== undefined)).sort((a, b) => a - b);
  const top = all[Math.floor(all.length * 0.97)] || all[all.length - 1];
  const lows = list.map(n => { const v = n.cells.filter(c => c.v !== undefined && c.t.getHours() >= 1 && c.t.getHours() <= 5).map(c => c.v); return v.length ? Math.min(...v) : null; });
  const spikes = list.flatMap(n => n.cells.filter(c => c.v !== undefined && c.v > limit && c.t.getHours() <= 6)).sort((a, b) => b.v - a.v);
  return { list, base, limit, top, lows, spikes };
}

// Tests af beregninger og fillæsning. Kør: node --test tests/
// Bruger kun opdigtede tal – aldrig rigtige forbrugsdata.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { netTariff, elafgift, price } from "../js/tariffer.js";
import { decode, csvRows, parseRows } from "../js/filer.js";
import { daysFromDaily, job, startOptions, cheapest, yearEstimate, costRows, days, months, awayOn, awayStats, eventSegments, nights } from "../js/beregn.js";
import { normalizeSettings, importData, exportBackup } from "../js/lager.js";

const S = normalizeSettings({ tillaeg: 20 });
const pad = n => String(n).padStart(2, "0");
// Opdigtede priser: billigt om natten, dyrt kl. 17-21.
function fakeSlots(fromDate, nDays) {
  const out = [];
  for (let d = 0; d < nDays; d++) for (let q = 0; q < 96; q++) {
    const t = new Date(fromDate); t.setDate(t.getDate() + d); t.setHours(0, q * 15, 0, 0);
    const h = t.getHours(); out.push({ t, spot: h < 6 ? 0.8 : (h >= 17 && h < 21) ? 2.0 : 1.3 });
  }
  return out;
}

test("Radius-tarif følger tidspunktet i december 2026", () => {
  assert.equal(netTariff(new Date(2026, 11, 9, 3), S).v, 0.106175);
  assert.equal(netTariff(new Date(2026, 11, 9, 12), S).v, 0.318524);
  assert.equal(netTariff(new Date(2026, 11, 9, 18), S).v, 0.955573);
  assert.equal(netTariff(new Date(2026, 11, 9, 18), S).known, true);
  assert.equal(netTariff(new Date(2026, 5, 9, 18), S).known, false); // sommer 2026: skøn
});

test("Elafgiften er høj før 2026 og lav i 2026", () => {
  assert.equal(elafgift(new Date(2025, 11, 1), S).v, 0.72);
  assert.equal(elafgift(new Date(2026, 5, 1), S).v, 0.008);
  assert.equal(elafgift(new Date(2028, 0, 2), S).known, false);
});

test("Pris med moms: spot + tillæg + tariffer + afgift, gange 1,25", () => {
  const p = price({ t: new Date(2026, 11, 9, 17), spot: 1.5 }, S);
  const forventet = (1.5 + 0.20 + 0.955573 + 0.115 + 0.008) * 1.25;
  assert.ok(Math.abs(p - forventet) < 1e-9, p);
});

test("Elselskabsfil i Excels tegnsæt: Mængde findes, aftagenummer springes over", () => {
  const txt = "Aftagenummer;Fra dato;Til dato;Mængde;Måleenhed\r\n571300000000000000;01-06-2026 00:00;01-06-2026 01:00;0,19;kWh\r\n5,713E+17;01-06-2026 01:00;01-06-2026 02:00;0,22;kWh\r\n";
  const res = parseRows(csvRows(decode(Buffer.from(txt, "latin1"))));
  assert.deepEqual(res.data.map(x => [x.t.getHours(), x.kwh]), [[0, 0.19], [1, 0.22]]);
});

test("Dato og time i hver sin kolonne", () => {
  const res = parseRows(csvRows("Dato;Time;Forbrug (kWh)\n01.11.2026;17-18;1,7\n01.11.2026;18:00 - 19:00;0,9"));
  assert.deepEqual(res.data.map(x => [x.t.getHours(), x.kwh]), [[17, 1.7], [18, 0.9]]);
});

test("Fil med kun dagstal bliver genkendt", () => {
  const res = parseRows(csvRows("Dato;kWh\n01-11-2026;12,3\n02-11-2026;11,1"));
  assert.equal(res.daily, true); assert.equal(res.data.length, 0);
  assert.deepEqual(res.days.map(x => x.kwh), [12.3, 11.1]);
});

test("Skift fra sommertid: den dobbelte time tælles sammen, dagens total er rigtig", () => {
  let txt = "Fra dato;Mængde\n";
  for (let h = 0; h < 24; h++) txt += `25-10-2026 ${pad(h)}:00;0,5\n`;
  txt += "25-10-2026 02:00;0,5\n"; // den ekstra time
  const res = parseRows(csvRows(txt));
  const total = res.data.reduce((a, x) => a + x.kwh, 0);
  assert.equal(total, 12.5);
});

test("Elbil: energi og ladetid", () => {
  const j = job("elbil", { battery: 60, kw: 11, from: 30, to: 80 });
  assert.ok(Math.abs(j.kwh - 33.33) < 0.01); assert.equal(j.n, 13);
});

test("Bedste start ligger om natten, og tørretumbleren respekterer nat-forbud", () => {
  const slots = fakeSlots(new Date(2026, 11, 9), 2);
  const i0 = slots.findIndex(s => s.t.getHours() === 16);
  const vask = cheapest(startOptions(slots, S, "vask", i0));
  assert.ok(slots[vask.i].t.getHours() < 6 || slots[vask.i].t.getHours() >= 21);
  for (const o of startOptions(slots, S, "tumbler", i0)) {
    for (let q = 0; q < 8; q++) { const h = slots[o.i + q].t.getHours(); assert.ok(!(h >= 23 || h < 6)); }
  }
});

test("Årsskøn giver tal for alle valgte maskiner", () => {
  const today = new Date(2026, 11, 9), slots = fakeSlots(new Date(2026, 10, 7), 34);
  const y = yearEstimate(slots, S, today);
  assert.ok(y.per.vask && y.per.vask.perYear > 0); assert.ok(y.total > 0);
});

test("Analyse: måneder, fravær, ændringer og nætter", () => {
  const slots = fakeSlots(new Date(2026, 10, 1), 30), usage = [];
  for (let d = 1; d <= 30; d++) for (let h = 0; h < 24; h++) usage.push({ t: new Date(2026, 10, d, h), kwh: 0.3 + (h >= 17 && h < 21 ? 1 : 0) + (d % 7 === 0 && h === 3 ? 1.2 : 0) });
  const rows = costRows(usage, slots, S), dl = days(rows), ms = months(dl, 102);
  assert.equal(ms.length, 1); assert.equal(ms[0].days, 30); assert.ok(ms[0].full);
  const away = [{ from: "2026-11-10", to: "2026-11-12", who: "A" }];
  assert.equal(awayOn(new Date(2026, 10, 11), away), "A");
  assert.equal(awayOn(new Date(2026, 10, 13), away), "");
  assert.equal(awayStats(dl, rows, away).A.n, 3);
  const segs = eventSegments(rows, [{ date: "2026-11-17", name: "Fjernvarme" }, { date: "2026-11-23", name: "Pumpe" }]);
  assert.equal(segs.length, 3); assert.equal(segs[1].days, 6);
  const n = nights(rows); assert.ok(n.spikes.length >= 3);
});

test("Data fra den lokale side bliver oversat og lagt sammen", () => {
  const cur = { version: 2, configured: false, settings: normalizeSettings({}), log: [], away: [], events: [], notes: "" };
  const exp = JSON.stringify({ kilde: "min-elraadgiver", settings: { tillaeg: 15, machines: { vask: { kwh: 0.9, minutes: 150 }, elbil: { battery: 70, chargeKw: 7.4, fromPct: 20, toPct: 90, cleverRate: 2.5 } } },
    log: [{ ts: 1, name: "Vask", choice: "Planlagt", start: 2, cost: 1, saved: 0.5 }], away: [{ from: "2026-07-01", to: "2026-07-14", who: "B" }],
    events: [{ date: "2026-11-17", name: "Fjernvarme" }], bench: { b1: 3700 }, names: { A: "Nabo" } });
  const { store } = importData(exp, cur);
  const s = store.settings;
  assert.equal(s.tillaeg, 15); assert.equal(s.machines.vask.min, 150); assert.equal(s.machines.elbil.kw, 7.4); assert.equal(s.machines.elbil.refund, 2.5);
  assert.equal(store.log.length, 1); assert.equal(store.away.length, 1); assert.equal(store.events.length, 1); assert.equal(s.names.A, "Nabo"); assert.equal(s.bench.b2, 4570);
  // anden import af samme fil giver ingen dubletter
  assert.equal(importData(exp, store).store.log.length, 1);
});

test("Sikkerhedskopi kan læses ind igen uden tab", () => {
  const st = { version: 2, configured: true, settings: normalizeSettings({ tillaeg: 12 }), log: [{ ts: 5, name: "x" }], away: [], events: [{ date: "2026-01-01", name: "y" }], notes: "note" };
  const back = importData(exportBackup(st), st).store;
  assert.equal(back.settings.tillaeg, 12); assert.equal(back.notes, "note"); assert.equal(back.events.length, 1);
});

test("Koden kontakter kun prisernes adresser", () => {
  const allowed = ["https://raw.githubusercontent.com/Real-Siri/Eloverblik/", "https://api.energidataservice.dk/"];
  const files = ["js", "js/visning"].flatMap(d => readdirSync(new URL("../" + d, import.meta.url)).filter(f => f.endsWith(".js")).map(f => d + "/" + f));
  files.push("sw.js");
  for (const f of files) {
    const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    for (const m of src.matchAll(/https?:\/\/[^\s"'`)]+/g)) assert.ok(allowed.some(a => m[0].startsWith(a)), `${f}: ukendt adresse ${m[0]}`);
    assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket|navigator\.share/.test(src), `${f} bruger en ekstra netværksvej`);
  }
});

test("En ondsindet sikkerhedskopi kan ikke smugle kode ind", () => {
  const cur = { version: 2, configured: false, settings: normalizeSettings({}), log: [], away: [], events: [], notes: "" };
  const bad = JSON.stringify({ kilde: "elraad", settings: { area: "../x", tillaeg: '"><img src=x onerror=alert(1)>', names: { A: "<b>A</b>" }, machines: { vask: { kwh: '"><script>', usual: 99 } } },
    away: [{ from: "2026-01-01", to: "2026-01-02", who: "<x>" }, { from: "nope", who: "A" }], events: [{ date: "2026-01-01", name: "ok" }, { date: "<x>" }], log: [{ ts: "x" }] });
  const s = importData(bad, cur).store;
  assert.equal(s.settings.area, "DK2"); assert.equal(s.settings.tillaeg, 0); assert.equal(s.settings.machines.vask.kwh, 1); assert.equal(s.settings.machines.vask.usual, 23);
  assert.equal(s.away.length, 0); assert.equal(s.events.length, 1); assert.equal(s.log.length, 0);
  assert.equal(s.settings.names.A, "<b>A</b>"); // tekst bevares, men bliver altid escapet ved visning
});

test("Dagstal giver dage med anslåede kroner", () => {
  const slots = fakeSlots(new Date(2026, 0, 1), 3);
  const dl = daysFromDaily([{ d: new Date(2026, 0, 2), kwh: 10 }, { d: new Date(2025, 0, 2), kwh: 9 }], slots, S);
  assert.equal(dl.length, 1); assert.ok(dl[0].estimated); assert.ok(dl[0].kr > 10 && dl[0].kr < 40);
});

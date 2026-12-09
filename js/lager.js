// Alt, appen gemmer, ligger i browseren på den enkelte enhed – aldrig i projektet.
// Ét samlet objekt under nøglen "elraad-v2". Eksport/import og overførsel fra den lokale side bor også her.

const KEY = "elraad-v2";
export const VERSION = 2;

export const MACHINES = {
  vask:    { name: "Vaskemaskine",   on: true,  kwh: 1.0, min: 120, noNight: false, perWeek: 4, usual: 18 },
  opvask:  { name: "Opvaskemaskine", on: true,  kwh: 1.0, min: 180, noNight: false, perWeek: 6, usual: 19 },
  tumbler: { name: "Tørretumbler",   on: true,  kwh: 2.5, min: 120, noNight: true,  perWeek: 3, usual: 18 },
  elbil:   { name: "Elbil",          on: false, battery: 60, kw: 11, from: 30, to: 80, noNight: false, perWeek: 2, usual: 17, refund: 0 },
};

export const DEFAULTS = {
  area: "DK2", net: "radius",
  manual: { wl: 10, wh: 30, wp: 90, sl: 10, sh: 17, sp: 45 },
  tillaeg: 0, tolerance: 10,
  energinet: 11.5, energinetOverride: false, afgift: 0.8, afgiftOverride: false,
  shared: false, yearKwh: 0, fixed: 0,
  bench: { b1: 3679, b2: 4570 },
  names: { A: "Husstand A", B: "Husstand B" },
  machines: MACHINES,
};

const clone = x => JSON.parse(JSON.stringify(x));
const ls = {
  get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};

/** Fletter gemte indstillinger ind i standarderne, så nye felter altid findes. */
const toNum = (v, d) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
/** Tvinger alle felter til den forventede type, så indhold fra en fil aldrig kan blive til kode på siden. */
function sanitize(o) {
  o.area = o.area === "DK1" ? "DK1" : "DK2";
  o.net = o.net === "manual" ? "manual" : "radius";
  for (const k of ["tillaeg", "tolerance", "energinet", "afgift", "yearKwh", "fixed"]) o[k] = toNum(o[k], DEFAULTS[k]);
  for (const k of Object.keys(DEFAULTS.manual)) o.manual[k] = toNum(o.manual[k], DEFAULTS.manual[k]);
  for (const k of Object.keys(DEFAULTS.bench)) o.bench[k] = toNum(o.bench[k], DEFAULTS.bench[k]);
  for (const k of ["A", "B"]) o.names[k] = String(o.names[k] ?? DEFAULTS.names[k]).slice(0, 60);
  o.shared = !!o.shared; o.energinetOverride = !!o.energinetOverride; o.afgiftOverride = !!o.afgiftOverride;
  for (const [k, def] of Object.entries(MACHINES)) {
    const m = o.machines[k];
    for (const f of Object.keys(def)) {
      if (f === "name") m.name = String(m.name ?? def.name).slice(0, 40);
      else if (typeof def[f] === "boolean") m[f] = !!m[f];
      else m[f] = toNum(m[f], def[f]);
    }
    m.usual = Math.min(23, Math.max(0, Math.round(m.usual)));
  }
  return o;
}
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const cleanAway = a => (a || []).filter(x => x && ISO.test(x.from) && ISO.test(x.to || x.from) && ["A", "B", "AB"].includes(x.who)).map(x => ({ from: x.from, to: x.to || x.from, who: x.who }));
const cleanEvents = a => (a || []).filter(x => x && ISO.test(x.date)).map(x => ({ date: x.date, name: String(x.name || "").slice(0, 80) }));
const cleanLog = a => (a || []).filter(x => x && Number.isFinite(Number(x.ts))).map(x => ({ ts: Number(x.ts), name: String(x.name || "").slice(0, 40), choice: String(x.choice || "").slice(0, 20), start: toNum(x.start, 0), cost: toNum(x.cost, 0), saved: toNum(x.saved, 0), missed: toNum(x.missed, 0) }));

export function normalizeSettings(s) {
  const out = Object.assign(clone(DEFAULTS), s || {});
  out.manual = Object.assign(clone(DEFAULTS.manual), (s || {}).manual || {});
  out.bench = Object.assign(clone(DEFAULTS.bench), (s || {}).bench || {});
  out.names = Object.assign(clone(DEFAULTS.names), (s || {}).names || {});
  out.machines = {};
  for (const k of Object.keys(MACHINES)) out.machines[k] = Object.assign(clone(MACHINES[k]), ((s || {}).machines || {})[k] || {});
  return sanitize(out);
}

function empty() { return { version: VERSION, configured: false, settings: normalizeSettings({}), log: [], away: [], events: [], notes: "" }; }

export function loadStore() {
  const v2 = ls.get(KEY);
  if (v2 && v2.version === VERSION) {
    v2.settings = normalizeSettings(v2.settings);
    v2.log = cleanLog(v2.log); v2.away = cleanAway(v2.away); v2.events = cleanEvents(v2.events); v2.notes = String(v2.notes || "");
    return v2;
  }
  // Flyt data fra appens første version (v1) på samme enhed.
  const st = empty(), v1 = ls.get("elraad-v1"), log1 = ls.get("elraad-log-v1");
  if (v1) {
    const { m, ...rest } = v1;
    st.settings = normalizeSettings({ ...rest, machines: m });
    st.configured = true;
  }
  if (Array.isArray(log1)) st.log = log1;
  return st;
}

export function saveStore(st) { return ls.set(KEY, st); }

/** Sikkerhedskopi som tekst (JSON). */
export function exportBackup(st) {
  return JSON.stringify({ kilde: "elraad", version: VERSION, gemt: new Date().toISOString(), ...st }, null, 1);
}

/**
 * Læser en sikkerhedskopi fra appen ELLER en eksport fra den lokale side "Min elrådgiver".
 * Returnerer {store, summary} – kalderen afgør, om den skal gemmes.
 */
export function importData(text, current) {
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error("Filen er ikke en gyldig sikkerhedskopi."); }
  if (!j || typeof j !== "object") throw new Error("Filen er tom.");
  if (j.kilde === "elraad" && j.settings) {
    const st = { version: VERSION, configured: true, settings: normalizeSettings(j.settings), log: cleanLog(j.log), away: cleanAway(j.away), events: cleanEvents(j.events), notes: String(j.notes || "").slice(0, 20000) };
    return { store: st, summary: summarize(st, "sikkerhedskopi") };
  }
  if (j.kilde === "min-elraadgiver") return fromLocalPage(j, current);
  throw new Error("Filen ligner ikke en sikkerhedskopi fra Elråd eller Min elrådgiver.");
}

const arr = x => Array.isArray(x) ? x : [];

function fromLocalPage(j, current) {
  const st = clone(current);
  const o = j.settings || {}, om = o.machines || {};
  const s = st.settings;
  if (o.tillaeg != null) s.tillaeg = Number(o.tillaeg);
  if (o.tolerance != null) s.tolerance = Number(o.tolerance);
  for (const k of ["vask", "opvask", "tumbler"]) if (om[k]) {
    const m = om[k], t = s.machines[k];
    for (const [a, b] of [["kwh", "kwh"], ["minutes", "min"], ["perWeek", "perWeek"], ["usual", "usual"], ["noNight", "noNight"]]) if (m[a] != null) t[b] = m[a];
  }
  if (om.elbil) {
    const m = om.elbil, t = s.machines.elbil;
    for (const [a, b] of [["battery", "battery"], ["chargeKw", "kw"], ["fromPct", "from"], ["toPct", "to"], ["perWeek", "perWeek"], ["usual", "usual"], ["cleverRate", "refund"]]) if (m[a] != null) t[b] = m[a];
  }
  if (j.bench) s.bench = Object.assign(s.bench, j.bench);
  if (j.names) s.names = Object.assign(s.names, j.names);
  // Regnskab: tilføj de poster, der ikke allerede findes (samme tidsstempel og maskine).
  const seen = new Set(st.log.map(r => r.ts + "|" + r.name));
  for (const r of arr(j.log)) if (!seen.has(r.ts + "|" + r.name)) st.log.push({ ts: r.ts, name: r.name, choice: r.choice, start: r.start, cost: r.cost, saved: r.saved, missed: r.missed || 0 });
  st.log.sort((a, b) => b.ts - a.ts);
  const key = x => JSON.stringify(x);
  const awaySeen = new Set(st.away.map(key));
  for (const a of arr(j.away)) if (a && a.from && !awaySeen.has(key(a))) st.away.push({ from: a.from, to: a.to || a.from, who: a.who });
  const evSeen = new Set(st.events.map(e => e.date + "|" + e.name));
  for (const e of arr(j.events)) if (e && e.date && !evSeen.has(e.date + "|" + e.name)) st.events.push({ date: e.date, name: e.name || "" });
  st.log = cleanLog(st.log); st.away = cleanAway(st.away); st.events = cleanEvents(st.events);
  st.settings = normalizeSettings(st.settings);
  st.away.sort((a, b) => a.from.localeCompare(b.from));
  st.events.sort((a, b) => a.date.localeCompare(b.date));
  st.configured = true;
  return { store: st, summary: summarize(st, "Min elrådgiver") };
}

function summarize(st, from) {
  return `Fra ${from}: ${st.log.length} poster i regnskabet, ${st.away.length} fraværsperioder, ${st.events.length} ændringer, tillæg ${st.settings.tillaeg} øre.`;
}

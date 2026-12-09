// Læser forbrugsfiler (CSV) i browseren. Filerne forlader aldrig enheden.

/** Excel gemmer ofte CSV i Windows-1252. Prøv UTF-8 først, og fald tilbage, hvis der er ulæselige tegn. */
export function decode(buf) {
  const u = new TextDecoder("utf-8").decode(buf);
  return u.includes("�") ? new TextDecoder("windows-1252").decode(buf) : u;
}
export async function readText(file) { return decode(await file.arrayBuffer()); }

export function csvRows(text) {
  return text.replace(/^﻿/, "").split(/\r?\n/).map(l => l.split(/[;\t]/).map(c => c.trim().replace(/^"|"$/g, "")));
}

const QCOL = /kwh|forbrug|m.ngde|maengde|quantity|v.rdi/i;
const NOT_Q = /pris|kr\.?$|bel.b|dato|tid|m.lepunkt|m.ler|aftage|id\b|nr/i;
const DATE_LIKE = /^\d{1,2}[-./]\d{1,2}[-./]\d{4}|^\d{4}-\d{2}-\d{2}/;

/**
 * Finder tidspunkt og kWh i hver række – også når dato og time står i hver sin kolonne.
 * Lange tal (målepunkts- og aftagenumre) og værdier over 50 kWh pr. time tæller ikke som forbrug.
 * Returnerer {data: [{t, kwh}] pr. time, days: [{d, kwh}] for rækker uden klokkeslæt, daily: true hvis filen kun har dagstal}.
 */
export function parseRows(rows) {
  let qCol = -1; const out = [], dayRows = [];
  for (const r of rows) {
    if (qCol < 0 && r.some(c => QCOL.test(c)) && !r.some(c => DATE_LIKE.test(String(c)))) {
      qCol = r.findIndex(c => QCOL.test(c) && !NOT_Q.test(c)); continue;
    }
    let day = null, hour = null; const used = new Set();
    r.forEach((c, i) => {
      if (day) return; const s = String(c).trim(); let m;
      if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})(?:[ T,]+(?:kl\.?\s*)?(\d{1,2})[:.](\d{2}))?/))) { day = new Date(+m[3], +m[2] - 1, +m[1]); if (m[4] !== undefined) hour = +m[4]; used.add(i); }
      else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/))) { day = new Date(+m[1], +m[2] - 1, +m[3]); if (m[4] !== undefined) hour = +m[4]; used.add(i); }
    });
    if (!day) continue;
    if (hour === null) r.forEach((c, i) => {
      if (hour !== null || used.has(i)) return; const s = String(c).trim(); let m;
      if ((m = s.match(/^(?:kl\.?\s*)?(\d{1,2})(?:[:.]\d{2})?\s*(?:[-–]\s*\d{1,2}(?:[:.]\d{2})?)?$/i)) && +m[1] < 24 && /[-–:.]|kl/i.test(s)) { hour = +m[1]; used.add(i); }
    });
    const num = c => { const s = String(c).trim(); return /^-?\d{1,6}([.,]\d+)?$/.test(s) ? parseFloat(s.replace(",", ".")) : NaN; };
    let q = qCol >= 0 && !used.has(qCol) ? num(r[qCol]) : NaN;
    if (!isFinite(q)) for (let i = 0; i < r.length; i++) { if (used.has(i)) continue; const v = num(r[i]); if (isFinite(v)) { q = v; break; } }
    if (hour === null) {  // dagstal: op til 500 kWh pr. dag er realistisk for en eller to husstande
      if (isFinite(q) && q >= 0 && q <= 500) dayRows.push({ d: day, kwh: q });
      continue;
    }
    if (!isFinite(q) || q < 0 || q > 50) continue;
    const t = new Date(day); t.setHours(hour, 0, 0, 0);
    out.push({ t, kwh: q });
  }
  const dm = new Map(); for (const x of dayRows) dm.set(x.d.getTime(), (dm.get(x.d.getTime()) || 0) + x.kwh);
  const days = [...dm.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ d: new Date(k), kwh: v }));
  return { data: toHourly(out), days, daily: !out.length && days.length > 0 };
}

/** Lægger rækker sammen pr. time. Ved skift fra sommertid tælles den dobbelte time sammen – dagens total er stadig rigtig. */
export function toHourly(arr) {
  const m = new Map();
  for (const x of arr) { const t = new Date(x.t); t.setMinutes(0, 0, 0); m.set(t.getTime(), (m.get(t.getTime()) || 0) + x.kwh); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ t: new Date(k), kwh: v }));
}

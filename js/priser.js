// Henter offentlige spotpriser. Rækkefølge: prisfil på appens egen adresse → samme fil via GitHub → Energi Data Service.
// Prisfilerne opdateres af GitHub-opgaven .github/workflows/priser.yml. Ingen personlige data sendes nogen steder hen.

const RAW = "https://raw.githubusercontent.com/Real-Siri/Eloverblik/main/";
const EDS = "https://api.energidataservice.dk/dataset/DayAheadPrices";
const CACHE = "elraad-prices-v2";
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Gør [tidspunkt, DKK/MWh]-par til kvarterer {t, spot (kr/kWh)}. Timepriser deles i fire kvarterer. */
export function toSlots(pairs) {
  const a = pairs.map(([t, p]) => ({ t: new Date(t), spot: p / 1000 })).filter(x => isFinite(x.spot) && !isNaN(x.t)).sort((x, y) => x.t - y.t);
  const out = [];
  a.forEach((s, i) => {
    const gap = a[i + 1] ? Math.round((a[i + 1].t - s.t) / 9e5) : (i ? Math.round((s.t - a[i - 1].t) / 9e5) : 1);
    const n = Math.max(1, Math.min(4, gap || 1));
    for (let k = 0; k < n; k++) out.push({ t: new Date(s.t.getTime() + k * 9e5), spot: s.spot });
  });
  return out;
}

async function tryJson(url) {
  try {
    const r = await fetch(url, { cache: "no-store" }); if (!r.ok) return null;
    const j = await r.json(); if (j && r.headers.get("x-elraad-offline")) j._offline = true; return j;
  } catch (e) { return null; }
}

/**
 * Henter priser. long=false: seneste ~32 dage + i morgen (til Nu og Planlæg). long=true: ~400 dage (til Analyse).
 * Returnerer {slots, source, warning}.
 */
export async function getPrices(area, { long = false } = {}) {
  const name = `priser-${area}${long ? "-aar" : ""}.json`, v = "?t=" + Math.floor(Date.now() / 6e5);
  for (const u of [name + v, RAW + name + v]) {
    const j = await tryJson(u);
    if (j && Array.isArray(j.priser) && j.priser.length) {
      if (!long) { try { localStorage.setItem(CACHE, JSON.stringify({ area, at: Date.now(), priser: j.priser })); } catch (e) {} }
      const when = j.hentet ? new Date(j.hentet).toLocaleString("da-DK", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "tidligere";
      return { slots: toSlots(j.priser), source: j._offline ? "offline" : "fil", hentet: j.hentet,
        warning: j._offline ? `Ingen internetforbindelse. Viser priser hentet ${when}.` : undefined };
    }
  }
  // Sidste udvej: direkte fra Energi Data Service (virker ikke i alle browsere).
  const a = new Date(); a.setHours(0, 0, 0, 0); a.setDate(a.getDate() - (long ? 400 : 32));
  const b = new Date(); b.setHours(0, 0, 0, 0); b.setDate(b.getDate() + 2);
  const url = `${EDS}?start=${encodeURIComponent(iso(a))}&end=${encodeURIComponent(iso(b))}&filter=${encodeURIComponent(JSON.stringify({ PriceArea: [area] }))}&sort=TimeDK%20asc&limit=0`;
  try {
    const r = await fetch(url);
    if (r.ok) { const j = await r.json(); return { slots: toSlots(j.records.map(x => [x.TimeDK, x.DayAheadPriceDKK])), source: "direkte" }; }
  } catch (e) {}
  if (!long) {
    try { const c = JSON.parse(localStorage.getItem(CACHE)); if (c && c.area === area) return { slots: toSlots(c.priser), source: "gemt", warning: `Kunne ikke hente nye priser. Viser priser gemt ${new Date(c.at).toLocaleString("da-DK", { weekday: "long", hour: "2-digit", minute: "2-digit" })}.` }; } catch (e) {}
  }
  throw new Error("Kunne ikke hente priser. Tjek din internetforbindelse og prøv igen.");
}

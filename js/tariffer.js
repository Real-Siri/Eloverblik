// Tariffer og afgifter efter dato. Alle beløb i kr. pr. kWh UDEN moms.
// Opdatér her, når netselskab, Energinet eller staten ændrer satser – intet andet sted.

export const MOMS = 0.25;

// Radius, C-kunde (almindelig husstand). Kilde: Energi Data Service, DatahubPricelist (DT_C_01).
// low = kl. 0–6, high = kl. 6–17 og 21–24, peak = kl. 17–21.
const RADIUS = [
  { from: "2026-10-01", to: "2027-01-01", low: 0.106175, high: 0.318524, peak: 0.955573, known: true },
  { from: "2027-01-01", to: "2027-04-01", low: 0.115933, high: 0.347800, peak: 1.043399, known: true },
  { from: "2027-04-01", to: "2027-06-07", low: 0.115933, high: 0.173900, peak: 0.452139, known: true },
];
const RADIUS_WINTER = { low: 0.115933, high: 0.347800, peak: 1.043399 }; // bruges som skøn uden for kendte perioder
const RADIUS_SUMMER = { low: 0.115933, high: 0.173900, peak: 0.452139 };

// Energinet (systemtarif 7,2 + nettarif 4,3 øre i 2026). Andre år: ukendt, sat til 2026-niveau.
const ENERGINET = [{ from: "2026-01-01", to: "2027-01-01", v: 0.115, known: true }];
const ENERGINET_DEFAULT = 0.115;

// Elafgift: ca. 72 øre før 2026, 0,8 øre i 2026–2027, forventes at stige igen fra 2028 (sats ukendt).
const AFGIFT = [
  { from: "2000-01-01", to: "2026-01-01", v: 0.72, known: false },
  { from: "2026-01-01", to: "2028-01-01", v: 0.008, known: true },
];
const AFGIFT_DEFAULT = 0.727;

const d = s => { const [y, m, dd] = s.split("-").map(Number); return new Date(y, m - 1, dd); };
const inRange = (t, r) => t >= d(r.from) && t < d(r.to);
export const isSummer = t => { const m = t.getMonth() + 1; return m >= 4 && m <= 9; };
const band = (t, set) => { const h = t.getHours(); return h < 6 ? set.low : (h >= 17 && h < 21) ? set.peak : set.high; };

/** Nettarif for et tidspunkt. season: "w" eller "s" tvinger vinter- eller sommersats (til årsskøn). */
export function netTariff(t, settings, season) {
  if (settings.net === "manual") {
    const m = settings.manual, s = season ? season === "s" : isSummer(t);
    const set = s ? { low: m.sl, high: m.sh, peak: m.sp } : { low: m.wl, high: m.wh, peak: m.wp };
    return { v: band(t, set) / 100, known: true };
  }
  if (season) return { v: band(t, season === "s" ? RADIUS_SUMMER : RADIUS_WINTER), known: true };
  const r = RADIUS.find(x => inRange(t, x));
  if (r) return { v: band(t, r), known: true };
  return { v: band(t, isSummer(t) ? RADIUS_SUMMER : RADIUS_WINTER), known: false };
}

export function energinetTariff(t, settings) {
  if (settings.energinet != null && settings.energinetOverride) return { v: settings.energinet / 100, known: true };
  const r = ENERGINET.find(x => inRange(t, x));
  return r ? { v: r.v, known: true } : { v: ENERGINET_DEFAULT, known: false };
}

export function elafgift(t, settings) {
  if (settings.afgiftOverride) return { v: settings.afgift / 100, known: true };
  const r = AFGIFT.find(x => inRange(t, x));
  return r ? { v: r.v, known: r.known } : { v: AFGIFT_DEFAULT, known: false };
}

/** Alle dele af prisen for et kvarter. slot = {t: Date, spot: kr/kWh uden moms}. */
export function priceParts(slot, settings, season) {
  const net = netTariff(slot.t, settings, season), eng = energinetTariff(slot.t, settings), afg = elafgift(slot.t, settings);
  const ex = { spot: slot.spot, til: (settings.tillaeg || 0) / 100, net: net.v, eng: eng.v, afg: afg.v };
  const sum = ex.spot + ex.til + ex.net + ex.eng + ex.afg;
  return { ex, moms: sum * MOMS, total: sum * (1 + MOMS), known: net.known && eng.known && afg.known };
}
export const price = (slot, settings, season) => priceParts(slot, settings, season).total;

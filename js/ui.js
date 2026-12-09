// Små hjælpere til visning: formatering og sikker tekst.
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const kr = (x, d = 2) => isFinite(x) ? x.toLocaleString("da-DK", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–";
export const krR = x => kr(Math.round(x), 0) + " kr.";
export const pad = n => String(n).padStart(2, "0");
export const hm = d => pad(d.getHours()) + "." + pad(d.getMinutes());
export const dato = d => d.toLocaleDateString("da-DK", { weekday: "short", day: "numeric", month: "short" });
export const maaned = (y, m) => new Date(y, m, 1).toLocaleDateString("da-DK", { month: "long", year: "numeric" });
export function relDay(d, now = new Date()) {
  const a = new Date(now); a.setHours(0, 0, 0, 0); const b = new Date(d); b.setHours(0, 0, 0, 0);
  const x = Math.round((b - a) / 864e5);
  return x === 0 ? "i dag" : x === 1 ? "i morgen" : x === -1 ? "i går" : b.toLocaleDateString("da-DK", { weekday: "long" });
}
export const pct = (x, d = 0) => (x >= 0 ? "+" : "−") + kr(Math.abs(x) * 100, d) + " %";
export function say(msg) { const s = $("status"); if (s) s.textContent = msg; }

/** Starter en download af en tekstfil (virker på GitHub Pages; ikke i Claudes forhåndsvisning). */
export function download(name, text, type = "application/json") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

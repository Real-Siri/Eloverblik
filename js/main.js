// Starter appen: indlæser lager og priser, styrer faner og opdateringer.
import { loadStore, saveStore } from "./lager.js";
import { getPrices } from "./priser.js";
import { $, say, hm } from "./ui.js";
import * as nu from "./visning/nu.js";
import * as planlaeg from "./visning/planlaeg.js";
import * as analyse from "./visning/analyse.js";
import * as opsaetning from "./visning/opsaetning.js";

export const VERSION = "2.0.3";
const VIEWS = { nu, planlaeg, analyse, opsaetning };

const app = {
  st: loadStore(),
  slots: [],          // priser til Nu og Planlæg (ca. 32 dage + i morgen)
  usage: null,        // forbrug fra filer – kun i hukommelsen, gemmes ikke
  tab: "nu",
  save() { if (!saveStore(this.st)) say("Kunne ikke gemme i browseren. Er privat browsing slået til?"); },
  render(which) { const v = which || this.tab; VIEWS[v].render($("tab-" + v), this); },
  go(tab) {
    if (!VIEWS[tab]) tab = "nu";
    this.tab = tab;
    for (const k of Object.keys(VIEWS)) {
      const on = k === tab; $("tab-" + k).hidden = !on;
      const b = $("t-" + k); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
    }
    if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
    window.scrollTo(0, 0);
    this.render(tab);
  },
  async loadPrices() {
    try {
      const r = await getPrices(this.st.settings.area);
      this.slots = r.slots;
      say(r.warning || `Priser hentet kl. ${hm(new Date())}.`);
    } catch (e) { this.slots = []; say(e.message); }
    if (this.tab === "nu" || this.tab === "planlaeg") this.render();
  },
};

$("version").textContent = VERSION;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
document.querySelectorAll("nav.tabs button").forEach((b, i, all) => {
  b.addEventListener("click", () => app.go(b.dataset.tab));
  b.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const n = all[(i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length]; n.focus(); app.go(n.dataset.tab);
  });
});
window.addEventListener("hashchange", () => app.go(location.hash.slice(1)));

if (!app.st.configured) { app.go("opsaetning"); say("Velkommen. Udfyld opsætningen én gang på denne enhed – eller hent en sikkerhedskopi."); }
else app.go(location.hash.slice(1) || "nu");
app.loadPrices();

setInterval(() => { if (app.tab === "nu" || app.tab === "planlaeg") app.render(); }, 60e3);
setInterval(() => app.loadPrices(), 30 * 60e3);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") app.loadPrices(); });

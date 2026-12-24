// Puente con la app Android (window.CalNative). En el navegador no existe y todo
// lo de aquí se queda en nada: ni widgets ni Samsung Health.
import { state, save, onSave } from "./store.js";
import { widgetData } from "./cardio.js";

const N = window.CalNative;
export const isApp = !!N;
export const APK_URL = "https://github.com/sagreramarc/cal-counter/releases/latest/download/cal-counter.apk";
// "loading" | "ok" | "no_permission" | "unavailable" | "update" | "error"
export const health = { state: isApp ? "loading" : "web" };

export const connectHealth = () => N?.connectHealth();
export const refreshHealth = () => N?.refreshHealth();
export const pinWidget = (kind) => N?.pinWidget(kind);
export const canGoogle = !!N?.googleSignIn;
export const googleSignIn = (clientId) => N?.googleSignIn(clientId);
export const saveFile = (name, text) => N?.saveFile(name, text);

const push = () => N?.setWidgets(JSON.stringify(widgetData()));

export function startNative({ onHealth, go, back }) {
  if (!isApp) return;
  // Android llama a estas tres funciones.
  window.calHealth = (r) => {
    health.state = r.state;
    if (r.days && Object.keys(r.days).some((d) => JSON.stringify(r.days[d]) !== JSON.stringify(state.health[d]))) { Object.assign(state.health, r.days); save(); }
    onHealth();
  };
  window.calGo = go;
  window.calBack = back;
  let t;
  onSave(() => { clearTimeout(t); t = setTimeout(push, 150); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) push(); });
  push();
  refreshHealth();
}

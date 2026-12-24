// Sincronización con la nube (cuenta de Google).
// El estado se parte en registros pequeños ("e|2026-12-24|id" es un alimento del diario),
// se comparan con lo último sincronizado y solo viajan los que cambian.
// state.sync guarda { uid, user, rev, seen } junto al resto del estado, así que cada
// pestaña o dispositivo compara siempre con lo que él mismo tenía.
import { state, save, onSave, DEFAULT, resetState } from "./store.js";

// "loading" | "off" (sin configurar) | "out" (sin sesión) | "syncing" | "ok" | "offline" | "error"
export const cloud = { state: "loading", clientId: null, last: 0 };

const SETTINGS = ["profile", "goals", "autoGoals", "cardioGoal", "stepsGoal", "cardioBurn", "recent", "lastCardio"];
const LISTS = { c: "custom", f: "fixed" };
const BATCH = 400;
let timer, running = null, again = false, own = false, busy = () => false, changed = () => {}, status = () => {};

// Huella corta de un valor (cyrb53): basta para saber si algo ha cambiado.
function hash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// ---------- estado <-> registros ----------
export function flatten(st) {
  const out = new Map();
  const put = (k, v) => out.set(k, JSON.stringify(v).replaceAll("\\u0000", ""));
  for (const s of SETTINGS) if (st[s] !== undefined) put(`s|${s}`, st[s]);
  put("s|aiModel", st.ai.model);
  for (const [d, day] of Object.entries(st.days)) {
    for (const e of day.entries) put(`e|${d}|${e.id}`, e);
    if (day.water) put(`a|${d}`, day.water);
    for (const id of day.fixedDone || []) put(`x|${d}|${id}`, 1);
  }
  for (const [p, name] of Object.entries(LISTS)) for (const it of st[name]) if (it.id) put(`${p}|${it.id}`, it);
  for (const w of st.weights) put(`w|${w.date}`, w);
  for (const [d, list] of Object.entries(st.cardio)) for (const s of list) put(`k|${d}|${s.id}`, s);
  for (const [d, h] of Object.entries(st.health)) put(`h|${d}`, h);
  return out;
}

// Registros que entiende esta versión. Los de una versión más nueva se ignoran, no se borran.
const known = (k) => { const [t, a] = k.split("|"); return t === "s" ? a === "aiModel" || SETTINGS.includes(a) : /^[eaxcfwkh]$/.test(t); };
const upsert = (list, match, v, first) => {
  const i = list.findIndex(match);
  if (v == null) { if (i >= 0) list.splice(i, 1); } else if (i >= 0) list[i] = v; else if (first) list.unshift(v); else list.push(v);
};
const byTime = (a, b) => (a.at || 0) - (b.at || 0);

export function applyItem(st, k, v) {
  const [t, a, b] = k.split("|");
  if (t === "s") {
    if (a === "aiModel") { if (v) st.ai.model = v; } else if (SETTINGS.includes(a)) st[a] = v ?? structuredClone(DEFAULT[a]);
  } else if (t === "e" || t === "a" || t === "x") {
    const day = (st.days[a] ||= { entries: [], water: 0 });
    if (t === "a") day.water = v || 0;
    else if (t === "x") upsert((day.fixedDone ||= []), (id) => id === b, v == null ? null : b);
    else { upsert(day.entries, (e) => e.id === b, v); day.entries.sort(byTime); }
  } else if (LISTS[t]) upsert(st[LISTS[t]], (x) => x.id === a, v, t === "c");
  else if (t === "w") { upsert(st.weights, (x) => x.date === a, v); st.weights.sort((x, y) => x.date.localeCompare(y.date)); }
  else if (t === "k") { const l = (st.cardio[a] ||= []); upsert(l, (x) => x.id === b, v); l.sort(byTime); }
  else if (t === "h") { if (v == null) delete st.health[a]; else st.health[a] = v; }
}

const defaults = flatten(DEFAULT);
// Lo que ha cambiado aquí desde la última vez.
export function diff(st, flat, first) {
  const { seen } = st.sync, out = [];
  for (const [k, v] of flat) {
    const old = k in seen;
    if (old ? seen[k] === hash(v) : defaults.get(k) === v) continue; // los valores de fábrica no se suben
    // Al vincular manda la nube. Y las comidas fijas las añade cada dispositivo por su
    // cuenta: si otro ya la puso (o la borró), vale la suya.
    out.push({ k, v, soft: !old && (first || k.includes("|fx-")) });
  }
  for (const k in seen) if (seen[k] !== null && !flat.has(k)) out.push({ k, v: null });
  return out;
}

// ---------- red ----------
async function call(path, method, body) {
  const text = body && JSON.stringify(body);
  const r = await fetch(`/api/${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: text, keepalive: document.hidden && (text?.length || 0) < 30_000 });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || "http"), { status: r.status });
  return d;
}
const set = (s) => { if (cloud.state !== s) { cloud.state = s; status(); } };

async function round() {
  const y = state.sync, first = !y.rev && !y.linked;
  const flat = flatten(state);
  // Al vincular un dispositivo primero se baja lo que hay, y luego se sube lo que falte.
  const all = first ? [] : diff(state, flat, !y.done);
  const part = all.slice(0, BATCH);
  const r = await call("sync", "POST", { uid: y.uid, since: y.rev, changes: part });
  if (state.sync !== y) return false; // se ha cerrado la sesión entretanto
  const now = flatten(state);
  let touched = false;
  for (const c of part) if (!c.soft) y.seen[c.k] = c.v === null ? null : hash(c.v);
  for (const { k, v } of r.items) {
    if (!known(k)) continue;
    const mine = now.get(k), before = flat.get(k);
    y.seen[k] = v === null ? null : hash(v);
    if (mine !== before) continue; // lo has tocado mientras viajaba: se sube en la siguiente vuelta
    if ((mine ?? null) !== v) { applyItem(state, k, v === null ? null : JSON.parse(v)); touched = true; }
  }
  y.rev = r.rev;
  y.linked = true;
  if (!first && all.length === part.length) y.done = true;
  own = true;
  save();
  own = false;
  if (touched) changed();
  return first || all.length > part.length;
}

export function syncNow() {
  clearTimeout(timer);
  if (!state.sync?.uid || cloud.state === "out" || cloud.state === "off") return Promise.resolve();
  if (running) { again = true; return running; }
  if (busy()) { timer = setTimeout(syncNow, 3000); return Promise.resolve(); } // hay una ventana abierta: al cerrarla
  running = (async () => {
    try {
      set("syncing");
      do again = false; while ((await round()) || again);
      cloud.last = Date.now();
      set("ok");
    } catch (e) {
      if (e.status === 401 || e.status === 409) set("out");
      else { set(e.status ? "error" : "offline"); timer = setTimeout(syncNow, 30_000); }
    } finally { running = null; status(); }
  })();
  return running;
}

// ---------- sesión ----------
const link = (user) => { state.sync = { uid: user.id, user, rev: 0, seen: {} }; };

// ask(user anterior, nuevo) decide qué hacer si este dispositivo tenía datos de otra cuenta.
export async function login(credential, ask) {
  const { user } = await call("login", "POST", { credential });
  const old = state.sync;
  if (old?.uid === user.id) old.user = user;
  else {
    if (old?.uid && (await ask(old.user, user)) === "replace") resetState();
    link(user);
  }
  save();
  cloud.state = "syncing";
  status();
  await syncNow();
  return user;
}

export async function logout(wipe) {
  if (wipe) {
    await syncNow();
    if (cloud.state !== "ok") throw new Error("offline");
  }
  await call("logout", "POST", {});
  if (wipe) { resetState(); delete state.sync; save(); }
  set("out");
}

export async function deleteAccount() {
  await call("me", "DELETE");
  delete state.sync;
  save();
  set("out");
}

export async function startCloud(opts) {
  ({ busy, changed, status } = opts);
  onSave(() => {
    if (own || !state.sync?.uid) return;
    if (running) { again = true; return; }
    clearTimeout(timer);
    timer = setTimeout(syncNow, 1200);
  });
  const wake = () => {
    if (cloud.state === "loading") return hello();
    // Al salir de la app no se espera: se sube lo que haya pendiente.
    syncNow();
  };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", wake);
  setInterval(() => { if (!document.hidden) wake(); }, 45_000);
  await hello();
}

async function hello() {
  try {
    const { clientId, user } = await call("me", "GET");
    cloud.clientId = clientId;
    if (!clientId) return set("off");
    if (!user || user.id !== state.sync?.uid) return set("out");
    cloud.state = "syncing";
    status();
    await syncNow();
  } catch { if (state.sync?.uid) { cloud.state = "loading"; } status(); }
}

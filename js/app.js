import { FOODS, searchLocal } from "./foods.js";
import { state, save, uid, dayKey, getDay, nutrients, totals, addEntry, addFixed, resetState, applyFixed, WEEKDAYS, ALL_DAYS, fixedDays, daysLabel, MEALS, ACTIVITY, GOALS, computeGoals } from "./store.js";
import { lookupBarcode, searchOFF, analyzeFood, imageToB64, AI_MODELS } from "./api.js";
import { startScanner } from "./scanner.js";
import { foodIcon, hydrateIcons } from "./icons.js";
import { enhanceSelects } from "./controls.js";
import { CARDIO, cardioType, cardioKcal, addCardio, cardioDay, kcalBudget } from "./cardio.js";
import { isApp, APK_URL, health, connectHealth, refreshHealth, pinWidget, saveFile, startNative, canGoogle, googleSignIn } from "./native.js";
import { cloud, startCloud, syncNow, login, logout, deleteAccount } from "./sync.js";

// ---------- utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const layer = $("#layer");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r0 = (n) => Math.round(n);
const r1 = (n) => Math.round(n * 10) / 10;
const fmt = (n) => r0(n).toLocaleString("es-ES");

const ui = { tab: "diary", date: dayKey(), meal: null, anim: true, prev: null, flash: new Set(), waterPop: -1 };
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function snack(msg, action, fn) {
  const sb = $("#snackbar");
  sb.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ""}`;
  sb.classList.add("show");
  if (action) sb.querySelector("button").onclick = () => { fn(); sb.classList.remove("show"); };
  clearTimeout(snack.t);
  snack.t = setTimeout(() => sb.classList.remove("show"), action ? 5000 : 2800);
}

function defaultMeal() {
  const h = new Date().getHours();
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 19 ? "snack" : "dinner";
}

function dateLabel(key) {
  const today = dayKey();
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === today) return "Hoy";
  if (key === dayKey(y)) return "Ayer";
  const d = new Date(key + "T12:00");
  return d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" }).replace(/^./, (c) => c.toUpperCase());
}
const shiftDate = (key, n) => { const d = new Date(key + "T12:00"); d.setDate(d.getDate() + n); return dayKey(d); };

// Selector de días de la semana (L M X J V S D). Nunca deja los 7 apagados.
const dayPicker = (days) => `<div class="days" role="group" aria-label="Días de la semana">${WEEKDAYS.map((w) =>
  `<button type="button" data-wd="${w.v}" class="${days.includes(w.v) ? "on" : ""}" aria-label="${w.t}" aria-pressed="${days.includes(w.v)}">${w.s}</button>`).join("")}</div>`;
function wireDays(root, days, onChange) {
  root.querySelectorAll("[data-wd]").forEach((b) => (b.onclick = () => {
    const v = +b.dataset.wd, i = days.indexOf(v);
    if (i >= 0) { if (days.length === 1) return snack("Elige al menos un día"); days.splice(i, 1); } else days.push(v);
    b.classList.toggle("on", i < 0); b.setAttribute("aria-pressed", i < 0);
    onChange?.();
  }));
}
const thumb = (f) => f.img ? `<span class="thumb"><img src="${esc(f.img)}" alt="" loading="lazy"></span>` : `<span class="thumb">${esc(f.emoji || "🍽️")}</span>`;

// ---------- navegación ----------
document.querySelectorAll("#navbar button").forEach((b) => (b.onclick = () => go(b.dataset.tab)));
function go(tab) {
  if (tab === ui.tab && view.childElementCount) return;
  ui.tab = tab;
  ui.anim = true;
  setNavIndicator();
  document.querySelectorAll("#navbar button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  render();
  window.scrollTo({ top: 0 });
}
function setNavIndicator() {
  const tabs = [...document.querySelectorAll("#navbar button")];
  $("#navbar").style.setProperty("--k", Math.max(0, tabs.findIndex((b) => b.dataset.tab === ui.tab)));
}
function render() {
  ({ diary: renderDiary, cardio: renderCardio, progress: renderProgress, settings: renderSettings })[ui.tab]();
  afterRender();
  $("#avatar").textContent = (state.profile?.name || "C").trim().charAt(0).toUpperCase();
  const h = new Date().getHours();
  const saludo = h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
  $("#hello").textContent = state.profile?.name ? `${saludo}, ${state.profile.name}` : saludo;
}

// Anima lo recién pintado: entrada escalonada (solo al cambiar de pestaña o día),
// anillo y barras desde su valor anterior, contador de calorías y destello de lo añadido.
function afterRender() {
  const root = view.firstElementChild;
  if (ui.anim && root) {
    root.classList.add("enter");
    [...root.children].forEach((c, i) => c.style.setProperty("--i", Math.min(i, 10)));
  }
  ui.anim = false;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    view.querySelectorAll("[data-to]").forEach((c) => c.setAttribute("stroke-dashoffset", c.dataset.to));
    view.querySelectorAll("[data-w]").forEach((b) => (b.style.width = b.dataset.w + "%"));
  }));
  view.querySelectorAll("[data-count]").forEach((el) => countUp(el, +el.dataset.from, +el.dataset.count));
  ui.flash.clear();
  ui.waterPop = -1;
}
function countUp(el, from, to) {
  if (reduceMotion || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 700;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

$("#openSearch").onclick = () => openAdd(defaultMeal());
$("#openScan").onclick = () => { ui.meal = defaultMeal(); openBarcode(); };

// Bloque principal: número grande y anillo que se llena con lo hecho (comido o entrenado).
const APPLE = `<svg viewBox="80 40 352 420" aria-hidden="true"><path d="M258 132C256 92 284 62 330 56C334 98 304 128 258 132Z" fill="currentColor"/><path d="M256 178C280 158 318 146 352 152C398 160 420 204 420 256C420 322 392 392 352 428C334 444 312 448 292 440C278 434 268 430 256 430C244 430 234 434 220 440C200 448 178 444 160 428C120 392 92 322 92 256C92 204 114 160 160 152C194 146 232 158 256 178Z" fill="currentColor"/></svg>`;
function hero({ cls = "", icon, from, pct, nFrom, n, label, sub }) {
  const C = 2 * Math.PI * 45, off = (p) => (C * (1 - p)).toFixed(2);
  return `<section class="hero ${cls}"><div class="grow"><span class="big" data-from="${nFrom}" data-count="${n}">${fmt(n)}</span><span class="lbl">${label}</span><span class="sub">${sub}</span></div>
    <div class="gauge"><svg class="r" viewBox="0 0 104 104"><circle class="track" cx="52" cy="52" r="45"/>${pct > 0 ? `<circle class="bar" cx="52" cy="52" r="45" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${off(from)}" data-to="${off(pct)}"/>` : ""}</svg><span class="in">${icon}</span></div></section>`;
}
// Fecha y semana (de lunes a domingo) del día que se está viendo. El punto marca los días con algo apuntado.
function dateRow() {
  const today = dayKey();
  const mon = shiftDate(ui.date, -((new Date(ui.date + "T12:00").getDay() + 6) % 7));
  const has = (k) => (ui.tab === "cardio" ? cardioDay(k).min > 0 : state.days[k]?.entries.length > 0);
  return `<div class="date-row"><div><h1>${dateLabel(ui.date)}</h1>
      <div class="sub">${new Date(ui.date + "T12:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</div></div>
      <div><button class="icon-btn" data-shift="-7" aria-label="Semana anterior"><span class="msr">chevron_left</span></button>
      <button class="icon-btn" data-shift="7" aria-label="Semana siguiente" ${shiftDate(mon, 7) > today ? "disabled style='opacity:.3'" : ""}><span class="msr">chevron_right</span></button></div></div>
    <div class="week">${WEEKDAYS.map((w, i) => { const k = shiftDate(mon, i); return `<button data-day="${k}" class="${k === ui.date ? "on" : ""} ${has(k) ? "has" : ""}" ${k > today ? "disabled" : ""} aria-label="${w.t} ${+k.slice(8)}" aria-pressed="${k === ui.date}">${w.s}<i>${+k.slice(8)}</i></button>`; }).join("")}</div>`;
}
function wireDateRow() {
  const to = (k) => { ui.date = k > dayKey() ? dayKey() : k; ui.anim = true; render(); };
  view.querySelectorAll("[data-shift]").forEach((b) => (b.onclick = () => to(shiftDate(ui.date, +b.dataset.shift))));
  view.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => to(b.dataset.day)));
}

// ================= DIARIO =================
function renderDiary() {
  const added = applyFixed(ui.date);
  const day = getDay(ui.date);
  if (added) {
    day.entries.slice(-added).forEach((e) => ui.flash.add(e.id));
    snack(added === 1 ? "Se ha añadido tu comida fija de hoy" : `Se han añadido tus ${added} comidas fijas de hoy`);
  }
  const g = state.goals;
  const t = totals(day.entries);
  const budget = kcalBudget(ui.date);
  const left = budget - t.kcal;
  const pct = Math.max(0, Math.min(1, t.kcal / budget));
  const cd = cardioDay(ui.date);
  const prev = ui.prev && ui.prev.date === ui.date ? ui.prev : { pct: 0, left: budget, w: {} };
  const widths = {};

  const macro = (k, label, color) => {
    const w = Math.min(100, (t[k] / g[k]) * 100 || 0);
    widths[k] = w;
    const from = ui.anim ? 0 : prev.w[k] ?? 0;
    return `<div class="macro"><div class="top">${label}</div>
      <div class="val" style="color:${color}">${r0(t[k])} g<span class="muted small">de ${g[k]} g</span></div>
      <div class="progress"><i style="width:${from}%;background:${color};color:${color}" data-w="${w}"></i></div></div>`;
  };

  view.innerHTML = `
  <div class="fade-in">
    ${!state.profile ? `<div class="banner"><span class="msr">waving_hand</span><div><b>¡Bienvenido a Cal Counter!</b><br>Configura tu perfil para calcular tus calorías y macros.
      <div style="margin-top:8px"><button class="btn filled" data-go="settings">Configurar</button></div></div></div>` : ""}
    ${dateRow()}

    ${hero({ cls: left < 0 ? "over" : "", icon: APPLE, from: ui.anim ? 0 : prev.pct, pct, nFrom: ui.anim ? budget : Math.abs(prev.left), n: Math.abs(left),
      label: left < 0 ? "kcal de más" : "kcal restantes",
      sub: `${fmt(t.kcal)} de ${fmt(budget)}${budget > g.kcal ? `, con ${fmt(budget - g.kcal)} del cardio` : ""}` })}
    <div class="macros">
      ${macro("p", "Proteínas", "var(--prot)")}
      ${macro("c", "Carbos", "var(--carb)")}
      ${macro("f", "Grasas", "var(--fat)")}
    </div>

    <div class="sec"><h2>Comidas</h2><button class="btn filled" id="addBtn"><span class="msr">add</span>Añadir</button></div>
    <div class="meal-list">${MEALS.map((m) => {
      const es = day.entries.filter((e) => e.meal === m.id);
      const mt = totals(es);
      return `<section class="meal">
        <div class="meal-head">
          <span class="meal-icon">${foodIcon(m.id)}</span>
          <div class="grow"><h3>${m.name}</h3>
            <div class="small muted">${es.length ? `P ${r0(mt.p)} g, C ${r0(mt.c)} g, G ${r0(mt.f)} g` : "Sin alimentos"}</div></div>
          <span class="meal-kcal ${es.length ? "" : "muted"}">${fmt(mt.kcal)}</span>
          <button class="icon-btn" data-add="${m.id}" aria-label="Añadir a ${m.name}"><span class="msr">add</span></button>
        </div>
        ${es.map((e) => {
          const n = nutrients(e.food, e.grams);
          return `<button class="row ${ui.flash.has(e.id) ? "flash" : ""}" data-entry="${e.id}">${thumb(e.food)}
            <div class="grow"><div class="name">${esc(e.food.name)}</div>
            <div class="meta">${e.fixed ? '<span class="msr fixed-ic" title="Comida fija diaria">repeat</span>' : ""}${portionText(e.food, e.grams)}${e.food.brand ? " · " + esc(e.food.brand) : ""}</div></div>
            <span class="kcal">${fmt(n.kcal)}</span></button>`;
        }).join("")}
      </section>`;
    }).join("")}
      <button class="meal-head" data-go="cardio"><span class="meal-icon cardio"><span class="msr">cardio</span></span>
        <div class="grow"><h3>Cardio</h3><div class="small muted">${cd.steps != null ? `${fmt(cd.steps)} pasos` : cd.min ? `${fmt(cd.kcal)} kcal quemadas` : "Sin cardio"}</div></div>
        <span class="meal-kcal ${cd.min ? "" : "muted"}">${cd.min} min</span><span class="icon-btn"><span class="msr">chevron_right</span></span></button>
    </div>

    <section class="card">
      <div class="card-title"><h2>Agua</h2><span class="muted">${day.water * 250} ml / ${g.water * 250} ml</span></div>
      <div class="water">
        ${Array.from({ length: Math.max(g.water, day.water) }, (_, i) =>
          `<button class="glass ${i < day.water ? "on" : ""} ${i === ui.waterPop ? "pop" : ""}" data-water="${i}" aria-label="Vaso ${i + 1}"><span class="msr fill" style="font-size:18px">water_drop</span></button>`).join("")}
      </div>
    </section>
  </div>`;

  ui.prev = { date: ui.date, pct, left, w: widths };
  wireDateRow();
  $("#addBtn").onclick = () => openAdd(defaultMeal());
  view.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => openAdd(b.dataset.add)));
  view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
  view.querySelectorAll("[data-entry]").forEach((b) => (b.onclick = () => {
    const e = day.entries.find((x) => x.id === b.dataset.entry);
    if (e) openFood(e.food, { entry: e });
  }));
  view.querySelectorAll("[data-water]").forEach((b) => (b.onclick = () => {
    const i = +b.dataset.water;
    day.water = i < day.water ? i : i + 1;
    if (day.water > i) ui.waterPop = i;
    save(); render();
  }));
}

function portionText(food, grams) {
  if (food.unit && food.unitG) {
    const u = grams / food.unitG;
    if (Math.abs(u - Math.round(u * 2) / 2) < 0.01) return `${Math.round(u * 2) / 2} ${food.unit}${u > 1 && !food.unit.endsWith("s") ? "s" : ""} · ${r0(grams)} g`;
  }
  return `${r0(grams)} g`;
}

// ================= AÑADIR (hoja de búsqueda) =================
// Cierra con animación de salida (como las hojas de GymLog).
function animateOut(el, done) {
  if (!el || reduceMotion) { el?.remove(); return done?.(); }
  el.classList.add("out");
  setTimeout(() => { el.remove(); done?.(); }, 240);
}
function closeLayer() {
  const items = [...layer.children];
  document.body.style.overflow = "";
  if (!items.length) return;
  items.forEach((c) => c.classList.add("out"));
  setTimeout(() => items.forEach((c) => c.remove()), reduceMotion ? 0 : 240);
}
function openSheet(html) {
  layer.innerHTML = `<div class="sheet"><div class="sheet-inner">${html}</div></div>`;
  document.body.style.overflow = "hidden";
  return layer.firstElementChild;
}

function openAdd(meal, { fixed = false } = {}) {
  ui.meal = meal;
  ui.fixedMode = fixed;
  let tab = "recent";
  let offCtl = null;
  const el = openSheet(`
    <div class="sheet-head">
      <div class="search-input">
        <button class="icon-btn" data-close aria-label="Cerrar"><span class="msr">arrow_back</span></button>
        <input id="q" type="search" placeholder="Buscar alimentos o marcas" autocomplete="off" enterkeyhint="search" />
        <button class="icon-btn hidden" id="clearQ" aria-label="Borrar"><span class="msr">close</span></button>
      </div>
    </div>
    <div class="sheet-body">
      ${fixed ? `<div class="banner"><span class="msr">repeat</span><div><b>Nueva comida fija</b><br>Elige el alimento y los días en que quieres que se añada solo.</div></div>` : ""}
      <div class="chips" id="mealChips">
        ${MEALS.map((m) => `<button class="chip ${m.id === meal ? "on" : ""}" data-meal="${m.id}">${foodIcon(m.id)}${m.name}</button>`).join("")}
      </div>
      <div id="quick">
        <div class="action-grid">
          <button class="action bc" id="aBarcode"><span class="msr">barcode_scanner</span>Código de barras</button>
          <button class="action ai" id="aAI"><span class="msr">photo_camera</span>Escanear con IA</button>
          <button class="action new" id="aNew"><span class="msr">edit_note</span>Crear alimento</button>
        </div>
        <div class="chips" id="tabs">
          <button class="chip on" data-tab="recent"><span class="msr">history</span>Recientes</button>
          <button class="chip" data-tab="mine"><span class="msr">bookmark</span>Mis alimentos</button>
          <button class="chip" data-tab="all"><span class="msr">grid_view</span>Básicos</button>
          <button class="chip" data-tab="ai-text"><span class="msr">auto_awesome</span>Describir con IA</button>
        </div>
      </div>
      <div id="results"></div>
    </div>`);

  const q = $("#q", el), results = $("#results", el), quick = $("#quick", el);
  $("[data-close]", el).onclick = closeLayer;
  el.querySelectorAll("[data-meal]").forEach((b) => (b.onclick = () => {
    ui.meal = b.dataset.meal;
    el.querySelectorAll("[data-meal]").forEach((x) => x.classList.toggle("on", x === b));
  }));
  el.querySelectorAll("#tabs [data-tab]").forEach((b) => (b.onclick = () => {
    tab = b.dataset.tab;
    el.querySelectorAll("#tabs [data-tab]").forEach((x) => x.classList.toggle("on", x === b));
    showTab();
  }));
  $("#aBarcode", el).onclick = openBarcode;
  $("#aAI", el).onclick = () => openAI();
  $("#aNew", el).onclick = () => openCustom();

  const list = (foods, label) => foods.length
    ? `${label ? `<div class="section-label">${label}</div>` : ""}<div class="list">${foods.map((f, i) => `
      <button class="row" data-i="${i}">${thumb(f)}
        <div class="grow"><div class="name">${esc(f.name)}</div>
        <div class="meta">${f.brand ? esc(f.brand) + " · " : ""}${f.unit ? `1 ${esc(f.unit)} (${r0(f.unitG)} g) · ${fmt(f.kcal * f.unitG / 100)} kcal` : `100 g · ${fmt(f.kcal)} kcal`}</div></div>
        <span class="msr" style="color:var(--primary)">add_circle</span></button>`).join("")}</div>`
    : "";
  const bind = (container, foods, offset = 0) =>
    container.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => openFood(foods[+b.dataset.i - offset])));

  function showTab() {
    if (tab === "ai-text") return showAIText();
    const foods = tab === "recent" ? state.recent : tab === "mine" ? state.custom : FOODS;
    const empty = tab === "recent"
      ? `<div class="empty"><span class="msr">history</span>Aquí aparecerán los alimentos que añadas.<br>Empieza buscando o escaneando uno.</div>`
      : `<div class="empty"><span class="msr">bookmark_add</span>Aún no has creado alimentos.<br><button class="btn tonal" style="margin-top:12px" id="mkNew">Crear alimento</button></div>`;
    results.innerHTML = foods.length ? list(foods) : empty;
    bind(results, foods);
    $("#mkNew", results)?.addEventListener("click", () => openCustom());
  }

  function showAIText() {
    results.innerHTML = `<div class="section-label">Describe lo que has comido</div>
      <div class="field"><textarea id="aiTxt" rows="3" placeholder="Ej.: dos huevos fritos con una tostada de pan integral y un café con leche"></textarea></div>
      <button class="btn filled block" id="aiGo"><span class="msr">auto_awesome</span>Calcular con Gemini</button>
      <p class="small muted" style="text-align:center">Solo se llama a la IA cuando pulsas el botón.</p>`;
    $("#aiGo", results).onclick = () => {
      const text = $("#aiTxt", results).value.trim();
      if (!text) return snack("Escribe qué has comido");
      openAI({ text });
    };
  }

  let timer;
  q.oninput = () => {
    const v = q.value.trim();
    $("#clearQ", el).classList.toggle("hidden", !v);
    quick.classList.toggle("hidden", !!v);
    clearTimeout(timer);
    offCtl?.abort();
    if (!v) return showTab();
    const local = searchLocal(v, [...state.custom, ...state.recent.filter((r) => r.source === "off")]);
    const uniq = [...new Map(local.map((f) => [f.id || f.name, f])).values()];
    results.innerHTML = (uniq.length ? list(uniq, "Resultados") : `<div class="empty"><span class="msr">search_off</span>No está en la base local.</div>`) +
      `<div id="offBox"><div class="section-label">Productos de supermercado</div><div class="empty" style="padding:20px"><div class="spinner" style="margin:auto"></div></div></div>`;
    bind(results, uniq);
    // Open Food Facts limita las búsquedas: esperamos a que el usuario pare de escribir.
    timer = setTimeout(async () => {
      if (v.length < 3) { $("#offBox", results).innerHTML = ""; return; }
      offCtl = new AbortController();
      try {
        const off = await searchOFF(v, offCtl.signal);
        const box = $("#offBox", results);
        if (!box) return;
        box.innerHTML = off.length ? list(off, "Productos de supermercado (Open Food Facts)").replaceAll('data-i="', 'data-o="') : "";
        box.querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => openFood(off[+b.dataset.o])));
      } catch (e) {
        if (e.name !== "AbortError") { const box = $("#offBox", results); if (box) box.innerHTML = `<p class="small muted" style="padding:0 4px">No se pudo buscar en Open Food Facts.</p>`; }
      }
    }, 700);
  };
  $("#clearQ", el).onclick = () => { q.value = ""; q.oninput(); q.focus(); };
  showTab();
  setTimeout(() => q.focus(), 50);
}

// ================= DETALLE DE ALIMENTO =================
function openDialog(html) {
  const wrap = document.createElement("div");
  wrap.innerHTML = `<div class="scrim"></div><div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
  layer.appendChild(wrap);
  const close = () => animateOut(wrap);
  wrap.querySelector(".scrim").onclick = close;
  return { el: wrap.querySelector(".dialog"), close };
}

function openFood(food, { entry } = {}) {
  let unitMode = entry ? (food.unit && entry.grams % food.unitG === 0 ? "u" : "g") : food.unit ? "u" : "g";
  let amount = entry ? (unitMode === "u" ? entry.grams / food.unitG : entry.grams) : unitMode === "u" ? 1 : 100;
  let meal = entry ? entry.meal : ui.meal || defaultMeal();

  const { el, close } = openDialog(`
    <div class="dialog-body">
      <div style="display:flex;gap:12px;align-items:center">${thumb(food)}
        <div style="min-width:0"><h2 style="margin:0">${esc(food.name)}</h2>
        <div class="small muted">${food.brand ? esc(food.brand) + " · " : ""}${food.source === "off" ? "Open Food Facts" : food.source === "ai" ? "Estimado con IA" : food.source === "custom" ? "Mi alimento" : "Base Cal Counter"}</div></div>
      </div>
      <div class="nut-grid" id="nut"></div>
      <div class="grid2">
        <div class="field"><label>Cantidad</label><input id="amt" type="number" inputmode="decimal" min="0" step="any" value="${r1(amount)}"></div>
        <div class="field"><label>Unidad</label><select id="unit">
          <option value="g">gramos</option>
          ${food.unit ? `<option value="u">${esc(food.unit)} (${r0(food.unitG)} g)</option>` : ""}
        </select></div>
      </div>
      <div class="field"><label>Comida</label>
        <div class="seg" id="mealSeg">${MEALS.map((m) => `<button data-m="${m.id}" class="${m.id === meal ? "on" : ""}">${m.name}</button>`).join("")}</div>
      </div>
      ${entry ? (entry.fixed && state.fixed.some((f) => f.id === entry.fixed) ? `<p class="small muted fixed-note"><span class="msr">repeat</span>Comida fija diaria · cámbiala en Ajustes</p>` : "")
        : `<label class="repeat-row"><span class="msr">repeat</span><span class="grow"><b>Repetir</b><span class="small muted">Se añadirá sola a tu diario los días que elijas</span></span>
          <input type="checkbox" class="switch" id="rep" ${ui.fixedMode ? "checked" : ""}></label>
        <div class="rep-days ${ui.fixedMode ? "" : "hidden"}" id="repDays">${dayPicker(ALL_DAYS)}<span class="small muted" id="repLbl">Todos los días</span></div>`}
      <p class="small muted" style="margin:0">Por 100 g: ${fmt(food.kcal)} kcal · P ${r1(food.p)} · C ${r1(food.c)} · G ${r1(food.f)}</p>
    </div>
    <div class="dialog-actions">
      ${entry ? `<button class="btn text danger" id="del"><span class="msr">delete</span>Eliminar</button><span style="flex:1"></span>` : ""}
      <button class="btn text" id="cancel">Cancelar</button>
      <button class="btn filled" id="ok">${entry ? "Guardar" : "Añadir"}</button>
    </div>`);

  const amt = $("#amt", el), unit = $("#unit", el);
  unit.value = unitMode;
  const grams = () => (parseFloat(amt.value) || 0) * (unit.value === "u" ? food.unitG : 1);
  const paint = () => {
    const n = nutrients(food, grams());
    $("#nut", el).innerHTML = `
      <div class="nut k"><b>${fmt(n.kcal)}</b><span>kcal</span></div>
      <div class="nut p"><b>${r1(n.p)}</b><span>Proteínas</span></div>
      <div class="nut c"><b>${r1(n.c)}</b><span>Carbos</span></div>
      <div class="nut f"><b>${r1(n.f)}</b><span>Grasas</span></div>`;
  };
  amt.oninput = paint;
  unit.onchange = () => {
    const g = (parseFloat(amt.value) || 0) * (unitMode === "u" ? food.unitG : 1);
    unitMode = unit.value;
    amt.value = r1(unitMode === "u" ? g / food.unitG : g);
    paint();
  };
  el.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => {
    meal = b.dataset.m;
    el.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === b));
  }));
  const repDays = [...ALL_DAYS];
  if ($("#rep", el)) {
    $("#rep", el).onchange = (e) => $("#repDays", el).classList.toggle("hidden", !e.target.checked);
    wireDays($("#repDays", el), repDays, () => ($("#repLbl", el).textContent = daysLabel(repDays)));
  }
  $("#cancel", el).onclick = close;
  $("#ok", el).onclick = () => {
    const g = grams();
    if (!(g > 0)) return snack("Indica una cantidad");
    if (entry) {
      entry.grams = g; entry.meal = meal; save();
      ui.flash.add(entry.id);
      snack("Cambios guardados");
    } else if ($("#rep", el)?.checked) {
      const f = addFixed(meal, food, g, repDays);
      const today = dayKey();
      if (ui.fixedMode) applyFixed(today); // desde Ajustes: hoy solo si toca hoy
      else {
        // Lo has añadido a mano: cuenta como la comida fija de ese día (no se duplica).
        const e = addEntry(ui.date, meal, food, g, ui.date === today ? { fixed: f.id } : {});
        if (ui.date === today) (getDay(today).fixedDone ||= []).push(f.id);
        ui.flash.add(e.id); save();
      }
      snack(`${food.name} se añadirá a ${MEALS.find((m) => m.id === meal).name}: ${daysLabel(repDays).toLowerCase()}`);
      closeLayer();
    } else {
      ui.flash.add(addEntry(ui.date, meal, food, g).id);
      snack(`Añadido a ${MEALS.find((m) => m.id === meal).name}`);
      closeLayer();
    }
    close(); render();
  };
  $("#del", el)?.addEventListener("click", () => {
    const day = getDay(ui.date);
    const idx = day.entries.indexOf(entry);
    day.entries.splice(idx, 1); save(); close(); render();
    snack("Alimento eliminado", "Deshacer", () => { day.entries.splice(idx, 0, entry); save(); render(); });
  });
  paint();
}

// ================= CREAR ALIMENTO =================
function openCustom(prefill = {}) {
  const { el, close } = openDialog(`
    <div class="dialog-body">
      <h2>Crear alimento</h2>
      <p class="small muted">Valores por 100 g (mira la etiqueta del envase).</p>
      <div class="field"><label>Nombre</label><input id="n" value="${esc(prefill.name || "")}" placeholder="Ej.: Tortilla de mi madre"></div>
      <div class="grid2">
        <div class="field"><label>Marca (opcional)</label><input id="b" value="${esc(prefill.brand || "")}"></div>
        <div class="field"><label>Calorías (kcal)</label><input id="k" type="number" inputmode="decimal" value="${prefill.kcal ?? ""}"></div>
      </div>
      <div class="grid3">
        <div class="field"><label>Proteínas (g)</label><input id="p" type="number" inputmode="decimal" value="${prefill.p ?? ""}"></div>
        <div class="field"><label>Carbos (g)</label><input id="c" type="number" inputmode="decimal" value="${prefill.c ?? ""}"></div>
        <div class="field"><label>Grasas (g)</label><input id="f" type="number" inputmode="decimal" value="${prefill.f ?? ""}"></div>
      </div>
      <div class="grid2">
        <div class="field"><label>Porción (opcional)</label><input id="u" placeholder="unidad, plato…"></div>
        <div class="field"><label>Gramos por porción</label><input id="ug" type="number" inputmode="decimal"></div>
      </div>
      ${prefill.code ? `<p class="small muted">Código de barras: ${esc(prefill.code)}</p>` : ""}
    </div>
    <div class="dialog-actions"><button class="btn text" id="cancel">Cancelar</button><button class="btn filled" id="ok">Guardar</button></div>`);
  $("#cancel", el).onclick = close;
  $("#ok", el).onclick = () => {
    const v = (id) => parseFloat($("#" + id, el).value);
    const name = $("#n", el).value.trim();
    if (!name || isNaN(v("k"))) return snack("Pon al menos nombre y calorías");
    const ug = v("ug");
    const food = {
      id: "c" + uid(), name, brand: $("#b", el).value.trim(), emoji: "⭐",
      kcal: v("k"), p: v("p") || 0, c: v("c") || 0, f: v("f") || 0,
      unit: ug > 0 ? ($("#u", el).value.trim() || "porción") : null, unitG: ug > 0 ? ug : null,
      code: prefill.code || null, source: "custom",
    };
    state.custom.unshift(food); save(); close();
    openFood(food);
  };
}

// ================= CÓDIGO DE BARRAS =================
function openBarcode() {
  const wrap = document.createElement("div");
  wrap.className = "scanner";
  wrap.innerHTML = `
    <video playsinline muted></video>
    <div class="viewfinder"><i></i><i></i><i></i><i></i></div>
    <div class="top"><button class="icon-btn" id="x" aria-label="Cerrar"><span class="msr">close</span></button><h2>Escanear código de barras</h2></div>
    <div class="bottom"><p id="msg">Apunta al código de barras del envase</p>
      <form class="manual" id="mf"><input id="mc" inputmode="numeric" pattern="[0-9]*" placeholder="O escribe el código"><button class="btn filled">Buscar</button></form></div>`;
  layer.appendChild(wrap);
  let stop = () => {};
  const close = () => { stop(); wrap.remove(); };
  $("#x", wrap).onclick = close;

  const handle = async (code) => {
    stop();
    $("#msg", wrap).textContent = `Buscando ${code}…`;
    const custom = state.custom.find((f) => f.code === code);
    if (custom) { close(); return openFood(custom); }
    try {
      const food = await lookupBarcode(code);
      close();
      if (food) openFood(food);
      else {
        snack("Producto no encontrado. Puedes crearlo.");
        openCustom({ code });
      }
    } catch (e) {
      $("#msg", wrap).textContent = e.message;
    }
  };
  $("#mf", wrap).onsubmit = (e) => { e.preventDefault(); const c = $("#mc", wrap).value.trim(); if (c) handle(c); };
  startScanner($("video", wrap), handle, (err) => ($("#msg", wrap).textContent = err)).then((s) => {
    if (!wrap.isConnected) s(); else stop = s;
  });
}

// ================= IA (Gemini) =================
function openAI({ text } = {}) {
  if (!state.ai.key) {
    const { el, close } = openDialog(`<div class="dialog-body"><h2><span class="gem">Escáner con IA</span></h2>
      <p>Para analizar fotos de comida, Cal Counter usa <b>Gemini</b> de Google con tu propia clave gratuita.</p>
      <ol class="muted" style="padding-left:18px">
        <li>Entra en <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a></li>
        <li>Pulsa <b>Create API key</b> y cópiala</li>
        <li>Pégala aquí. Se guarda solo en este dispositivo.</li>
      </ol>
      <div class="field"><label>Clave de API de Gemini</label><input id="k" type="password" placeholder="AIza…" autocomplete="off"></div></div>
      <div class="dialog-actions"><button class="btn text" id="c">Ahora no</button><button class="btn filled" id="ok">Guardar</button></div>`);
    $("#c", el).onclick = close;
    $("#ok", el).onclick = () => {
      const k = $("#k", el).value.trim();
      if (!k) return;
      state.ai.key = k; save(); close(); openAI({ text });
    };
    return;
  }
  if (text) return runAI({ text });
  openCamera();
}

// Cámara propia de la app para hacer la foto del plato (sin abrir la del sistema).
function pickFromGallery(onDone) {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*";
  inp.onchange = async () => {
    const file = inp.files?.[0];
    if (!file) return;
    try { onDone(await imageToB64(file)); } catch (e) { snack(e.message); }
  };
  inp.click();
}
function openCamera() {
  const wrap = document.createElement("div");
  wrap.className = "scanner camera";
  wrap.innerHTML = `
    <video playsinline muted autoplay></video>
    <div class="cam-frame"><i></i><i></i><i></i><i></i></div>
    <div class="top"><button class="icon-btn" id="x" aria-label="Cerrar"><span class="msr">close</span></button><h2>Foto del plato</h2>
      <span class="ai-chip"><span class="msr">auto_awesome</span>IA</span></div>
    <div class="bottom">
      <p id="msg">Encuadra todo el plato desde arriba</p>
      <div class="cam-bar">
        <button class="cam-side" id="gal" aria-label="Elegir de la galería"><span class="msr">image</span></button>
        <button class="shutter" id="shot" aria-label="Hacer foto"><i></i></button>
        <button class="cam-side" id="flip" aria-label="Cambiar de cámara"><span class="msr">flip</span></button>
      </div>
    </div>`;
  layer.appendChild(wrap);
  const video = $("video", wrap);
  let stream = null, facing = "environment";
  const stop = () => stream?.getTracks().forEach((t) => t.stop());
  const close = () => { stop(); animateOut(wrap); };
  const start = async () => {
    stop();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      video.srcObject = stream;
      await video.play();
    } catch (e) {
      $("#msg", wrap).textContent = e?.name === "NotAllowedError" ? "Permiso de cámara denegado. Elige una foto de la galería." : "No se pudo abrir la cámara. Elige una foto de la galería.";
      $("#shot", wrap).disabled = true;
    }
  };
  $("#x", wrap).onclick = close;
  $("#flip", wrap).onclick = () => { facing = facing === "environment" ? "user" : "environment"; start(); };
  $("#gal", wrap).onclick = () => pickFromGallery((img) => { close(); runAI(img); });
  $("#shot", wrap).onclick = () => {
    if (!video.videoWidth) return;
    const s = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(video.videoWidth * s); c.height = Math.round(video.videoHeight * s);
    c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", 0.82);
    wrap.classList.add("snap");
    navigator.vibrate?.(30);
    setTimeout(() => { close(); runAI({ url, b64: url.split(",")[1] }); }, 180);
  };
  start();
}

async function runAI({ url, b64, text }) {
  const meal = ui.meal || defaultMeal();
  const el = document.createElement("div");
  el.className = "sheet";
  el.style.zIndex = 65;
  el.innerHTML = `<div class="sheet-inner">
    <div class="sheet-head"><button class="icon-btn" id="x"><span class="msr">close</span></button><h2><span class="gem">Análisis con IA</span></h2></div>
    <div class="sheet-body" id="body">
      ${url ? `<div class="ai-hero"><img src="${url}" alt="Tu comida"><div class="shimmer"></div></div>` : `<div class="card"><span class="muted small">Tu descripción</span><p style="margin:4px 0 0">${esc(text)}</p></div>`}
      <div class="empty"><div class="spinner" style="margin:0 auto 12px"></div>Gemini está identificando los alimentos…</div>
    </div>
    <div class="sheet-foot hidden" id="foot"></div></div>`;
  layer.appendChild(el);
  $("#x", el).onclick = () => animateOut(el);
  const body = $("#body", el);

  let data;
  try {
    data = await analyzeFood({ key: state.ai.key, model: state.ai.model, imageB64: b64, text });
  } catch (e) {
    body.querySelector(".shimmer")?.remove();
    body.querySelector(".empty").outerHTML = `<div class="banner warn"><span class="msr">error</span><div>${esc(e.message)}</div></div>
      <button class="btn tonal block" id="retry">Reintentar</button>`;
    $("#retry", body).onclick = () => { el.remove(); runAI({ url, b64, text }); };
    return;
  }
  body.querySelector(".shimmer")?.remove();
  if (!data.items.length) {
    body.querySelector(".empty").innerHTML = `<span class="msr">no_food</span>No he encontrado comida en la imagen. Prueba con otra foto.`;
    return;
  }

  const checked = data.items.map(() => true);
  const paint = () => {
    const sel = data.items.filter((_, i) => checked[i]);
    const t = sel.reduce((a, it) => { const n = nutrients(it, it.grams); a.kcal += n.kcal; a.p += n.p; a.c += n.c; a.f += n.f; return a; }, { kcal: 0, p: 0, c: 0, f: 0 });
    $("#tot", el).innerHTML = `<div class="nut k"><b>${fmt(t.kcal)}</b><span>kcal</span></div><div class="nut p"><b>${r0(t.p)}</b><span>Prot.</span></div>
      <div class="nut c"><b>${r0(t.c)}</b><span>Carbos</span></div><div class="nut f"><b>${r0(t.f)}</b><span>Grasas</span></div>`;
    $("#add", el).disabled = !sel.length;
  };
  body.querySelector(".empty").outerHTML = `
    <h2 style="margin:16px 4px 0;font-size:20px">${esc(data.dish || "Tu plato")}</h2>
    <div class="nut-grid" id="tot"></div>
    <div class="small muted" style="margin:10px 4px 6px">¿La ración es más grande o más pequeña? Ajusta todo de golpe:</div>
    <div class="chips" id="mult">${[0.75, 1, 1.25, 1.5, 2].map((m) => `<button class="chip ${m === 1 ? "on" : ""}" data-m="${m}">×${String(m).replace(".", ",")}</button>`).join("")}</div>
    <div class="list">${data.items.map((it, i) => `
      <div class="ai-item"><input type="checkbox" class="check" checked data-ck="${i}" aria-label="Incluir ${esc(it.name)}">
        <div style="min-width:0"><div class="name">${esc(it.emoji)} ${esc(it.name)}<span class="conf">${esc(it.confidence)}</span></div>
          <div class="meta small muted" id="m${i}"></div></div>
        <label style="display:flex;align-items:center;gap:4px"><input type="number" inputmode="decimal" value="${it.grams}" data-g="${i}"> g</label></div>`).join("")}</div>
    ${data.notes ? `<div class="banner"><span class="msr">info</span><div>${esc(data.notes)}</div></div>` : ""}
    <p class="small muted" style="text-align:center">Estimación orientativa. Ajusta los gramos si hace falta.</p>`;
  const meta = (i) => { const it = data.items[i]; const n = nutrients(it, it.grams); $("#m" + i, el).textContent = `${fmt(n.kcal)} kcal · P ${r0(n.p)} · C ${r0(n.c)} · G ${r0(n.f)}`; };
  data.items.forEach((_, i) => meta(i));
  body.querySelectorAll("[data-ck]").forEach((c) => (c.onchange = () => { checked[+c.dataset.ck] = c.checked; paint(); }));
  body.querySelectorAll("[data-g]").forEach((g) => (g.oninput = () => { data.items[+g.dataset.g].grams = parseFloat(g.value) || 0; meta(+g.dataset.g); paint(); }));
  const base = data.items.map((it) => it.grams);
  body.querySelectorAll("[data-m]").forEach((btn) => (btn.onclick = () => {
    const m = +btn.dataset.m;
    body.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === btn));
    data.items.forEach((it, i) => { it.grams = Math.round(base[i] * m); $(`[data-g="${i}"]`, body).value = it.grams; meta(i); });
    paint();
  }));

  const foot = $("#foot", el);
  foot.classList.remove("hidden");
  foot.innerHTML = `<button class="btn text" id="cancel">Descartar</button><button class="btn filled" id="add"><span class="msr">add</span>Añadir a ${MEALS.find((m) => m.id === meal).name}</button>`;
  $("#cancel", el).onclick = () => animateOut(el);
  $("#add", el).onclick = () => {
    let n = 0;
    data.items.forEach((it, i) => {
      if (!checked[i] || !(it.grams > 0)) return;
      ui.flash.add(addEntry(ui.date, meal, { id: "ai" + uid(), name: it.name, emoji: it.emoji, kcal: it.kcal, p: it.p, c: it.c, f: it.f, unit: null, unitG: null, source: "ai" }, it.grams).id);
      n++;
    });
    closeLayer(); render();
    snack(`${n} alimento${n > 1 ? "s" : ""} añadido${n > 1 ? "s" : ""} con IA`);
  };
  paint();
}

// ================= CARDIO =================
const HEALTH_HELP = `<ol class="how small">
  <li>Abre Samsung Health y entra en Ajustes, Health Connect.</li>
  <li>Permite que comparta pasos, ejercicio, distancia y calorías.</li>
  <li>Vuelve aquí, pulsa Conectar y acepta los permisos.</li></ol>`;

function healthCard(cd) {
  if (!isApp) return `<section class="card">
      <div class="card-title"><h2>Pasos y Samsung Health</h2></div>
      <p class="muted" style="margin:0 0 14px">Con la app para Android se rellenan solos los pasos y los entrenos de Samsung Health, y puedes poner los widgets en la pantalla de inicio.</p>
      <a class="btn filled block" href="${APK_URL}"><span class="msr">download</span>Descargar la app Android</a></section>`;
  if (health.state === "ok") return `<section class="card">
      <div class="card-title"><h2>Pasos</h2><button class="icon-btn" id="hr" aria-label="Actualizar desde Samsung Health"><span class="msr">flip</span></button></div>
      <div class="steps">${fmt(cd.steps || 0)}</div>
      <div class="small muted" style="margin-top:6px">de ${fmt(state.stepsGoal)}${cd.dist ? `, ${(cd.dist / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} km recorridos` : ""}</div>
      <div class="progress"><i style="width:0;background:var(--cardio)" data-w="${Math.min(100, ((cd.steps || 0) / state.stepsGoal) * 100)}"></i></div></section>`;
  if (health.state === "loading") return `<section class="card"><div class="line"><div class="spinner" style="width:24px;height:24px;border-width:3px"></div><span class="muted">Leyendo tus pasos</span></div></section>`;
  const txt = { unavailable: "Este móvil no tiene Health Connect, que es por donde Samsung Health comparte los datos.", update: "Hay que instalar o actualizar Health Connect para leer Samsung Health.", error: "No se han podido leer los datos de Health Connect. Vuelve a intentarlo." }[health.state];
  return `<section class="card">
      <div class="card-title"><h2>Conecta Samsung Health</h2></div>
      ${txt ? `<p class="muted" style="margin:0 0 14px">${txt}</p>` : HEALTH_HELP}
      ${health.state === "unavailable" ? "" : `<button class="btn filled block" id="hc">${health.state === "update" ? "Instalar Health Connect" : health.state === "error" ? "Reintentar" : "Conectar"}</button>`}</section>`;
}

function renderCardio() {
  const cd = cardioDay(ui.date);
  const goal = state.cardioGoal;
  const pct = Math.min(1, cd.min / goal);
  const prev = ui.prevC?.date === ui.date && !ui.anim ? ui.prevC : { pct: 0, min: 0 };
  const week = Array.from({ length: 7 }, (_, i) => shiftDate(dayKey(), i - 6)).map((k) => ({ k, min: cardioDay(k).min }));
  const max = Math.max(goal * 1.25, ...week.map((d) => d.min));
  const total = week.reduce((a, d) => a + d.min, 0);
  view.innerHTML = `<div class="fade-in">
    ${dateRow()}
    ${hero({ cls: "cardio", icon: `<span class="msr">cardio</span>`, from: prev.pct, pct, nFrom: prev.min, n: cd.min, label: "min de cardio",
      sub: cd.min >= goal ? `Objetivo de ${goal} min cumplido${cd.kcal ? `, ${fmt(cd.kcal)} kcal` : ""}` : `Te faltan ${goal - cd.min} de ${goal}${cd.kcal ? `, llevas ${fmt(cd.kcal)} kcal` : ""}` })}
    ${healthCard(cd)}
    <div class="sec" style="margin-top:18px"><h2>Sesiones</h2><button class="btn filled" id="addBtn"><span class="msr">add</span>Añadir</button></div>
    <section class="meal flat" style="margin-bottom:18px">
      ${cd.items.map((s) => `<button class="row ${ui.flash.has(s.id) ? "flash" : ""}" data-cs="${esc(s.id)}"><span class="thumb"><span class="msr">cardio</span></span>
        <div class="grow"><div class="name">${esc(s.title || cardioType(s.type).t)}</div><div class="meta">${fmt(s.kcal)} kcal${s.synced ? ", de Samsung Health" : ""}</div></div>
        <span class="kcal">${Math.round(s.min)} min</span></button>`).join("") || `<p class="muted" style="margin:0;padding:4px 0">Nada apuntado este día. Pulsa Añadir para registrar una sesión.</p>`}
    </section>
    <section class="card">
      <div class="card-title"><h2>Últimos 7 días</h2><span class="muted small">${fmt(total)} min</span></div>
      <div class="bars mint"><div class="goal-line" style="bottom:${(goal / max) * 100}%"><span>Objetivo ${goal}</span></div>
        ${week.map((d, i) => `<div style="--i:${i}" class="b ${d.k === dayKey() ? "today" : ""}"><i style="height:${(d.min / max) * 100}%"></i></div>`).join("")}</div>
      <div class="bar-labels">${week.map((d) => `<span>${new Date(d.k + "T12:00").toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "")}</span>`).join("")}</div>
    </section>
  </div>`;
  ui.prevC = { date: ui.date, pct, min: cd.min };
  wireDateRow();
  $("#addBtn").onclick = () => openCardio();
  $("#hc")?.addEventListener("click", () => connectHealth());
  $("#hr")?.addEventListener("click", () => { refreshHealth(); snack("Actualizando desde Samsung Health"); });
  view.querySelectorAll("[data-cs]").forEach((b) => (b.onclick = () => {
    const s = cd.items.find((x) => x.id === b.dataset.cs);
    if (s.synced) snack("Viene de Samsung Health: cámbiala o bórrala allí"); else openCardio(s);
  }));
}

function openCardio(s) {
  let edited = !!s;
  const date = ui.date;
  const { el, close } = openDialog(`
    <div class="dialog-body">
      <h2>${s ? "Editar cardio" : "Añadir cardio"}</h2>
      <div class="field" style="margin-top:14px"><label>Actividad</label><select id="ct">${CARDIO.map((c) => `<option value="${c.v}" ${c.v === (s?.type || state.lastCardio || "run") ? "selected" : ""}>${c.t}</option>`).join("")}</select></div>
      <div class="chips" style="margin-bottom:12px">${[15, 20, 30, 45, 60].map((m) => `<button type="button" class="chip" data-min="${m}">${m} min</button>`).join("")}</div>
      <div class="grid2">
        <div class="field"><label>Minutos</label><input id="cm" type="number" inputmode="numeric" min="1" value="${s?.min ?? 30}"></div>
        <div class="field"><label>Calorías</label><input id="ck" type="number" inputmode="numeric" min="0" value="${s?.kcal ?? ""}"></div>
      </div>
      <p class="small muted" style="margin:0">Las calorías se estiman con la actividad y tu peso. Cámbialas si tu reloj o la máquina te dan otro dato.</p>
    </div>
    <div class="dialog-actions">
      ${s ? `<button class="btn text danger" id="del"><span class="msr">delete</span>Eliminar</button><span style="flex:1"></span>` : ""}
      <button class="btn text" id="cancel">Cancelar</button><button class="btn filled" id="ok">${s ? "Guardar" : "Añadir"}</button>
    </div>`);
  const type = $("#ct", el), min = $("#cm", el), kc = $("#ck", el);
  const est = () => {
    if (!edited) kc.value = cardioKcal(type.value, +min.value || 0);
    el.querySelectorAll("[data-min]").forEach((b) => b.classList.toggle("on", +b.dataset.min === +min.value));
  };
  const recalc = () => { edited = false; est(); };
  type.onchange = recalc; min.oninput = recalc; kc.oninput = () => (edited = true); est();
  el.querySelectorAll("[data-min]").forEach((b) => (b.onclick = () => { min.value = b.dataset.min; recalc(); }));
  $("#cancel", el).onclick = close;
  $("#ok", el).onclick = () => {
    const m = Math.round(+min.value), k = Math.max(0, Math.round(+kc.value || 0));
    if (!(m > 0 && m <= 1440)) return snack("Indica los minutos");
    state.lastCardio = type.value;
    if (s) { Object.assign(s, { type: type.value, min: m, kcal: k }); save(); ui.flash.add(s.id); } else ui.flash.add(addCardio(date, type.value, m, k).id);
    close(); render(); snack(s ? "Cambios guardados" : `${m} min de cardio añadidos`);
  };
  $("#del", el)?.addEventListener("click", () => {
    const list = state.cardio[date], i = list.indexOf(s);
    list.splice(i, 1); save(); close(); render();
    snack("Sesión eliminada", "Deshacer", () => { list.splice(i, 0, s); save(); render(); });
  });
}

// ================= PROGRESO =================
function renderProgress() {
  const g = state.goals;
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(dayKey(), i - 6));
  const data = days.map((k) => ({ k, t: totals(state.days[k]?.entries || []) }));
  const logged = data.filter((d) => d.t.kcal > 0);
  const avg = (key) => (logged.length ? logged.reduce((a, d) => a + d.t[key], 0) / logged.length : 0);
  const max = Math.max(g.kcal * 1.25, ...data.map((d) => d.t.kcal));

  let streak = 0;
  for (let k = dayKey(); state.days[k]?.entries.length; k = shiftDate(k, -1)) streak++;

  const ws = [...state.weights].sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
  let chart = `<div class="empty" style="padding:16px">Registra tu peso para ver la evolución.</div>`;
  if (ws.length >= 2) {
    const min = Math.min(...ws.map((w) => w.kg)) - 1, mx = Math.max(...ws.map((w) => w.kg)) + 1;
    const pts = ws.map((w, i) => [10 + (i / (ws.length - 1)) * 300, 10 + (1 - (w.kg - min) / (mx - min)) * 100]);
    const path = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    chart = `<svg class="weight-chart" viewBox="0 0 320 120" preserveAspectRatio="none">
      <path class="area" d="${path} L310 120 L10 120 Z" fill="var(--primary)" opacity=".12"/>
      <path class="draw" pathLength="1" d="${path}" fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      ${pts.map((p, i) => `<circle class="dot" style="--i:${i}" cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--primary)" vector-effect="non-scaling-stroke"/>`).join("")}</svg>`;
  }
  const last = ws.at(-1), first = ws[0];

  view.innerHTML = `<div class="fade-in">
    <div class="date-row"><h1>Progreso</h1></div>
    <section class="card">
      <div class="card-title"><h2>Últimos 7 días</h2><span class="muted small">kcal</span></div>
      <div class="bars">
        <div class="goal-line" style="bottom:${(g.kcal / max) * 100}%"><span>Objetivo ${fmt(g.kcal)}</span></div>
        ${data.map((d, i) => `<div style="--i:${i}" class="b ${d.t.kcal > g.kcal * 1.05 ? "over" : ""} ${d.k === dayKey() ? "today" : ""}">
          <i style="height:${(d.t.kcal / max) * 100}%"></i></div>`).join("")}
      </div>
      <div class="bar-labels">${data.map((d) => `<span>${new Date(d.k + "T12:00").toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "")}</span>`).join("")}</div>
    </section>
    <section class="card"><div class="kpis">
      <div class="kpi"><b>${fmt(avg("kcal"))}</b><span>kcal de media</span></div>
      <div class="kpi"><b>${r0(avg("p"))} g</b><span>proteína media</span></div>
      <div class="kpi"><b>${streak} 🔥</b><span>días seguidos</span></div>
    </div></section>
    <section class="card">
      <div class="card-title"><h2>Peso</h2><span class="muted">${last ? `${r1(last.kg)} kg${first !== last ? ` · ${last.kg - first.kg > 0 ? "+" : ""}${r1(last.kg - first.kg)} kg` : ""}` : ""}</span></div>
      ${chart}
      <form id="wf" style="display:flex;gap:8px;margin-top:12px">
        <div class="field" style="flex:1;margin:0"><input id="wkg" type="number" step="0.1" inputmode="decimal" placeholder="Peso de hoy (kg)" value="${state.weights.find((w) => w.date === dayKey())?.kg ?? ""}"></div>
        <button class="btn filled" style="height:48px">Guardar</button>
      </form>
    </section>
  </div>`;
  $("#wf").onsubmit = (e) => {
    e.preventDefault();
    const kg = parseFloat($("#wkg").value);
    if (!(kg > 20 && kg < 400)) return snack("Peso no válido");
    state.weights = state.weights.filter((w) => w.date !== dayKey());
    state.weights.push({ date: dayKey(), kg });
    if (state.profile) {
      state.profile.weight = kg;
      if (state.autoGoals) Object.assign(state.goals, computeGoals(state.profile));
    }
    save(); renderProgress(); snack("Peso guardado");
  };
}

// ================= AJUSTES =================
// Editar o quitar una comida fija. Los cambios también se aplican a la de hoy.
function openFixed(f) {
  if (!f) return;
  let meal = f.meal;
  const days = [...fixedDays(f)];
  const { el, close } = openDialog(`
    <div class="dialog-body">
      <div style="display:flex;gap:12px;align-items:center">${thumb(f.food)}
        <div style="min-width:0"><h2 style="margin:0">${esc(f.food.name)}</h2><div class="small muted">Comida fija diaria</div></div></div>
      <div class="field"><label>Cantidad (g)</label><input id="fg" type="number" inputmode="decimal" min="0" step="any" value="${r1(f.grams)}"></div>
      <div class="field"><label>Comida</label>
        <div class="seg">${MEALS.map((m) => `<button data-m="${m.id}" class="${m.id === meal ? "on" : ""}">${m.name}</button>`).join("")}</div></div>
      <div class="field"><label>Días</label><div class="rep-days" id="fdays">${dayPicker(days)}<span class="small muted" id="fdl">${daysLabel(days)}</span></div></div>
      <p class="small muted" style="margin:0" id="fk"></p>
    </div>
    <div class="dialog-actions">
      <button class="btn text danger" id="del"><span class="msr">delete</span>Quitar</button><span style="flex:1"></span>
      <button class="btn text" id="cancel">Cancelar</button><button class="btn filled" id="ok">Guardar</button>
    </div>`);
  const fk = () => ($("#fk", el).textContent = `${fmt(nutrients(f.food, parseFloat($("#fg", el).value) || 0).kcal)} kcal cada vez`);
  $("#fg", el).oninput = fk; fk();
  el.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { meal = b.dataset.m; el.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === b)); }));
  wireDays($("#fdays", el), days, () => ($("#fdl", el).textContent = daysLabel(days)));
  const todayEntry = () => getDay(dayKey()).entries.find((e) => e.fixed === f.id);
  $("#cancel", el).onclick = close;
  $("#ok", el).onclick = () => {
    const g = parseFloat($("#fg", el).value) || 0;
    if (!(g > 0)) return snack("Indica una cantidad");
    f.grams = g; f.meal = meal; f.days = [...days];
    const e = todayEntry(); if (e) { e.grams = g; e.meal = meal; }
    save(); close(); render(); snack("Comida fija actualizada");
  };
  $("#del", el).onclick = () => {
    const i = state.fixed.indexOf(f);
    state.fixed.splice(i, 1); save(); close(); render();
    snack("Ya no se añadirá sola", "Deshacer", () => { state.fixed.splice(i, 0, f); save(); render(); });
  };
}

function renderSettings() {
  const p = state.profile || { name: "", sex: "m", age: 25, height: 175, weight: 70, activity: 1.55, goal: "keep" };
  const g = state.goals;
  const customModel = !AI_MODELS.some((m) => m.v === state.ai.model);
  view.innerHTML = `<div class="fade-in">
    <div class="date-row"><h1>Ajustes</h1></div>
    <section class="card" id="account"></section>
    <form id="pf" class="card">
      <div class="card-title"><h2>Perfil</h2></div>
      <div class="field"><label>Nombre</label><input id="name" value="${esc(p.name)}" placeholder="Tu nombre"></div>
      <div class="field"><label>Sexo</label><div class="seg" id="sex">
        <button type="button" data-v="m" class="${p.sex === "m" ? "on" : ""}">Hombre</button>
        <button type="button" data-v="f" class="${p.sex === "f" ? "on" : ""}">Mujer</button></div></div>
      <div class="grid3">
        <div class="field"><label>Edad</label><input id="age" type="number" inputmode="numeric" value="${p.age}"></div>
        <div class="field"><label>Altura (cm)</label><input id="height" type="number" inputmode="numeric" value="${p.height}"></div>
        <div class="field"><label>Peso (kg)</label><input id="weight" type="number" step="0.1" inputmode="decimal" value="${p.weight}"></div>
      </div>
      <div class="field"><label>Actividad física</label><select id="activity">${ACTIVITY.map((a) => `<option value="${a.v}" ${a.v == p.activity ? "selected" : ""}>${a.t}</option>`).join("")}</select></div>
      <div class="field"><label>Objetivo</label><select id="goal">${GOALS.map((a) => `<option value="${a.v}" ${a.v === p.goal ? "selected" : ""}>${a.t}</option>`).join("")}</select></div>
      <button class="btn filled block">Calcular y guardar</button>
    </form>

    <form id="gf" class="card">
      <div class="card-title"><h2>Objetivos diarios</h2>
        <label class="small muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" class="switch" id="auto" ${state.autoGoals ? "checked" : ""}> Automático</label></div>
      ${state.profile && g.tdee ? `<p class="small muted" style="margin-top:0">Metabolismo basal ${fmt(g.bmr)} kcal · Gasto diario ${fmt(g.tdee)} kcal</p>` : ""}
      <div class="grid2">
        <div class="field"><label>Calorías</label><input id="gk" type="number" value="${g.kcal}" ${state.autoGoals ? "disabled" : ""}></div>
        <div class="field"><label>Agua (vasos de 250 ml)</label><input id="gw" type="number" value="${g.water}"></div>
      </div>
      <div class="grid3">
        <div class="field"><label>Proteínas (g)</label><input id="gp" type="number" value="${g.p}" ${state.autoGoals ? "disabled" : ""}></div>
        <div class="field"><label>Carbos (g)</label><input id="gc" type="number" value="${g.c}" ${state.autoGoals ? "disabled" : ""}></div>
        <div class="field"><label>Grasas (g)</label><input id="gfat" type="number" value="${g.f}" ${state.autoGoals ? "disabled" : ""}></div>
      </div>
      <button class="btn tonal block">Guardar objetivos</button>
    </form>

    <section class="card">
      <div class="card-title"><h2>Comidas fijas diarias</h2><span class="small muted">${state.fixed.length ? state.fixed.length + (state.fixed.length === 1 ? " comida" : " comidas") : ""}</span></div>
      <p class="small muted" style="margin-top:0">Lo que comes siempre (el café del desayuno, el batido…) se añade solo a tu diario los días que elijas.</p>
      ${state.fixed.length ? `<div class="fixed-list">${MEALS.map((m) => state.fixed.filter((f) => f.meal === m.id).map((f) =>
        `<button class="row" data-fixed="${f.id}">${thumb(f.food)}<div class="grow"><div class="name">${esc(f.food.name)}</div>
          <div class="meta">${m.name} · ${portionText(f.food, f.grams)}</div><div class="meta"><span class="msr fixed-ic">repeat</span>${daysLabel(f.days)}</div></div><span class="kcal">${fmt(nutrients(f.food, f.grams).kcal)}</span></button>`).join("")).join("")}</div>` : ""}
      <button type="button" class="btn tonal block" id="addFixed"><span class="msr">add</span>Añadir comida fija</button>
    </section>

    <form id="cf" class="card">
      <div class="card-title"><h2>Cardio y pasos</h2></div>
      <div class="grid2">
        <div class="field"><label>Cardio al día (min)</label><input id="cg" type="number" inputmode="numeric" value="${state.cardioGoal}"></div>
        <div class="field"><label>Pasos al día</label><input id="sg" type="number" inputmode="numeric" value="${state.stepsGoal}"></div>
      </div>
      <label class="repeat-row" style="margin-bottom:14px"><span class="grow"><b>Sumar el cardio a mis calorías</b><span class="small muted">Lo que quemas se añade a lo que puedes comer ese día</span></span>
        <input type="checkbox" class="switch" id="cb" ${state.cardioBurn ? "checked" : ""}></label>
      <button class="btn tonal block">Guardar</button>
    </form>

    <section class="card">
      <div class="card-title"><h2>Widgets</h2></div>
      ${isApp ? `<p class="small muted" style="margin-top:0">Se ponen en la pantalla de inicio del móvil y se actualizan solos.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn filled" style="flex:1" data-pin="kcal">Calorías</button><button class="btn filled" style="flex:1" data-pin="cardio">Cardio y pasos</button></div>`
      : `<p class="small muted" style="margin-top:0">Los widgets de calorías y de cardio vienen con la app para Android.</p><a class="btn tonal block" href="${APK_URL}"><span class="msr">download</span>Descargar la app Android</a>`}
    </section>

    <form id="af" class="card">
      <div class="card-title"><h2><span class="gem">IA · Gemini</span></h2><span class="small muted">${state.ai.key ? "✅ Configurada" : "Sin configurar"}</span></div>
      <p class="small muted" style="margin-top:0">Clave gratuita de <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>. Se guarda solo en este dispositivo y solo se usa cuando escaneas una foto.</p>
      <div class="field"><label>Clave de API</label><input id="akey" type="password" value="${esc(state.ai.key)}" placeholder="AIza…" autocomplete="off"></div>
      <div class="field"><label>Modelo</label><select id="amodel">
        ${AI_MODELS.map((m) => `<option value="${m.v}" ${m.v === state.ai.model ? "selected" : ""}>${m.t}</option>`).join("")}
        <option value="__custom" ${customModel ? "selected" : ""}>Otro…</option></select></div>
      <div class="field ${customModel ? "" : "hidden"}" id="customWrap"><label>Nombre del modelo</label><input id="acustom" value="${customModel ? esc(state.ai.model) : ""}" placeholder="gemini-…"></div>
      <div style="display:flex;gap:8px"><button type="button" class="btn outlined" id="atest">Probar</button><button class="btn tonal" style="flex:1">Guardar</button></div>
    </form>

    <section class="card">
      <div class="card-title"><h2>Datos</h2></div>
      <p class="small muted" style="margin-top:0">Tus datos se guardan en este dispositivo y, si vinculas tu cuenta de Google, también en la nube. La clave de Gemini nunca sale de aquí.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn outlined" id="exp"><span class="msr">download</span>Exportar</button>
        <button class="btn outlined" id="imp"><span class="msr">upload</span>Importar</button>
        <button class="btn text danger" id="wipe"><span class="msr">delete_forever</span>Borrar todo</button>
      </div>
    </section>
    <p class="small muted" style="text-align:center">Cal Counter v0.3 · Datos de productos: Open Food Facts (ODbL) · <a href="privacidad.html">Privacidad</a></p>
  </div>`;

  renderAccount();
  ui.dirty = false;
  view.oninput = () => (ui.dirty = true);
  let sex = p.sex;
  view.querySelectorAll("#sex button").forEach((b) => (b.onclick = () => { sex = b.dataset.v; view.querySelectorAll("#sex button").forEach((x) => x.classList.toggle("on", x === b)); }));
  $("#pf").onsubmit = (e) => {
    e.preventDefault();
    const np = { name: $("#name").value.trim(), sex, age: +$("#age").value, height: +$("#height").value, weight: +$("#weight").value, activity: +$("#activity").value, goal: $("#goal").value };
    if (!(np.age > 10 && np.height > 100 && np.weight > 20)) return snack("Revisa edad, altura y peso");
    state.profile = np;
    if (!state.weights.some((w) => w.date === dayKey())) state.weights.push({ date: dayKey(), kg: np.weight });
    state.autoGoals = true;
    state.goals = computeGoals(np);
    save(); render(); snack(`Objetivo: ${fmt(state.goals.kcal)} kcal al día`);
  };
  $("#auto").onchange = (e) => {
    state.autoGoals = e.target.checked;
    if (state.autoGoals && state.profile) state.goals = computeGoals(state.profile);
    save(); renderSettings();
  };
  $("#gf").onsubmit = (e) => {
    e.preventDefault();
    state.goals.water = Math.max(1, +$("#gw").value || 8);
    if (!state.autoGoals) Object.assign(state.goals, { kcal: +$("#gk").value || 2000, p: +$("#gp").value || 0, c: +$("#gc").value || 0, f: +$("#gfat").value || 0 });
    save(); snack("Objetivos guardados");
  };
  $("#cf").onsubmit = (e) => {
    e.preventDefault();
    state.cardioGoal = Math.max(1, Math.round(+$("#cg").value) || 30);
    state.stepsGoal = Math.max(100, Math.round(+$("#sg").value) || 8000);
    state.cardioBurn = $("#cb").checked;
    save(); renderSettings(); snack("Objetivos de cardio guardados");
  };
  view.querySelectorAll("[data-pin]").forEach((b) => (b.onclick = () => pinWidget(b.dataset.pin)));
  $("#addFixed").onclick = () => openAdd(defaultMeal(), { fixed: true });
  view.querySelectorAll("[data-fixed]").forEach((b) => (b.onclick = () => openFixed(state.fixed.find((f) => f.id === b.dataset.fixed))));
  $("#amodel").onchange = (e) => $("#customWrap").classList.toggle("hidden", e.target.value !== "__custom");
  const readAI = () => ({ key: $("#akey").value.trim(), model: $("#amodel").value === "__custom" ? $("#acustom").value.trim() : $("#amodel").value });
  $("#af").onsubmit = (e) => { e.preventDefault(); state.ai = readAI(); save(); renderSettings(); snack("Ajustes de IA guardados"); };
  $("#atest").onclick = async () => {
    const ai = readAI();
    $("#atest").textContent = "Probando…";
    try {
      const r = await analyzeFood({ ...ai, text: "una manzana mediana" });
      snack(`✅ Funciona: ${r.items[0]?.name || "ok"}`);
    } catch (err) { snack(err.message); }
    $("#atest").textContent = "Probar";
  };
  $("#exp").onclick = () => {
    const { ai, sync, ...data } = state; // ni la clave de API ni la sesión se exportan
    if (isApp) return saveFile(`cal-counter-${dayKey()}.json`, JSON.stringify(data, null, 2));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `cal-counter-${dayKey()}.json`;
    a.click();
  };
  $("#imp").onclick = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "application/json";
    inp.onchange = async () => {
      try {
        const d = JSON.parse(await inp.files[0].text());
        if (!d.days) throw 0;
        delete d.sync; delete d.ai;
        Object.assign(state, d); save(); render(); snack("Datos importados");
      } catch { snack("Archivo no válido"); }
    };
    inp.click();
  };
  $("#wipe").onclick = () => {
    const { el, close } = openDialog(`<div class="dialog-body"><h2>¿Borrar todos los datos?</h2><p class="muted">Se eliminarán tu diario, perfil, pesos y alimentos creados ${linked() ? "en todos tus dispositivos y en la nube" : "de este dispositivo"}. No se puede deshacer.</p></div>
      <div class="dialog-actions"><button class="btn text" id="c">Cancelar</button><button class="btn filled" id="ok" style="background:var(--error)">Borrar</button></div>`);
    $("#c", el).onclick = close;
    $("#ok", el).onclick = async () => {
      if (linked()) { resetState(); save(); close(); render(); await syncNow(); return snack(cloud.state === "ok" ? "Datos borrados" : "Se borrarán de la nube cuando haya conexión"); }
      localStorage.removeItem("bocado:v1"); location.reload();
    };
  };
}

// ---------- cuenta y nube ----------
const linked = () => !!state.sync?.uid && cloud.state !== "out" && cloud.state !== "off";
const CLOUD_TEXT = {
  loading: "Conectando…", syncing: "Sincronizando…", offline: "Sin conexión. Se sincronizará sola al volver.",
  error: "No se ha podido sincronizar. Se volverá a intentar en un momento.",
};
function renderAccount() {
  const box = $("#account");
  if (!box) return;
  const u = state.sync?.user;
  if (cloud.state === "off" || (cloud.state === "loading" && !u)) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  if (cloud.state !== "out") {
    const ok = CLOUD_TEXT[cloud.state] || `Todo guardado, ${new Date(cloud.last).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`;
    box.innerHTML = `<div class="card-title"><h2>Tu cuenta</h2></div>
      <p style="margin:0;overflow-wrap:anywhere"><b>${esc(u.email || u.name)}</b></p><p class="small muted" style="margin:2px 0 14px" role="status">${ok}</p>
      <div style="display:flex;gap:8px"><button class="btn tonal" style="flex:1" id="syncNow">Sincronizar</button><button class="btn tonal" style="flex:1" id="logout">Cerrar sesión</button></div>`;
    $("#syncNow").onclick = syncNow;
    $("#logout").onclick = openLogout;
    return;
  }
  if (box.querySelector("#google")) return;
  box.innerHTML = `<div class="card-title"><h2>Guarda tus datos en la nube</h2></div>
    <p class="small muted" style="margin:0 0 14px">${u ? `La sesión de ${esc(u.email)} está cerrada. Entra otra vez para seguir sincronizando.` : "Entra con Google y tendrás el diario, el peso y el cardio al día en todos tus dispositivos."}</p>
    <div id="google"></div>`;
  googleButton($("#google"));
}
async function googleButton(slot) {
  if (isApp) {
    slot.innerHTML = canGoogle ? `<button class="btn filled block">Entrar con Google</button>` : `<a class="btn filled block" href="${APK_URL}">Actualiza la app para entrar con Google</a>`;
    if (canGoogle) slot.firstChild.onclick = () => googleSignIn(cloud.clientId);
    return;
  }
  try {
    await (googleButton.lib ||= new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client"; s.onload = ok;
      s.onerror = () => { googleButton.lib = null; no(); };
      document.head.append(s);
    }));
    google.accounts.id.initialize({ client_id: cloud.clientId, callback: (r) => signIn(r.credential) });
    google.accounts.id.renderButton(slot, { theme: "filled_black", shape: "pill", size: "large", text: "continue_with", locale: "es", width: Math.min(400, slot.clientWidth || 300) });
  } catch { slot.innerHTML = `<p class="small muted">No se ha podido cargar Google. Comprueba la conexión.</p>`; }
}
async function signIn(credential) {
  try {
    await login(credential, askOtherAccount);
    $("#account")?.replaceChildren();
    ui.anim = true; render();
    snack(cloud.state === "ok" ? "Cuenta vinculada. Tus datos están en la nube" : "Cuenta vinculada. Se sincronizará en un momento");
  } catch (e) { snack(e.status ? "Google no ha validado la cuenta. Prueba otra vez" : "No hay conexión. Prueba otra vez"); }
}
// La app Android devuelve aquí el resultado de elegir cuenta.
window.calGoogle = (r) => {
  if (r.credential) signIn(r.credential);
  else if (r.error !== "cancelled") snack(r.error === "no_account" ? "Añade una cuenta de Google al móvil y vuelve a probar" : "No se ha podido entrar con Google");
};
const askOtherAccount = (old, now) => new Promise((done) => {
  const { el, close } = openDialog(`<div class="dialog-body"><h2>Este dispositivo tiene datos de otra cuenta</h2><p class="muted">Son de ${esc(old.email)}. ¿Qué hago con ellos al entrar con ${esc(now.email)}?</p></div>
    <div class="dialog-actions" style="flex-direction:column;align-items:stretch"><button class="btn filled" data-r="replace">Quitarlos de este dispositivo</button><button class="btn tonal" data-r="merge">Juntarlos con esta cuenta</button></div>`);
  let r = "replace";
  el.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { r = b.dataset.r; done(r); close(); }));
});
function openLogout() {
  const { el, close } = openDialog(`<div class="dialog-body"><h2>Cerrar sesión</h2><p class="muted">Lo que ya está en la nube se queda guardado en tu cuenta.</p></div>
    <div class="dialog-actions" style="flex-direction:column;align-items:stretch"><button class="btn filled" id="keep">Cerrar y dejar los datos aquí</button>
      <button class="btn tonal" id="clean">Cerrar y quitar los datos de aquí</button><button class="btn text danger" id="del">Eliminar mi cuenta de la nube</button><button class="btn text" id="c">Cancelar</button></div>`);
  const run = (fn, msg) => async () => {
    close();
    try { await fn(); $("#account")?.replaceChildren(); render(); snack(msg); } catch { snack("No hay conexión. Prueba otra vez"); }
  };
  $("#c", el).onclick = close;
  $("#keep", el).onclick = run(() => logout(false), "Sesión cerrada");
  $("#clean", el).onclick = run(() => logout(true), "Sesión cerrada y datos quitados de aquí");
  $("#del", el).onclick = () => {
    close();
    const d = openDialog(`<div class="dialog-body"><h2>¿Eliminar tu cuenta?</h2><p class="muted">Se borra todo lo que hay en la nube y no se puede recuperar. Los datos de este dispositivo se quedan.</p></div>
      <div class="dialog-actions"><button class="btn text" id="c">Cancelar</button><button class="btn filled" id="ok" style="background:var(--error)">Eliminar</button></div>`);
    $("#c", d.el).onclick = d.close;
    $("#ok", d.el).onclick = async () => { d.close(); try { await deleteAccount(); $("#account")?.replaceChildren(); render(); snack("Cuenta eliminada de la nube"); } catch { snack("No hay conexión. Prueba otra vez"); } };
  };
}

// ---------- arranque ----------
hydrateIcons(document);
enhanceSelects(document);
new MutationObserver((muts) => {
  for (const m of muts) m.addedNodes.forEach((n) => { if (n.nodeType === 1) { hydrateIcons(n); enhanceSelects(n); } });
}).observe(document.body, { childList: true, subtree: true });
const splash = $("#splash");
if (splash) setTimeout(() => splash.remove(), reduceMotion ? 0 : 2200);
setNavIndicator();
// Si la app se queda abierta y cambia el día, al volver salta a hoy (y añade las comidas fijas).
let lastToday = dayKey();
document.addEventListener("visibilitychange", () => {
  if (document.hidden || dayKey() === lastToday) return;
  if (ui.date === lastToday) ui.date = dayKey();
  lastToday = dayKey();
  ui.anim = true; render();
});
window.addEventListener("scroll", () => $(".topbar").classList.toggle("scrolled", scrollY > 8), { passive: true });
// Cierra lo que haya abierto encima. Devuelve false si no había nada.
function closeTop() {
  const pick = $(".picker-wrap:not(.out) .scrim");
  if (pick) { pick.click(); return true; }
  const last = [...layer.children].filter((x) => !x.classList.contains("out")).at(-1);
  if (!last) return false;
  if (last.classList.contains("scanner")) last.querySelector("#x").click();
  else if (last.querySelector(".dialog")) animateOut(last);
  else closeLayer();
  return true;
}
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeTop(); });
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
// #cardio abre directamente esa pestaña (lo usa el widget).
if (location.hash === "#cardio") { history.replaceState(null, "", "./"); go("cardio"); } else render();
startNative({
  onHealth: () => { if (ui.tab !== "settings" && ui.tab !== "progress") render(); },
  go,
  back: () => closeTop() || (ui.tab !== "diary" && (go("diary"), true)),
});
startCloud({
  busy: () => [...layer.children].some((x) => !x.classList.contains("out")),
  // Llegan cambios de otro dispositivo: se repinta, salvo que estés escribiendo en Ajustes.
  changed: () => { if (ui.tab !== "settings" || !ui.dirty) render(); },
  status: renderAccount,
});

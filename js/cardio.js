// Cardio: tipos, calorías estimadas y resumen de cada día.
// Junta lo que apuntas a mano (state.cardio) con lo que llega de Samsung Health
// a través de Health Connect (state.health), solo disponible en la app Android.
import { state, save, uid, getDay, nutrients, totals, dayKey, fixedDays } from "./store.js";

// met = esfuerzo medio de la actividad (compendio de actividades físicas).
export const CARDIO = [
  { v: "walk", t: "Caminar", met: 3.5 }, { v: "run", t: "Correr", met: 9 },
  { v: "bike", t: "Bici", met: 7 }, { v: "elliptical", t: "Elíptica", met: 5 },
  { v: "swim", t: "Nadar", met: 7 }, { v: "row", t: "Remo", met: 7 },
  { v: "stairs", t: "Escaleras", met: 8.8 }, { v: "rope", t: "Comba", met: 11 },
  { v: "hiit", t: "HIIT", met: 8 }, { v: "hike", t: "Senderismo", met: 6 },
  { v: "dance", t: "Baile", met: 5.5 }, { v: "football", t: "Fútbol", met: 7 },
  { v: "racket", t: "Pádel o tenis", met: 6.5 }, { v: "basket", t: "Baloncesto", met: 6.5 },
  { v: "other", t: "Otro cardio", met: 6 },
];
export const cardioType = (v) => CARDIO.find((c) => c.v === v) || CARDIO.at(-1);

export function cardioKcal(type, min) {
  const kg = state.profile?.weight || 70;
  return Math.round((cardioType(type).met * 3.5 * kg * min) / 200);
}

export function addCardio(key, type, min, kcal) {
  const s = { id: uid(), type, min, kcal, at: Date.now() };
  (state.cardio[key] ||= []).push(s);
  save();
  return s;
}

export function cardioDay(key) {
  const manual = state.cardio[key] || [];
  const h = state.health[key] || {};
  const synced = (h.sessions || []).map((s) => ({ ...s, synced: true, kcal: s.kcal || cardioKcal(s.type, s.min) }));
  const items = [...synced, ...manual];
  const sum = (k) => items.reduce((a, s) => a + (s[k] || 0), 0);
  return { items, min: Math.round(sum("min")), kcal: Math.round(sum("kcal")), manualMin: manual.reduce((a, s) => a + s.min, 0), steps: h.steps ?? null, dist: h.dist || 0 };
}

// Calorías que puedes comer ese día (con el cardio, si lo has activado en Ajustes).
export const kcalBudget = (key) => state.goals.kcal + (state.cardioBurn ? cardioDay(key).kcal : 0);

// Lo que necesitan los widgets. `fixed` es lo que sumarán las comidas fijas cada
// día de la semana, para que el widget acierte al cambiar de día sin abrir la app.
export function widgetData() {
  const key = dayKey();
  const t = totals(getDay(key).entries);
  return {
    date: key, goal: state.goals.kcal, budget: kcalBudget(key), eaten: Math.round(t.kcal),
    fixed: [0, 1, 2, 3, 4, 5, 6].map((wd) => Math.round(state.fixed.filter((f) => fixedDays(f).includes(wd)).reduce((a, f) => a + nutrients(f.food, f.grams).kcal, 0))),
    cardioMin: Math.round(cardioDay(key).manualMin), cardioGoal: state.cardioGoal, stepsGoal: state.stepsGoal,
  };
}

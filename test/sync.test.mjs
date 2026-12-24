import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair } from "jose";
import { testApi } from "./helpers.mjs";

const URL0 = "http://app.test";
globalThis.document = { hidden: false, addEventListener() {} };
globalThis.setInterval = () => 0;

// Cada "dispositivo" es una copia aparte de store.js y sync.js, con su almacenamiento y su cookie.
let n = 0;
async function device(srv) {
  const id = ++n, disk = new Map();
  const d = { cookie: "", online: true, disk, sent: [] };
  d.fetch = async (path, o = {}) => {
    if (!d.online) throw new TypeError("offline");
    if (d.before) { const f = d.before; d.before = null; await null; await f(); }
    if (o.body && path === "/api/sync") d.sent.push(JSON.parse(o.body));
    const r = await srv.handle(new Request(URL0 + path, { method: o.method, body: o.body, headers: { ...o.headers, origin: URL0, host: "app.test", cookie: d.cookie } }));
    const c = r.headers.get("set-cookie");
    if (c) d.cookie = c.split(";")[0];
    return r;
  };
  const use = (fn) => async (...a) => {
    globalThis.fetch = d.fetch;
    globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v), removeItem: (k) => disk.delete(k) };
    return fn(...a);
  };
  await use(async () => {
    const { readFile } = await import("node:fs/promises");
    const mod = (s) => "data:text/javascript;base64," + Buffer.from(s + `\n//${id}`).toString("base64");
    const store = mod(await readFile(new URL("../js/store.js", import.meta.url), "utf8"));
    d.store = await import(store);
    d.sync = await import(mod((await readFile(new URL("../js/sync.js", import.meta.url), "utf8")).replace("./store.js", store).replace("window.addEventListener", "document.addEventListener")));
    await d.sync.startCloud({ busy: () => false, changed() {}, status() {} });
  })();
  d.login = use(async (sub, ask) => d.sync.login(await srv.credential(sub), ask));
  d.go = use(() => d.sync.syncNow());
  d.run = use(async (fn) => fn(d.store, d.store.state, d.sync));
  return d;
}
const D = "2026-12-24";
const food = (name) => ({ id: name, name, kcal: 100, p: 1, c: 2, f: 3 });
const names = (d, day = D) => (d.store.state.days[day]?.entries || []).map((e) => e.food.name).sort();
const plain = (d) => JSON.stringify([...d.sync.flatten(d.store.state)].sort());

test("dos dispositivos apuntan el mismo día y acaban iguales", async () => {
  const srv = await testApi(), a = await device(srv), b = await device(srv);
  await a.run((s, st) => { s.addEntry(D, "lunch", food("arroz"), 200); st.profile = { name: "Marc", weight: 75 }; st.goals.kcal = 2500; s.save(); });
  await a.login("marc");
  await b.run((s) => s.addEntry(D, "dinner", food("salmón"), 150));
  await b.login("marc");
  await a.go();
  assert.deepEqual(names(a), ["arroz", "salmón"]);
  assert.deepEqual(names(b), ["arroz", "salmón"]);
  assert.equal(b.store.state.goals.kcal, 2500, "un dispositivo nuevo no pisa los objetivos de la nube");
  assert.equal(plain(a), plain(b));
  b.sent.length = 0; await b.go(); await b.go();
  assert.ok(b.sent.every((r) => r.changes.length === 0), "sin cambios no se vuelve a subir nada");
});

test("editar y borrar llega al otro, y lo hecho sin conexión se sube al volver", async () => {
  const srv = await testApi(), a = await device(srv), b = await device(srv);
  await a.run((s) => { s.addEntry(D, "lunch", food("pan"), 50); s.addEntry(D, "lunch", food("queso"), 30); });
  await a.login("marc"); await b.login("marc");
  b.online = false;
  await b.run((s, st) => { const l = st.days[D].entries; l.splice(l.findIndex((e) => e.food.name === "pan"), 1); l[0].grams = 99; st.days[D].water = 3; s.save(); });
  await b.go();
  assert.equal(b.sync.cloud.state, "offline");
  await a.run((s) => s.addEntry(D, "snack", food("fresa"), 80));
  await a.go();
  b.online = true; await b.go(); await a.go();
  assert.deepEqual(names(a), ["fresa", "queso"]);
  assert.equal(a.store.state.days[D].entries.find((e) => e.food.name === "queso").grams, 99);
  assert.equal(a.store.state.days[D].water, 3);
  assert.equal(plain(a), plain(b));
});

test("las comidas fijas no se duplican ni vuelven si las borraste en otro dispositivo", async () => {
  const srv = await testApi(), a = await device(srv), b = await device(srv);
  const today = a.store.dayKey();
  await a.run((s) => s.addFixed("breakfast", food("café"), 200));
  await a.login("marc"); await b.login("marc");
  await a.run((s) => s.applyFixed(today)); await b.run((s) => s.applyFixed(today));
  await a.go(); await b.go(); await a.go();
  assert.deepEqual(names(a, today), ["café"]); assert.deepEqual(names(b, today), ["café"]);

  const c = await device(srv);
  await c.login("marc");
  await c.run((s, st) => { st.days[today].entries = []; st.days[today].fixedDone = []; delete st.sync.seen[`e|${today}|fx-${st.fixed[0].id}`]; delete st.sync.seen[`x|${today}|${st.fixed[0].id}`]; st.sync.rev = 0; });
  await a.run((s, st) => { st.days[today].entries = []; s.save(); }); await a.go();
  await c.run((s) => s.applyFixed(today)); await c.go();
  assert.deepEqual(names(c, today), [], "el borrado gana a la copia automática");
});

test("un cambio hecho mientras se sincroniza no se pierde", async () => {
  const srv = await testApi(), a = await device(srv), b = await device(srv);
  await a.run((s) => s.addEntry(D, "lunch", food("pan"), 50));
  await a.login("marc"); await b.login("marc");
  await b.run((s, st) => { st.days[D].entries[0].grams = 60; s.save(); }); await b.go();
  a.before = () => a.run((s, st) => { st.days[D].entries[0].grams = 70; s.addEntry(D, "dinner", food("sopa"), 300); });
  await a.go(); await b.go();
  assert.equal(b.store.state.days[D].entries.find((e) => e.food.name === "pan").grams, 70);
  assert.deepEqual(names(b), ["pan", "sopa"]);
});

test("más datos que un lote, y borrar todo llega a los demás", async () => {
  const srv = await testApi(), a = await device(srv), b = await device(srv);
  await a.run((s, st) => { for (let i = 0; i < 1100; i++) st.weights.push({ date: `d${String(i).padStart(4, "0")}`, kg: 70 }); s.save(); });
  await a.login("marc"); await b.login("marc");
  assert.equal(b.store.state.weights.length, 1100);
  await b.run((s) => { s.resetState(); s.save(); }); await b.go(); await a.go();
  assert.equal(a.store.state.weights.length, 0);
});

test("la clave de Gemini no sale del dispositivo", async () => {
  const srv = await testApi(), a = await device(srv);
  await a.run((s, st) => { st.ai.key = "SECRETA"; s.save(); });
  await a.login("marc");
  const { rows } = await srv.pg.query("SELECT v FROM items");
  assert.ok(!JSON.stringify([rows, a.sent]).includes("SECRETA"));
});

test("registros de una versión más nueva se respetan", async () => {
  const srv = await testApi(), a = await device(srv);
  await a.login("marc");
  await srv.pg.query("UPDATE users SET rev = rev + 1"); await srv.pg.query("INSERT INTO items SELECT id, 'z|nuevo', '1', rev FROM users");
  await a.go(); await a.go();
  assert.equal((await srv.pg.query("SELECT v FROM items WHERE k = 'z|nuevo'")).rows[0].v, "1");
});

test("cada cuenta ve solo lo suyo; cambiar de cuenta pregunta; cerrar sesión corta", async () => {
  const srv = await testApi(), a = await device(srv), b = await device(srv);
  await a.run((s) => s.addEntry(D, "lunch", food("pan"), 50));
  await a.login("marc"); await b.login("laia");
  assert.deepEqual(names(b), []);
  let asked = 0;
  await a.login("laia", async () => (asked++, "replace"));
  assert.equal(asked, 1); assert.deepEqual(names(a), []);
  await a.login("marc", async () => "replace");
  assert.deepEqual(names(a), ["pan"]);
  const old = a.cookie;
  await a.run((s, st, y) => y.logout(true));
  assert.deepEqual(names(a), []); assert.equal(a.store.state.sync, undefined);
  a.cookie = old;
  assert.equal((await (await a.fetch("/api/me", { method: "GET" })).json()).user, null, "la cookie antigua ya no vale");
  await a.login("marc"); assert.deepEqual(names(a), ["pan"]);
  await a.run((s, st, y) => y.deleteAccount());
  assert.equal((await srv.pg.query("SELECT 1 FROM items i JOIN users u ON u.id = i.user_id WHERE u.id = 'marc'")).rows.length, 0);
  assert.deepEqual(names(a), ["pan"], "los datos del dispositivo se quedan");
});

test("se rechazan credenciales falsas, otras webs y cuentas cruzadas", async () => {
  const srv = await testApi();
  const post = (path, body, h = {}) => srv.handle(new Request(`${URL0}/api/${path}`, { method: "POST", body: JSON.stringify(body), headers: { origin: URL0, host: "app.test", ...h } }));
  const other = (await generateKeyPair("RS256")).privateKey;
  for (const over of [{ aud: "otra-app" }, { iss: "https://malo.test" }, { key: other }, { exp: Math.floor(Date.now() / 1000) - 60 }])
    assert.equal((await post("login", { credential: await srv.credential("marc", over) })).status, 401);
  assert.equal((await post("login", {})).status, 401);
  const credential = await srv.credential("marc");
  assert.equal((await post("login", { credential }, { origin: "https://malo.test" })).status, 403);
  const r = await post("login", { credential }), cookie = r.headers.get("set-cookie").split(";")[0];
  assert.match(r.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
  assert.equal((await post("sync", { uid: "marc" })).status, 401);
  assert.equal((await post("sync", { uid: "laia" }, { cookie })).status, 409);
  assert.equal((await post("sync", { uid: "marc", since: -1 }, { cookie })).status, 400);
  assert.equal((await post("sync", { uid: "marc", changes: [{ k: "a", v: 5 }] }, { cookie })).status, 400);
  assert.equal((await post("sync", { uid: "marc", since: 0, changes: [] }, { cookie })).status, 200);
});

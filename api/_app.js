import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet } from "jose";
import { createApi, SCHEMA } from "./_core.js";

let sql, ready;
const connect = () => (sql ||= neon(process.env.DATABASE_URL));
// Las tablas se crean solas la primera vez.
const prepare = () => (ready ||= connect().transaction(SCHEMA.map((s) => sql.query(s))).catch((e) => { ready = null; throw e; }));

export const api = createApi({
  clientId: (process.env.GOOGLE_CLIENT_ID || "").trim(),
  keys: createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")),
  db: {
    query: async (text, params) => { await prepare(); return sql.query(text, params); },
    transaction: async (list) => { await prepare(); return sql.transaction(list.map(([t, p]) => sql.query(t, p))); },
  },
});

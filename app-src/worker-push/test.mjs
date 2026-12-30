/* Local verification for jotty-push worker (Node 22+; pure Web Crypto, no deps).
 *
 *   node app-src/worker-push/test.mjs
 *
 * 1. RFC 8291 Appendix A test vector (byte-exact aes128gcm body)
 * 2. RFC 8292 VAPID ES256 JWT structure + signature verification
 * 3. End-to-end flow with a fake KV and fake push service: subscribe →
 *    sync → cron delivery → decrypt payload on the "receiver" side →
 *    404/410 cleanup → token auth → CORS → no-write-when-unchanged.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import worker, {
  encryptPayload,
  sendWebPush,
  runScheduled,
  getVapidPublicKey,
  hashAdminPassword,
} from "./worker.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64uEncode(bytes) {
  return Buffer.from(bytes).toString("base64url");
}
function b64uDecode(str) {
  return new Uint8Array(Buffer.from(str, "base64url"));
}

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("  ✓ " + name);
  } catch (err) {
    failed++;
    console.error("  ✗ " + name + "\n    " + (err && (err.stack || err.message || err)));
  }
}

/* ------------------------------------------------------------------ */
/* 1. RFC 8291 Appendix A test vector                                   */
/* ------------------------------------------------------------------ */

console.log("RFC 8291 test vector");
await test("aes128gcm body matches RFC 8291 §5 byte for byte", async () => {
  const asPublic = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const asPrivate = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
  const uaPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
  const salt = "DGv6ra1nlYgDCS1FRnbzlw";
  const auth = "BTBZMqHH6r4Tts7J_aSIgg";
  const plaintext = "V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24";
  const expected =
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";

  const pub = b64uDecode(asPublic);
  const asPrivateJwk = {
    kty: "EC",
    crv: "P-256",
    x: b64uEncode(pub.slice(1, 33)),
    y: b64uEncode(pub.slice(33, 65)),
    d: asPrivate,
  };
  const body = await encryptPayload(b64uDecode(plaintext), { p256dh: uaPublic, auth }, {
    asPrivateJwk,
    asPublic,
    salt,
  });
  assert.equal(b64uEncode(body), expected);
  assert.equal(body.length, 144); // 86 header + 58 ciphertext (42 + 16 tag)
});

/* ------------------------------------------------------------------ */
/* helpers for the flow test                                            */
/* ------------------------------------------------------------------ */

class FakeKV {
  constructor() {
    this.map = new Map();
    this.puts = 0;
    this.gets = 0;
    this.deletes = 0;
  }
  async get(key) {
    this.gets++;
    return this.map.has(key) ? this.map.get(key) : null;
  }
  async put(key, value) {
    this.puts++;
    this.map.set(key, String(value));
  }
  async delete(key) {
    this.deletes++;
    this.map.delete(key);
  }
}

const rnd = (n) => new Uint8Array(crypto.webcrypto.getRandomValues(new Uint8Array(n)));

/* ------------------------------------------------------------------ */
/* D1 mock backed by a real in-memory SQLite (node:sqlite)             */
/* ------------------------------------------------------------------ */

class FakeD1Statement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...params) {
    return new FakeD1Statement(this.db, this.sql, params);
  }
  async all() {
    const rows = this.db.prepare(this.sql).all(...this.params).map((r) => ({ ...r }));
    return { success: true, results: rows, meta: {} };
  }
  async first() {
    const row = this.db.prepare(this.sql).get(...this.params);
    return row ? { ...row } : null;
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) }, results: [] };
  }
}

class FakeD1 {
  constructor(schema) {
    this.sqlite = new DatabaseSync(":memory:");
    this.sqlite.exec(schema);
  }
  prepare(sql) {
    return new FakeD1Statement(this.sqlite, sql);
  }
  async batch(stmts) {
    const out = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const s of stmts) {
        if (/^\s*(select|with)\b/i.test(s.sql)) out.push(await s.all());
        else out.push(await s.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return out;
  }
}

async function makeReceiver() {
  const pair = await crypto.webcrypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const rawPub = new Uint8Array(await crypto.webcrypto.subtle.exportKey("raw", pair.publicKey));
  const privJwk = await crypto.webcrypto.subtle.exportKey("jwk", pair.privateKey);
  const auth = rnd(16);
  return {
    privateKey: pair.privateKey,
    privJwk,
    p256dh: b64uEncode(rawPub),
    auth: b64uEncode(auth),
    authBytes: auth,
  };
}

/** Independent receiver-side decryption following RFC 8291 §3.4 */
async function decryptPush(body, receiver) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0, false);
  assert.equal(rs, 4096);
  const idlen = body[20];
  assert.equal(idlen, 65);
  const asPublic = body.slice(21, 21 + idlen);
  const ciphertext = body.slice(21 + idlen);
  const uaPublic = b64uDecode(receiver.p256dh);

  const subtle = crypto.webcrypto.subtle;
  const asKey = await subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(
    await subtle.deriveBits({ name: "ECDH", public: asKey }, receiver.privateKey, 256),
  );
  const hmac = async (keyBytes, data) => {
    const k = await subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await subtle.sign("HMAC", k, data));
  };
  const cat = (...parts) => {
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  };
  const prkKey = await hmac(receiver.authBytes, ecdhSecret);
  const keyInfo = cat(enc.encode("WebPush: info"), new Uint8Array([0]), uaPublic, asPublic);
  const ikm = await hmac(prkKey, cat(keyInfo, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode("Content-Encoding: aes128gcm"), new Uint8Array([0, 1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode("Content-Encoding: nonce"), new Uint8Array([0, 1])))).slice(0, 12);
  const aes = await subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["decrypt"]);
  // RFC 8188 §2: AAD is zero-length for aes128gcm
  const plain = new Uint8Array(
    await subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, ciphertext),
  );
  assert.equal(plain[plain.length - 1], 0x02, "padding delimiter must be 0x02");
  return dec.decode(plain.slice(0, plain.length - 1));
}

async function verifyVapid(authorization, endpoint, expectedPublicKey, expectedSub) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(authorization);
  assert.ok(m, "Authorization must start with vapid t=..., k=...");
  const [, jwt, k] = m;
  assert.equal(k, expectedPublicKey);
  const [h, c, s] = jwt.split(".");
  assert.ok(h && c && s);
  const header = JSON.parse(dec.decode(b64uDecode(h)));
  const claims = JSON.parse(dec.decode(b64uDecode(c)));
  assert.deepEqual(header, { typ: "JWT", alg: "ES256" });
  assert.equal(claims.aud, new URL(endpoint).origin);
  assert.equal(claims.sub, expectedSub);
  const nowSec = Math.floor(Date.now() / 1000);
  assert.ok(claims.exp > nowSec + 3600 && claims.exp <= nowSec + 24 * 3600, "exp within 24h");

  const subtle = crypto.webcrypto.subtle;
  const pubRaw = b64uDecode(k);
  const key = await subtle.importKey(
    "raw",
    pubRaw,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const ok = await subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    b64uDecode(s),
    enc.encode(`${h}.${c}`),
  );
  assert.ok(ok, "VAPID ES256 signature must verify");
}

/* ------------------------------------------------------------------ */
/* 2. End-to-end flow                                                   */
/* ------------------------------------------------------------------ */

console.log("\nWorker flow (fake KV + fake push service)");

const ADMIN_TEST_PASSWORD = "correct-horse-battery-staple-42";
const ENV = await (async () => {
  // generate a VAPID key pair like the production one (private JWK + public raw)
  const pair = await crypto.webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const privJwk = await crypto.webcrypto.subtle.exportKey("jwk", pair.privateKey);
  const pubRaw = new Uint8Array(await crypto.webcrypto.subtle.exportKey("raw", pair.publicKey));
  return {
    JOTTY_PUSH_KV: new FakeKV(),
    ANALYTICS_DB: new FakeD1(SCHEMA_SQL),
    VAPID_PUBLIC_KEY: b64uEncode(pubRaw),
    VAPID_PRIVATE_JWK: JSON.stringify(privJwk),
    VAPID_SUBJECT: "https://amiralysaleh.github.io/jotty/",
    ALLOWED_ORIGINS: "https://amiralysaleh.github.io",
    ADMIN_PASSWORD_HASH: await hashAdminPassword(ADMIN_TEST_PASSWORD, 1000),
    ADMIN_SESSION_SECRET: b64uEncode(rnd(32)),
  };
})();

const ORIGIN = "https://amiralysaleh.github.io";
const clientId = "11111111-2222-4333-8444-555555555555";
const clientToken = b64uEncode(rnd(32));

const pushes = [];
let pushStatus = 201;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  pushes.push({ url: String(url), init });
  return new Response(pushStatus === 201 ? "" : "error", { status: pushStatus });
};

async function call(path, { method = "POST", body, origin = ORIGIN } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (origin) headers["Origin"] = origin;
  const req = new Request("https://jotty-push.example.workers.dev" + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return worker.fetch(req, ENV);
}

await test("GET /health and /vapid-public-key", async () => {
  const h = await call("/health", { method: "GET" });
  assert.equal(h.status, 200);
  assert.deepEqual(await h.json(), { ok: true, service: "jotty-push", version: "2.0.0" });
  assert.equal(h.headers.get("Access-Control-Allow-Origin"), ORIGIN);

  const k = await call("/vapid-public-key", { method: "GET" });
  assert.equal(k.status, 200);
  assert.equal((await k.json()).publicKey, ENV.VAPID_PUBLIC_KEY);

  const root = await call("/", { method: "GET", origin: null });
  assert.equal(root.status, 200);
});

await test("OPTIONS preflight: allowed origin 204 with CORS; disallowed 403", async () => {
  const ok = await call("/subscribe", { method: "OPTIONS", origin: ORIGIN });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(ok.headers.get("Access-Control-Allow-Methods"), /POST/);
  assert.match(ok.headers.get("Access-Control-Allow-Headers"), /Content-Type/);

  const local = await call("/subscribe", { method: "OPTIONS", origin: "http://localhost:5173" });
  assert.equal(local.status, 204);
  assert.equal(local.headers.get("Access-Control-Allow-Origin"), "http://localhost:5173");

  const bad = await call("/subscribe", { method: "OPTIONS", origin: "https://evil.example" });
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get("Access-Control-Allow-Origin"), null);
});

const receiver = await makeReceiver();
const endpoint = "https://web.push.apple.com/QB9xExampleToken123";

await test("POST /subscribe stores hashed token (never the raw token) in KV", async () => {
  const res = await call("/subscribe", {
    body: {
      clientId,
      clientToken,
      subscription: { endpoint, keys: { p256dh: receiver.p256dh, auth: receiver.auth } },
    },
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
  const raw = await ENV.JOTTY_PUSH_KV.get("client:" + clientId);
  assert.ok(raw && !raw.includes(clientToken), "raw clientToken must not be stored");
  const stored = JSON.parse(raw);
  assert.equal(stored.tokenHash, crypto.createHash("sha256").update(clientToken).digest("hex"));
  assert.equal(stored.subscription.endpoint, endpoint);
  assert.ok(JSON.parse(await ENV.JOTTY_PUSH_KV.get("clients:index")).includes(clientId));
});

await test("POST /subscribe rejects a different token for an existing clientId (403)", async () => {
  const res = await call("/subscribe", {
    body: {
      clientId,
      clientToken: b64uEncode(rnd(24)),
      subscription: { endpoint, keys: { p256dh: receiver.p256dh, auth: receiver.auth } },
    },
  });
  assert.equal(res.status, 403);
});

await test("POST /subscribe rejects invalid subscription keys (400)", async () => {
  const res = await call("/subscribe", {
    body: {
      clientId: "aaaaaaaa-1111-4222-8333-000000000000",
      clientToken: b64uEncode(rnd(24)),
      subscription: { endpoint, keys: { p256dh: b64uEncode(rnd(10)), auth: b64uEncode(rnd(16)) } },
    },
  });
  assert.equal(res.status, 400);
});

await test("sync/send require the client token (403 wrong token, 404 unknown client)", async () => {
  const wrong = await call("/reminders/sync", {
    body: { clientId, clientToken: b64uEncode(rnd(32)), reminders: [] },
  });
  assert.equal(wrong.status, 403);
  const unknown = await call("/reminders/sync", {
    body: { clientId: "zzzzzzzz-1111-4222-8333-000000000000", clientToken, reminders: [] },
  });
  assert.equal(unknown.status, 404);
});

const noteId = "note-abc123";
const dueAt = Date.now() - 5000;
const futureAt = Date.now() + 3600_000;

await test("POST /reminders/sync stores pending reminders; unchanged sync performs no KV write", async () => {
  const before = ENV.JOTTY_PUSH_KV.puts;
  const res = await call("/reminders/sync", {
    body: {
      clientId,
      clientToken,
      reminders: [
        { id: "note:" + noteId, title: "جلسه", body: "ساعت ۱۰ جلسه داری", dueAt, noteId },
        { id: "note:future", title: "بعداً", body: "یادآور آینده", dueAt: futureAt, noteId: "future" },
      ],
    },
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.count, 2);
  assert.equal(data.unchanged, false);
  assert.equal(ENV.JOTTY_PUSH_KV.puts, before + 1);

  const again = await call("/reminders/sync", {
    body: {
      clientId,
      clientToken,
      reminders: [
        { id: "note:" + noteId, title: "جلسه", body: "ساعت ۱۰ جلسه داری", dueAt, noteId },
        { id: "note:future", title: "بعداً", body: "یادآور آینده", dueAt: futureAt, noteId: "future" },
      ],
    },
  });
  const d2 = await again.json();
  assert.equal(d2.unchanged, true);
  assert.equal(ENV.JOTTY_PUSH_KV.puts, before + 1, "no KV write when nothing changed");
});

await test("cron sends exactly the due reminder with aes128gcm + valid VAPID; payload decrypts", async () => {
  pushes.length = 0;
  const summary = await runScheduled(ENV, Date.now());
  assert.equal(summary.sent, 1);
  assert.equal(pushes.length, 1);
  const p = pushes[0];
  assert.equal(p.url, endpoint);
  assert.equal(p.init.method, "POST");
  assert.equal(p.init.headers["Content-Encoding"], "aes128gcm");
  assert.equal(p.init.headers["Content-Type"], "application/octet-stream");
  assert.ok(Number(p.init.headers.TTL) > 0);
  assert.equal(p.init.headers.Urgency, "high");

  await verifyVapid(p.init.headers.Authorization, endpoint, ENV.VAPID_PUBLIC_KEY, ENV.VAPID_SUBJECT);

  const payload = JSON.parse(await decryptPush(p.init.body, receiver));
  assert.equal(payload.title, "جلسه");
  assert.equal(payload.body, "ساعت ۱۰ جلسه داری");
  assert.equal(payload.noteId, noteId);
  assert.equal(payload.url, "./?open=" + encodeURIComponent(noteId));
  assert.equal(payload.tag, "jotty-reminder-note:" + noteId);

  const stored = JSON.parse(await ENV.JOTTY_PUSH_KV.get("client:" + clientId));
  assert.ok(stored.sent["note:" + noteId + ":" + dueAt], "sent map marks delivered reminder");
});

await test("cron is idle right after: no duplicate push, no KV writes", async () => {
  pushes.length = 0;
  const puts = ENV.JOTTY_PUSH_KV.puts;
  const summary = await runScheduled(ENV, Date.now());
  assert.equal(summary.sent, 0);
  assert.equal(pushes.length, 0);
  assert.equal(ENV.JOTTY_PUSH_KV.puts, puts);
});

await test("completing a reminder and syncing removes it from KV; sent entry is pruned", async () => {
  const puts = ENV.JOTTY_PUSH_KV.puts;
  const res = await call("/reminders/sync", {
    body: {
      clientId,
      clientToken,
      reminders: [{ id: "note:future", title: "بعداً", body: "یادآور آینده", dueAt: futureAt, noteId: "future" }],
    },
  });
  const d = await res.json();
  assert.equal(d.unchanged, false);
  assert.equal(ENV.JOTTY_PUSH_KV.puts, puts + 1);
  const stored = JSON.parse(await ENV.JOTTY_PUSH_KV.get("client:" + clientId));
  assert.equal(stored.reminders.length, 1);
  assert.deepEqual(Object.keys(stored.sent), []);
});

await test("POST /test delivers a real push now and reports the push service HTTP status", async () => {
  pushes.length = 0;
  pushStatus = 201;
  const res = await call("/test", { body: { clientId, clientToken } });
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.status, 201);
  const payload = JSON.parse(await decryptPush(pushes[0].init.body, receiver));
  assert.equal(payload.tag, "jotty-test");
  assert.match(payload.body, /اعلان آزمایشی/);

  pushStatus = 400;
  const res2 = await call("/test", { body: { clientId, clientToken } });
  const d2 = await res2.json();
  assert.equal(d2.ok, false);
  assert.equal(d2.status, 400);
  pushStatus = 201;
});

await test("410 Gone from the push service deletes the client and index entry", async () => {
  pushStatus = 410;
  pushes.length = 0;
  // due reminder to trigger a send attempt
  await call("/reminders/sync", {
    body: {
      clientId,
      clientToken,
      reminders: [{ id: "note:gone", title: "x", body: "y", dueAt: Date.now() - 1000, noteId: "gone" }],
    },
  });
  const summary = await runScheduled(ENV, Date.now());
  assert.equal(summary.removed, 1);
  assert.equal(await ENV.JOTTY_PUSH_KV.get("client:" + clientId), null);
  assert.deepEqual(JSON.parse(await ENV.JOTTY_PUSH_KV.get("clients:index")), []);
  pushStatus = 201;
});

await test("unsubscribe removes client from KV and index (with token auth)", async () => {
  const cid = "bbbbbbbb-1111-4222-8333-000000000000";
  const tok = b64uEncode(rnd(32));
  const recv2 = await makeReceiver();
  await call("/subscribe", {
    body: {
      clientId: cid,
      clientToken: tok,
      subscription: { endpoint, keys: { p256dh: recv2.p256dh, auth: recv2.auth } },
    },
  });
  const bad = await call("/unsubscribe", { body: { clientId: cid, clientToken: b64uEncode(rnd(32)) } });
  assert.equal(bad.status, 403);
  const ok = await call("/unsubscribe", { body: { clientId: cid, clientToken: tok } });
  assert.equal(ok.status, 200);
  assert.equal(await ENV.JOTTY_PUSH_KV.get("client:" + cid), null);
  assert.deepEqual(JSON.parse(await ENV.JOTTY_PUSH_KV.get("clients:index")), []);
});

await test("sendWebPush keeps oversized payloads under the 4096-octet push limit", async () => {
  pushes.length = 0;
  const recv3 = await makeReceiver();
  await sendWebPush(
    ENV,
    { endpoint, keys: { p256dh: recv3.p256dh, auth: recv3.auth } },
    { title: "t", body: "ب".repeat(5000), tag: "big", noteId: null, url: "./" },
  );
  const body = pushes[0].init.body;
  assert.ok(body.length + 86 <= 4096 + 86, "ciphertext bounded");
  assert.ok(body.length <= 4096, "request body ≤ 4096 octets (body includes header)");
  const payload = JSON.parse(await decryptPush(body, recv3));
  assert.ok(payload.body.length > 0);
});

/* ------------------------------------------------------------------ */
/* 3. Anonymous analytics (D1)                                          */
/* ------------------------------------------------------------------ */

console.log("\nAnalytics + admin panel (fake D1 backed by SQLite)");

const anClient = "cccccccc-1111-4222-8333-000000000001";
const anClient2 = "cccccccc-1111-4222-8333-000000000002";

await test("POST /analytics/event upserts device and inserts only allow-listed events", async () => {
  const res = await call("/analytics/event", {
    body: {
      clientId: anClient,
      platform: "ios",
      installed: true,
      lang: "fa",
      appVersion: "2.8.0",
      pushEnabled: true,
      modelsDownloaded: ["en-fa", "fa", "en-fa", "bad model!", 42],
      counts: { notes: 7, tasksOpen: 2, tasksDone: 5, remindersActive: 1 },
      events: [
        { name: "app_open" },
        { name: "recording_saved", meta: { model: "en-fa", lang: "fa" } },
        { name: "note_created", meta: { model: "en-fa", text: "این متن محرمانه نباید ذخیره شود", note: "x" } },
        { name: "hack_attempt" },
        { name: "task_created", meta: { text: "secret task title" } },
      ],
      noteText: "متن کامل یادداشت کاربر",
      title: "عنوان یادداشت",
    },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const data = await res.json();
  assert.deepEqual(data, { ok: true, accepted: 4 });

  const dev = await ENV.ANALYTICS_DB.prepare("SELECT * FROM devices WHERE client_id = ?").bind(anClient).first();
  assert.equal(dev.platform, "ios");
  assert.equal(dev.installed, 1);
  assert.equal(dev.lang, "fa");
  assert.equal(dev.app_version, "2.8.0");
  assert.equal(dev.push_enabled, 1);
  assert.equal(dev.models_downloaded, JSON.stringify(["en-fa", "fa"]));
  assert.equal(dev.notes_count, 7);
  assert.equal(dev.tasks_open, 2);
  assert.equal(dev.tasks_done, 5);
  assert.equal(dev.reminders_active, 1);

  const events = (await ENV.ANALYTICS_DB.prepare("SELECT * FROM events WHERE client_id = ? ORDER BY id").bind(anClient).all()).results;
  assert.equal(events.length, 4);
  assert.deepEqual(events.map((e) => e.event_name), ["app_open", "recording_saved", "note_created", "task_created"]);
  assert.equal(events[1].meta, JSON.stringify({ model: "en-fa", lang: "fa" }));
  // free text in meta is stripped; unknown fields never reach the database
  assert.equal(events[2].meta, JSON.stringify({ model: "en-fa" }));
  assert.equal(events[3].meta, null);
  const dump = JSON.stringify(events) + JSON.stringify(dev);
  assert.ok(!dump.includes("محرمانه") && !dump.includes("یادداشت کاربر") && !dump.includes("secret task title"));
  assert.match(events[0].day, /^\d{4}-\d{2}-\d{2}$/);
});

await test("POST /analytics/event updates existing device without changing first_seen_at; caps 20 events", async () => {
  const before = await ENV.ANALYTICS_DB.prepare("SELECT first_seen_at FROM devices WHERE client_id = ?").bind(anClient).first();
  const many = [];
  for (let i = 0; i < 30; i++) many.push({ name: "app_open" });
  const res = await call("/analytics/event", {
    body: {
      clientId: anClient,
      platform: "ios",
      installed: false,
      lang: "en",
      appVersion: "2.8.0",
      pushEnabled: false,
      modelsDownloaded: ["en-fa"],
      counts: { notes: 9, tasksOpen: 1, tasksDone: 6, remindersActive: 0 },
      events: many,
    },
  });
  const data = await res.json();
  assert.equal(data.accepted, 20);
  const dev = await ENV.ANALYTICS_DB.prepare("SELECT * FROM devices WHERE client_id = ?").bind(anClient).first();
  assert.equal(dev.first_seen_at, before.first_seen_at);
  assert.equal(dev.lang, "en");
  assert.equal(dev.push_enabled, 0);
  assert.equal(dev.notes_count, 9);
});

await test("POST /analytics/event rejects unknown clientId / bad body / oversized body", async () => {
  const bad1 = await call("/analytics/event", { body: { clientId: "x", events: [] } });
  assert.equal(bad1.status, 400);
  const bad2 = await call("/analytics/event", { body: { clientId: anClient, pad: "x".repeat(9000) } });
  assert.equal(bad2.status, 400);
});

await test("GET /analytics/event is 405; disallowed origin gets no CORS header", async () => {
  const r = await call("/analytics/event", { method: "GET", origin: null });
  assert.equal(r.status, 405);
  const evil = await call("/analytics/event", {
    body: {
      clientId: "cccccccc-1111-4222-8333-000000000099",
      platform: "desktop",
      installed: false,
      lang: "en",
      appVersion: "2.8.0",
      pushEnabled: false,
      modelsDownloaded: [],
      counts: { notes: 1, tasksOpen: 0, tasksDone: 0, remindersActive: 0 },
      events: [{ name: "app_open" }],
    },
    origin: "https://evil.example",
  });
  assert.equal(evil.status, 200);
  assert.equal(evil.headers.get("Access-Control-Allow-Origin"), null);
});

/* ------------------------------------------------------------------ */
/* 4. Admin auth + panel                                                */
/* ------------------------------------------------------------------ */

function cookieCall(pathName, { method = "GET", body, cookie, origin = null, ip } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers["Cookie"] = cookie;
  if (origin) headers["Origin"] = origin;
  if (ip) headers["CF-Connecting-IP"] = ip;
  const req = new Request("https://jotty-push.example.workers.dev" + pathName, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return worker.fetch(req, ENV);
}

let adminCookie = "";

await test("GET /admin serves the login view with strict security headers", async () => {
  const res = await cookieCall("/admin");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Type"), /text\/html/);
  assert.equal(res.headers.get("X-Frame-Options"), "DENY");
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.match(res.headers.get("Content-Security-Policy"), /default-src 'none'/);
  assert.match(res.headers.get("Content-Security-Policy"), /frame-ancestors 'none'/);
  const html = await res.text();
  assert.match(html, /data-authed="0"/);
  assert.match(html, /پنل ادمین Jotty/);
  assert.match(html, /login-form/);
});

await test("admin API is closed without a session cookie (401)", async () => {
  for (const [p, method] of [
    ["/admin/api/stats", "GET"],
    ["/admin/api/broadcasts", "GET"],
    ["/admin/api/broadcast/preview", "POST"],
    ["/admin/api/broadcast", "POST"],
  ]) {
    const res = await cookieCall(p, { method, body: method === "POST" ? {} : undefined });
    assert.equal(res.status, 401, p + " must be 401 without cookie");
  }
});

await test("POST /admin/login: wrong password 401, right password sets HttpOnly Secure SameSite=Strict cookie", async () => {
  const wrong = await cookieCall("/admin/login", { method: "POST", body: { password: "nope" } });
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).ok, false);

  const ok = await cookieCall("/admin/login", { method: "POST", body: { password: ADMIN_TEST_PASSWORD } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).ok, true);
  const setCookie = ok.headers.get("Set-Cookie") || "";
  assert.match(setCookie, /^jotty_admin=v1\.\d+\.[A-Za-z0-9_-]+; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800$/);
  adminCookie = setCookie.split(";")[0];

  // tampered token is rejected
  const tampered = await cookieCall("/admin/api/stats", { cookie: adminCookie.slice(0, -2) + "xx" });
  assert.notEqual(tampered.status, 200);

  const html = await cookieCall("/admin", { cookie: adminCookie });
  assert.match(await html.text(), /data-authed="1"/);
});

await test("POST /admin/login rate-limits repeated failures (429 after 5)", async () => {
  const ip = "203.0.113.77";
  for (let i = 0; i < 5; i++) {
    const r = await cookieCall("/admin/login", { method: "POST", body: { password: "wrong" + i }, ip });
    assert.equal(r.status, 401);
  }
  const blocked = await cookieCall("/admin/login", {
    method: "POST",
    body: { password: ADMIN_TEST_PASSWORD },
    ip,
  });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
});

await test("POST /admin/login rejects cross-origin requests (403)", async () => {
  const res = await cookieCall("/admin/login", {
    method: "POST",
    body: { password: ADMIN_TEST_PASSWORD },
    origin: "https://evil.example",
    ip: "203.0.113.78",
  });
  assert.equal(res.status, 403);
});

/* ------------------------------------------------------------------ */
/* 5. Admin stats                                                       */
/* ------------------------------------------------------------------ */

await test("GET /admin/api/stats returns KPIs, breakdowns, usage and 14-day trend", async () => {
  const res = await cookieCall("/admin/api/stats", { cookie: adminCookie });
  assert.equal(res.status, 200);
  const s = await res.json();
  assert.equal(s.ok, true);
  assert.equal(s.kpi.devices, 2);
  assert.equal(s.kpi.pushSubscribers, 0);
  assert.equal(s.kpi.dau, 2);
  assert.equal(s.languages.en, 2);
  assert.equal(s.languages.fa, 0);
  assert.equal(s.platforms.ios, 1);
  assert.equal(s.platforms.desktop, 1);
  assert.equal(s.trend.length, 14);
  assert.equal(s.trend[13].day, new Date().toISOString().slice(0, 10));
  assert.ok(s.trend[13].active >= 2);
  assert.equal(s.usage.total.app_open, 22);
  assert.equal(s.usage.total.recording_saved, 1);
  assert.equal(s.usage.today.app_open, 22);
  assert.deepEqual(s.models, [{ model: "en-fa", count: 1 }]);
  assert.deepEqual(s.versions, [{ version: "2.8.0", count: 2 }]);
});

/* ------------------------------------------------------------------ */
/* 6. Broadcast push                                                    */
/* ------------------------------------------------------------------ */

// three subscribers with different platforms / languages, plus D1 device rows
const subIds = [
  "dddddddd-1111-4222-8333-000000000001", // fa + ios (3rd event count irrelevant)
  "dddddddd-1111-4222-8333-000000000002", // en + ios
  "dddddddd-1111-4222-8333-000000000003", // fa + android
];
const subReceivers = {};
const subTokens = {};

for (let i = 0; i < subIds.length; i++) {
  const id = subIds[i];
  const recv = await makeReceiver();
  subReceivers[id] = recv;
  subTokens[id] = b64uEncode(rnd(32));
  const sub = await call("/subscribe", {
    body: {
      clientId: id,
      clientToken: subTokens[id],
      subscription: { endpoint, keys: { p256dh: recv.p256dh, auth: recv.auth } },
    },
  });
  assert.equal(sub.status, 200);
  await call("/analytics/event", {
    body: {
      clientId: id,
      platform: i === 2 ? "android" : "ios",
      installed: true,
      lang: i === 1 ? "en" : "fa",
      appVersion: "2.8.0",
      pushEnabled: true,
      modelsDownloaded: ["en-fa"],
      counts: { notes: i, tasksOpen: 0, tasksDone: 0, remindersActive: 0 },
      events: [{ name: "push_enabled" }],
    },
  });
}

await test("POST /admin/api/broadcast/preview counts subscribers by lang/platform filter", async () => {
  const all = await cookieCall("/admin/api/broadcast/preview", {
    method: "POST",
    body: { filterLang: "all", filterPlatform: "all" },
    cookie: adminCookie,
  });
  assert.equal((await all.json()).targeted, 3);

  const fa = await cookieCall("/admin/api/broadcast/preview", {
    method: "POST",
    body: { filterLang: "fa", filterPlatform: "all" },
    cookie: adminCookie,
  });
  const faJson = await fa.json();
  assert.equal(faJson.targeted, 2);
  assert.equal(faJson.excluded, 1);

  const faIos = await cookieCall("/admin/api/broadcast/preview", {
    method: "POST",
    body: { filterLang: "fa", filterPlatform: "ios" },
    cookie: adminCookie,
  });
  assert.equal((await faIos.json()).targeted, 1);
});

await test("POST /admin/api/broadcast sends filtered push, records history, decrypts payload", async () => {
  pushes.length = 0;
  pushStatus = 201;
  const res = await cookieCall("/admin/api/broadcast", {
    method: "POST",
    body: {
      title: "نسخهٔ جدید Jotty",
      body: "نسخهٔ ۲٫۸٫۰ با پنل ادمین آمد!",
      url: "./",
      filterLang: "fa",
      filterPlatform: "ios",
    },
    cookie: adminCookie,
  });
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.ok, true);
  assert.equal(d.done, true);
  assert.equal(d.totalTargeted, 1);
  assert.equal(d.sentOk, 1);
  assert.equal(d.sentFailed, 0);
  assert.equal(d.expiredRemoved, 0);
  assert.equal(pushes.length, 1);

  const payload = JSON.parse(await decryptPush(pushes[0].init.body, subReceivers[subIds[0]]));
  assert.equal(payload.title, "نسخهٔ جدید Jotty");
  assert.equal(payload.body, "نسخهٔ ۲٫۸٫۰ با پنل ادمین آمد!");
  assert.equal(payload.tag, "jotty-broadcast-" + d.broadcastId);
  assert.equal(payload.url, "./");

  const hist = await cookieCall("/admin/api/broadcasts", { cookie: adminCookie });
  const list = (await hist.json()).broadcasts;
  assert.equal(list.length, 1);
  assert.equal(list[0].title, "نسخهٔ جدید Jotty");
  assert.equal(list[0].filterLang, "fa");
  assert.equal(list[0].filterPlatform, "ios");
  assert.equal(list[0].totalTargeted, 1);
  assert.equal(list[0].sentOk, 1);
  assert.ok(list[0].createdAt > 0);
});

await test("POST /admin/api/broadcast rejects empty title/body and sanitizes url", async () => {
  const bad = await cookieCall("/admin/api/broadcast", {
    method: "POST",
    body: { title: "", body: "x" },
    cookie: adminCookie,
  });
  assert.equal(bad.status, 400);

  pushes.length = 0;
  pushStatus = 201;
  const res = await cookieCall("/admin/api/broadcast", {
    method: "POST",
    body: {
      title: "لینک",
      body: "متن",
      url: "javascript:alert(1)",
      filterLang: "all",
      filterPlatform: "android",
    },
    cookie: adminCookie,
  });
  const d = await res.json();
  assert.equal(d.sentOk, 1);
  const payload = JSON.parse(await decryptPush(pushes[0].init.body, subReceivers[subIds[2]]));
  assert.equal(payload.url, "./");
});

await test("broadcast removes 404/410 subscriptions from KV and D1 (push_enabled=0)", async () => {
  pushes.length = 0;
  pushStatus = 410;
  const res = await cookieCall("/admin/api/broadcast", {
    method: "POST",
    body: { title: "پاک‌سازی", body: "تست ۴۱۰", filterLang: "all", filterPlatform: "ios" },
    cookie: adminCookie,
  });
  const d = await res.json();
  assert.equal(d.expiredRemoved, 2);
  assert.equal(d.sentOk, 0);
  assert.equal(await ENV.JOTTY_PUSH_KV.get("client:" + subIds[0]), null);
  assert.equal(await ENV.JOTTY_PUSH_KV.get("client:" + subIds[1]), null);
  const dev = await ENV.ANALYTICS_DB.prepare("SELECT push_enabled FROM devices WHERE client_id = ?").bind(subIds[0]).first();
  assert.equal(dev.push_enabled, 0);
  // the android client (not targeted this round) is untouched
  assert.ok(await ENV.JOTTY_PUSH_KV.get("client:" + subIds[2]));
  pushStatus = 201;
});

await test("large broadcast is paginated in safe batches and completes across calls", async () => {
  // recreate 11 fresh subscribers (plus the remaining android one = 12 in the index)
  const extraIds = [];
  for (let i = 0; i < 11; i++) {
    const id = "eeeeeeee-1111-4222-8333-0000000000" + String(i).padStart(2, "0");
    const recv = await makeReceiver();
    extraIds.push({ id, recv });
    const sub = await call("/subscribe", {
      body: {
        clientId: id,
        clientToken: b64uEncode(rnd(32)),
        subscription: { endpoint, keys: { p256dh: recv.p256dh, auth: recv.auth } },
      },
    });
    assert.equal(sub.status, 200);
  }
  pushes.length = 0;
  pushStatus = 201;
  let res = await cookieCall("/admin/api/broadcast", {
    method: "POST",
    body: { title: "دسته‌ای", body: "ارسال دسته‌ای", filterLang: "all", filterPlatform: "all" },
    cookie: adminCookie,
  });
  let d = await res.json();
  // 11 new + 1 remaining android subscriber + 2 stale index entries from the 410 round
  assert.equal(d.totalTargeted, 14);
  assert.equal(d.done, false);
  assert.equal(d.cursor, 10);
  assert.equal(d.sentOk, 8);
  assert.equal(d.expiredRemoved, 2);
  assert.equal(d.remaining, 4);
  assert.equal(pushes.length, 8); // 2 stale index entries are dropped without a send

  res = await cookieCall("/admin/api/broadcast", {
    method: "POST",
    body: { broadcastId: d.broadcastId, cursor: d.cursor },
    cookie: adminCookie,
  });
  d = await res.json();
  assert.equal(d.done, true);
  assert.equal(d.sentOk, 12);
  assert.equal(d.expiredRemoved, 2);
  assert.equal(d.processed, 4);
  assert.equal(pushes.length, 12);

  const hist = await cookieCall("/admin/api/broadcasts", { cookie: adminCookie });
  const list = (await hist.json()).broadcasts;
  assert.equal(list[0].sentOk, 12);
  assert.equal(list[0].totalTargeted, 14);
  assert.equal(list[0].expiredRemoved, 2);
});

await test("POST /admin/logout clears the session cookie", async () => {
  const res = await cookieCall("/admin/logout", { method: "POST", body: {} });
  assert.equal(res.status, 200);
  const sc = res.headers.get("Set-Cookie") || "";
  assert.match(sc, /jotty_admin=; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=0/);
});

globalThis.fetch = realFetch;

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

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
import worker, {
  encryptPayload,
  sendWebPush,
  runScheduled,
  getVapidPublicKey,
} from "./worker.js";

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
    VAPID_PUBLIC_KEY: b64uEncode(pubRaw),
    VAPID_PRIVATE_JWK: JSON.stringify(privJwk),
    VAPID_SUBJECT: "https://amiralysaleh.github.io/jotty/",
    ALLOWED_ORIGINS: "https://amiralysaleh.github.io",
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
  assert.deepEqual(await h.json(), { ok: true, service: "jotty-push", version: "1.0.0" });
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

globalThis.fetch = realFetch;

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

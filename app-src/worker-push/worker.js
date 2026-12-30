/**
 * Jotty Push Worker — Cloudflare Worker (Free plan)
 * -------------------------------------------------
 * 1) Web Push (RFC 8030) with aes128gcm payload encryption (RFC 8291 / RFC 8188)
 *    and VAPID JWT ES256 (RFC 8292), implemented purely with the Web Crypto API
 *    (no npm dependencies) so it runs on Cloudflare Workers as-is and is
 *    compatible with Apple Push (web.push.apple.com), FCM and Mozilla autopush.
 * 2) Anonymous, aggregate-only usage analytics stored in Cloudflare D1
 *    (database `jotty-analytics`, bound as ANALYTICS_DB). No note text, titles,
 *    task text or audio ever reaches the server.
 * 3) Password-protected admin panel at /admin (session cookie: HttpOnly;
 *    Secure; SameSite=Strict, HMAC-SHA256 signed) with a stats dashboard and
 *    broadcast push (filter by language / platform, delivery history).
 *
 * Bindings / variables (configure in Cloudflare dashboard → Worker → Settings):
 *   KV namespace  JOTTY_PUSH_KV      (binding name: JOTTY_PUSH_KV)
 *   D1 database   ANALYTICS_DB       (binding name: ANALYTICS_DB)
 *   VAPID_PUBLIC_KEY  (plaintext)    base64url uncompressed P-256 point (65 bytes)
 *   VAPID_SUBJECT     (plaintext)    mailto:... or https://...
 *   VAPID_PRIVATE_JWK (secret!)      JSON Web Key of the P-256 private key
 *   ALLOWED_ORIGINS   (plaintext)    comma separated list, e.g. https://amiralysaleh.github.io
 *   ADMIN_PASSWORD_HASH (secret!)    pbkdf2-sha256$<iterations>$<salt b64url>$<hash b64url>
 *   ADMIN_SESSION_SECRET (secret!)   random 32-byte base64url string (session HMAC key)
 * Cron trigger: * * * * * (every minute)
 *
 * KV layout (kept tiny to stay inside the free tier: 100k reads / 1k writes per day):
 *   clients:index        -> JSON array of clientIds   (cron reads this instead of KV list)
 *   client:<clientId>    -> { clientId, tokenHash, subscription, reminders, sent, ... }
 * The cron only writes when a reminder was actually delivered or a subscription was removed.
 *
 * No secret is ever returned by any endpoint.
 */

import { ADMIN_HTML } from "./admin-page.js";

const SERVICE = "jotty-push";
const VERSION = "2.0.0";
const CLIENT_PREFIX = "client:";
const INDEX_KEY = "clients:index";
const RECORD_SIZE = 4096;
/** RFC 8291 §4: at most 3993 octets of plaintext for a 4096-octet push payload */
const MAX_PAYLOAD_BYTES = 3800;
const MAX_REMINDERS = 100;
const SENT_KEEP_LIMIT = 1000;
const DEFAULT_SUBJECT = "https://amiralysaleh.github.io/jotty/";
const DEFAULT_ORIGINS = "https://amiralysaleh.github.io";

/* ---- analytics / admin constants ---- */
const ANALYTICS_EVENTS = [
  "app_open",
  "app_install",
  "recording_saved",
  "note_created",
  "task_created",
  "task_completed",
  "reminder_created",
  "model_downloaded",
  "lang_switched",
  "push_enabled",
  "push_disabled",
];
const ANALYTICS_EVENT_SET = new Set(ANALYTICS_EVENTS);
const ANALYTICS_PLATFORMS = new Set(["ios", "android", "desktop", "other"]);
const ANALYTICS_LANGS = new Set(["fa", "en"]);
const META_VALUE_RE = /^[A-Za-z0-9._-]{1,24}$/;
const MAX_ANALYTICS_BODY = 8192;
const MAX_EVENTS_PER_REQUEST = 20;
const SESSION_COOKIE = "jotty_admin";
const SESSION_TTL_SEC = 604800; // 7 days
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const BROADCAST_BATCH = 10;
const ADMIN_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const enc = new TextEncoder();

/* ------------------------------------------------------------------ */
/* Encoding helpers                                                    */
/* ------------------------------------------------------------------ */

function b64uEncode(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64uDecode(str) {
  const s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(str) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(str));
  const bytes = new Uint8Array(d);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, dataBytes);
  return new Uint8Array(sig);
}

/* ------------------------------------------------------------------ */
/* RFC 8291 (aes128gcm) payload encryption                              */
/* ------------------------------------------------------------------ */

/**
 * Encrypts a payload for one Web Push subscription.
 * @param {Uint8Array} payloadBytes plaintext bytes
 * @param {{ p256dh: string, auth: string }} keys subscription keys (base64url)
 * @param {{ asPrivateJwk?: object, asPublic?: string, salt?: string, now?: number }} [opts]
 *        optional deterministic inputs (used by the local RFC 8291 test vector)
 * @returns {Promise<Uint8Array>} full aes128gcm request body (header + ciphertext)
 */
export async function encryptPayload(payloadBytes, keys, opts = {}) {
  if (!keys || typeof keys.p256dh !== "string" || typeof keys.auth !== "string") {
    throw new Error("subscription keys missing");
  }
  const uaPublic = b64uDecode(keys.p256dh);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) throw new Error("invalid p256dh");
  const authSecret = b64uDecode(keys.auth);
  if (authSecret.length !== 16) throw new Error("invalid auth secret");

  let asPrivate;
  let asPublic;
  if (opts.asPrivateJwk && opts.asPublic) {
    asPrivate = await crypto.subtle.importKey(
      "jwk",
      opts.asPrivateJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveBits"],
    );
    asPublic = b64uDecode(opts.asPublic);
  } else {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ]);
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  }

  const uaKey = await crypto.subtle.importKey(
    "raw",
    uaPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPrivate, 256),
  );

  // RFC 8291 §3.4 — combine ECDH + auth secret
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(enc.encode("WebPush: info"), new Uint8Array([0]), uaPublic, asPublic);
  const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([1])));

  // RFC 8188 — content encryption key + nonce
  const salt = opts.salt ? b64uDecode(opts.salt) : crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cekFull = await hmacSha256(
    prk,
    concatBytes(enc.encode("Content-Encoding: aes128gcm"), new Uint8Array([0, 1])),
  );
  const cek = cekFull.slice(0, 16);
  const nonceFull = await hmacSha256(
    prk,
    concatBytes(enc.encode("Content-Encoding: nonce"), new Uint8Array([0, 1])),
  );
  const nonce = nonceFull.slice(0, 12);

  // aes128gcm header: salt(16) || rs(4, big-endian) || idlen(1) || keyid(65)
  const rs = new Uint8Array([
    (RECORD_SIZE >>> 24) & 0xff,
    (RECORD_SIZE >>> 16) & 0xff,
    (RECORD_SIZE >>> 8) & 0xff,
    RECORD_SIZE & 0xff,
  ]);
  const header = concatBytes(salt, rs, new Uint8Array([asPublic.length]), asPublic);

  // single record: plaintext || 0x02
  const plaintext = concatBytes(payloadBytes, new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  // RFC 8188 §2: the additional data passed to AEAD_AES_128_GCM is zero-length
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plaintext),
  );
  return concatBytes(header, ciphertext);
}

/* ------------------------------------------------------------------ */
/* RFC 8292 — VAPID (ES256 JWT)                                         */
/* ------------------------------------------------------------------ */

export function getVapidPublicKey(env) {
  if (typeof env.VAPID_PUBLIC_KEY === "string" && env.VAPID_PUBLIC_KEY.trim()) {
    return env.VAPID_PUBLIC_KEY.trim();
  }
  const jwk = getVapidPrivateJwk(env);
  return b64uEncode(concatBytes(new Uint8Array([0x04]), b64uDecode(jwk.x), b64uDecode(jwk.y)));
}

function getVapidPrivateJwk(env) {
  const raw = env.VAPID_PRIVATE_JWK;
  if (!raw) throw new Error("VAPID_PRIVATE_JWK is not configured");
  const jwk = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.d || !jwk.x || !jwk.y) {
    throw new Error("VAPID_PRIVATE_JWK is not a P-256 private JWK");
  }
  return jwk;
}

/**
 * Builds the VAPID Authorization header for one push endpoint.
 * @returns {Promise<string>} "vapid t=<jwt>, k=<publicKey>"
 */
export async function vapidAuthorization(env, endpoint, nowMs = Date.now()) {
  const publicKey = getVapidPublicKey(env);
  const jwk = getVapidPrivateJwk(env);
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const audience = new URL(endpoint).origin;
  const exp = Math.floor(nowMs / 1000) + 12 * 3600; // RFC 8292: max 24h
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64uEncode(
    enc.encode(
      JSON.stringify({
        aud: audience,
        exp,
        sub: (env.VAPID_SUBJECT && String(env.VAPID_SUBJECT).trim()) || DEFAULT_SUBJECT,
      }),
    ),
  );
  const signingInput = `${header}.${claims}`;
  // WebCrypto ECDSA sign returns the raw 64-byte r||s (JWS ES256) signature
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(signingInput)),
  );
  const jwt = `${signingInput}.${b64uEncode(sig)}`;
  return `vapid t=${jwt}, k=${publicKey}`;
}

/* ------------------------------------------------------------------ */
/* Push delivery                                                        */
/* ------------------------------------------------------------------ */

function fitPayload(payload) {
  // Keep the JSON payload below the RFC 8291 plaintext limit.
  const copy = { ...payload };
  let bytes = enc.encode(JSON.stringify(copy));
  if (bytes.length <= MAX_PAYLOAD_BYTES) return bytes;
  copy.body = String(copy.body || "").slice(0, 600);
  bytes = enc.encode(JSON.stringify(copy));
  while (bytes.length > MAX_PAYLOAD_BYTES && copy.body.length > 0) {
    copy.body = copy.body.slice(0, Math.max(0, copy.body.length - 100));
    bytes = enc.encode(JSON.stringify(copy));
  }
  return bytes;
}

/**
 * Sends one real Web Push message.
 * @returns {Promise<{ ok: boolean, status: number, text: string }>}
 */
export async function sendWebPush(env, subscription, payload, opts = {}) {
  const endpoint = subscription && subscription.endpoint;
  if (typeof endpoint !== "string" || !/^https:\/\//i.test(endpoint) || endpoint.length > 1500) {
    throw new Error("invalid subscription endpoint");
  }
  const bytes = fitPayload(payload);
  const body = await encryptPayload(bytes, subscription.keys, opts);
  const now = opts.now ?? Date.now();
  const authorization = await vapidAuthorization(env, endpoint, now);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(opts.ttl ?? 86400),
      Urgency: opts.urgency || "high",
      Authorization: authorization,
    },
    body,
  });
  let text = "";
  try {
    text = await res.text();
  } catch {
    /* ignore */
  }
  return { ok: res.ok, status: res.status, text: String(text).slice(0, 300) };
}

/* ------------------------------------------------------------------ */
/* KV helpers                                                           */
/* ------------------------------------------------------------------ */

function validClientId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(id);
}

function validClientToken(t) {
  return typeof t === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(t);
}

async function loadClient(env, clientId) {
  const raw = await env.JOTTY_PUSH_KV.get(CLIENT_PREFIX + clientId, "text");
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" ? obj : null;
  } catch {
    return null;
  }
}

async function saveClient(env, client) {
  await env.JOTTY_PUSH_KV.put(CLIENT_PREFIX + client.clientId, JSON.stringify(client));
}

async function readIndex(env) {
  const raw = await env.JOTTY_PUSH_KV.get(INDEX_KEY, "text");
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

async function writeIndex(env, ids) {
  await env.JOTTY_PUSH_KV.put(INDEX_KEY, JSON.stringify([...new Set(ids)]));
}

function sanitizeSubscription(sub) {
  if (!sub || typeof sub !== "object") return null;
  const endpoint = sub.endpoint;
  const keys = sub.keys;
  if (typeof endpoint !== "string" || !/^https:\/\//i.test(endpoint) || endpoint.length > 1500) return null;
  if (!keys || typeof keys.p256dh !== "string" || typeof keys.auth !== "string") return null;
  try {
    const p256 = b64uDecode(keys.p256dh);
    const auth = b64uDecode(keys.auth);
    if (p256.length !== 65 || p256[0] !== 0x04) return null;
    if (auth.length !== 16) return null;
  } catch {
    return null;
  }
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

function sanitizeReminders(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const id = String(r.id ?? "").slice(0, 120);
    const dueAt = Number(r.dueAt);
    if (!id || !Number.isFinite(dueAt) || dueAt < 0) continue;
    const key = `${id}:${dueAt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      title: String(r.title ?? "").trim().slice(0, 140) || "یادآور Jotty",
      body: String(r.body ?? "").trim().slice(0, 600) || "یادآور Jotty",
      dueAt,
      noteId: typeof r.noteId === "string" && r.noteId ? r.noteId.slice(0, 120) : null,
    });
    if (out.length >= MAX_REMINDERS) break;
  }
  return out;
}

function reminderKey(r) {
  return `${r.id}:${r.dueAt}`;
}

function pruneSent(sent, reminders) {
  const keys = new Set(reminders.map(reminderKey));
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(sent || {})) {
    if (keys.has(k) && count < SENT_KEEP_LIMIT) {
      out[k] = v;
      count++;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* CORS                                                                 */
/* ------------------------------------------------------------------ */

function isAllowedOrigin(origin, env) {
  if (!origin) return false;
  const list = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.includes(origin)) return true;
  // local development / tests (http://localhost:*, http://127.0.0.1:*)
  try {
    const u = new URL(origin);
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return true;
  } catch {
    /* ignore */
  }
  return false;
}

function corsHeaders(origin, env) {
  const h = {};
  if (origin && isAllowedOrigin(origin, env)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Vary"] = "Origin";
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

function jsonResponse(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": ADMIN_CSP,
    },
  });
}

/* ------------------------------------------------------------------ */
/* Route handlers                                                       */
/* ------------------------------------------------------------------ */

async function readJsonBody(request) {
  try {
    const data = await request.json();
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

async function readJsonBodyLimited(request, maxBytes) {
  try {
    const len = Number(request.headers.get("Content-Length") || 0);
    if (Number.isFinite(len) && len > maxBytes) return null;
    const text = await request.text();
    if (text.length > maxBytes) return null;
    const data = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

async function authorizeClient(env, body) {
  if (!body || !validClientId(body.clientId) || !validClientToken(body.clientToken)) {
    return { error: "bad_request" };
  }
  const client = await loadClient(env, body.clientId);
  if (!client) return { error: "not_registered" };
  const hash = await sha256Hex(body.clientToken);
  if (!timingSafeEqualStr(hash, client.tokenHash || "")) return { error: "forbidden" };
  return { client };
}

async function handleSubscribe(env, body, now) {
  if (!body || !validClientId(body.clientId) || !validClientToken(body.clientToken)) {
    return jsonResponse({ ok: false, error: "bad_request" }, 400);
  }
  const subscription = sanitizeSubscription(body.subscription);
  if (!subscription) return jsonResponse({ ok: false, error: "bad_subscription" }, 400);

  const tokenHash = await sha256Hex(body.clientToken);
  const existing = await loadClient(env, body.clientId);
  if (existing && existing.tokenHash && !timingSafeEqualStr(existing.tokenHash, tokenHash)) {
    return jsonResponse({ ok: false, error: "forbidden" }, 403);
  }
  const client = {
    clientId: body.clientId,
    tokenHash,
    subscription,
    reminders: Array.isArray(existing?.reminders) ? existing.reminders : [],
    sent: existing?.sent && typeof existing.sent === "object" ? existing.sent : {},
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  await saveClient(env, client);

  const index = await readIndex(env);
  if (!index.includes(body.clientId)) {
    await writeIndex(env, [...index, body.clientId]);
  }
  return jsonResponse({ ok: true, clientId: body.clientId, updatedAt: now }, 200);
}

async function handleUnsubscribe(env, body, now) {
  const auth = await authorizeClient(env, body);
  if (auth.error) {
    const status = auth.error === "forbidden" ? 403 : auth.error === "bad_request" ? 400 : 404;
    return jsonResponse({ ok: false, error: auth.error }, status);
  }
  await env.JOTTY_PUSH_KV.delete(CLIENT_PREFIX + body.clientId);
  const index = await readIndex(env);
  if (index.includes(body.clientId)) {
    await writeIndex(
      env,
      index.filter((id) => id !== body.clientId),
    );
  }
  await markPushDisabled(env, [body.clientId]);
  return jsonResponse({ ok: true, removed: true }, 200);
}

async function handleSync(env, body, now) {
  const auth = await authorizeClient(env, body);
  if (auth.error) {
    const status = auth.error === "forbidden" ? 403 : auth.error === "bad_request" ? 400 : 404;
    return jsonResponse({ ok: false, error: auth.error }, status);
  }
  if (!Array.isArray(body.reminders)) return jsonResponse({ ok: false, error: "bad_request" }, 400);

  const client = auth.client;
  const reminders = sanitizeReminders(body.reminders);
  const prevReminders = Array.isArray(client.reminders) ? client.reminders : [];
  const sent = pruneSent(client.sent, reminders);
  const prevSent = pruneSent(client.sent, prevReminders);

  const sameReminders = JSON.stringify(reminders) === JSON.stringify(prevReminders);
  const sameSent = JSON.stringify(sent) === JSON.stringify(prevSent);
  if (sameReminders && sameSent) {
    return jsonResponse({ ok: true, count: reminders.length, unchanged: true }, 200);
  }

  client.reminders = reminders;
  client.sent = sent;
  client.updatedAt = now;
  await saveClient(env, client);
  return jsonResponse({ ok: true, count: reminders.length, unchanged: false }, 200);
}

async function handleTest(env, body, now) {
  const auth = await authorizeClient(env, body);
  if (auth.error) {
    const status = auth.error === "forbidden" ? 403 : auth.error === "bad_request" ? 400 : 404;
    return jsonResponse({ ok: false, error: auth.error }, status);
  }
  const client = auth.client;
  const payload = {
    title: "Jotty",
    body: "این یک اعلان آزمایشی است — اعلان‌های پس‌زمینهٔ Jotty درست کار می‌کنند.",
    tag: "jotty-test",
    noteId: null,
    url: "./",
  };
  let res;
  try {
    res = await sendWebPush(env, client.subscription, payload, { ttl: 300, urgency: "high", now });
  } catch (err) {
    return jsonResponse({ ok: false, error: "send_failed", message: String(err?.message || err) }, 502);
  }
  if (res.status === 404 || res.status === 410) {
    await env.JOTTY_PUSH_KV.delete(CLIENT_PREFIX + client.clientId);
    const index = await readIndex(env);
    if (index.includes(client.clientId)) {
      await writeIndex(
        env,
        index.filter((id) => id !== client.clientId),
      );
    }
    await markPushDisabled(env, [client.clientId]);
    return jsonResponse({ ok: false, status: res.status, gone: true }, 200);
  }
  return jsonResponse({ ok: res.ok, status: res.status }, 200);
}

/* ------------------------------------------------------------------ */
/* Cron: deliver due reminders                                          */
/* ------------------------------------------------------------------ */

/**
 * Delivers every due, not-yet-sent reminder across all registered clients.
 * Only performs KV writes when something was actually sent or removed.
 */
export async function runScheduled(env, now = Date.now()) {
  const summary = { checked: 0, sent: 0, removed: 0, errors: 0 };
  const index = await readIndex(env);
  if (!index.length) return summary;

  const nextIndex = [];
  let indexDirty = false;
  const removedIds = [];

  for (const clientId of index) {
    let client;
    try {
      client = await loadClient(env, clientId);
    } catch (err) {
      summary.errors++;
      nextIndex.push(clientId);
      continue;
    }
    if (!client) {
      indexDirty = true;
      continue;
    }
    summary.checked++;
    const reminders = Array.isArray(client.reminders) ? client.reminders : [];
    const sent = client.sent && typeof client.sent === "object" ? { ...client.sent } : {};
    let dirty = false;
    let gone = false;

    for (const r of reminders) {
      const key = reminderKey(r);
      if (sent[key]) continue;
      if (!(Number(r.dueAt) <= now)) continue;
      const payload = {
        title: r.title || "یادآور Jotty",
        body: r.body || "یادآور Jotty",
        tag: `jotty-reminder-${r.id}`,
        noteId: r.noteId || null,
        url: r.noteId ? `./?open=${encodeURIComponent(r.noteId)}` : "./",
      };
      try {
        const res = await sendWebPush(env, client.subscription, payload, {
          ttl: 86400,
          urgency: "high",
          now,
        });
        if (res.ok) {
          sent[key] = now;
          dirty = true;
          summary.sent++;
        } else if (res.status === 404 || res.status === 410) {
          gone = true;
          break;
        } else {
          summary.errors++;
          console.warn(`[jotty-push] push failed for ${clientId.slice(0, 8)}…: HTTP ${res.status}`);
        }
      } catch (err) {
        summary.errors++;
        console.warn(`[jotty-push] push error: ${err?.message || err}`);
      }
    }

    if (gone) {
      await env.JOTTY_PUSH_KV.delete(CLIENT_PREFIX + clientId);
      indexDirty = true;
      summary.removed++;
      removedIds.push(clientId);
      continue;
    }

    nextIndex.push(clientId);
    if (dirty) {
      client.sent = pruneSent(sent, reminders);
      await saveClient(env, client);
    }
  }

  if (indexDirty) {
    await writeIndex(env, nextIndex);
  }
  if (removedIds.length) await markPushDisabled(env, removedIds);
  return summary;
}

/* ------------------------------------------------------------------ */
/* D1 helpers (anonymous analytics)                                     */
/* ------------------------------------------------------------------ */

function todayUTC(now) {
  return new Date(now).toISOString().slice(0, 10);
}

function dayOffsetUTC(now, days) {
  return new Date(now + days * 86400000).toISOString().slice(0, 10);
}

function startOfDayUTC(now) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

async function d1All(env, sql, ...args) {
  const stmt = env.ANALYTICS_DB.prepare(sql);
  const bound = args.length ? stmt.bind(...args) : stmt;
  const r = await bound.all();
  return (r && r.results) || [];
}

async function d1First(env, sql, ...args) {
  const stmt = env.ANALYTICS_DB.prepare(sql);
  const bound = args.length ? stmt.bind(...args) : stmt;
  const r = await bound.first();
  return r || null;
}

async function d1Run(env, sql, ...args) {
  const stmt = env.ANALYTICS_DB.prepare(sql);
  const bound = args.length ? stmt.bind(...args) : stmt;
  return bound.run();
}

/** Best-effort: marks devices as push-disabled in D1 after a 404/410 or unsubscribe. */
async function markPushDisabled(env, clientIds) {
  if (!env.ANALYTICS_DB || !Array.isArray(clientIds) || !clientIds.length) return;
  try {
    for (let i = 0; i < clientIds.length; i += 80) {
      const chunk = clientIds.slice(i, i + 80).filter(validClientId);
      if (!chunk.length) continue;
      const ph = chunk.map(() => "?").join(",");
      await d1Run(env, `UPDATE devices SET push_enabled = 0 WHERE client_id IN (${ph})`, ...chunk);
    }
  } catch (err) {
    console.warn("[jotty-push] d1 push-disabled update failed:", err?.message || err);
  }
}

function clampCount(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1e9, Math.floor(n)));
}

/** Strict allow-list validation of the anonymous analytics payload. Unknown fields are dropped. */
function sanitizeAnalyticsInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const clientId = body.clientId;
  if (!validClientId(clientId)) return null;
  // core device fields are required and must be valid allow-listed values
  if (!ANALYTICS_PLATFORMS.has(body.platform)) return null;
  if (!ANALYTICS_LANGS.has(body.lang)) return null;
  if (typeof body.appVersion !== "string" || !/^[A-Za-z0-9._-]{1,16}$/.test(body.appVersion)) return null;
  const platform = body.platform;
  const installed = body.installed === true ? 1 : 0;
  const lang = body.lang;
  const appVersion = body.appVersion;
  const pushEnabled = body.pushEnabled === true ? 1 : 0;

  const models = [];
  if (Array.isArray(body.modelsDownloaded)) {
    for (const m of body.modelsDownloaded.slice(0, 12)) {
      if (typeof m === "string" && /^[A-Za-z0-9._-]{1,24}$/.test(m) && !models.includes(m)) models.push(m);
    }
  }

  const c = body.counts && typeof body.counts === "object" ? body.counts : {};
  const counts = {
    notes: clampCount(c.notes),
    tasksOpen: clampCount(c.tasksOpen),
    tasksDone: clampCount(c.tasksDone),
    remindersActive: clampCount(c.remindersActive),
  };

  if (body.counts !== undefined && (typeof body.counts !== "object" || body.counts === null || Array.isArray(body.counts))) return null;
  const events = [];
  if (Array.isArray(body.events)) {
    for (const ev of body.events.slice(0, MAX_EVENTS_PER_REQUEST)) {
      if (!ev || typeof ev !== "object") continue;
      const name = typeof ev.name === "string" ? ev.name : "";
      if (!ANALYTICS_EVENT_SET.has(name)) continue;
      events.push({ name, meta: sanitizeMeta(ev.meta) });
    }
  }
  return { clientId, platform, installed, lang, appVersion, pushEnabled, models, counts, events };
}

/** Meta may only carry fixed short tokens (e.g. {"model":"en-fa"}), never free text. */
function sanitizeMeta(meta) {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const out = {};
  let n = 0;
  for (const key of ["model", "lang", "kind", "source", "platform"]) {
    if (!(key in meta)) continue;
    const v = meta[key];
    if (typeof v !== "string" || !META_VALUE_RE.test(v)) continue;
    out[key] = v;
    n++;
    if (n >= 3) break;
  }
  const keys = Object.keys(out);
  if (!keys.length) return null;
  const json = JSON.stringify(out);
  return json.length <= 200 ? json : null;
}

async function handleAnalyticsEvent(env, request, now) {
  if (!env.ANALYTICS_DB) return jsonResponse({ ok: false, error: "analytics_not_configured" }, 503);
  const raw = await readJsonBodyLimited(request, MAX_ANALYTICS_BODY);
  const data = sanitizeAnalyticsInput(raw);
  if (!data) return jsonResponse({ ok: false, error: "bad_request" }, 400);

  const day = todayUTC(now);
  const stmts = [
    env.ANALYTICS_DB.prepare(
      `INSERT INTO devices (client_id, platform, installed, lang, app_version, push_enabled, models_downloaded,
         notes_count, tasks_open, tasks_done, reminders_active, first_seen_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_id) DO UPDATE SET
         platform = excluded.platform,
         installed = excluded.installed,
         lang = excluded.lang,
         app_version = excluded.app_version,
         push_enabled = excluded.push_enabled,
         models_downloaded = excluded.models_downloaded,
         notes_count = excluded.notes_count,
         tasks_open = excluded.tasks_open,
         tasks_done = excluded.tasks_done,
         reminders_active = excluded.reminders_active,
         last_seen_at = excluded.last_seen_at`,
    ).bind(
      data.clientId,
      data.platform,
      data.installed,
      data.lang,
      data.appVersion,
      data.pushEnabled,
      JSON.stringify(data.models),
      data.counts.notes,
      data.counts.tasksOpen,
      data.counts.tasksDone,
      data.counts.remindersActive,
      now,
      now,
    ),
  ];
  for (const ev of data.events) {
    stmts.push(
      env.ANALYTICS_DB.prepare(
        "INSERT INTO events (client_id, day, event_name, meta, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(data.clientId, day, ev.name, ev.meta, now),
    );
  }
  await env.ANALYTICS_DB.batch(stmts);
  return jsonResponse({ ok: true, accepted: data.events.length }, 200);
}

/* ------------------------------------------------------------------ */
/* Admin session + password                                             */
/* ------------------------------------------------------------------ */

export async function hashAdminPassword(password, iterations = 100000, saltBytes) {
  const salt = saltBytes instanceof Uint8Array ? saltBytes : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(String(password)), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256),
  );
  return `pbkdf2-sha256$${iterations}$${b64uEncode(salt)}$${b64uEncode(bits)}`;
}

async function verifyAdminPassword(env, password) {
  const stored = String(env.ADMIN_PASSWORD_HASH || "").trim();
  if (!stored || typeof password !== "string" || password.length === 0 || password.length > 200) return false;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 2000000) return false;
  let salt;
  try {
    salt = b64uDecode(parts[2]);
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256),
  );
  return timingSafeEqualStr(b64uEncode(bits), parts[3]);
}

function getCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return null;
}

async function sessionSignature(env, expStr) {
  const secret = env.ADMIN_SESSION_SECRET;
  if (typeof secret !== "string" || secret.length < 16) return null;
  const sig = await hmacSha256(enc.encode(secret), enc.encode(`jotty-admin-session:v1:${expStr}`));
  return b64uEncode(sig);
}

export async function createSessionToken(env, now = Date.now()) {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SEC;
  const expStr = String(exp);
  const sig = await sessionSignature(env, expStr);
  if (!sig) return null;
  return `v1.${expStr}.${sig}`;
}

export async function verifySession(env, request, now = Date.now()) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 <= now) return false;
  const expect = await sessionSignature(env, parts[1]);
  if (!expect) return false;
  return timingSafeEqualStr(parts[2], expect);
}

function sameOriginOk(request, url) {
  const o = request.headers.get("Origin");
  return !o || o === url.origin;
}

/** simple in-memory login rate limiter (per isolate, per client IP) */
const loginAttempts = new Map();

async function handleAdminLogin(env, request, now) {
  if (!env.ADMIN_PASSWORD_HASH || !env.ADMIN_SESSION_SECRET) {
    return jsonResponse({ ok: false, error: "admin_not_configured" }, 500);
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rec = loginAttempts.get(ip);
  if (rec && rec.resetAt > now && rec.count >= LOGIN_MAX_FAILS) {
    const retry = Math.max(1, Math.ceil((rec.resetAt - now) / 1000));
    return jsonResponse({ ok: false, error: "too_many_attempts", retryAfter: retry }, 429, {
      "Retry-After": String(retry),
    });
  }
  const body = await readJsonBodyLimited(request, 1024);
  const password = body && typeof body.password === "string" ? body.password : "";
  if (!password) return jsonResponse({ ok: false, error: "bad_request" }, 400);
  const ok = await verifyAdminPassword(env, password);
  if (!ok) {
    const cur = rec && rec.resetAt > now ? rec : { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    cur.count++;
    loginAttempts.set(ip, cur);
    return jsonResponse({ ok: false, error: "invalid_password" }, 401);
  }
  loginAttempts.delete(ip);
  const token = await createSessionToken(env, now);
  if (!token) return jsonResponse({ ok: false, error: "admin_not_configured" }, 500);
  return jsonResponse({ ok: true }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_SEC}`,
  });
}

function handleAdminLogout() {
  return jsonResponse({ ok: true }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
  });
}

/* ------------------------------------------------------------------ */
/* Admin API: stats                                                     */
/* ------------------------------------------------------------------ */

async function handleAdminStats(env, now) {
  if (!env.ANALYTICS_DB) return jsonResponse({ ok: false, error: "analytics_not_configured" }, 503);
  const today = todayUTC(now);
  const d14 = dayOffsetUTC(now, -13);
  const dayStart = startOfDayUTC(now);
  const weekStart = now - 7 * 86400000;
  const monthStart = now - 30 * 86400000;

  const stmts = [
    env.ANALYTICS_DB.prepare(
      "SELECT COUNT(*) AS c, COALESCE(SUM(installed), 0) AS installed, COALESCE(SUM(push_enabled), 0) AS push FROM devices",
    ),
    env.ANALYTICS_DB.prepare("SELECT platform, COUNT(*) AS c FROM devices GROUP BY platform"),
    env.ANALYTICS_DB.prepare("SELECT lang, COUNT(*) AS c FROM devices GROUP BY lang"),
    env.ANALYTICS_DB.prepare(
      "SELECT app_version AS version, COUNT(*) AS c FROM devices GROUP BY app_version ORDER BY c DESC LIMIT 12",
    ),
    env.ANALYTICS_DB.prepare(
      "SELECT je.value AS model, COUNT(*) AS c FROM devices, json_each(devices.models_downloaded) AS je WHERE json_valid(devices.models_downloaded) GROUP BY je.value ORDER BY c DESC LIMIT 20",
    ),
    env.ANALYTICS_DB.prepare("SELECT event_name, COUNT(*) AS c FROM events GROUP BY event_name"),
    env.ANALYTICS_DB.prepare("SELECT event_name, COUNT(*) AS c FROM events WHERE day = ? GROUP BY event_name").bind(today),
    env.ANALYTICS_DB.prepare(
      "SELECT COUNT(*) AS c FROM (SELECT client_id FROM events WHERE day = ? UNION SELECT client_id FROM devices WHERE last_seen_at >= ?)",
    ).bind(today, dayStart),
    env.ANALYTICS_DB.prepare(
      "SELECT COUNT(*) AS c FROM (SELECT client_id FROM events WHERE day >= ? UNION SELECT client_id FROM devices WHERE last_seen_at >= ?)",
    ).bind(dayOffsetUTC(now, -6), weekStart),
    env.ANALYTICS_DB.prepare(
      "SELECT COUNT(*) AS c FROM (SELECT client_id FROM events WHERE day >= ? UNION SELECT client_id FROM devices WHERE last_seen_at >= ?)",
    ).bind(dayOffsetUTC(now, -29), monthStart),
    env.ANALYTICS_DB.prepare(
      "SELECT day, COUNT(DISTINCT client_id) AS active FROM events WHERE day >= ? AND day <= ? GROUP BY day",
    ).bind(d14, today),
    env.ANALYTICS_DB.prepare(
      "SELECT day, event_name, COUNT(*) AS c FROM events WHERE day >= ? AND day <= ? GROUP BY day, event_name",
    ).bind(d14, today),
    env.ANALYTICS_DB.prepare("SELECT COUNT(*) AS c FROM events"),
  ];

  const res = await env.ANALYTICS_DB.batch(stmts);
  const rows = (i) => (res[i] && res[i].results) || [];

  const dev = rows(0)[0] || {};
  const platforms = { ios: 0, android: 0, desktop: 0, other: 0 };
  for (const r of rows(1)) if (r.platform in platforms) platforms[r.platform] = Number(r.c) || 0;
  const languages = { fa: 0, en: 0 };
  for (const r of rows(2)) if (r.lang in languages) languages[r.lang] = Number(r.c) || 0;
  const versions = rows(3).map((r) => ({ version: r.version || "unknown", count: Number(r.c) || 0 }));
  const models = rows(4)
    .filter((r) => r.model)
    .map((r) => ({ model: r.model, count: Number(r.c) || 0 }));

  const buildUsage = (list) => {
    const out = {};
    for (const name of ANALYTICS_EVENTS) out[name] = 0;
    for (const r of list) out[r.event_name] = Number(r.c) || 0;
    return out;
  };
  const usageTotal = buildUsage(rows(5));
  const usageToday = buildUsage(rows(6));

  let pushSubscribers = 0;
  try {
    if (env.JOTTY_PUSH_KV) pushSubscribers = (await readIndex(env)).length;
  } catch {
    /* ignore */
  }

  const kpi = {
    devices: Number(dev.c) || 0,
    installed: Number(dev.installed) || 0,
    pushEnabled: Number(dev.push) || 0,
    pushSubscribers,
    dau: Number((rows(7)[0] || {}).c) || 0,
    wau: Number((rows(8)[0] || {}).c) || 0,
    mau: Number((rows(9)[0] || {}).c) || 0,
  };

  const days = [];
  for (let i = 13; i >= 0; i--) days.push(dayOffsetUTC(now, -i));
  const trendMap = new Map(days.map((d) => [d, { day: d, active: 0, events: 0, recordings: 0, notes: 0 }]));
  for (const r of rows(10)) {
    const e = trendMap.get(r.day);
    if (e) e.active = Number(r.active) || 0;
  }
  for (const r of rows(11)) {
    const e = trendMap.get(r.day);
    if (!e) continue;
    const c = Number(r.c) || 0;
    e.events += c;
    if (r.event_name === "recording_saved") e.recordings = c;
    if (r.event_name === "note_created") e.notes = c;
  }
  const trend = days.map((d) => trendMap.get(d));
  const totalEvents = Number((rows(12)[0] || {}).c) || 0;

  return jsonResponse({
    ok: true,
    generatedAt: now,
    workerVersion: VERSION,
    kpi,
    platforms,
    languages,
    models,
    usage: { today: usageToday, total: usageTotal },
    trend,
    versions,
    totals: { events: totalEvents },
  });
}

/* ------------------------------------------------------------------ */
/* Admin API: broadcast                                                 */
/* ------------------------------------------------------------------ */

function sanitizeFilters(lang, platform) {
  const filterLang = lang === "fa" || lang === "en" ? lang : "all";
  const filterPlatform =
    platform === "ios" || platform === "android" || platform === "desktop" ? platform : "all";
  return { filterLang, filterPlatform };
}

function sanitizeBroadcastUrl(u) {
  if (typeof u !== "string") return "./";
  const s = u.trim();
  if (!s || s === "./") return "./";
  if (s.length > 300) return "./";
  if (/^\.\/[A-Za-z0-9_\-=?&%.#]*$/.test(s)) return s;
  if (/^https:\/\/amiralysaleh\.github\.io\/jotty\/[A-Za-z0-9_\-/=?&%.#]*$/.test(s)) return s;
  return "./";
}

/**
 * Returns the push subscribers matching the filters.
 * Subscribers come from KV (clients:index); language/platform come from D1 devices.
 * Note: the KV index is NOT rewritten here (only expired `client:<id>` records are
 * deleted), so the index stays stable while a broadcast is paginated in batches.
 */
async function resolveTargets(env, filterLang, filterPlatform) {
  const index = await readIndex(env);
  if (!index.length) return { index, targets: [] };
  if (filterLang === "all" && filterPlatform === "all") return { index, targets: index.slice() };
  const map = new Map();
  for (let i = 0; i < index.length; i += 80) {
    const chunk = index.slice(i, i + 80);
    const ph = chunk.map(() => "?").join(",");
    const rows = await d1All(env, `SELECT client_id, platform, lang FROM devices WHERE client_id IN (${ph})`, ...chunk);
    for (const r of rows) map.set(r.client_id, r);
  }
  const targets = index.filter((id) => {
    const d = map.get(id);
    if (!d) return false;
    if (filterLang !== "all" && d.lang !== filterLang) return false;
    if (filterPlatform !== "all" && d.platform !== filterPlatform) return false;
    return true;
  });
  return { index, targets };
}

async function handleBroadcastPreview(env, body) {
  if (!env.ANALYTICS_DB) return jsonResponse({ ok: false, error: "analytics_not_configured" }, 503);
  if (!env.JOTTY_PUSH_KV) return jsonResponse({ ok: false, error: "kv_not_bound" }, 500);
  const b = body || {};
  const { filterLang, filterPlatform } = sanitizeFilters(b.filterLang, b.filterPlatform);
  const { index, targets } = await resolveTargets(env, filterLang, filterPlatform);
  return jsonResponse({
    ok: true,
    filterLang,
    filterPlatform,
    totalSubscribers: index.length,
    targeted: targets.length,
    excluded: index.length - targets.length,
  });
}

async function handleAdminBroadcasts(env) {
  if (!env.ANALYTICS_DB) return jsonResponse({ ok: false, error: "analytics_not_configured" }, 503);
  const rows = await d1All(
    env,
    "SELECT id, title, body, url, filter_lang, filter_platform, total_targeted, sent_ok, sent_failed, expired_removed, created_at FROM broadcasts ORDER BY id DESC LIMIT 50",
  );
  const broadcasts = rows.map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    url: r.url,
    filterLang: r.filter_lang,
    filterPlatform: r.filter_platform,
    totalTargeted: Number(r.total_targeted) || 0,
    sentOk: Number(r.sent_ok) || 0,
    sentFailed: Number(r.sent_failed) || 0,
    expiredRemoved: Number(r.expired_removed) || 0,
    createdAt: Number(r.created_at) || 0,
  }));
  return jsonResponse({ ok: true, broadcasts });
}

async function handleBroadcast(env, body, now) {
  if (!env.ANALYTICS_DB) return jsonResponse({ ok: false, error: "analytics_not_configured" }, 503);
  if (!env.JOTTY_PUSH_KV) return jsonResponse({ ok: false, error: "kv_not_bound" }, 500);
  const b = body || {};

  let rec;
  let broadcastId;
  let cursor = 0;

  if (b.broadcastId != null) {
    const id = Number(b.broadcastId);
    if (!Number.isInteger(id) || id <= 0) return jsonResponse({ ok: false, error: "bad_request" }, 400);
    rec = await d1First(
      env,
      "SELECT id, title, body, url, filter_lang, filter_platform FROM broadcasts WHERE id = ?",
      id,
    );
    if (!rec) return jsonResponse({ ok: false, error: "broadcast_not_found" }, 404);
    broadcastId = rec.id;
    cursor = Math.max(0, Math.min(1000000, Math.floor(Number(b.cursor) || 0)));
  } else {
    const title = typeof b.title === "string" ? b.title.trim().slice(0, 120) : "";
    const text = typeof b.body === "string" ? b.body.trim().slice(0, 600) : "";
    if (!title || !text) return jsonResponse({ ok: false, error: "bad_request" }, 400);
    const { filterLang, filterPlatform } = sanitizeFilters(b.filterLang, b.filterPlatform);
    const url = sanitizeBroadcastUrl(b.url);
    const { targets } = await resolveTargets(env, filterLang, filterPlatform);
    const r = await d1Run(
      env,
      "INSERT INTO broadcasts (title, body, url, filter_lang, filter_platform, total_targeted, sent_ok, sent_failed, expired_removed, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?)",
      title,
      text,
      url,
      filterLang,
      filterPlatform,
      targets.length,
      now,
    );
    broadcastId = r && r.meta && r.meta.last_row_id;
    if (!broadcastId) {
      const idRow = await d1First(env, "SELECT last_insert_rowid() AS id");
      broadcastId = idRow && idRow.id;
    }
    rec = { id: broadcastId, title, body: text, url, filter_lang: filterLang, filter_platform: filterPlatform };
    cursor = 0;
  }

  const { targets } = await resolveTargets(env, rec.filter_lang, rec.filter_platform);
  const slice = targets.slice(cursor, cursor + BROADCAST_BATCH);
  const payload = {
    title: rec.title,
    body: rec.body,
    tag: `jotty-broadcast-${broadcastId}`,
    noteId: null,
    url: rec.url || "./",
  };

  let sentOk = 0;
  let sentFailed = 0;
  let expired = 0;
  const goneIds = [];

  for (const clientId of slice) {
    try {
      const client = await loadClient(env, clientId);
      if (!client || !client.subscription) {
        goneIds.push(clientId);
        expired++;
        continue;
      }
      const res = await sendWebPush(env, client.subscription, payload, {
        ttl: 86400,
        urgency: "high",
        now,
      });
      if (res.ok) sentOk++;
      else if (res.status === 404 || res.status === 410) {
        goneIds.push(clientId);
        expired++;
      } else sentFailed++;
    } catch (err) {
      sentFailed++;
    }
  }

  if (goneIds.length) {
    for (const id of goneIds) await env.JOTTY_PUSH_KV.delete(CLIENT_PREFIX + id);
    await markPushDisabled(env, goneIds);
  }

  await d1Run(
    env,
    "UPDATE broadcasts SET sent_ok = sent_ok + ?, sent_failed = sent_failed + ?, expired_removed = expired_removed + ? WHERE id = ?",
    sentOk,
    sentFailed,
    expired,
    broadcastId,
  );

  const newCursor = cursor + slice.length;
  const remaining = Math.max(0, targets.length - newCursor);
  const row =
    (await d1First(
      env,
      "SELECT total_targeted, sent_ok, sent_failed, expired_removed FROM broadcasts WHERE id = ?",
      broadcastId,
    )) || {};
  return jsonResponse({
    ok: true,
    broadcastId,
    cursor: newCursor,
    processed: slice.length,
    totalTargeted: Number(row.total_targeted) || 0,
    sentOk: Number(row.sent_ok) || 0,
    sentFailed: Number(row.sent_failed) || 0,
    expiredRemoved: Number(row.expired_removed) || 0,
    remaining,
    done: remaining === 0,
  });
}

/* ------------------------------------------------------------------ */
/* Entry points                                                         */
/* ------------------------------------------------------------------ */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(origin, env);
    const now = Date.now();

    if (request.method === "OPTIONS") {
      if (origin && !isAllowedOrigin(origin, env)) {
        return jsonResponse({ ok: false, error: "origin_not_allowed" }, 403, {});
      }
      return new Response(null, { status: 204, headers: cors });
    }

    // CORS is enforced for browser origins: an unknown origin gets no ACAO header
    // and the preflight is refused above; plain requests from other origins carry no secrets.
    const respond = (data, status = 200) => jsonResponse(data, status, cors);

    /* ---------------- Admin panel (same-origin) ---------------- */
    if (path === "/admin" || path === "/admin/") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
      }
      const authed = await verifySession(env, request, now);
      const html = ADMIN_HTML.replace("__AUTHED__", authed ? "1" : "0");
      return htmlResponse(html);
    }

    if (path === "/admin/login") {
      if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
      if (!sameOriginOk(request, url)) return jsonResponse({ ok: false, error: "forbidden" }, 403);
      try {
        return await handleAdminLogin(env, request, now);
      } catch (err) {
        console.error("[jotty-push] admin login error:", err?.stack || err);
        return jsonResponse({ ok: false, error: "internal_error" }, 500);
      }
    }

    if (path === "/admin/logout") {
      if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
      if (!sameOriginOk(request, url)) return jsonResponse({ ok: false, error: "forbidden" }, 403);
      return handleAdminLogout();
    }

    if (path.startsWith("/admin/api/")) {
      if (!(await verifySession(env, request, now))) {
        return jsonResponse({ ok: false, error: "unauthorized" }, 401);
      }
      if (request.method === "POST" && !sameOriginOk(request, url)) {
        return jsonResponse({ ok: false, error: "forbidden" }, 403);
      }
      try {
        if (path === "/admin/api/stats" && request.method === "GET") return await handleAdminStats(env, now);
        if (path === "/admin/api/broadcasts" && request.method === "GET") return await handleAdminBroadcasts(env);
        if (path === "/admin/api/broadcast/preview" && request.method === "POST") {
          return await handleBroadcastPreview(env, await readJsonBodyLimited(request, 2048));
        }
        if (path === "/admin/api/broadcast" && request.method === "POST") {
          return await handleBroadcast(env, await readJsonBodyLimited(request, 4096), now);
        }
      } catch (err) {
        console.error("[jotty-push] admin api error:", err?.stack || err);
        return jsonResponse({ ok: false, error: "internal_error" }, 500);
      }
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }

    /* ---------------- Public anonymous analytics (CORS) ---------------- */
    if (path === "/analytics/event") {
      if (request.method !== "POST") return respond({ ok: false, error: "method_not_allowed" }, 405);
      try {
        return withCors(await handleAnalyticsEvent(env, request, now), cors);
      } catch (err) {
        console.error("[jotty-push] analytics error:", err?.stack || err);
        return respond({ ok: false, error: "internal_error" }, 500);
      }
    }

    if (path === "/" || path === "/health") {
      if (request.method !== "GET" && request.method !== "HEAD") return respond({ ok: false, error: "method_not_allowed" }, 405);
      return respond({ ok: true, service: SERVICE, version: VERSION });
    }

    if (path === "/vapid-public-key") {
      if (request.method !== "GET") return respond({ ok: false, error: "method_not_allowed" }, 405);
      try {
        return respond({ publicKey: getVapidPublicKey(env) });
      } catch (err) {
        return respond({ ok: false, error: "vapid_not_configured" }, 500);
      }
    }

    if (request.method !== "POST") {
      return respond({ ok: false, error: "not_found" }, 404);
    }

    if (!env.JOTTY_PUSH_KV) {
      return respond({ ok: false, error: "kv_not_bound" }, 500);
    }

    const body = await readJsonBody(request);

    try {
      if (path === "/subscribe") return withCors(await handleSubscribe(env, body, now), cors);
      if (path === "/unsubscribe") return withCors(await handleUnsubscribe(env, body, now), cors);
      if (path === "/reminders/sync") return withCors(await handleSync(env, body, now), cors);
      if (path === "/test") return withCors(await handleTest(env, body, now), cors);
    } catch (err) {
      console.error("[jotty-push] handler error:", err?.stack || err);
      return respond({ ok: false, error: "internal_error" }, 500);
    }
    return respond({ ok: false, error: "not_found" }, 404);
  },

  async scheduled(event, env) {
    try {
      const summary = await runScheduled(env, Date.now());
      if (summary.sent || summary.removed || summary.errors) {
        console.log("[jotty-push] cron", JSON.stringify(summary));
      }
    } catch (err) {
      console.error("[jotty-push] cron error:", err?.stack || err);
    }
  },
};

/** Re-wraps a handler response with CORS headers (handlers return plain JSON responses). */
async function withCors(response, cors) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}

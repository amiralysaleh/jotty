/**
 * Jotty Push Worker — Cloudflare Worker (Free plan)
 * -------------------------------------------------
 * Web Push (RFC 8030) with aes128gcm payload encryption (RFC 8291 / RFC 8188)
 * and VAPID JWT ES256 (RFC 8292), implemented purely with the Web Crypto API
 * (no npm dependencies) so it runs on Cloudflare Workers as-is and is
 * compatible with Apple Push (web.push.apple.com), FCM and Mozilla autopush.
 *
 * Bindings / variables (configure in Cloudflare dashboard → Worker → Settings):
 *   KV namespace  JOTTY_PUSH_KV      (binding name: JOTTY_PUSH_KV)
 *   VAPID_PUBLIC_KEY  (plaintext)    base64url uncompressed P-256 point (65 bytes)
 *   VAPID_SUBJECT     (plaintext)    mailto:... or https://...
 *   VAPID_PRIVATE_JWK (secret!)      JSON Web Key of the P-256 private key
 *   ALLOWED_ORIGINS   (plaintext)    comma separated list, e.g. https://amiralysaleh.github.io
 * Cron trigger: * * * * * (every minute)
 *
 * KV layout (kept tiny to stay inside the free tier: 100k reads / 1k writes per day):
 *   clients:index        -> JSON array of clientIds   (cron reads this instead of KV list)
 *   client:<clientId>    -> { clientId, tokenHash, subscription, reminders, sent, ... }
 * The cron only writes when a reminder was actually delivered or a subscription was removed.
 *
 * No secret is ever returned by any endpoint.
 */

const SERVICE = "jotty-push";
const VERSION = "1.0.0";
const CLIENT_PREFIX = "client:";
const INDEX_KEY = "clients:index";
const RECORD_SIZE = 4096;
/** RFC 8291 §4: at most 3993 octets of plaintext for a 4096-octet push payload */
const MAX_PAYLOAD_BYTES = 3800;
const MAX_REMINDERS = 100;
const SENT_KEEP_LIMIT = 1000;
const DEFAULT_SUBJECT = "https://amiralysaleh.github.io/jotty/";
const DEFAULT_ORIGINS = "https://amiralysaleh.github.io";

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
      ...headers,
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
  return summary;
}

/* ------------------------------------------------------------------ */
/* Entry points                                                         */
/* ------------------------------------------------------------------ */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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

    if (url.pathname === "/" || url.pathname === "/health") {
      if (request.method !== "GET" && request.method !== "HEAD") return respond({ ok: false, error: "method_not_allowed" }, 405);
      return respond({ ok: true, service: SERVICE, version: VERSION });
    }

    if (url.pathname === "/vapid-public-key") {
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
      if (url.pathname === "/subscribe") return withCors(await handleSubscribe(env, body, now), cors);
      if (url.pathname === "/unsubscribe") return withCors(await handleUnsubscribe(env, body, now), cors);
      if (url.pathname === "/reminders/sync") return withCors(await handleSync(env, body, now), cors);
      if (url.pathname === "/test") return withCors(await handleTest(env, body, now), cors);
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

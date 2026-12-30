/* AUTO-GENERATED from admin.html by gen-admin.mjs — do not edit directly. */
export const ADMIN_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="robots" content="noindex,nofollow">
<title>پنل ادمین Jotty</title>
<style>
  :root {
    --bg: #000;
    --card: #171717;
    --card2: #1f1f1f;
    --line: rgba(255, 255, 255, 0.09);
    --amber: #f8a01c;
    --amber-soft: rgba(248, 160, 28, 0.14);
    --text: #fff;
    --muted: rgba(255, 255, 255, 0.55);
    --dim: rgba(255, 255, 255, 0.35);
    --green: #b5e37a;
    --red: #ff8a8f;
    --blue: #7cc4ff;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--text);
    font-family: "Vazirmatn", "SF Arabic", "Segoe UI", Tahoma, system-ui, -apple-system, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    min-height: 100vh;
    -webkit-font-smoothing: antialiased;
  }
  button, input, select, textarea { font-family: inherit; }
  [hidden] { display: none !important; }

  /* ---------- Login ---------- */
  .login-wrap {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background:
      radial-gradient(600px 300px at 50% 0%, rgba(248, 160, 28, 0.13), transparent 70%),
      #000;
  }
  .login-card {
    width: 100%;
    max-width: 380px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 28px;
    padding: 28px 24px 24px;
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
    text-align: center;
  }
  .logo {
    width: 64px; height: 64px;
    margin: 0 auto 14px;
    border-radius: 20px;
    display: grid; place-items: center;
    background: var(--amber-soft);
    color: var(--amber);
  }
  .login-card h1 { font-size: 20px; margin: 0 0 4px; font-weight: 800; }
  .login-card .sub { color: var(--muted); font-size: 12.5px; margin: 0 0 18px; }
  .login-card input[type=password] {
    width: 100%;
    padding: 13px 14px;
    border-radius: 14px;
    border: 1px solid var(--line);
    background: #0d0d0d;
    color: #fff;
    font-size: 16px;
    text-align: center;
    letter-spacing: 1px;
    outline: none;
  }
  .login-card input[type=password]:focus { border-color: var(--amber); }
  .login-card button[type=submit] {
    width: 100%;
    margin-top: 12px;
    padding: 13px 16px;
    border: 0;
    border-radius: 14px;
    background: var(--amber);
    color: #000;
    font-size: 15px;
    font-weight: 800;
    cursor: pointer;
    transition: transform .08s, opacity .15s;
  }
  .login-card button[type=submit]:active { transform: scale(0.985); }
  .login-card button[type=submit]:disabled { opacity: 0.55; cursor: default; }
  .error {
    margin-top: 12px;
    padding: 9px 12px;
    border-radius: 12px;
    background: rgba(229, 72, 77, 0.16);
    color: var(--red);
    font-size: 12.5px;
    text-align: start;
  }

  /* ---------- Dashboard ---------- */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 16px;
    padding-top: calc(12px + env(safe-area-inset-top, 0px));
    background: rgba(10, 10, 10, 0.88);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border-bottom: 1px solid var(--line);
  }
  .brand { display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 15px; }
  .brand .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--amber); box-shadow: 0 0 0 4px var(--amber-soft); }
  .brand .ver { color: var(--dim); font-weight: 400; font-size: 11px; }
  .actions { display: flex; gap: 8px; }
  .btn {
    border: 0;
    border-radius: 999px;
    padding: 9px 16px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: transform .08s, opacity .15s;
  }
  .btn:active { transform: scale(0.97); }
  .btn:disabled { opacity: 0.5; cursor: default; }
  .btn.primary { background: var(--amber); color: #000; }
  .btn.ghost { background: rgba(255, 255, 255, 0.08); color: var(--text); }
  .wrap {
    max-width: 1040px;
    margin: 0 auto;
    padding: 16px 14px calc(40px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .card {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 22px;
    padding: 16px;
    min-width: 0;
  }
  .card h2 { margin: 0 0 12px; font-size: 13px; font-weight: 700; color: var(--muted); }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
  .kpi {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 20px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .kpi .val { font-size: 26px; font-weight: 800; letter-spacing: -0.5px; }
  .kpi .lbl { font-size: 11.5px; color: var(--muted); }
  .kpi.accent { border-color: rgba(248, 160, 28, 0.4); }
  .kpi.accent .val { color: var(--amber); }

  .bars { display: flex; flex-direction: column; gap: 10px; }
  .bar-row { display: flex; align-items: center; gap: 10px; }
  .bar-row .name { width: 78px; flex: none; font-size: 12.5px; color: rgba(255, 255, 255, 0.8); }
  .bar-row .track { flex: 1; height: 9px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
  .bar-row .fill { height: 100%; border-radius: 999px; background: var(--amber); min-width: 2px; }
  .bar-row .fill.blue { background: var(--blue); }
  .bar-row .num { width: 42px; flex: none; text-align: end; font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }

  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.06);
    font-size: 12px;
    color: rgba(255, 255, 255, 0.82);
  }
  .chip b { color: var(--amber); font-weight: 700; }
  .chip.ok b { color: var(--green); }
  .chip.bad b { color: var(--red); }
  .chip.small { font-size: 11px; padding: 4px 8px; }
  .empty { color: var(--dim); font-size: 12.5px; padding: 6px 0; }

  .usage-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  .usage-table th, .usage-table td { padding: 7px 4px; border-bottom: 1px solid var(--line); }
  .usage-table th { color: var(--dim); font-weight: 500; text-align: start; font-size: 11.5px; }
  .usage-table td { text-align: end; font-variant-numeric: tabular-nums; }
  .usage-table td:first-child { text-align: start; color: rgba(255, 255, 255, 0.8); }
  .usage-table tr:last-child td { border-bottom: 0; }

  .trend svg { width: 100%; height: auto; display: block; }
  .legend { display: flex; gap: 14px; margin-top: 8px; font-size: 11.5px; color: var(--muted); }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-inline-end: 5px; vertical-align: -1px; }
  .legend i.a { background: var(--amber); }
  .legend i.b { background: var(--green); }

  .form-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
  .form-row label, .field { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: var(--muted); }
  .field { margin-top: 10px; }
  .form-row label { flex: 1 1 130px; }
  select, .field input, .field textarea {
    width: 100%;
    padding: 11px 12px;
    border-radius: 13px;
    border: 1px solid var(--line);
    background: #0d0d0d;
    color: #fff;
    font-size: 16px;
    outline: none;
  }
  textarea { resize: vertical; min-height: 76px; line-height: 1.6; }
  select:focus, .field input:focus, .field textarea:focus { border-color: var(--amber); }
  .send-row { display: flex; align-items: center; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
  .hint { font-size: 12px; color: var(--muted); }
  .hint.ok { color: var(--green); }
  .hint.bad { color: var(--red); }
  .progress { margin-top: 10px; height: 8px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
  .progress > div { height: 100%; width: 0%; background: var(--amber); border-radius: 999px; transition: width .25s; }

  .banner-error { padding: 10px 14px; border-radius: 14px; background: rgba(229, 72, 77, 0.16); color: var(--red); font-size: 12.5px; }
  .hist-item { padding: 10px 0; border-bottom: 1px solid var(--line); }
  .hist-item:last-child { border-bottom: 0; }
  .hist-head { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
  .hist-head strong { font-size: 13px; }
  .hist-body { font-size: 12.5px; color: var(--muted); margin: 2px 0 6px; white-space: pre-wrap; word-break: break-word; }
  @media (max-width: 420px) {
    .kpi .val { font-size: 22px; }
    .card { border-radius: 18px; padding: 14px; }
  }
</style>
</head>
<body data-authed="__AUTHED__">

<!-- ============ Login view ============ -->
<div id="login-view" class="login-wrap" hidden>
  <form id="login-form" class="login-card" autocomplete="off">
    <div class="logo">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 3a5 5 0 0 0-5 5v1a4 4 0 0 0-1 7.87V18a3 3 0 0 0 5 2.24A3 3 0 0 0 18 18v-1.13A4 4 0 0 0 17 9V8a5 5 0 0 0-5-5z"/>
        <path d="M9 12h.01M15 12h.01M9.5 15.5c1.5 1 3.5 1 5 0"/>
      </svg>
    </div>
    <h1>پنل ادمین Jotty</h1>
    <p class="sub">برای دیدن آمار و ارسال پوش، رمز ادمین را وارد کن</p>
    <input id="login-password" type="password" dir="ltr" placeholder="رمز ادمین" autocomplete="current-password" aria-label="رمز ادمین">
    <button type="submit" id="login-btn">ورود</button>
    <div id="login-error" class="error" hidden></div>
  </form>
</div>

<!-- ============ Dashboard view ============ -->
<div id="dash-view" hidden>
  <header class="topbar">
    <div class="brand">
      <span class="dot"></span>
      <span>پنل ادمین Jotty</span>
      <span class="ver" id="ver-label"></span>
    </div>
    <div class="actions">
      <button id="refresh-btn" class="btn ghost" type="button">به‌روزرسانی</button>
      <button id="logout-btn" class="btn ghost" type="button">خروج</button>
    </div>
  </header>

  <main class="wrap">
    <div id="dash-error" class="banner-error" hidden></div>

    <section class="kpis" id="kpis" aria-label="شاخص‌های اصلی"></section>

    <div class="grid2">
      <section class="card">
        <h2>پلتفرم دستگاه‌ها</h2>
        <div id="platforms" class="bars"></div>
      </section>
      <section class="card">
        <h2>زبان برنامه</h2>
        <div id="languages" class="bars"></div>
      </section>
    </div>

    <section class="card trend">
      <h2>روند ۱۴ روز اخیر</h2>
      <div id="trend"></div>
      <div class="legend">
        <span><i class="a"></i>کاربران فعال روزانه</span>
        <span><i class="b"></i>ضبط صوتی ذخیره‌شده</span>
      </div>
    </section>

    <div class="grid2">
      <section class="card">
        <h2>آمار مصرف</h2>
        <table class="usage-table" id="usage-table">
          <thead><tr><th>رویداد</th><th>امروز</th><th>کل</th></tr></thead>
          <tbody id="usage-body"></tbody>
        </table>
      </section>
      <section class="card">
        <h2>مدل‌های صوتی دانلودشده</h2>
        <div id="models" class="chips"></div>
        <h2 style="margin-top: 18px">نسخه‌های اپ</h2>
        <div id="versions" class="chips"></div>
      </section>
    </div>

    <section class="card" id="broadcast-card">
      <h2>ارسال پوش همگانی</h2>
      <div class="form-row">
        <label>زبان هدف
          <select id="b-lang">
            <option value="all">همه</option>
            <option value="fa">فارسی</option>
            <option value="en">انگلیسی</option>
          </select>
        </label>
        <label>پلتفرم هدف
          <select id="b-platform">
            <option value="all">همه</option>
            <option value="ios">iOS</option>
            <option value="android">Android</option>
            <option value="desktop">دسکتاپ</option>
          </select>
        </label>
        <button id="preview-btn" class="btn ghost" type="button">بررسی تعداد هدف</button>
      </div>
      <div id="preview-out" class="hint" hidden style="margin-top: 8px"></div>
      <label class="field">عنوان اعلان
        <input id="b-title" maxlength="120" placeholder="مثلاً: نسخهٔ جدید Jotty">
      </label>
      <label class="field">متن اعلان
        <textarea id="b-body" maxlength="600" rows="3" placeholder="متن کوتاه و واضح بنویس"></textarea>
      </label>
      <label class="field">لینک (اختیاری)
        <input id="b-url" dir="ltr" maxlength="300" placeholder="./">
      </label>
      <div class="send-row">
        <button id="send-btn" class="btn primary" type="button">ارسال پوش همگانی</button>
        <span id="send-status" class="hint"></span>
      </div>
      <div id="send-progress" class="progress" hidden><div id="send-progress-bar"></div></div>
    </section>

    <section class="card">
      <h2>تاریخچهٔ ارسال‌ها</h2>
      <div id="history"></div>
    </section>
  </main>
</div>

<script>
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fmt(n) {
    try { return Number(n || 0).toLocaleString("fa-IR"); } catch (e) { return String(n || 0); }
  }
  function fmtTime(ms) {
    try {
      return new Date(ms).toLocaleString("fa-IR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }
  function api(path, opts) {
    var init = { method: (opts && opts.method) || "GET", credentials: "same-origin", cache: "no-store", headers: {} };
    if (opts && opts.body !== undefined) {
      init.body = JSON.stringify(opts.body);
      init.headers["Content-Type"] = "application/json";
    }
    return fetch(path, init).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, ok: res.ok, data: data || {} };
      });
    });
  }

  var PLATFORM_LABEL = { ios: "iOS", android: "Android", desktop: "دسکتاپ", other: "سایر" };
  var LANG_LABEL = { fa: "فارسی", en: "English", all: "همه" };
  var FILTER_LABEL = { all: "همه", ios: "iOS", android: "Android", desktop: "دسکتاپ", fa: "فارسی", en: "انگلیسی" };
  var USAGE_ROWS = [
    ["recording_saved", "ضبط صوتی ذخیره‌شده"],
    ["note_created", "یادداشت ساخته‌شده"],
    ["task_created", "تسک ساخته‌شده"],
    ["task_completed", "تسک تکمیل‌شده"],
    ["reminder_created", "یادآور ساخته‌شده"],
    ["model_downloaded", "مدل دانلودشده"],
    ["lang_switched", "تغییر زبان"],
    ["push_enabled", "فعال‌سازی پوش"],
    ["push_disabled", "خاموش‌کردن پوش"],
    ["app_install", "نصب اپ (PWA)"],
    ["app_open", "بازکردن اپ"]
  ];

  function showLogin(msg) {
    $("dash-view").hidden = true;
    $("login-view").hidden = false;
    if (msg) {
      $("login-error").textContent = msg;
      $("login-error").hidden = false;
    } else {
      $("login-error").hidden = true;
    }
    setTimeout(function () { try { $("login-password").focus(); } catch (e) {} }, 50);
  }
  function showDash() {
    $("login-view").hidden = true;
    $("dash-view").hidden = false;
  }

  /* ---------------- Login / logout ---------------- */
  $("login-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var pw = $("login-password").value;
    if (!pw) return;
    $("login-btn").disabled = true;
    $("login-error").hidden = true;
    api("/admin/login", { method: "POST", body: { password: pw } }).then(function (r) {
      $("login-btn").disabled = false;
      if (r.ok && r.data.ok) {
        $("login-password").value = "";
        showDash();
        loadStats();
        loadBroadcasts();
        return;
      }
      if (r.status === 429) {
        showLogin("تلاش‌های ناموفق زیاد بود؛ چند دقیقه بعد دوباره امتحان کن.");
      } else if (r.status === 401) {
        showLogin("رمز ادمین اشتباه است.");
      } else if (r.status === 500 && r.data.error === "admin_not_configured") {
        showLogin("رمز ادمین روی سرور تنظیم نشده است.");
      } else {
        showLogin("ورود ناموفق بود (خطای " + r.status + ").");
      }
    }).catch(function () {
      $("login-btn").disabled = false;
      showLogin("ارتباط با سرور برقرار نشد.");
    });
  });

  $("logout-btn").addEventListener("click", function () {
    api("/admin/logout", { method: "POST", body: {} }).then(function () {
      showLogin("");
    }).catch(function () { showLogin(""); });
  });

  /* ---------------- Stats ---------------- */
  function barRow(name, value, max, blue) {
    var pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
    return '<div class="bar-row"><span class="name">' + esc(name) + '</span>' +
      '<span class="track"><span class="fill' + (blue ? ' blue' : '') + '" style="width:' + pct + '%"></span></span>' +
      '<span class="num">' + fmt(value) + '</span></div>';
  }

  function renderBars(el, entries, blue) {
    var max = 1;
    entries.forEach(function (e) { if (e[1] > max) max = e[1]; });
    if (!entries.length) { el.innerHTML = '<div class="empty">هنوز داده‌ای نیست</div>'; return; }
    el.innerHTML = entries.map(function (e) { return barRow(e[0], e[1], max, blue); }).join("");
  }

  function renderKpis(s) {
    var k = s.kpi || {};
    var cards = [
      { v: k.devices, l: "کل دستگاه‌ها", a: false },
      { v: k.installed, l: "نصب‌شده (PWA)", a: false },
      { v: k.pushSubscribers, l: "مشترکین فعال پوش", a: true },
      { v: k.dau, l: "فعال امروز (DAU)", a: false },
      { v: k.wau, l: "۷ روز اخیر (WAU)", a: false },
      { v: k.mau, l: "۳۰ روز اخیر (MAU)", a: false }
    ];
    $("kpis").innerHTML = cards.map(function (c) {
      return '<div class="kpi' + (c.a ? ' accent' : '') + '"><span class="val">' + fmt(c.v) + '</span><span class="lbl">' + esc(c.l) + '</span></div>';
    }).join("");
  }

  function renderTrend(trend) {
    var el = $("trend");
    if (!trend || !trend.length) { el.innerHTML = '<div class="empty">هنوز داده‌ای نیست</div>'; return; }
    var W = 640, H = 210, padL = 34, padR = 14, padT = 14, padB = 30;
    var n = trend.length;
    var maxA = 1, maxR = 1;
    trend.forEach(function (d) { if (d.active > maxA) maxA = d.active; if (d.recordings > maxR) maxR = d.recordings; });
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var step = plotW / n;
    var bw = Math.max(6, Math.min(26, step * 0.46));
    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="روند ۱۴ روز اخیر">';
    // grid lines
    for (var g = 0; g <= 3; g++) {
      var gy = padT + plotH - (plotH * g / 3);
      out += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>';
      out += '<text x="' + (padL - 6) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="rgba(255,255,255,0.35)">' + fmt(Math.round(maxA * g / 3)) + '</text>';
    }
    // bars (active users)
    trend.forEach(function (d, i) {
      var x = padL + step * i + (step - bw) / 2;
      var h = (d.active / maxA) * plotH;
      var y = padT + plotH - h;
      out += '<g><title>' + esc(d.day) + ' — فعال: ' + fmt(d.active) + '، ضبط: ' + fmt(d.recordings) + '، رویداد: ' + fmt(d.events) + '</title>' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, h).toFixed(1) + '" rx="3" fill="' + (d.day === trend[trend.length - 1].day ? "#f8a01c" : "rgba(248,160,28,0.55)") + '"/></g>';
      if (i % 2 === 0 || i === n - 1) {
        out += '<text x="' + (padL + step * i + step / 2).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="9.5" fill="rgba(255,255,255,0.4)">' + esc(String(d.day).slice(5)) + '</text>';
      }
    });
    // line (recordings)
    var pts = trend.map(function (d, i) {
      var x = padL + step * i + step / 2;
      var y = padT + plotH - (d.recordings / maxR) * plotH;
      return x.toFixed(1) + "," + y.toFixed(1);
    });
    out += '<polyline fill="none" stroke="#b5e37a" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="' + pts.join(" ") + '"/>';
    trend.forEach(function (d, i) {
      var x = padL + step * i + step / 2;
      var y = padT + plotH - (d.recordings / maxR) * plotH;
      out += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.6" fill="#b5e37a"/>';
    });
    out += '</svg>';
    el.innerHTML = out;
  }

  function renderUsage(usage) {
    var today = (usage && usage.today) || {};
    var total = (usage && usage.total) || {};
    var rows = USAGE_ROWS.slice();
    var extra = Object.keys(total).filter(function (k) {
      return k !== "total" && !USAGE_ROWS.some(function (r) { return r[0] === k; });
    });
    extra.forEach(function (k) { rows.push([k, k]); });
    $("usage-body").innerHTML = rows.map(function (r) {
      return "<tr><td>" + esc(r[1]) + "</td><td>" + fmt(today[r[0]] || 0) + "</td><td>" + fmt(total[r[0]] || 0) + "</td></tr>";
    }).join("");
  }

  function renderChips(el, items, keyName, emptyText) {
    if (!items || !items.length) { el.innerHTML = '<div class="empty">' + esc(emptyText) + '</div>'; return; }
    el.innerHTML = items.map(function (it) {
      return '<span class="chip">' + esc(it[keyName]) + ' <b>' + fmt(it.count) + '</b></span>';
    }).join("");
  }

  function renderStats(s) {
    $("ver-label").textContent = s.workerVersion ? "v" + s.workerVersion : "";
    renderKpis(s);
    var p = s.platforms || {};
    renderBars($("platforms"), [
      [PLATFORM_LABEL.ios, p.ios || 0],
      [PLATFORM_LABEL.android, p.android || 0],
      [PLATFORM_LABEL.desktop, p.desktop || 0],
      [PLATFORM_LABEL.other, p.other || 0]
    ], false);
    var l = s.languages || {};
    renderBars($("languages"), [[LANG_LABEL.fa, l.fa || 0], [LANG_LABEL.en, l.en || 0]], true);
    renderTrend(s.trend || []);
    renderUsage(s.usage || {});
    renderChips($("models"), s.models || [], "model", "هنوز مدلی گزارش نشده");
    renderChips($("versions"), s.versions || [], "version", "هنوز نسخه‌ای گزارش نشده");
  }

  function loadStats() {
    api("/admin/api/stats").then(function (r) {
      if (r.status === 401) { showLogin("نشست تمام شده؛ دوباره وارد شو."); return; }
      if (!r.ok) {
        $("dash-error").textContent = r.data.error === "analytics_not_configured"
          ? "دیتابیس آمار (D1) روی سرور متصل نیست."
          : "دریافت آمار ناموفق بود (خطای " + r.status + ").";
        $("dash-error").hidden = false;
        return;
      }
      $("dash-error").hidden = true;
      renderStats(r.data);
    }).catch(function () {
      $("dash-error").textContent = "ارتباط با سرور برقرار نشد.";
      $("dash-error").hidden = false;
    });
  }

  /* ---------------- Broadcast ---------------- */
  function renderHistory(list) {
    var el = $("history");
    if (!list || !list.length) { el.innerHTML = '<div class="empty">هنوز پوش همگانی ارسال نشده است.</div>'; return; }
    el.innerHTML = list.map(function (b) {
      return '<div class="hist-item">' +
        '<div class="hist-head"><strong>' + esc(b.title) + '</strong><span class="hint">' + esc(fmtTime(b.createdAt)) + '</span></div>' +
        '<div class="hist-body">' + esc(b.body) + '</div>' +
        '<div class="chips">' +
        '<span class="chip small">زبان: ' + esc(FILTER_LABEL[b.filterLang] || b.filterLang) + '</span>' +
        '<span class="chip small">پلتفرم: ' + esc(FILTER_LABEL[b.filterPlatform] || b.filterPlatform) + '</span>' +
        '<span class="chip small">هدف: <b>' + fmt(b.totalTargeted) + '</b></span>' +
        '<span class="chip small ok">موفق: <b>' + fmt(b.sentOk) + '</b></span>' +
        '<span class="chip small' + (b.sentFailed > 0 ? ' bad' : '') + '">ناموفق: <b>' + fmt(b.sentFailed) + '</b></span>' +
        '<span class="chip small">منقضی: <b>' + fmt(b.expiredRemoved) + '</b></span>' +
        '</div>' +
        (b.url && b.url !== "./" ? '<div class="hint" style="margin-top:6px" dir="ltr">' + esc(b.url) + '</div>' : '') +
      '</div>';
    }).join("");
  }

  function loadBroadcasts() {
    api("/admin/api/broadcasts").then(function (r) {
      if (r.status === 401) { showLogin("نشست تمام شده؛ دوباره وارد شو."); return; }
      if (r.ok) renderHistory(r.data.broadcasts || []);
    }).catch(function () {});
  }

  $("preview-btn").addEventListener("click", function () {
    var out = $("preview-out");
    out.hidden = false;
    out.className = "hint";
    out.textContent = "در حال شمارش…";
    api("/admin/api/broadcast/preview", {
      method: "POST",
      body: { filterLang: $("b-lang").value, filterPlatform: $("b-platform").value }
    }).then(function (r) {
      if (r.status === 401) { showLogin("نشست تمام شده؛ دوباره وارد شو."); return; }
      if (!r.ok) { out.className = "hint bad"; out.textContent = "شمارش ناموفق بود (خطای " + r.status + ")."; return; }
      var d = r.data;
      out.className = "hint ok";
      out.textContent = "هدف: " + fmt(d.targeted) + " مشترک از " + fmt(d.totalSubscribers) + " مشترک پوش" + (d.excluded ? " (" + fmt(d.excluded) + " خارج از فیلتر)" : "");
    }).catch(function () {
      out.className = "hint bad";
      out.textContent = "ارتباط با سرور برقرار نشد.";
    });
  });

  var sending = false;
  function setSendStatus(text, tone) {
    var el = $("send-status");
    el.textContent = text || "";
    el.className = "hint" + (tone ? " " + tone : "");
  }

  $("send-btn").addEventListener("click", function () {
    if (sending) return;
    var title = $("b-title").value.trim();
    var body = $("b-body").value.trim();
    if (!title || !body) { setSendStatus("عنوان و متن اعلان الزامی است.", "bad"); return; }
    var filterLang = $("b-lang").value;
    var filterPlatform = $("b-platform").value;
    if (!window.confirm("پوش «" + title + "» برای مشترکین هدف ارسال شود؟")) return;

    sending = true;
    $("send-btn").disabled = true;
    $("send-progress").hidden = false;
    $("send-progress-bar").style.width = "0%";
    setSendStatus("در حال ارسال…");

    var first = { title: title, body: body, url: $("b-url").value.trim() || "./", filterLang: filterLang, filterPlatform: filterPlatform };
    var totalTargeted = 0;

    function step(reqBody, isFirst) {
      return api("/admin/api/broadcast", { method: "POST", body: reqBody }).then(function (r) {
        if (r.status === 401) { showLogin("نشست تمام شده؛ دوباره وارد شو."); throw new Error("auth"); }
        if (!r.ok) throw new Error("خطای " + r.status);
        var d = r.data;
        if (isFirst) totalTargeted = d.totalTargeted || 0;
        var processed = (d.cursor || 0);
        var pct = totalTargeted > 0 ? Math.min(100, Math.round((processed / totalTargeted) * 100)) : (d.done ? 100 : 0);
        $("send-progress-bar").style.width = pct + "%";
        if (!d.done) {
          setSendStatus("در حال ارسال " + fmt(processed) + " از " + fmt(totalTargeted) + "…");
          return step({ broadcastId: d.broadcastId, cursor: d.cursor }, false);
        }
        $("send-progress-bar").style.width = "100%";
        setSendStatus("ارسال شد: " + fmt(d.sentOk) + " موفق، " + fmt(d.sentFailed) + " ناموفق، " + fmt(d.expiredRemoved) + " منقضی.", d.sentFailed > 0 ? "bad" : "ok");
        $("b-title").value = "";
        $("b-body").value = "";
        $("b-url").value = "";
        return d;
      });
    }

    step(first, true).then(function (d) {
      if (d) {
        loadBroadcasts();
        loadStats();
        if (d.totalTargeted === 0) setSendStatus("مشترک پوشی با این فیلتر وجود ندارد.", "bad");
      }
    }).catch(function (err) {
      if (!err || err.message !== "auth") setSendStatus("ارسال قطع شد: " + (err && err.message ? err.message : "خطای شبکه"), "bad");
    }).then(function () {
      sending = false;
      $("send-btn").disabled = false;
      setTimeout(function () { $("send-progress").hidden = true; }, 4000);
    });
  });

  $("refresh-btn").addEventListener("click", function () {
    loadStats();
    loadBroadcasts();
  });

  /* ---------------- Boot ---------------- */
  if (document.body.getAttribute("data-authed") === "1") {
    showDash();
    loadStats();
    loadBroadcasts();
  } else {
    showLogin("");
  }
})();
</script>
</body>
</html>
`;

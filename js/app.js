// نقطهٔ ورود برنامه: راه‌اندازی ذخیره‌سازی، پوسته، ناوبری، سرویس‌ورکر و تب‌ها

import { initStore, onChange, APP_VERSION } from './store.js';
import { initThemeWatcher, cycleTheme, applyTheme } from './theme.js';
import { initNotes } from './notes.js';
import { initTasks, openTaskCount } from './tasks.js';
import { initReminders, pendingReminderCount } from './reminders.js';
import { initSettings, refreshSettings } from './settings.js';
import { $, $$, toast, toFaDigits } from './util.js';

const TABS = ['notes', 'tasks', 'reminders', 'settings'];
let currentTab = 'notes';

function setBadge(ids, count) {
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.hidden = !count;
    el.textContent = count ? toFaDigits(String(count)) : '';
  }
}

function updateBadges() {
  setBadge(['badge-tasks', 'badge-tasks-m'], openTaskCount());
  setBadge(['badge-reminders', 'badge-reminders-m'], pendingReminderCount());
}

function switchTab(tab, { updateHash = true } = {}) {
  if (!TABS.includes(tab)) tab = 'notes';
  currentTab = tab;
  for (const name of TABS) {
    const panel = document.getElementById('panel-' + name);
    if (panel) panel.hidden = name !== tab;
  }
  for (const b of $$('[data-tab]')) {
    const on = b.dataset.tab === tab;
    b.classList.toggle('is-active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  if (updateHash && location.hash !== '#' + tab) {
    try { history.replaceState(null, '', '#' + tab); } catch { location.hash = tab; }
  }
  if (tab === 'settings') refreshSettings();
  try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch { /* بی‌اهمیت */ }
}

window.__switchTab = switchTab;

function setupNav() {
  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-tab]');
    if (!btn) return;
    switchTab(btn.dataset.tab);
  });
  window.addEventListener('hashchange', () => {
    const tab = location.hash.replace(/^#/, '');
    if (tab && tab !== currentTab) switchTab(tab, { updateHash: false });
  });
  const themeBtn = $('#theme-btn');
  if (themeBtn) themeBtn.addEventListener('click', () => { cycleTheme(); });
}

function updateNetChip() {
  const chip = $('#net-chip');
  if (!chip) return;
  const online = navigator.onLine;
  chip.textContent = online ? 'آنلاین' : 'آفلاین';
  chip.classList.toggle('is-online', online);
  chip.classList.toggle('is-offline', !online);
  chip.title = online
    ? 'اینترنت برقرار است — اما تشخیص گفتار همیشه روی دستگاه انجام می‌شود و صدایی ارسال نمی‌شود.'
    : 'بدون اینترنت — برنامه، مدل ذخیره‌شده و همهٔ یادداشت‌ها کاملاً آفلاین کار می‌کنند.';
}

function setupInstall() {
  let deferred = null;
  const btn = $('#install-btn');
  if (!btn) return;
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    deferred = ev;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    try {
      deferred.prompt();
      await deferred.userChoice;
    } catch (err) {
      console.warn('نصب برنامه ناموفق بود:', err);
    }
    deferred = null;
    btn.hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    btn.hidden = true;
    toast('برنامه روی دستگاه نصب شد ✓', 'ok');
  });
}

async function registerSW() {
  if (!('serviceWorker' in navigator)) {
    console.warn('این مرورگر از Service Worker پشتیبانی نمی‌کند؛ برای کار آفلاین به HTTPS نیاز است.');
    return;
  }
  if (!window.isSecureContext) {
    console.warn('صفحه در بافت امن (HTTPS یا localhost) نیست؛ سرویس‌ورکر ثبت نمی‌شود.');
    return;
  }
  try {
    const hadController = !!navigator.serviceWorker.controller;
    let notified = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || notified) return;
      notified = true;
      toast('نسخهٔ جدید برنامه آماده است؛ دفعهٔ بعد که برنامه را باز کنی به‌روز می‌شود.', 'info', { duration: 5000 });
    });
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    // بررسی وجود نسخهٔ جدید در هر بار باز شدن
    reg.update().catch(() => {});
  } catch (err) {
    console.warn('ثبت Service Worker ناموفق بود:', err);
  }
}

async function boot() {
  try {
    await initStore();
  } catch (err) {
    console.error('راه‌اندازی ذخیره‌سازی ناموفق:', err);
  }
  initThemeWatcher();
  applyTheme();
  setupNav();
  updateNetChip();
  setupInstall();
  window.addEventListener('online', updateNetChip);
  window.addEventListener('offline', updateNetChip);

  initNotes();
  initTasks();
  initReminders();
  initSettings();

  onChange(() => updateBadges());
  updateBadges();

  const startTab = (location.hash || '').replace(/^#/, '') || 'notes';
  switchTab(startTab, { updateHash: false });

  registerSW();
  setInterval(updateBadges, 30000);

  document.documentElement.dataset.appVersion = APP_VERSION;
  document.documentElement.classList.add('app-ready');
}

boot().catch((err) => {
  console.error('boot error', err);
  toast('خطا در راه‌اندازی برنامه: ' + ((err && err.message) || String(err)), 'error', { duration: 8000 });
});

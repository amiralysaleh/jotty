// مدیریت پوسته (روشن / تیره / خودکار)

import { getState, update } from './store.js';
import { $, icon } from './util.js';

export function currentTheme() {
  const t = getState()?.settings?.theme;
  return t === 'light' || t === 'dark' ? t : 'auto';
}

export function effectiveTheme() {
  const t = currentTheme();
  if (t !== 'auto') return t;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme() {
  const t = currentTheme();
  const root = document.documentElement;
  root.dataset.theme = t;
  const eff = effectiveTheme();
  const meta = document.querySelector('meta[name="theme-color"]:not([media])');
  const color = eff === 'dark' ? '#0a1120' : '#f3f5f9';
  if (meta) meta.setAttribute('content', color);
  const btn = $('#theme-btn');
  if (btn) {
    btn.innerHTML = icon(eff === 'dark' ? 'moon' : 'sun');
    btn.title = eff === 'dark' ? 'پوستهٔ تیره — برای تغییر کلیک کن' : 'پوستهٔ روشن — برای تغییر کلیک کن';
  }
}

export function setTheme(theme) {
  const t = theme === 'light' || theme === 'dark' ? theme : 'auto';
  update((s) => { s.settings.theme = t; }, 'settings');
  applyTheme();
}

export function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const cur = currentTheme();
  setTheme(order[(order.indexOf(cur) + 1) % order.length]);
}

export function initThemeWatcher() {
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => { if (currentTheme() === 'auto') applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', handler);
    else if (mq.addListener) mq.addListener(handler);
  } catch { /* بی‌اهمیت */ }
  applyTheme();
}

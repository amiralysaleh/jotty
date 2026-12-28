// ابزارهای عمومی برنامه: انتخابگرها، قالب‌بندی فارسی، اعلان‌های کوچک و مودال

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function uid(prefix = 'id') {
  const rand = (globalThis.crypto && crypto.getRandomValues)
    ? Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

export function debounce(fn, ms = 200) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

/* ---------- اعداد و اندازه‌ها ---------- */

export function faNum(n, maxFrac = 1) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  try {
    return v.toLocaleString('fa-IR', { maximumFractionDigits: maxFrac });
  } catch {
    return String(v);
  }
}

export function formatBytes(bytes) {
  if (bytes == null || !Number.isFinite(bytes)) return '';
  if (bytes < 1000) return `${faNum(bytes, 0)} بایت`;
  if (bytes < 1e6) return `${faNum(bytes / 1e3, 0)} کیلوبایت`;
  if (bytes < 1e9) return `${faNum(bytes / 1e6, 1)} مگابایت`;
  return `${faNum(bytes / 1e9, 2)} گیگابایت`;
}

export function formatMB(bytes) {
  return `${faNum(bytes / 1e6, 1)} مگابایت`;
}

export function toFaDigits(str) {
  return String(str).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return toFaDigits(`${mm}:${ss}`);
}

export function wordCount(text) {
  const t = String(text || '').trim();
  if (!t) return 0;
  return t.split(/[\s\u200c]+/).filter(Boolean).length;
}

/* ---------- تاریخ و زمان (تقویم فارسی از طریق Intl) ---------- */

const FA = 'fa-IR';

function safeFormat(date, opts) {
  try {
    return new Intl.DateTimeFormat(FA, opts).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatDateOnly(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return safeFormat(d, { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatTimeOnly(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return safeFormat(d, { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return `${safeFormat(d, { year: 'numeric', month: 'long', day: 'numeric' })}، ساعت ${safeFormat(d, { hour: '2-digit', minute: '2-digit' })}`;
}

export function formatWeekdayDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return safeFormat(d, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function sameDay(a, b) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

export function dayOffsetFromToday(iso, now = new Date()) {
  const target = startOfDay(new Date(iso)).getTime();
  const today = startOfDay(now).getTime();
  return Math.round((target - today) / 86400000);
}

export function relativeDayLabel(iso, now = new Date()) {
  const off = dayOffsetFromToday(iso, now);
  if (off === 0) return 'امروز';
  if (off === 1) return 'فردا';
  if (off === -1) return 'دیروز';
  if (off === 2) return 'پس‌فردا';
  return formatWeekdayDate(iso);
}

// متن کوتاه فاصله زمانی تا یک لحظه: «۲۵ دقیقه دیگر»، «۳ ساعت گذشته»
export function relativeDurationFa(iso, now = new Date()) {
  const diff = new Date(iso).getTime() - now.getTime();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  let amount;
  if (mins < 1) amount = 'کمتر از یک دقیقه';
  else if (mins < 60) amount = `${faNum(mins, 0)} دقیقه`;
  else if (mins < 60 * 24) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    amount = m >= 5 ? `${faNum(h, 0)} ساعت و ${faNum(m, 0)} دقیقه` : `${faNum(h, 0)} ساعت`;
  } else {
    const d = Math.floor(mins / (60 * 24));
    amount = `${faNum(d, 0)} روز`;
  }
  return diff >= 0 ? `${amount} دیگر` : `${amount} گذشته`;
}

export function toLocalInputValue(date = new Date()) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(value) {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d) ? null : d;
}

export function nextHourDate(now = new Date()) {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

/* ---------- دانلود و کپی ---------- */

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(text) {
  const t = String(text ?? '');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch { /* ادامه با روش جایگزین */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/* ---------- پیام‌های کوچک (Toast) ---------- */

export function toast(message, type = 'info', { duration = 3400 } = {}) {
  const wrap = $('#toast-wrap');
  if (!wrap) return;
  const icons = { ok: 'check', error: 'x', warn: 'bell', info: 'spark' };
  const el = document.createElement('div');
  el.className = `toast is-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(icons[type] || 'spark')}<span>${esc(message)}</span>`;
  wrap.appendChild(el);
  while (wrap.children.length > 3) wrap.firstElementChild.remove();
  const remove = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 260);
  };
  const timer = setTimeout(remove, duration);
  el.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
}

/* ---------- مودال ---------- */

let modalCleanup = null;

export function closeModal() {
  const root = $('#modal-root');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
  document.body.style.overflow = '';
  if (modalCleanup) {
    try { modalCleanup(); } catch { /* بی‌اهمیت */ }
    modalCleanup = null;
  }
}

export function openModal({ title, iconName = '', html = '', onMount = null, onClose = null, className = '' }) {
  closeModal();
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head">
        <h3 class="modal-title">${iconName ? icon(iconName) : ''}<span>${esc(title)}</span></h3>
        <button type="button" class="modal-close" data-modal-close aria-label="بستن">${icon('x')}</button>
      </div>
      <div class="modal-body">${html}</div>
    </div>`;
  root.hidden = false;
  document.body.style.overflow = 'hidden';

  const onKey = (ev) => {
    if (ev.key === 'Escape') closeModal();
  };
  const onBackdrop = (ev) => {
    if (ev.target === root) closeModal();
  };
  const onCloseClick = (ev) => {
    if (ev.target.closest('[data-modal-close]')) closeModal();
  };
  document.addEventListener('keydown', onKey);
  root.addEventListener('mousedown', onBackdrop);
  root.addEventListener('click', onCloseClick);
  modalCleanup = () => {
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('mousedown', onBackdrop);
    root.removeEventListener('click', onCloseClick);
    if (typeof onClose === 'function') onClose();
  };

  const modal = root.querySelector('.modal');
  const mountResult = typeof onMount === 'function' ? onMount(modal) : null;

  // تمرکز روی اولین ورودی
  requestAnimationFrame(() => {
    const first = modal.querySelector('input:not([type=hidden]), textarea, select, button.btn-primary, button');
    if (first && !first.disabled) first.focus({ preventScroll: true });
  });

  return { root, modal, close: closeModal, extra: mountResult };
}

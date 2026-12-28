// تب ریمایندرها: ساخت یادآور (متنی/دیکته)، گروه‌بندی عقب‌افتاده/امروز/به‌زودی/انجام‌شده،
// اعلان مرورگر هنگام باز بودن برنامه و خروجی .ics برای تقویم گوشی

import { getState, update, onChange } from './store.js';
import {
  $, esc, uid, icon, toast, openModal, closeModal, formatTimeOnly, formatWeekdayDate,
  relativeDayLabel, relativeDurationFa, sameDay, toLocalInputValue, fromLocalInputValue,
  nextHourDate, downloadBlob,
} from './util.js';
import { buildIcs, icsFilename } from './ics.js';
import { openVoiceModal } from './voice-modal.js';
import { focusNote } from './notes.js';

let els = {};
let checkTimer = null;

function defaultDueDate() {
  return nextHourDate(new Date());
}

export function initReminders() {
  els = {
    title: $('#reminder-title'),
    dt: $('#reminder-datetime'),
    addBtn: $('#reminder-add-btn'),
    micBtn: $('#reminder-mic-btn'),
    quick: $('#reminder-quick'),
    list: $('#reminders-list'),
    notifyStatus: $('#notify-status'),
    notifyBtn: $('#notify-btn'),
  };
  els.dt.value = toLocalInputValue(defaultDueDate());

  els.addBtn.addEventListener('click', addReminder);
  els.title.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); addReminder(); }
  });
  els.dt.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); addReminder(); }
  });
  els.micBtn.addEventListener('click', () => {
    openVoiceModal({
      title: 'دیکته صوتی یادآور',
      onResult: (text) => {
        els.title.value = text;
        els.title.focus();
        toast('متن دیکته در کادر یادآور قرار گرفت؛ تاریخ و ساعت را بررسی کن و «افزودن یادآور» را بزن.', 'ok', { duration: 4500 });
      },
    });
  });
  els.quick.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-quick]');
    if (!b) return;
    const now = new Date();
    let d;
    if (b.dataset.quick === '1h') {
      d = new Date(now.getTime() + 60 * 60 * 1000);
      d.setSeconds(0, 0);
    } else if (b.dataset.quick === 'evening') {
      d = new Date(now);
      d.setHours(21, 0, 0, 0);
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    } else {
      d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    }
    els.dt.value = toLocalInputValue(d);
  });
  els.list.addEventListener('click', onListClick);
  els.notifyBtn.addEventListener('click', onNotifyClick);

  onChange((scope) => {
    if (scope === 'all' || scope === 'reminders' || scope === 'notes') renderReminders();
  });

  updateNotifyUi();
  renderReminders();

  // بررسی زمان‌بندی‌شدهٔ یادآورها هنگام باز بودن برنامه
  if (checkTimer) clearInterval(checkTimer);
  checkTimer = setInterval(checkDueReminders, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkDueReminders();
  });
  window.addEventListener('focus', checkDueReminders);
  setTimeout(checkDueReminders, 1500);
}

/* ---------- افزودن ---------- */

function addReminder() {
  const title = els.title.value.trim();
  const dt = fromLocalInputValue(els.dt.value);
  if (!title) {
    els.title.focus();
    toast('عنوان یادآور را بنویس یا دکمهٔ دیکته را بزن.', 'info');
    return;
  }
  if (!dt) {
    toast('تاریخ و ساعت معتبر انتخاب کن.', 'warn');
    return;
  }
  update((s) => {
    s.reminders.push({
      id: uid('rem'),
      title,
      dueAt: dt.toISOString(),
      done: false,
      noteId: null,
      createdAt: new Date().toISOString(),
      notifiedAt: null,
    });
  }, 'reminders');
  els.title.value = '';
  els.dt.value = toLocalInputValue(defaultDueDate());
  els.title.focus();
  toast('یادآور اضافه شد ✓', 'ok');
  checkDueReminders();
}

/* ---------- نمایش ---------- */

function reminderBadge(r, now) {
  if (r.done) return { cls: 'badge badge-ok', text: 'انجام‌شده' };
  const due = new Date(r.dueAt);
  if (due.getTime() <= now.getTime()) return { cls: 'badge badge-danger', text: `عقب‌افتاده — ${relativeDurationFa(r.dueAt, now)}` };
  if (sameDay(due, now)) return { cls: 'badge badge-warn', text: `امروز — ${relativeDurationFa(r.dueAt, now)}` };
  return { cls: 'badge badge-brand', text: `${relativeDayLabel(r.dueAt, now)} — ${relativeDurationFa(r.dueAt, now)}` };
}

function remItemHtml(r, st, now) {
  const due = new Date(r.dueAt);
  const note = r.noteId ? st.notes.find((n) => n.id === r.noteId) : null;
  const badge = reminderBadge(r, now);
  const overdue = !r.done && due.getTime() <= now.getTime();
  const today = !r.done && !overdue && sameDay(due, now);
  const noteChip = r.noteId
    ? `<button class="link-chip" type="button" data-action="open-note" data-note="${esc(r.noteId)}">${icon('notes')} ${note ? esc((note.title || 'یادداشت مرجع').slice(0, 34)) : 'یادداشت مرجع'}</button>`
    : '';
  return `
    <div class="rem-item ${r.done ? 'is-done' : overdue ? 'is-overdue' : today ? 'is-today' : ''}" data-rem-id="${esc(r.id)}">
      <button class="task-check" type="button" data-action="toggle" data-id="${esc(r.id)}" aria-label="${r.done ? 'برگرداندن به حالت باز' : 'انجام شد'}" aria-pressed="${!!r.done}">${icon('check')}</button>
      <div class="rem-body">
        <div class="rem-title" dir="auto">${esc(r.title)}</div>
        <div class="rem-datetime">
          <span>${icon('calendar')} ${esc(formatWeekdayDate(r.dueAt))}</span>
          <span>${icon('clock')} ${esc(formatTimeOnly(r.dueAt))}</span>
          <span class="${badge.cls}">${esc(badge.text)}</span>
          ${noteChip}
        </div>
        <div class="rem-actions">
          ${r.done ? '' : `<button class="act-btn accent" type="button" data-action="ics" data-id="${esc(r.id)}">${icon('calendar')} افزودن به تقویم (.ics)</button>`}
          <button class="act-btn" type="button" data-action="edit" data-id="${esc(r.id)}">${icon('edit')} ویرایش</button>
          <button class="act-btn danger" type="button" data-action="delete" data-id="${esc(r.id)}">${icon('trash')} حذف</button>
        </div>
      </div>
    </div>`;
}

export function renderReminders() {
  if (!els.list) return;
  const st = getState();
  const now = new Date();
  const all = st.reminders;
  const incomplete = all.filter((r) => !r.done);
  const overdue = incomplete.filter((r) => new Date(r.dueAt).getTime() <= now.getTime()).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
  const today = incomplete.filter((r) => new Date(r.dueAt).getTime() > now.getTime() && sameDay(new Date(r.dueAt), now)).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
  const upcoming = incomplete.filter((r) => new Date(r.dueAt).getTime() > now.getTime() && !sameDay(new Date(r.dueAt), now)).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
  const done = all.filter((r) => r.done).sort((a, b) => new Date(b.doneAt || b.dueAt) - new Date(a.doneAt || a.dueAt));

  if (!all.length) {
    els.list.innerHTML = `<div class="empty">${icon('bell')}<strong>هنوز یادآوری نداری</strong><span>بالا یادآور جدید بساز یا با دیکته بگو؛ برای هشدار تضمینی روی گوشی، هر یادآور را با یک لمس به تقویم اضافه کن.</span></div>`;
    return;
  }

  const parts = [];
  const group = (title, iconName, items) => {
    if (!items.length) return;
    parts.push(`<div class="group-title">${icon(iconName)} ${title} <span class="count">(${items.length.toLocaleString('fa-IR')})</span></div>`);
    parts.push(items.map((r) => remItemHtml(r, st, now)).join(''));
  };
  group('عقب‌افتاده', 'bell', overdue);
  group('امروز', 'clock', today);
  group('به‌زودی', 'calendar', upcoming);
  group('انجام‌شده', 'check', done);
  els.list.innerHTML = parts.join('');
}

/* ---------- اعلان‌ها ---------- */

function notifySupported() {
  return typeof window.Notification !== 'undefined';
}

function updateNotifyUi() {
  if (!els.notifyStatus) return;
  if (!notifySupported()) {
    els.notifyStatus.textContent = 'مرورگر شما از اعلان وب (Notification API) پشتیبانی نمی‌کند؛ از فایل .ics برای تقویم استفاده کن.';
    els.notifyBtn.textContent = 'غیرفعال';
    els.notifyBtn.disabled = true;
    return;
  }
  const perm = Notification.permission;
  if (perm === 'granted') {
    els.notifyStatus.textContent = 'اعلان مرورگر فعال است — هشدارها هنگام باز بودن برنامه نمایش داده می‌شوند.';
    els.notifyBtn.textContent = 'ارسال اعلان آزمایشی';
    els.notifyBtn.disabled = false;
  } else if (perm === 'denied') {
    els.notifyStatus.textContent = 'دسترسی اعلان رد شده است؛ برای فعال‌کردن از تنظیمات مرورگر/گوشی اجازه بده، یا از .ics استفاده کن.';
    els.notifyBtn.textContent = 'دسترسی رد شده';
    els.notifyBtn.disabled = true;
  } else {
    els.notifyStatus.textContent = 'برای دریافت اعلان هنگام باز بودن برنامه، دسترسی اعلان را فعال کن.';
    els.notifyBtn.textContent = 'فعال‌سازی';
    els.notifyBtn.disabled = false;
  }
}

async function onNotifyClick() {
  if (!notifySupported()) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification('ویس‌نوت آفلاین', { body: 'اعلان آزمایشی — اعلان‌ها درست کار می‌کنند ✓', icon: './icons/icon-192.png' });
      toast('اعلان آزمایشی ارسال شد.', 'ok');
    } catch (err) {
      toast('ارسال اعلان آزمایشی ناموفق بود: ' + err.message, 'error');
    }
    return;
  }
  try {
    const res = await Notification.requestPermission();
    updateNotifyUi();
    update((s) => { s.settings.notificationsEnabled = res === 'granted'; }, 'settings');
    if (res === 'granted') {
      toast('اعلان مرورگر فعال شد ✓', 'ok');
      try {
        new Notification('ویس‌نوت آفلاین', { body: 'اعلان‌ها فعال شدند ✓', icon: './icons/icon-192.png' });
      } catch { /* بی‌اهمیت */ }
    } else {
      toast('دسترسی اعلان داده نشد.', 'warn');
    }
  } catch (err) {
    toast('درخواست اعلان ناموفق بود: ' + (err.message || err), 'error');
  }
}

function fireReminder(r) {
  const title = `⏰ یادآور: ${r.title}`;
  const body = `زمان: ${relativeDayLabel(r.dueAt)}، ساعت ${formatTimeOnly(r.dueAt)}`;
  if (notifySupported() && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, {
        body,
        icon: './icons/icon-192.png',
        badge: './icons/favicon-32.png',
        tag: 'rem-' + r.id,
      });
      n.onclick = () => {
        try { window.focus(); n.close(); } catch { /* بی‌اهمیت */ }
      };
    } catch (err) {
      console.warn('نمایش اعلان ناموفق بود:', err);
    }
  }
  toast(`${title} — ${body}`, 'warn', { duration: 8000 });
}

export function checkDueReminders() {
  const now = Date.now();
  const due = getState().reminders.filter((r) => !r.done && !r.notifiedAt && new Date(r.dueAt).getTime() <= now);
  if (!due.length) return;
  const stamp = new Date().toISOString();
  update((s) => {
    for (const d of due) {
      const r = s.reminders.find((x) => x.id === d.id);
      if (r && !r.notifiedAt) r.notifiedAt = stamp;
    }
  }, 'reminders');
  for (const r of due) fireReminder(r);
}

/* ---------- اکشن‌ها ---------- */

function downloadIcs(r) {
  const st = getState();
  const note = r.noteId ? st.notes.find((n) => n.id === r.noteId) : null;
  const description = note ? `از یادداشت: ${note.title || ''}\n${(note.text || '').slice(0, 300)}` : 'یادآور از برنامه ویس‌نوت آفلاین';
  const ics = buildIcs({
    uid: r.id,
    title: r.title,
    description,
    start: r.dueAt,
    alarmMinutesBefore: 10,
  });
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  downloadBlob(blob, icsFilename(r));
  toast('فایل تقویم (.ics) دانلود شد — آن را باز کن و به تقویم گوشی اضافه کن تا هشدار مطمئن بگیری.', 'ok', { duration: 5000 });
}

function openEditReminder(r) {
  openModal({
    title: 'ویرایش یادآور',
    iconName: 'edit',
    html: `
      <div>
        <label class="field-label" for="re-title">عنوان یادآور</label>
        <input id="re-title" class="input" type="text" value="${esc(r.title)}" maxlength="200" autocomplete="off">
      </div>
      <div>
        <label class="field-label" for="re-dt">تاریخ و ساعت</label>
        <input id="re-dt" class="input" type="datetime-local" value="${esc(toLocalInputValue(new Date(r.dueAt)))}">
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" id="re-save">${icon('check')} ذخیره</button>
        <button class="btn btn-ghost" type="button" data-modal-close>انصراف</button>
      </div>`,
    onMount: (modal) => {
      const save = () => {
        const title = modal.querySelector('#re-title').value.trim();
        const dt = fromLocalInputValue(modal.querySelector('#re-dt').value);
        if (!title) { toast('عنوان یادآور خالی است.', 'warn'); return; }
        if (!dt) { toast('تاریخ و ساعت معتبر انتخاب کن.', 'warn'); return; }
        update((s) => {
          const x = s.reminders.find((y) => y.id === r.id);
          if (x) {
            x.title = title;
            x.dueAt = dt.toISOString();
            if (dt.getTime() !== new Date(r.dueAt).getTime()) x.notifiedAt = null;
          }
        }, 'reminders');
        closeModal();
        toast('یادآور ویرایش شد ✓', 'ok');
        checkDueReminders();
      };
      modal.querySelector('#re-save').addEventListener('click', save);
      modal.querySelector('#re-title').addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') save();
      });
    },
  });
}

function onListClick(ev) {
  const btn = ev.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;
  const st = getState();
  const r = st.reminders.find((x) => x.id === id);

  if (action === 'toggle' && r) {
    update((s) => {
      const x = s.reminders.find((y) => y.id === id);
      if (x) {
        x.done = !x.done;
        x.doneAt = x.done ? new Date().toISOString() : null;
      }
    }, 'reminders');
    return;
  }
  if (action === 'delete' && r) {
    if (!window.confirm(`یادآور «${r.title}» حذف شود؟`)) return;
    update((s) => { s.reminders = s.reminders.filter((x) => x.id !== id); }, 'reminders');
    toast('یادآور حذف شد.', 'info');
    return;
  }
  if (action === 'edit' && r) {
    openEditReminder(r);
    return;
  }
  if (action === 'ics' && r) {
    downloadIcs(r);
    return;
  }
  if (action === 'open-note') {
    const noteId = btn.dataset.note;
    if (typeof window.__switchTab === 'function') window.__switchTab('notes');
    setTimeout(() => focusNote(noteId), 60);
    return;
  }
}

// تعداد یادآورهای باز که امروز یا عقب‌افتاده‌اند (برای نشان روی ناوبری)
export function pendingReminderCount() {
  const now = new Date();
  return getState().reminders.filter((r) => {
    if (r.done) return false;
    const due = new Date(r.dueAt);
    return due.getTime() <= now.getTime() || sameDay(due, now);
  }).length;
}

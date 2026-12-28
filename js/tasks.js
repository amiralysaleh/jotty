// تب تسک‌ها: افزودن متنی یا دیکته‌ای، اولویت، انجام/باز، ویرایش و اتصال به یادداشت مرجع

import { getState, update, onChange } from './store.js';
import { $, $$, esc, uid, icon, toast, openModal, closeModal, formatDateOnly, faNum } from './util.js';
import { openVoiceModal } from './voice-modal.js';
import { focusNote } from './notes.js';

let filter = 'all';
let els = {};

const PRIORITY_LABEL = { normal: 'عادی', important: 'مهم', urgent: 'فوری' };
const PRIORITY_CLASS = { normal: 'badge', important: 'badge badge-warn', urgent: 'badge badge-danger' };

export function initTasks() {
  els = {
    input: $('#task-input'),
    priority: $('#task-priority'),
    addBtn: $('#task-add-btn'),
    micBtn: $('#task-mic-btn'),
    filters: $('#task-filters'),
    list: $('#tasks-list'),
  };

  els.addBtn.addEventListener('click', addTask);
  els.input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      addTask();
    }
  });
  els.micBtn.addEventListener('click', () => {
    openVoiceModal({
      title: 'دیکته صوتی تسک',
      onResult: (text) => {
        els.input.value = text;
        els.input.focus();
        toast('متن دیکته در کادر تسک قرار گرفت؛ در صورت نیاز ویرایشش کن و «افزودن تسک» را بزن.', 'ok', { duration: 4500 });
      },
    });
  });
  els.filters.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-filter]');
    if (!b) return;
    filter = b.dataset.filter;
    renderTasks();
  });
  els.list.addEventListener('click', onListClick);

  onChange((scope) => {
    if (scope === 'all' || scope === 'tasks' || scope === 'notes') renderTasks();
  });
  renderTasks();
}

function addTask() {
  const title = els.input.value.trim();
  if (!title) {
    els.input.focus();
    toast('عنوان تسک را بنویس یا دکمهٔ دیکته را بزن.', 'info');
    return;
  }
  const priority = els.priority.value;
  update((s) => {
    s.tasks.unshift({
      id: uid('task'),
      title,
      done: false,
      priority,
      noteId: null,
      createdAt: new Date().toISOString(),
      doneAt: null,
    });
  }, 'tasks');
  els.input.value = '';
  if (priority !== 'normal') els.priority.value = 'normal';
  els.input.focus();
  toast('تسک اضافه شد ✓', 'ok');
}

function taskItemHtml(t, st) {
  const note = t.noteId ? st.notes.find((n) => n.id === t.noteId) : null;
  const pr = t.priority || 'normal';
  const noteChip = t.noteId
    ? `<button class="link-chip" type="button" data-action="open-note" data-note="${esc(t.noteId)}">${icon('notes')} ${note ? esc((note.title || 'یادداشت مرجع').slice(0, 36)) : 'یادداشت مرجع'}</button>`
    : '';
  return `
    <div class="task-item ${t.done ? 'is-done' : ''}" data-task-id="${esc(t.id)}">
      <button class="task-check" type="button" data-action="toggle" data-id="${esc(t.id)}" aria-label="${t.done ? 'برگرداندن به باز' : 'انجام شد'}" aria-pressed="${!!t.done}">${icon('check')}</button>
      <div class="task-body">
        <div class="task-title" dir="auto">${esc(t.title)}</div>
        <div class="task-meta">
          <span class="${PRIORITY_CLASS[pr] || 'badge'}">${PRIORITY_LABEL[pr] || 'عادی'}</span>
          ${noteChip}
          <span>${icon('calendar')} ${esc(t.done && t.doneAt ? `انجام: ${formatDateOnly(t.doneAt)}` : formatDateOnly(t.createdAt))}</span>
        </div>
      </div>
      <div class="task-actions">
        <button class="act-btn" type="button" data-action="edit" data-id="${esc(t.id)}" title="ویرایش" aria-label="ویرایش تسک">${icon('edit')}</button>
        <button class="act-btn danger" type="button" data-action="delete" data-id="${esc(t.id)}" title="حذف" aria-label="حذف تسک">${icon('trash')}</button>
      </div>
    </div>`;
}

export function renderTasks() {
  if (!els.list) return;
  const st = getState();
  for (const b of $$('[data-filter]', els.filters)) {
    b.classList.toggle('is-active', b.dataset.filter === filter);
  }
  const all = st.tasks;
  const open = all.filter((t) => !t.done);
  const done = all.filter((t) => t.done);

  const prioRank = { urgent: 0, important: 1, normal: 2 };
  open.sort((a, b) => {
    const pr = (prioRank[a.priority] ?? 2) - (prioRank[b.priority] ?? 2);
    if (pr) return pr;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
  done.sort((a, b) => new Date(b.doneAt || b.createdAt) - new Date(a.doneAt || a.createdAt));

  let shown = [];
  if (filter === 'open') shown = open;
  else if (filter === 'done') shown = done;
  else shown = [...open, ...done];

  if (!all.length) {
    els.list.innerHTML = `<div class="empty">${icon('task')}<strong>هنوز تسکی نداری</strong><span>بالا یک تسک بنویس یا با دکمهٔ «دیکته» بگو؛ می‌توانی از هر یادداشت هم مستقیماً تسک بسازی.</span></div>`;
    return;
  }
  if (!shown.length) {
    els.list.innerHTML = `<div class="empty">${icon('task')}<strong>${filter === 'open' ? 'همهٔ تسک‌ها انجام شده‌اند 🎉' : 'تسک انجام‌شده‌ای نیست'}</strong><span>${filter === 'open' ? 'کار خوبی کردی! تسک جدیدی اضافه کن.' : 'وقتی تسکی را تیک بزنی اینجا نشان داده می‌شود.'}</span></div>`;
    return;
  }

  const parts = [];
  if (filter === 'all') {
    if (open.length) {
      parts.push(`<div class="group-title">${icon('clock')} باز <span class="count">(${faNum(open.length, 0)})</span></div>`);
      parts.push(open.map((t) => taskItemHtml(t, st)).join(''));
    }
    if (done.length) {
      parts.push(`<div class="group-title">${icon('check')} انجام‌شده <span class="count">(${faNum(done.length, 0)})</span></div>`);
      parts.push(done.map((t) => taskItemHtml(t, st)).join(''));
    }
  } else {
    parts.push(shown.map((t) => taskItemHtml(t, st)).join(''));
  }
  els.list.innerHTML = parts.join('');
}

function openEditModal(task) {
  openModal({
    title: 'ویرایش تسک',
    iconName: 'edit',
    html: `
      <div>
        <label class="field-label" for="te-title">عنوان تسک</label>
        <input id="te-title" class="input" type="text" value="${esc(task.title)}" maxlength="200" autocomplete="off">
      </div>
      <div>
        <label class="field-label" for="te-priority">اولویت</label>
        <select id="te-priority" class="input">
          <option value="normal" ${task.priority === 'normal' ? 'selected' : ''}>عادی</option>
          <option value="important" ${task.priority === 'important' ? 'selected' : ''}>مهم</option>
          <option value="urgent" ${task.priority === 'urgent' ? 'selected' : ''}>فوری</option>
        </select>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" id="te-save">${icon('check')} ذخیره</button>
        <button class="btn btn-ghost" type="button" data-modal-close>انصراف</button>
      </div>`,
    onMount: (modal) => {
      const save = () => {
        const title = modal.querySelector('#te-title').value.trim();
        if (!title) { toast('عنوان تسک خالی است.', 'warn'); return; }
        const priority = modal.querySelector('#te-priority').value;
        update((s) => {
          const t = s.tasks.find((x) => x.id === task.id);
          if (t) { t.title = title; t.priority = priority; }
        }, 'tasks');
        closeModal();
        toast('تسک ویرایش شد ✓', 'ok');
      };
      modal.querySelector('#te-save').addEventListener('click', save);
      modal.querySelector('#te-title').addEventListener('keydown', (ev) => {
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

  if (action === 'toggle') {
    update((s) => {
      const t = s.tasks.find((x) => x.id === id);
      if (t) {
        t.done = !t.done;
        t.doneAt = t.done ? new Date().toISOString() : null;
      }
    }, 'tasks');
    return;
  }
  if (action === 'delete') {
    const t = st.tasks.find((x) => x.id === id);
    if (!t) return;
    if (!window.confirm(`تسک «${t.title}» حذف شود؟`)) return;
    update((s) => { s.tasks = s.tasks.filter((x) => x.id !== id); }, 'tasks');
    toast('تسک حذف شد.', 'info');
    return;
  }
  if (action === 'edit') {
    const t = st.tasks.find((x) => x.id === id);
    if (t) openEditModal(t);
    return;
  }
  if (action === 'open-note') {
    const noteId = btn.dataset.note;
    if (typeof window.__switchTab === 'function') window.__switchTab('notes');
    setTimeout(() => focusNote(noteId), 60);
    return;
  }
}

export function openTaskCount() {
  return getState().tasks.filter((t) => !t.done).length;
}

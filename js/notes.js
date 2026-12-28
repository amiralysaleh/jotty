// تب یادداشت‌ها: کارت مدل، ضبط زنده + پاس دوم، رونویسی فایل، و مدیریت یادداشت‌ها

import {
  engine,
  MODEL_PACKS,
  getModelInfo,
  modelProgressLabel,
  importModelFile,
  deleteModel,
} from './engine.js';
import { getState, update, onChange, putAudio, getAudio, deleteAudio } from './store.js';
import { dictation, wordsToText } from './dictation.js';
import { decodeAudioFile, encodeWav } from './recorder.js';
import { extractSuggestions } from './smart.js';
import {
  $, $$, esc, uid, icon, toast, openModal, closeModal, formatClock, formatDateTime, faNum,
  formatMB, formatTimeOnly, relativeDayLabel, wordCount, copyText, toLocalInputValue,
  fromLocalInputValue,
} from './util.js';

let els = {};
let engineReady = false;
let engineError = null;
let modelInfo = null;
let modelDl = null;        // { packId, phase, loaded, total, percent }
let modelBusy = false;
let modelImporting = false;
let modelError = null;
let modelChecking = false;

let recState = null;       // وضعیت جاری دیکته
let recStartedAt = 0;
let timerHandle = null;
let refining = null;       // { progress, noteId }
let fileBusy = null;       // { phase, percent, label }
let highlightId = null;

let searchQuery = '';
let activeTag = null;
let editingId = null;
let draftId = null;
const audioUrls = new Map();

function activePackId() {
  return getState().settings.activeModel || 'en-fa';
}
function activePack() {
  return MODEL_PACKS[activePackId()] || MODEL_PACKS['en-fa'];
}
function getRecLang(packId = activePackId()) {
  const pack = MODEL_PACKS[packId] || MODEL_PACKS['en-fa'];
  const saved = getState().settings.langByPack?.[pack.id];
  return pack.langs.some((l) => l.code === saved) ? saved : pack.defaultLang;
}

function normSearch(s) {
  return String(s || '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .toLowerCase();
}

function deriveTitle(text, fallback = 'یادداشت بدون عنوان') {
  const first = String(text || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  if (!first) return fallback;
  return first.length > 64 ? first.slice(0, 62).trim() + '…' : first;
}

/* ======================================================================
   راه‌اندازی
   ====================================================================== */

export function initNotes() {
  els = {
    modelCard: $('#model-card'),
    modelBody: $('#model-card-body'),
    recBtn: $('#rec-btn'),
    recStatus: $('#rec-status'),
    recTimer: $('#rec-timer'),
    recMeterFill: $('#rec-meter-fill'),
    recProgress: $('#rec-progress'),
    recProgressFill: $('#rec-progress-fill'),
    recProgressLabel: $('#rec-progress-label'),
    liveBox: $('#live-box'),
    liveText: $('#live-text'),
    recLang: $('#rec-lang'),
    recActions: $('.rec-actions'),
    addTextBtn: $('#add-text-note-btn'),
    pickAudioBtn: $('#pick-audio-btn'),
    audioInput: $('#audio-file-input'),
    fileProgress: $('#file-progress'),
    fileProgressFill: $('#file-progress-fill'),
    fileProgressLabel: $('#file-progress-label'),
    notesToolbar: $('.notes-toolbar'),
    searchInput: $('#note-search'),
    tagChips: $('#tag-chips'),
    notesList: $('#notes-list'),
  };

  els.recBtn.addEventListener('click', onRecClick);
  els.addTextBtn.addEventListener('click', createTextNote);
  els.pickAudioBtn.addEventListener('click', () => {
    if (busyReason()) { toast(busyReason(), 'info'); return; }
    els.audioInput.click();
  });
  els.audioInput.addEventListener('change', () => {
    const f = els.audioInput.files && els.audioInput.files[0];
    if (f) handleAudioFile(f);
  });
  els.searchInput.addEventListener('input', () => {
    searchQuery = els.searchInput.value;
    renderNotes();
  });
  els.tagChips.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tag]');
    if (!b) return;
    activeTag = activeTag === b.dataset.tag ? null : b.dataset.tag;
    renderNotes();
  });
  els.notesList.addEventListener('click', onNotesListClick);
  els.notesList.addEventListener('submit', onNotesListSubmit);
  els.notesList.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && editingId) {
      ev.preventDefault();
      cancelEdit();
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter' && editingId) {
      ev.preventDefault();
      saveEditFromCard(editingId);
    }
  });
  els.modelCard.addEventListener('click', onModelCardClick);
  els.modelCard.addEventListener('change', onModelCardChange);
  els.recLang.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-lang]');
    if (!b) return;
    if (dictation.isBusy) { toast('در حین ضبط نمی‌توان زبان را عوض کرد.', 'info'); return; }
    const packId = activePackId();
    update((s) => { s.settings.langByPack = { ...(s.settings.langByPack || {}), [packId]: b.dataset.lang }; }, 'settings');
    renderRecLang();
  });

  engine.on((ev) => {
    if (ev.type === 'ready') {
      engineReady = true;
      updateRecorderState();
    } else if (ev.type === 'engine-error') {
      engineError = ev.error;
      updateRecorderState();
      refreshModelCard();
    } else if (ev.type === 'model-progress' && ev.packId === activePackId()) {
      modelDl = { packId: ev.packId, phase: ev.phase, loaded: ev.loaded || 0, total: ev.total || activePack().size, percent: ev.percent || 0 };
      refreshModelCard();
      updateRecorderState();
    } else if (ev.type === 'model-stage' && ev.packId === activePackId()) {
      if (ev.stage === 'loading') {
        modelDl = { ...(modelDl || {}), packId: ev.packId, phase: 'loading', loaded: 0, total: activePack().size, percent: 1 };
        refreshModelCard();
        updateRecorderState();
      }
    } else if (ev.type === 'loaded') {
      if (activePack() && ev.file === activePack().file) {
        modelDl = null;
        modelError = null;
        refreshModelInfo();
      }
    } else if (ev.type === 'error') {
      if (ev.where === 'model' || ev.where === 'init') {
        modelDl = null;
        modelError = ev.error.message;
        refreshModelCard();
      }
    }
  });

  onChange((scope) => {
    if (scope === 'all' || scope === 'notes') renderNotes();
    if (scope === 'all' || scope === 'tasks' || scope === 'reminders') renderNotes();
    if (scope === 'all' || scope === 'settings') {
      renderRecLang();
      refreshModelInfo();
    }
    if (scope === 'all') {
      searchQuery = '';
      els.searchInput.value = '';
      activeTag = null;
      editingId = null;
      renderNotes();
    }
  });

  renderRecLang();
  renderNotes();
  refreshModelInfo();
  updateRecorderState();

  // راه‌اندازی موتور در پس‌زمینه
  engine.init().then(() => {
    engineReady = true;
    refreshModelInfo().then(() => {
      updateRecorderState();
      // اگر مدل فعال از قبل ذخیره شده، بی‌صدا در حافظهٔ موتور بارگذاری می‌شود تا اولین ضبط فوری باشد
      const packId = activePackId();
      if (modelInfo && modelInfo.cached && !engine.isModelLoaded(packId)) {
        engine.ensureModel(packId).catch((err) => console.warn('پیش‌بارگذاری مدل ناموفق بود:', err));
      }
    });
  }).catch((err) => {
    engineError = err.message || String(err);
    updateRecorderState();
    refreshModelCard();
  });
}

/* ======================================================================
   کارت مدل
   ====================================================================== */

async function refreshModelInfo() {
  modelChecking = true;
  renderModelCard();
  try {
    modelInfo = await getModelInfo(activePackId());
  } catch (err) {
    modelInfo = { cached: false, size: activePack().size };
    console.warn('خواندن وضعیت مدل ناموفق بود:', err);
  }
  modelChecking = false;
  renderModelCard();
  updateRecorderState();
}

function sourceLabel(source) {
  if (!source) return '';
  if (source.startsWith('local:')) return `واردشده از دستگاه (${source.slice(6)})`;
  if (source.includes('hf-mirror.com')) return 'دانلود از آینهٔ hf-mirror';
  if (source.includes('huggingface.co')) return 'دانلود از HuggingFace';
  return source;
}

function refreshModelCard() {
  renderModelCard();
}

function renderModelCard() {
  if (!els.modelBody) return;
  const packId = activePackId();
  const pack = activePack();

  if (engineError && !engineReady) {
    els.modelBody.innerHTML = `
      <div class="model-head">
        <div class="model-icon" style="background:var(--danger-soft);color:var(--danger)">${icon('x')}</div>
        <div class="model-head-text">
          <div class="model-title">موتور تشخیص گفتار راه‌اندازی نشد</div>
          <div class="model-desc">${esc(engineError)}</div>
        </div>
      </div>
      <div class="model-actions">
        <button class="btn btn-ghost btn-sm" type="button" id="model-reload-btn">${icon('edit')} تلاش دوباره</button>
      </div>`;
    return;
  }

  const dl = modelDl && modelDl.packId === packId ? modelDl : null;
  const cached = !!(modelInfo && modelInfo.cached);
  const filesList = (modelStateText) => `
    <div class="model-files">
      <div class="model-file">
        <span class="mf-name"><code>${esc(pack.gzName)}</code><em>${formatMB(pack.size)}</em></span>
        <span class="state ${modelStateText.ok ? 'ok' : ''}">${modelStateText.label}</span>
      </div>
      <div class="model-file">
        <span class="mf-name"><code>silero_vad.onnx.gz</code><em>${formatMB(1936861)}</em></span>
        <span class="state ok">${icon('check')} همراه برنامه</span>
      </div>
      <div class="model-file">
        <span class="mf-name"><code>tinypar.tpar.gz</code><em>${formatMB(714826)}</em></span>
        <span class="state ok">${icon('check')} همراه برنامه</span>
      </div>
    </div>`;

  if (dl) {
    const phase = dl.phase;
    let title = 'در حال آماده‌سازی مدل…';
    if (phase === 'connecting' || phase === 'downloading') title = 'در حال دانلود مدل تشخیص گفتار…';
    else if (phase === 'verifying') title = 'بررسی سلامت فایل مدل…';
    else if (phase === 'loading') title = 'بارگذاری مدل در موتور…';
    else if (phase === 'reading' || phase === 'storing') title = 'خواندن فایل مدل از دستگاه…';
    else if (phase === 'done') title = 'ذخیرهٔ مدل در حافظه دستگاه…';
    const percent = Math.round(Math.min(1, Math.max(0, dl.percent || 0)) * 100);
    const label = phase === 'loading'
      ? `در حال بارگذاری در حافظهٔ موتور (${formatMB(pack.size)})`
      : (modelProgressLabel({ phase, loaded: dl.loaded, total: dl.total, percent: dl.percent }) || title);
    els.modelBody.innerHTML = `
      <div class="model-head">
        <div class="model-icon">${icon('download')}</div>
        <div class="model-head-text">
          <div class="model-title">${esc(title)} <span class="badge badge-brand">${pack.title}</span></div>
          <div class="model-desc">فقط یک‌بار لازم است؛ فایل در حافظهٔ دستگاه می‌ماند و بعد از آن برنامه کاملاً آفلاین کار می‌کند.</div>
        </div>
      </div>
      ${filesList({ ok: false, label: 'در حال دریافت…' })}
      <div class="model-progress">
        <div class="bar"><span style="width:${phase === 'loading' ? 100 : percent}%"></span></div>
        <div class="model-progress-label"><span>${esc(label)}</span><span>${phase === 'loading' ? '' : `${faNum(percent, 0)}٪`}</span></div>
      </div>`;
    return;
  }

  if (cached) {
    const info = modelInfo || { size: pack.size, source: 'cache' };
    els.modelBody.innerHTML = `
      <div class="model-head">
        <div class="model-icon is-ready">${icon('shield')}</div>
        <div class="model-head-text">
          <div class="model-title">مدل ${esc(pack.title)} آماده است <span class="badge badge-ok">${icon('check')} آفلاین</span></div>
          <div class="model-desc">${esc(pack.short)} — روی حافظهٔ دستگاه ذخیره شده (${formatMB(info.size)})${info.source ? ` · ${esc(sourceLabel(info.source))}` : ''}. بدون نیاز به اینترنت.</div>
        </div>
      </div>
      ${filesList({ ok: true, label: `${icon('check')} آماده` })}
      <div class="model-actions">
        <label class="btn btn-ghost btn-sm" for="model-file-input">${icon('upload')} وارد کردن فایل دیگر</label>
        <input type="file" id="model-file-input" hidden accept=".gz,.tzf,application/gzip,application/octet-stream">
        <button class="btn btn-ghost btn-sm" type="button" id="model-delete-btn">${icon('trash')} حذف از حافظه</button>
      </div>
      ${modelError ? `<div class="model-error">${esc(modelError)}</div>` : ''}`;
    return;
  }

  const checking = modelChecking && !modelInfo;
  els.modelBody.innerHTML = `
    <div class="model-head">
      <div class="model-icon">${icon('download')}</div>
      <div class="model-head-text">
        <div class="model-title">مدل تشخیص گفتار آفلاین — ${esc(pack.title)}</div>
        <div class="model-desc">برای اولین استفاده، فایل مدل (${formatMB(pack.size)}) را یک‌بار دانلود کن. صدای تو هیچ‌وقت به اینترنت فرستاده نمی‌شود؛ این فقط دانلود خود مدل است. ${esc(pack.short)}</div>
      </div>
    </div>
    ${filesList({ ok: false, label: checking ? 'در حال بررسی…' : 'دانلود نشده' })}
    ${modelError ? `<div class="model-error">${esc(modelError)}</div>` : ''}
    <div class="model-actions">
      <button class="btn btn-primary btn-sm" type="button" id="model-download-btn" ${checking ? 'disabled' : ''}>${icon('download')} ${modelError ? 'تلاش مجدد دانلود' : 'دانلود مدل'} (${formatMB(pack.size)})</button>
      <label class="btn btn-ghost btn-sm" for="model-file-input">${icon('upload')} وارد کردن فایل مدل از دستگاه</label>
      <input type="file" id="model-file-input" hidden accept=".gz,.tzf,application/gzip,application/octet-stream">
    </div>
    <p class="hint">اگر HuggingFace در شبکه‌ات کند یا مسدود است، فایل <code>${esc(pack.gzName)}</code> (یا <code>${esc(pack.file)}</code> از حالت فشرده خارج‌شده) را از جای دیگر تهیه کن و با «وارد کردن فایل» اضافه کن.</p>`;
}

async function onModelCardClick(ev) {
  if (ev.target.closest('#model-download-btn')) {
    startModelDownload();
  } else if (ev.target.closest('#model-delete-btn')) {
    const pack = activePack();
    if (!window.confirm(`فایل مدل «${pack.title}» از حافظهٔ دستگاه حذف شود؟`)) return;
    await deleteModel(pack.id);
    modelInfo = { cached: false, size: pack.size };
    modelError = null;
    renderModelCard();
    toast('مدل از حافظه حذف شد.', 'info');
  } else if (ev.target.closest('#model-reload-btn')) {
    location.reload();
  }
}

async function onModelCardChange(ev) {
  if (ev.target && ev.target.id === 'model-file-input') {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (file) importModelFromFile(activePackId(), file);
  }
}

async function startModelDownload() {
  if (modelBusy) return;
  const packId = activePackId();
  const pack = activePack();
  modelBusy = true;
  modelError = null;
  modelDl = { packId, phase: 'connecting', loaded: 0, total: pack.size, percent: 0 };
  renderModelCard();
  updateRecorderState();
  try {
    await engine.init();
    await engine.ensureModel(packId, {
      onProgress: (p) => {
        modelDl = { packId, ...p };
        renderModelCard();
        updateRecorderState();
      },
    });
    modelDl = null;
    modelBusy = false;
    modelError = null;
    await refreshModelInfo();
    toast('مدل دانلود و برای استفادهٔ آفلاین آماده شد ✓', 'ok');
  } catch (err) {
    modelBusy = false;
    modelDl = null;
    modelError = (err && err.message) || String(err);
    renderModelCard();
    toast(modelError, 'error', { duration: 5500 });
  } finally {
    modelBusy = false;
    updateRecorderState();
  }
}

async function importModelFromFile(packId, file) {
  if (modelImporting) return;
  modelImporting = true;
  modelError = null;
  modelDl = { packId, phase: 'reading', loaded: 0, total: file.size, percent: 0 };
  renderModelCard();
  try {
    await importModelFile(packId, file, {
      onProgress: (p) => {
        modelDl = { packId, ...p };
        renderModelCard();
      },
    });
    // اعتبارسنجی واقعی: بارگذاری در موتور وب‌اسمبلی
    modelDl = { packId, phase: 'loading', loaded: 0, total: activePack().size, percent: 1 };
    renderModelCard();
    await engine.init();
    await engine.ensureModel(packId);
    modelDl = null;
    modelImporting = false;
    modelError = null;
    await refreshModelInfo();
    toast('فایل مدل با موفقیت وارد و بارگذاری شد ✓', 'ok');
  } catch (err) {
    modelDl = null;
    modelImporting = false;
    modelError = (err && err.message) || String(err);
    // فایل معیوب در حافظه نماند
    try { await deleteModel(packId); } catch { /* بی‌اهمیت */ }
    await refreshModelInfo();
    toast('فایل مدل پذیرفته نشد: ' + modelError, 'error', { duration: 6000 });
  } finally {
    updateRecorderState();
  }
}

/* ======================================================================
   ضبط زنده
   ====================================================================== */

function renderRecLang() {
  if (!els.recLang) return;
  const packId = activePackId();
  const pack = MODEL_PACKS[packId] || MODEL_PACKS['en-fa'];
  const cur = getRecLang(packId);
  els.recLang.innerHTML = pack.langs
    .map((l) => `<button type="button" data-lang="${esc(l.code)}" class="${l.code === cur ? 'is-active' : ''}" aria-pressed="${l.code === cur}">${esc(l.label)}</button>`)
    .join('');
  els.recLang.hidden = pack.langs.length < 2;
}

function busyReason() {
  if (refining) return 'پردازش نهایی در حال انجام است؛ چند لحظه صبر کن.';
  if (fileBusy) return 'رونویسی فایل در حال انجام است؛ کمی صبر کن.';
  if (dictation.starting) return 'در حال آماده‌سازی ضبط…';
  return '';
}

async function onRecClick() {
  if (refining || fileBusy) {
    toast(busyReason(), 'info');
    return;
  }
  if (dictation.active) {
    await stopRecording();
    return;
  }
  if (dictation.starting) return;
  await startRecording();
}

function startTimer() {
  stopTimer();
  recStartedAt = Date.now();
  els.recTimer.textContent = formatClock(0);
  timerHandle = setInterval(() => {
    els.recTimer.textContent = formatClock((Date.now() - recStartedAt) / 1000);
  }, 250);
}

function stopTimer() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

async function startRecording() {
  const packId = activePackId();
  const lang = getRecLang(packId);
  recState = { phase: 'preparing' };
  els.liveText.textContent = '';
  els.liveBox.hidden = false;
  els.recMeterFill.style.width = '0%';
  updateRecorderState();
  const res = await dictation.start({
    packId,
    lang,
    onState: (s) => {
      recState = s;
      if (s.phase === 'downloading') {
        modelDl = { packId, phase: s.phase, loaded: s.loaded || 0, total: s.total || activePack().size, percent: s.percent || 0 };
        refreshModelCard();
      }
      if (s.phase === 'listening') {
        modelDl = null;
        startTimer();
      }
      if (s.notice === 'mic-processed') {
        toast('میکروفون با پردازش پیش‌فرض مرورگر باز شد (صدای خام در دسترس نبود).', 'info');
      }
      updateRecorderState();
    },
    onPartial: (text) => {
      els.liveText.textContent = text;
      els.liveText.scrollTop = els.liveText.scrollHeight;
    },
    onLevel: (lv) => {
      els.recMeterFill.style.width = `${Math.round(Math.min(1, lv) * 100)}%`;
    },
    onError: (msg) => {
      toast(msg, 'error', { duration: 5500 });
      if (recState && recState.phase !== 'listening') {
        recState = null;
        els.liveBox.hidden = true;
        updateRecorderState();
      }
    },
  });
  if (!res || !res.ok) {
    if (res && res.reason === 'model-downloaded') {
      recState = null;
      modelDl = null;
      els.liveBox.hidden = true;
      await refreshModelInfo();
      updateRecorderState();
      toast('مدل آماده شد ✓ حالا دکمهٔ ضبط را دوباره بزن.', 'ok');
    } else if (res && res.reason !== 'mic') {
      recState = null;
      els.liveBox.hidden = true;
      updateRecorderState();
    } else if (res && res.reason === 'mic') {
      recState = null;
      els.liveBox.hidden = true;
      updateRecorderState();
    }
    return;
  }
  recState = { phase: 'listening' };
  startTimer();
  updateRecorderState();
}

async function stopRecording() {
  stopTimer();
  const result = await dictation.stop();
  recState = null;
  const durationSec = result.durationSec;
  const liveStr = result.liveText || '';
  if (durationSec < 0.25 && !liveStr) {
    resetRecorderUi();
    toast('صدای کافی ضبط نشد؛ دوباره تلاش کن.', 'warn');
    return;
  }

  const st = getState();
  const packId = activePackId();
  const pack = activePack();
  const lang = getRecLang(packId);
  const nowIso = new Date().toISOString();
  const audioId = st.settings.saveAudio && result.pcm.length ? uid('aud') : null;
  const note = {
    id: uid('note'),
    title: liveStr ? deriveTitle(liveStr, 'یادداشت صوتی') : 'یادداشت صوتی',
    text: liveStr,
    tags: [],
    pinned: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    source: 'mic',
    durationSec: Math.round(durationSec * 10) / 10,
    modelId: packId,
    lang,
    audioId,
    refined: false,
  };

  if (audioId) {
    try { await putAudio(audioId, encodeWav(result.pcm)); } catch (err) { console.warn('ذخیره صدا ناموفق:', err); note.audioId = null; }
  }
  update((s) => { s.notes.unshift(note); }, 'notes');
  highlightId = note.id;

  // پاس دوم با دقت بالاتر (تمام‌متن، beam پیش‌فرض کتابخانه)
  refining = { progress: 0, noteId: note.id };
  updateRecorderState();
  let finalText = liveStr;
  let refined = false;
  if (result.pcm.length >= 4800) {
    try {
      const r = await dictation.refine(result.pcm, packId, lang, {
        onProgress: (p) => {
          if (refining) {
            refining.progress = p;
            els.recProgressFill.style.width = `${Math.round(p * 100)}%`;
            els.recProgressLabel.textContent = `${faNum(Math.round(p * 100), 0)}٪`;
          }
        },
      });
      if (r && r.text) {
        finalText = r.text;
        refined = true;
      }
    } catch (err) {
      console.warn('پاس دوم ناموفق بود:', err);
      toast('پاس دوم انجام نشد؛ متن زنده ذخیره شد.', 'warn');
    }
  }
  refining = null;

  update((s) => {
    const cur = s.notes.find((n) => n.id === note.id);
    if (cur && cur.updatedAt === note.updatedAt) {
      cur.text = finalText;
      cur.title = deriveTitle(finalText, 'یادداشت صوتی');
      cur.refined = refined;
      cur.updatedAt = new Date().toISOString();
    }
  }, 'notes');

  resetRecorderUi();
  toast(refined ? 'یادداشت صوتی ذخیره شد ✓ (متن با دقت بالا)' : 'یادداشت صوتی ذخیره شد ✓', 'ok');
}

function resetRecorderUi() {
  stopTimer();
  recState = null;
  els.liveBox.hidden = true;
  els.liveText.textContent = '';
  els.recTimer.textContent = formatClock(0);
  els.recMeterFill.style.width = '0%';
  els.recProgress.hidden = true;
  els.recProgressFill.style.width = '0%';
  els.liveBox.hidden = true;
  updateRecorderState();
}

function updateRecorderState() {
  if (!els.recBtn) return;
  const recording = dictation.active;
  const starting = dictation.starting;
  const loadInProgress = !!(modelDl && modelDl.phase === 'loading');
  const hasModel = engineReady && (engine.isModelLoaded(activePackId()) || !!(modelInfo && modelInfo.cached));
  els.recBtn.classList.toggle('is-recording', recording);
  els.recBtn.classList.toggle('is-busy', starting || !!refining || !!fileBusy || loadInProgress);
  els.recBtn.disabled = !!refining || !!fileBusy || starting || loadInProgress || !engineReady;
  els.recBtn.setAttribute('aria-label', recording ? 'توقف ضبط' : 'شروع ضبط صدا');
  els.pickAudioBtn.disabled = recording || starting || !!refining || !!fileBusy || loadInProgress;
  els.addTextBtn.disabled = recording || starting || !!refining || !!fileBusy;

  // نوار پیشرفت رونویسی فایل
  els.fileProgress.hidden = !fileBusy;
  if (fileBusy) {
    els.fileProgressFill.style.width = `${Math.round((fileBusy.percent || 0) * 100)}%`;
    els.fileProgressLabel.textContent = `${fileBusy.label}${fileBusy.percent != null ? ` — ${faNum(Math.round(fileBusy.percent * 100), 0)}٪` : ''}`;
  }

  let status = '';
  let live = false;
  let showRecProgress = false;
  let recPercent = 0;
  let recProgressText = '';

  if (fileBusy) {
    status = fileBusy.label;
  } else if (refining) {
    status = 'پردازش نهایی با دقت بالاتر…';
    showRecProgress = true;
    recPercent = Math.round((refining.progress || 0) * 100);
    recProgressText = `${faNum(recPercent, 0)}٪`;
  } else if (recording) {
    status = 'در حال شنیدن… صحبت کن';
    live = true;
  } else if (starting || loadInProgress || (recState && (recState.phase === 'downloading' || recState.phase === 'loading-model'))) {
    showRecProgress = true;
    if (recState && recState.phase === 'downloading') {
      recPercent = Math.round((recState.percent || 0) * 100);
      status = `دانلود مدل ${activePack().title}: ${faNum(recPercent, 0)}٪`;
      recProgressText = `${faNum(recPercent, 0)}٪`;
    } else if (loadInProgress || (recState && recState.phase === 'loading-model')) {
      recPercent = 100;
      status = 'بارگذاری مدل در موتور…';
      recProgressText = '';
    } else {
      recPercent = 0;
      status = 'در حال آماده‌سازی موتور…';
      recProgressText = '';
    }
  } else if (!engineReady) {
    status = engineError ? 'موتور آماده نشد؛ جزئیات در کارت مدل' : 'در حال آماده‌سازی موتور…';
  } else if (!hasModel) {
    status = 'برای شروع، مدل را دانلود کن (یا دکمهٔ ضبط را بزن تا خودکار دانلود شود)';
  } else {
    status = 'آماده — دکمه را لمس کن و صحبت کن';
  }

  els.recProgress.hidden = !showRecProgress;
  if (showRecProgress) {
    els.recProgressFill.style.width = `${recPercent}%`;
    els.recProgressLabel.textContent = recProgressText;
  }

  els.recStatus.textContent = status;
  els.recStatus.classList.toggle('is-live', live);
  if (recording) els.liveBox.hidden = false;
}

/* ======================================================================
   یادداشت متنی
   ====================================================================== */

function createTextNote() {
  if (busyReason()) { toast(busyReason(), 'info'); return; }
  const nowIso = new Date().toISOString();
  const id = uid('note');
  const note = {
    id,
    title: '',
    text: '',
    tags: [],
    pinned: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    source: 'text',
    durationSec: 0,
    modelId: '',
    lang: '',
    audioId: null,
    refined: true,
  };
  editingId = id;
  draftId = id;
  update((s) => { s.notes.unshift(note); }, 'notes');
  requestAnimationFrame(() => {
    const card = els.notesList.querySelector(`[data-note-id="${id}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const ta = card.querySelector('textarea');
      if (ta) ta.focus();
    }
  });
}

/* ======================================================================
   رونویسی فایل صوتی
   ====================================================================== */

async function handleAudioFile(file) {
  if (busyReason() || dictation.active) {
    toast(busyReason() || 'ابتدا ضبط فعلی را تمام کن.', 'info');
    return;
  }
  const packId = activePackId();
  const pack = MODEL_PACKS[packId];
  const lang = getRecLang(packId);
  fileBusy = { phase: 'decoding', percent: 0, label: `آماده‌سازی «${file.name}»…` };
  updateRecorderState();
  try {
    await engine.init();
    const info = await getModelInfo(packId);
    if (!info.cached) {
      fileBusy = { phase: 'model', percent: 0, label: 'دانلود مدل تشخیص گفتار…' };
      updateRecorderState();
      await engine.ensureModel(packId, {
        onProgress: (p) => {
          fileBusy = { phase: 'model', percent: p.percent || 0, label: `دانلود مدل تشخیص گفتار — ${modelProgressLabel(p)}` };
          updateRecorderState();
        },
      });
      await refreshModelInfo();
    } else {
      await engine.ensureModel(packId);
    }
    fileBusy = { phase: 'decoding', percent: 0, label: `رمزگشایی «${file.name}»…` };
    updateRecorderState();
    const { pcm, durationSec } = await decodeAudioFile(file);
    fileBusy = { phase: 'transcribing', percent: 0, label: 'رونویسی با دقت بالا (تمام‌متن)…' };
    updateRecorderState();
    const res = await engine.transcribePcm(pack.file, lang, pcm.slice(), {
      onPiece: (piece) => {
        fileBusy = { phase: 'transcribing', percent: piece.progress || 0, label: 'رونویسی با دقت بالا (تمام‌متن)…' };
        updateRecorderState();
      },
    });
    const text = wordsToText(res.words).trim();
    if (!text) {
      toast('گفتاری در این فایل تشخیص داده نشد.', 'warn');
    } else {
      const st = getState();
      let audioId = null;
      if (st.settings.saveAudio && file.size <= 25 * 1024 * 1024) {
        audioId = uid('aud');
        try { await putAudio(audioId, file); } catch (err) { console.warn('ذخیره فایل صوتی ناموفق:', err); audioId = null; }
      }
      const nowIso = new Date().toISOString();
      const note = {
        id: uid('note'),
        title: deriveTitle(text),
        text,
        tags: [],
        pinned: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        source: 'file',
        durationSec: Math.round(durationSec * 10) / 10,
        modelId: packId,
        lang: res.lang || lang,
        audioId,
        refined: true,
      };
      highlightId = note.id;
      update((s) => { s.notes.unshift(note); }, 'notes');
      toast('فایل رونویسی شد و به یادداشت‌ها اضافه شد ✓', 'ok');
    }
  } catch (err) {
    console.warn('رونویسی فایل ناموفق:', err);
    toast((err && err.message) || String(err), 'error', { duration: 6000 });
  } finally {
    fileBusy = null;
    els.audioInput.value = '';
    updateRecorderState();
  }
}

/* ======================================================================
   فهرست یادداشت‌ها
   ====================================================================== */

function emptyNotesHtml() {
  const filtered = searchQuery.trim() || activeTag;
  if (filtered) {
    return `<div class="empty">${icon('search')}<strong>یادداشتی پیدا نشد</strong><span>عبارت جستجو یا فیلتر تگ را عوض کن.</span></div>`;
  }
  return `<div class="empty">${icon('mic')}<strong>هنوز یادداشتی نداری</strong><span>دکمهٔ ضبط را بزن و صحبت کن؛ متن روی دستگاه و کاملاً آفلاین به یادداشت تبدیل می‌شود. می‌توانی یادداشت متنی هم بنویسی یا یک فایل صوتی را رونویسی کنی.</span></div>`;
}

function editorHtml(note) {
  const tags = (note.tags || []).join('، ');
  return `
    <form class="note-edit" data-edit-form="${esc(note.id)}">
      <input class="input" name="title" type="text" placeholder="عنوان یادداشت" value="${esc(note.title || '')}" maxlength="120" autocomplete="off">
      <textarea name="text" placeholder="متن یادداشت…">${esc(note.text || '')}</textarea>
      <input class="input" name="tags" type="text" placeholder="تگ‌ها با ویرگول یا فاصله — مثلاً: کار، ایده، خرید" value="${esc(tags)}" autocomplete="off">
      <div class="note-edit-actions">
        <button class="btn btn-primary btn-sm" type="submit">${icon('check')} ذخیره</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="cancel-edit" data-id="${esc(note.id)}">انصراف</button>
      </div>
    </form>`;
}

function suggestionDone(note, sug, st) {
  if (sug.kind === 'task') {
    return st.tasks.some((t) => t.noteId === note.id && t.title === sug.title);
  }
  return st.reminders.some((r) => r.noteId === note.id && r.title === sug.title && r.dueAt === sug.dueAt);
}

function noteCardHtml(note, st) {
  if (editingId === note.id) {
    return `<article class="card note-card" data-note-id="${esc(note.id)}">${editorHtml(note)}</article>`;
  }
  const tagsHtml = (note.tags || []).map((t) => `<span class="note-tag">#${esc(t)}</span>`).join('');
  const text = note.text || '';
  const isLong = text.length > 420;
  const textHtml = text
    ? `<div class="note-text ${isLong ? 'is-clamped' : ''}" dir="auto">${esc(text)}</div>${isLong ? `<button class="more-btn" type="button" data-action="expand" data-id="${esc(note.id)}">نمایش کامل</button>` : ''}`
    : `<div class="note-text is-empty">${note.source === 'mic' ? 'متنی در این ضبط تشخیص داده نشد — ویرایش را بزن و خودت بنویس.' : 'هنوز متنی ندارد — ویرایش را بزن و بنویس.'}</div>`;

  const sourceLabelMap = { mic: 'ضبط صوتی', file: 'فایل صوتی', text: 'متنی' };
  const metaBits = [];
  metaBits.push(`<span>${icon('calendar')} ${esc(formatDateTime(note.createdAt))}</span>`);
  if (note.durationSec > 0) metaBits.push(`<span>${icon('clock')} ${formatClock(note.durationSec)}</span>`);
  metaBits.push(`<span>${icon('notes')} ${faNum(wordCount(text), 0)} کلمه</span>`);
  if (note.source && sourceLabelMap[note.source]) metaBits.push(`<span>${esc(sourceLabelMap[note.source])}</span>`);
  if (note.source === 'mic' && note.refined) metaBits.push('<span class="badge badge-ok">دقت بالا (پاس دوم)</span>');

  let suggestHtml = '';
  if (st.settings.smartSuggestions && text.trim()) {
    const sugs = extractSuggestions(text).slice(0, 3);
    if (sugs.length) {
      const btns = sugs.map((sg, idx) => {
        const done = suggestionDone(note, sg, st);
        let label;
        if (sg.kind === 'task') {
          const pr = sg.priority === 'urgent' ? 'فوری' : sg.priority === 'important' ? 'مهم' : '';
          label = `افزودن تسک: ${sg.title}${pr ? ` (${pr})` : ''}`;
        } else {
          const when = `${relativeDayLabel(sg.dueAt)}، ${formatTimeOnly(sg.dueAt)}`;
          label = `افزودن یادآور: ${sg.title} — ${when}`;
        }
        return `<button class="suggest-btn ${done ? 'is-done' : ''}" type="button" data-action="suggest" data-id="${esc(note.id)}" data-idx="${idx}">${icon(sg.kind === 'task' ? 'task' : 'bell')}<span>${done ? 'افزوده شد ✓ ' : ''}${esc(label)}</span></button>`;
      }).join('');
      suggestHtml = `<div class="suggest-box">
        <div class="suggest-title">${icon('spark')} پیشنهاد خودکار محلی (ساده، بدون هوش مصنوعی)</div>
        ${btns}
      </div>`;
    }
  }

  const audioSlot = note.audioId ? `<div class="note-audio" data-audio-slot="${esc(note.id)}"><span class="audio-loading">در حال بارگذاری صدا…</span></div>` : '';

  return `
    <article class="card note-card ${note.pinned ? 'is-pinned' : ''} ${highlightId === note.id ? 'is-flash' : ''}" data-note-id="${esc(note.id)}">
      <div class="note-head">
        <h3 class="note-title" dir="auto">${esc(note.title || deriveTitle(text))}${tagsHtml}</h3>
        <button class="pin-btn ${note.pinned ? 'is-active' : ''}" type="button" data-action="pin" data-id="${esc(note.id)}" title="${note.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن'}" aria-label="${note.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن'}" aria-pressed="${!!note.pinned}">${icon('pin')}</button>
      </div>
      ${textHtml}
      ${audioSlot}
      <div class="note-meta">${metaBits.join('')}</div>
      ${suggestHtml}
      <div class="note-actions">
        <button class="act-btn" type="button" data-action="copy" data-id="${esc(note.id)}">${icon('copy')} کپی</button>
        <button class="act-btn" type="button" data-action="edit" data-id="${esc(note.id)}">${icon('edit')} ویرایش</button>
        <button class="act-btn accent" type="button" data-action="task" data-id="${esc(note.id)}">${icon('task')} تبدیل به تسک</button>
        <button class="act-btn accent" type="button" data-action="reminder" data-id="${esc(note.id)}">${icon('bell')} تبدیل به ریمایندر</button>
        <button class="act-btn danger" type="button" data-action="delete" data-id="${esc(note.id)}">${icon('trash')} حذف</button>
      </div>
    </article>`;
}

function renderNotes() {
  if (!els.notesList) return;
  const st = getState();
  // چیپ‌های تگ
  const tagCounts = new Map();
  for (const n of st.notes) for (const t of n.tags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  if (activeTag && !tagCounts.has(activeTag)) activeTag = null;
  els.tagChips.innerHTML = [...tagCounts.keys()]
    .sort((a, b) => a.localeCompare(b, 'fa'))
    .map((t) => `<button type="button" class="chip-filter ${t === activeTag ? 'is-active' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`)
    .join('');

  const q = normSearch(searchQuery).trim();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  let list = st.notes.filter((n) => {
    if (activeTag && !(n.tags || []).includes(activeTag)) return false;
    if (!terms.length) return true;
    const hay = normSearch([n.title || '', n.text || '', ...(n.tags || [])].join(' '));
    return terms.every((t) => hay.includes(t));
  });
  list = [...list].sort((a, b) => {
    const pin = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pin) return pin;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  if (!list.length) {
    els.notesList.innerHTML = emptyNotesHtml();
    return;
  }
  els.notesList.innerHTML = list.map((n) => noteCardHtml(n, st)).join('');
  highlightId = null;
  for (const n of list) {
    if (n.audioId && editingId !== n.id) hydrateAudio(n);
  }
}

async function hydrateAudio(note) {
  const slot = els.notesList.querySelector(`[data-audio-slot="${note.id}"]`);
  if (!slot) return;
  let blob = null;
  try { blob = await getAudio(note.audioId); } catch { blob = null; }
  const current = els.notesList.querySelector(`[data-audio-slot="${note.id}"]`);
  if (!current) return;
  if (!blob) {
    current.innerHTML = '<span class="audio-loading">فایل صوتی در حافظه پیدا نشد.</span>';
    return;
  }
  if (!audioUrls.has(note.audioId)) audioUrls.set(note.audioId, URL.createObjectURL(blob));
  const audio = document.createElement('audio');
  audio.controls = true;
  audio.preload = 'metadata';
  audio.src = audioUrls.get(note.audioId);
  current.innerHTML = '';
  current.appendChild(audio);
}

/* ---------- رویدادهای فهرست یادداشت‌ها ---------- */

function findNote(id) {
  return getState().notes.find((n) => n.id === id) || null;
}

async function onNotesListClick(ev) {
  const btn = ev.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;
  const note = findNote(id);
  if (!note && action !== 'cancel-edit') return;

  if (action === 'pin') {
    update((s) => {
      const n = s.notes.find((x) => x.id === id);
      if (n) { n.pinned = !n.pinned; n.updatedAt = new Date().toISOString(); }
    }, 'notes');
    return;
  }
  if (action === 'copy') {
    const ok = await copyText(note.text || '');
    toast(ok ? 'متن یادداشت کپی شد ✓' : 'کپی ناموفق بود.', ok ? 'ok' : 'error');
    return;
  }
  if (action === 'expand') {
    const textEl = btn.closest('.note-card')?.querySelector('.note-text');
    if (textEl) {
      const clamped = textEl.classList.toggle('is-clamped');
      btn.textContent = clamped ? 'نمایش کامل' : 'نمایش کمتر';
    }
    return;
  }
  if (action === 'edit') {
    editingId = id;
    draftId = null;
    renderNotes();
    const card = els.notesList.querySelector(`[data-note-id="${id}"]`);
    if (card) card.querySelector('textarea')?.focus();
    return;
  }
  if (action === 'cancel-edit') {
    cancelEdit();
    return;
  }
  if (action === 'delete') {
    if (!window.confirm('این یادداشت حذف شود؟')) return;
    const audioId = note.audioId;
    update((s) => { s.notes = s.notes.filter((n) => n.id !== id); }, 'notes');
    if (audioId) {
      deleteAudio(audioId);
      const url = audioUrls.get(audioId);
      if (url) { URL.revokeObjectURL(url); audioUrls.delete(audioId); }
    }
    toast('یادداشت حذف شد.', 'info');
    return;
  }
  if (action === 'task') {
    addTaskFromNote(note);
    return;
  }
  if (action === 'reminder') {
    openReminderModal(note);
    return;
  }
  if (action === 'suggest') {
    const idx = Number(btn.dataset.idx);
    const sugs = extractSuggestions(note.text || '');
    const sg = sugs[idx];
    if (!sg) return;
    const nowIso = new Date().toISOString();
    if (sg.kind === 'task') {
      update((s) => {
        if (s.tasks.some((t) => t.noteId === note.id && t.title === sg.title)) return;
        s.tasks.unshift({ id: uid('task'), title: sg.title, done: false, priority: sg.priority || 'normal', noteId: note.id, createdAt: nowIso, doneAt: null });
      }, 'tasks');
      toast('تسک اضافه شد ✓', 'ok');
    } else {
      update((s) => {
        if (s.reminders.some((r) => r.noteId === note.id && r.title === sg.title && r.dueAt === sg.dueAt)) return;
        s.reminders.push({
          id: uid('rem'),
          title: sg.title,
          dueAt: sg.dueAt,
          done: false,
          noteId: note.id,
          createdAt: nowIso,
          notifiedAt: null,
        });
      }, 'reminders');
      toast(`یادآور برای ${relativeDayLabel(sg.dueAt)}، ${formatTimeOnly(sg.dueAt)} اضافه شد ✓`, 'ok');
    }
    return;
  }
}

function cancelEdit() {
  if (!editingId) return;
  const id = editingId;
  editingId = null;
  if (draftId === id) {
    draftId = null;
    update((s) => { s.notes = s.notes.filter((n) => n.id !== id); }, 'notes');
  } else {
    renderNotes();
  }
}

function saveEditFromCard(id) {
  const card = els.notesList.querySelector(`[data-note-id="${id}"]`);
  if (!card) return;
  const form = card.querySelector('[data-edit-form]');
  if (!form) return;
  const titleVal = form.elements.title.value.trim();
  const textVal = form.elements.text.value.replace(/\r\n/g, '\n');
  const tagsRaw = form.elements.tags.value || '';
  const tagSet = new Set();
  for (const piece of tagsRaw.split(/[،,؛;\n]+/)) {
    const t = piece.replace(/^#+/, '').trim();
    if (t && !t.includes(' ')) tagSet.add(t);
    else if (t && t.includes(' ')) {
      for (const w of t.split(/\s+/)) {
        const tt = w.replace(/^#+/, '').trim();
        if (tt) tagSet.add(tt);
      }
    }
  }
  const tags = [...tagSet].slice(0, 10);
  const wasDraft = draftId === id;
  if (wasDraft && !titleVal && !textVal.trim() && !tags.length) {
    editingId = null;
    draftId = null;
    update((s) => { s.notes = s.notes.filter((n) => n.id !== id); }, 'notes');
    return;
  }
  editingId = null;
  draftId = null;
  update((s) => {
    const n = s.notes.find((x) => x.id === id);
    if (!n) return;
    n.text = textVal;
    n.title = titleVal || deriveTitle(textVal);
    n.tags = tags;
    n.updatedAt = new Date().toISOString();
  }, 'notes');
  toast('یادداشت ذخیره شد ✓', 'ok');
}

function onNotesListSubmit(ev) {
  const form = ev.target.closest('[data-edit-form]');
  if (!form) return;
  ev.preventDefault();
  saveEditFromCard(form.dataset.editForm);
}

/* ---------- تبدیل یادداشت به تسک / ریمایندر ---------- */

function addTaskFromNote(note) {
  const sugs = extractSuggestions(note.text || '');
  const taskSug = sugs.find((s) => s.kind === 'task');
  const priority = taskSug ? taskSug.priority : 'normal';
  const title = taskSug ? taskSug.title : deriveTitle(note.text || note.title || 'تسک از یادداشت');
  update((s) => {
    s.tasks.unshift({
      id: uid('task'),
      title,
      done: false,
      priority,
      noteId: note.id,
      createdAt: new Date().toISOString(),
      doneAt: null,
    });
  }, 'tasks');
  toast('به تسک‌ها اضافه شد ✓', 'ok');
}

function openReminderModal(note) {
  const sugs = extractSuggestions(note.text || '');
  const remSug = sugs.find((s) => s.kind === 'reminder');
  const defaultTitle = remSug ? remSug.title : deriveTitle(note.text || note.title || 'یادآور');
  let defaultDue;
  if (remSug && remSug.dueAt) {
    defaultDue = new Date(remSug.dueAt);
  } else {
    defaultDue = new Date();
    defaultDue.setHours(defaultDue.getHours() + 1, 0, 0, 0);
  }
  openModal({
    title: 'تبدیل به ریمایندر',
    iconName: 'bell',
    html: `
      <div>
        <label class="field-label" for="modal-rem-title">عنوان یادآور</label>
        <input id="modal-rem-title" class="input" type="text" value="${esc(defaultTitle)}" maxlength="140" autocomplete="off">
      </div>
      <div>
        <label class="field-label" for="modal-rem-dt">تاریخ و ساعت</label>
        <input id="modal-rem-dt" class="input" type="datetime-local" value="${esc(toLocalInputValue(defaultDue))}">
      </div>
      <p class="hint">بعد از ساخت، می‌توانی با یک لمس فایل <code>.ics</code> را هم به تقویم گوشی اضافه کنی تا هشدار مطمئن بگیری.</p>
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" id="modal-rem-save">${icon('check')} ساخت یادآور</button>
        <button class="btn btn-ghost" type="button" data-modal-close>انصراف</button>
      </div>`,
    onMount: (modal) => {
      const save = async () => {
        const title = modal.querySelector('#modal-rem-title').value.trim() || 'یادآور';
        const dt = fromLocalInputValue(modal.querySelector('#modal-rem-dt').value);
        if (!dt) {
          toast('تاریخ و ساعت معتبر وارد کن.', 'warn');
          return;
        }
        update((s) => {
          s.reminders.push({
            id: uid('rem'),
            title,
            dueAt: dt.toISOString(),
            done: false,
            noteId: note ? note.id : null,
            createdAt: new Date().toISOString(),
            notifiedAt: null,
          });
        }, 'reminders');
        closeModal();
        toast('ریمایندر ساخته شد ✓', 'ok');
      };
      modal.querySelector('#modal-rem-save').addEventListener('click', save);
      modal.querySelector('#modal-rem-dt').addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') save();
      });
    },
  });
}

/* ---------- پرش به یک یادداشت خاص (از تب تسک‌ها/ریمایندرها) ---------- */

export function focusNote(noteId) {
  const note = getState().notes.find((n) => n.id === noteId);
  if (!note) {
    toast('یادداشت مرجع پیدا نشد (حذف شده است).', 'info');
    return;
  }
  activeTag = null;
  searchQuery = '';
  els.searchInput.value = '';
  editingId = null;
  renderNotes();
  requestAnimationFrame(() => {
    const card = els.notesList.querySelector(`[data-note-id="${noteId}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('is-flash');
    }
  });
}

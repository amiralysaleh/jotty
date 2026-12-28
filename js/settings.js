// تب تنظیمات و آفلاین: مدیریت بسته‌های مدل، حافظه، پشتیبان‌گیری، پوسته و مجوزها

import {
  engine, MODEL_PACKS, MODEL_IDS, getModelInfo, importModelFile, deleteModel, modelProgressLabel,
} from './engine.js';
import {
  getState, update, onChange, buildBackup, validateBackup, applyBackup, buildMarkdown, flushState, APP_VERSION,
} from './store.js';
import { $, $$, esc, icon, toast, downloadBlob, formatBytes, formatMB, faNum, toFaDigits, debounce } from './util.js';
import { setTheme, currentTheme, applyTheme } from './theme.js';

let els = {};
let packInfos = {};
let packProgress = {};
let modelsRenderQueued = false;
let importing = false;

function packIdOfFile(file) {
  return MODEL_IDS.find((id) => MODEL_PACKS[id].file === file) || null;
}

function dateStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function sourceLabel(source) {
  if (!source) return '';
  if (source.startsWith('local:')) return `واردشده از دستگاه (${source.slice(6)})`;
  if (source.includes('hf-mirror.com')) return 'آینهٔ hf-mirror';
  if (source.includes('huggingface.co')) return 'HuggingFace';
  return source;
}

export function initSettings() {
  els = {
    models: $('#settings-models'),
    storage: $('#storage-info'),
    persistBtn: $('#persist-btn'),
    refreshStorageBtn: $('#refresh-storage-btn'),
    saveAudio: $('#save-audio-toggle'),
    smart: $('#smart-toggle'),
    themeSeg: $('#theme-seg'),
    exportJson: $('#export-json-btn'),
    importJson: $('#import-json-btn'),
    exportMd: $('#export-md-btn'),
    restoreInput: $('#restore-input'),
    appVersion: $('#app-version'),
  };

  els.models.addEventListener('click', onModelsClick);
  els.models.addEventListener('change', onModelsChange);
  els.persistBtn.addEventListener('click', requestPersist);
  els.refreshStorageBtn.addEventListener('click', refreshStorage);
  els.saveAudio.addEventListener('change', () => {
    update((s) => { s.settings.saveAudio = els.saveAudio.checked; }, 'settings');
    toast(els.saveAudio.checked ? 'ذخیرهٔ فایل صوتی فعال شد.' : 'از این به بعد فقط متن ذخیره می‌شود.', 'info');
  });
  els.smart.addEventListener('change', () => {
    update((s) => { s.settings.smartSuggestions = els.smart.checked; }, 'settings');
  });
  els.themeSeg.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-theme]');
    if (!b) return;
    setTheme(b.dataset.theme);
    renderThemeSeg();
  });
  els.exportJson.addEventListener('click', exportJson);
  els.importJson.addEventListener('click', () => els.restoreInput.click());
  els.exportMd.addEventListener('click', exportMarkdown);
  els.restoreInput.addEventListener('change', onRestoreFile);

  engine.on((ev) => {
    if (ev.type === 'model-progress') {
      packProgress[ev.packId] = { phase: ev.phase, loaded: ev.loaded || 0, total: ev.total || MODEL_PACKS[ev.packId].size, percent: ev.percent || 0 };
      queueModelsRender();
    } else if (ev.type === 'model-stage') {
      packProgress[ev.packId] = { phase: ev.stage, loaded: ev.loaded || 0, total: MODEL_PACKS[ev.packId].size, percent: 1 };
      queueModelsRender();
    } else if (ev.type === 'loaded') {
      const pid = packIdOfFile(ev.file);
      if (pid) delete packProgress[pid];
      refreshInfos();
    } else if (ev.type === 'error') {
      if (ev.where === 'model' || ev.where === 'init') {
        packProgress = {};
        refreshInfos();
      }
    }
  });

  onChange((scope) => {
    if (scope === 'all' || scope === 'settings') {
      renderSettingsStatic();
      renderThemeSeg();
      refreshInfos();
    }
    if (scope === 'all' || scope === 'notes' || scope === 'tasks' || scope === 'reminders') {
      scheduleStorageRefresh();
    }
  });

  els.appVersion.textContent = toFaDigits(APP_VERSION);
  renderSettingsStatic();
  renderThemeSeg();
  refreshInfos();
  refreshStorage();
}

const scheduleStorageRefresh = debounce(() => refreshStorage(), 400);

export function refreshSettings() {
  renderSettingsStatic();
  renderThemeSeg();
  refreshInfos();
  refreshStorage();
}

function renderSettingsStatic() {
  const st = getState();
  if (els.saveAudio) els.saveAudio.checked = !!st.settings.saveAudio;
  if (els.smart) els.smart.checked = st.settings.smartSuggestions !== false;
}

function renderThemeSeg() {
  const cur = currentTheme();
  for (const b of $$('[data-theme]', els.themeSeg)) {
    b.classList.toggle('is-active', b.dataset.theme === cur);
    b.setAttribute('aria-pressed', String(b.dataset.theme === cur));
  }
}

/* ---------- بسته‌های مدل ---------- */

async function refreshInfos() {
  for (const id of MODEL_IDS) {
    try {
      packInfos[id] = await getModelInfo(id);
    } catch {
      packInfos[id] = { cached: false, size: MODEL_PACKS[id].size };
    }
  }
  renderModelsSection();
}

function queueModelsRender() {
  if (modelsRenderQueued) return;
  modelsRenderQueued = true;
  requestAnimationFrame(() => {
    modelsRenderQueued = false;
    renderModelsSection();
  });
}

function packRowHtml(id) {
  const pack = MODEL_PACKS[id];
  const info = packInfos[id] || { cached: false, size: pack.size };
  const isActive = getState().settings.activeModel === id;
  const prog = packProgress[id];
  let progHtml = '';
  if (prog) {
    const percent = Math.round(Math.min(1, Math.max(0, prog.percent || 0)) * 100);
    const label = prog.phase === 'loading'
      ? 'در حال بارگذاری در موتور…'
      : prog.phase === 'reading'
        ? 'خواندن فایل…'
        : prog.phase === 'verifying' || prog.phase === 'storing'
          ? 'بررسی و ذخیرهٔ فایل…'
          : (modelProgressLabel({ phase: prog.phase, loaded: prog.loaded, total: prog.total, percent: prog.percent }) || 'در حال آماده‌سازی…');
    progHtml = `<div class="pack-progress">
        <div class="bar"><span style="width:${prog.phase === 'loading' ? 100 : percent}%"></span></div>
        <span>${esc(label)}${prog.phase === 'loading' ? '' : ` — ${faNum(percent, 0)}٪`}</span>
      </div>`;
  }
  return `
    <div class="pack-row ${isActive ? 'is-active' : ''}" data-pack="${esc(id)}">
      <div class="pack-head">
        <div class="pack-name">${esc(pack.title)}
          ${isActive ? '<span class="badge badge-brand">فعال</span>' : ''}
          ${info.cached ? '<span class="badge badge-ok">' + icon('check') + ' ذخیره‌شده</span>' : '<span class="badge">دانلود نشده</span>'}
        </div>
        <span class="badge">${formatMB(pack.size)}</span>
      </div>
      <div class="pack-desc">${esc(pack.short)}${info.cached && info.source ? ` · منبع: ${esc(sourceLabel(info.source))}` : ''}</div>
      ${progHtml}
      <div class="pack-actions">
        ${isActive ? '' : `<button class="btn btn-ghost btn-sm" type="button" data-settings-action="activate" data-pack="${esc(id)}">${icon('check')} انتخاب به‌عنوان فعال</button>`}
        ${info.cached || prog ? '' : `<button class="btn btn-primary btn-sm" type="button" data-settings-action="download" data-pack="${esc(id)}" ${importing ? 'disabled' : ''}>${icon('download')} دانلود (${formatMB(pack.size)})</button>`}
        <label class="btn btn-ghost btn-sm" for="pack-file-${esc(id)}">${icon('upload')} وارد کردن فایل مدل</label>
        <input type="file" id="pack-file-${esc(id)}" data-import-pack="${esc(id)}" hidden accept=".gz,.tzf,application/gzip,application/octet-stream">
        ${info.cached ? `<button class="btn btn-ghost btn-sm" type="button" data-settings-action="delete" data-pack="${esc(id)}">${icon('trash')} حذف از حافظه</button>` : ''}
      </div>
    </div>`;
}

function renderModelsSection() {
  if (!els.models) return;
  els.models.innerHTML = MODEL_IDS.map(packRowHtml).join('');
}

async function onModelsClick(ev) {
  const btn = ev.target.closest('[data-settings-action]');
  if (!btn) return;
  const action = btn.dataset.settingsAction;
  const packId = btn.dataset.pack;
  const pack = MODEL_PACKS[packId];
  if (!pack) return;

  if (action === 'activate') {
    update((s) => { s.settings.activeModel = packId; }, 'settings');
    toast(`مدل فعال: ${pack.title}`, 'ok');
    // اگر مدل ذخیره شده باشد، بی‌صدا در موتور بارگذاری می‌شود
    getModelInfo(packId).then((info) => {
      if (info.cached) engine.ensureModel(packId).catch((err) => console.warn('بارگذاری مدل فعال ناموفق:', err));
    });
  } else if (action === 'download') {
    downloadPack(packId);
  } else if (action === 'delete') {
    if (!window.confirm(`فایل مدل «${pack.title}» از حافظهٔ دستگاه حذف شود؟`)) return;
    await deleteModel(packId);
    await refreshInfos();
    toast('مدل از حافظه حذف شد.', 'info');
  }
}

function onModelsChange(ev) {
  const inp = ev.target.closest('input[data-import-pack]');
  if (!inp) return;
  const packId = inp.dataset.importPack;
  const file = inp.files && inp.files[0];
  inp.value = '';
  if (file) importPackFile(packId, file);
}

async function downloadPack(packId) {
  const pack = MODEL_PACKS[packId];
  if (packProgress[packId]) return;
  packProgress[packId] = { phase: 'connecting', loaded: 0, total: pack.size, percent: 0 };
  renderModelsSection();
  try {
    await engine.init();
    await engine.ensureModel(packId);
    delete packProgress[packId];
    await refreshInfos();
    toast(`مدل ${pack.title} دانلود و آماده شد ✓`, 'ok');
  } catch (err) {
    delete packProgress[packId];
    await refreshInfos();
    toast((err && err.message) || String(err), 'error', { duration: 6000 });
  }
}

async function importPackFile(packId, file) {
  const pack = MODEL_PACKS[packId];
  if (importing) return;
  importing = true;
  packProgress[packId] = { phase: 'reading', loaded: 0, total: file.size, percent: 0 };
  renderModelsSection();
  try {
    await importModelFile(packId, file, {
      onProgress: (p) => {
        packProgress[packId] = { phase: p.phase, loaded: p.loaded, total: p.total, percent: p.percent };
        queueModelsRender();
      },
    });
    packProgress[packId] = { phase: 'loading', loaded: 0, total: pack.size, percent: 1 };
    renderModelsSection();
    await engine.init();
    await engine.ensureModel(packId);
    delete packProgress[packId];
    importing = false;
    await refreshInfos();
    toast(`فایل مدل ${pack.title} وارد و بارگذاری شد ✓`, 'ok');
  } catch (err) {
    delete packProgress[packId];
    importing = false;
    try { await deleteModel(packId); } catch { /* بی‌اهمیت */ }
    await refreshInfos();
    toast('فایل مدل پذیرفته نشد: ' + ((err && err.message) || String(err)), 'error', { duration: 6000 });
  }
}

/* ---------- حافظه ---------- */

async function refreshStorage() {
  if (!els.storage) return;
  const st = getState();
  const rows = [];
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      const usage = est.usage || 0;
      const quota = est.quota || 0;
      rows.push(`<div class="storage-row"><span>فضای استفاده‌شده</span><span>${esc(formatBytes(usage))}</span></div>`);
      if (quota > 0) {
        const pct = Math.min(100, Math.round((usage / quota) * 1000) / 10);
        rows.push(`<div class="storage-bar"><span style="width:${pct}%"></span></div>`);
        rows.push(`<div class="storage-row"><span>کل فضای در دسترس مرورگر</span><span>${esc(formatBytes(quota))}</span></div>`);
      }
    } else {
      rows.push('<div class="storage-row"><span>تخمین فضا</span><span>در این مرورگر پشتیبانی نمی‌شود</span></div>');
    }
  } catch {
    rows.push('<div class="storage-row"><span>تخمین فضا</span><span>در این مرورگر پشتیبانی نمی‌شود</span></div>');
  }

  let modelBytes = 0;
  const modelBits = [];
  for (const id of MODEL_IDS) {
    const info = packInfos[id] || (await getModelInfo(id).catch(() => ({ cached: false })));
    if (info && info.cached) {
      modelBytes += info.size || 0;
      modelBits.push(`${MODEL_PACKS[id].title}: ${formatBytes(info.size || 0)}`);
    }
  }
  rows.push(`<div class="storage-row"><span>مدل‌های ذخیره‌شده</span><span>${modelBytes ? esc(formatBytes(modelBytes)) : 'هیچ'}</span></div>`);
  if (modelBits.length) rows.push(`<div class="hint" style="margin-top:0">${esc(modelBits.join(' · '))}</div>`);

  let persisted = null;
  try {
    if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted();
  } catch { persisted = null; }
  rows.push(`<div class="storage-row"><span>ذخیره‌سازی پایدار (Persistent)</span><span>${persisted === null ? 'نامشخص' : persisted ? 'فعال ✓' : 'غیرفعال'}</span></div>`);
  rows.push(`<div class="storage-row"><span>یادداشت‌ها / تسک‌ها / یادآورها</span><span>${faNum(st.notes.length, 0)} / ${faNum(st.tasks.length, 0)} / ${faNum(st.reminders.length, 0)}</span></div>`);
  els.storage.innerHTML = rows.join('');
}

async function requestPersist() {
  try {
    if (!(navigator.storage && navigator.storage.persist)) {
      toast('این مرورگر از درخواست نگهداری دائمی پشتیبانی نمی‌کند.', 'warn');
      return;
    }
    const ok = await navigator.storage.persist();
    toast(ok ? 'ذخیره‌سازی پایدار فعال شد ✓ داده‌ها کمتر پاک می‌شوند.' : 'مرورگر فعلاً درخواست نگهداری دائمی را نپذیرفت.', ok ? 'ok' : 'warn');
    refreshStorage();
  } catch (err) {
    toast('درخواست نگهداری دائمی ناموفق بود: ' + (err.message || err), 'error');
  }
}

/* ---------- پشتیبان‌گیری ---------- */

function exportJson() {
  flushState();
  const backup = buildBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, `voice-notes-backup-${dateStamp()}.json`);
  toast('فایل پشتیبان (.json) دانلود شد ✓', 'ok');
}

function exportMarkdown() {
  const md = buildMarkdown();
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  downloadBlob(blob, `voice-notes-${dateStamp()}.md`);
  toast('خروجی مارک‌داون یادداشت‌ها دانلود شد ✓', 'ok');
}

async function onRestoreFile() {
  const inp = els.restoreInput;
  const file = inp.files && inp.files[0];
  inp.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    let obj;
    try {
      obj = JSON.parse(text);
    } catch {
      throw new Error('فایل انتخابی یک JSON معتبر نیست.');
    }
    const clean = validateBackup(obj);
    const cur = getState();
    const ok = window.confirm(
      `پشتیبان شامل ${clean.notes.length} یادداشت، ${clean.tasks.length} تسک و ${clean.reminders.length} یادآور است.\n` +
      `داده‌های فعلی (${cur.notes.length} یادداشت، ${cur.tasks.length} تسک، ${cur.reminders.length} یادآور) جایگزین شوند؟`
    );
    if (!ok) return;
    await applyBackup(clean);
    applyTheme();
    toast('پشتیبان با موفقیت بازیابی شد ✓', 'ok');
    refreshSettings();
  } catch (err) {
    toast('بازیابی ناموفق بود: ' + ((err && err.message) || String(err)), 'error', { duration: 6000 });
  }
}

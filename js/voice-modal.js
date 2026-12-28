// مودال دیکتهٔ صوتی برای تسک‌ها و ریمایندرها (با همان موتور و پاس دوم یادداشت‌ها)

import { MODEL_PACKS, engine } from './engine.js';
import { getState } from './store.js';
import { dictation } from './dictation.js';
import { openModal, closeModal, icon, toast, faNum } from './util.js';

function currentPackAndLang() {
  const st = getState();
  const packId = st.settings.activeModel || 'en-fa';
  const pack = MODEL_PACKS[packId] || MODEL_PACKS['en-fa'];
  const saved = st.settings.langByPack?.[pack.id];
  const lang = pack.langs.some((l) => l.code === saved) ? saved : pack.defaultLang;
  return { packId, pack, lang };
}

export function openVoiceModal({ title = 'دیکته صوتی', onResult = null }) {
  let active = false;
  let closed = false;
  let busyRefining = false;
  let latestText = '';
  let pending = null;

  openModal({
    title,
    iconName: 'mic',
    html: `
      <div class="dictation">
        <button class="rec-btn" type="button" id="vd-rec" aria-label="شروع ضبط">
          <svg class="ic ic-mic"><use href="#i-mic"></use></svg>
          <svg class="ic ic-stop"><use href="#i-stop"></use></svg>
          <span class="rec-ring"></span>
        </button>
        <div class="dictation-status" id="vd-status">دکمهٔ میکروفون را بزن و صحبت کن</div>
        <div class="dictation-live" id="vd-live" dir="auto"></div>
        <div class="dictation-actions">
          <button class="btn btn-primary" type="button" id="vd-insert" disabled>${icon('check')} درج متن</button>
          <button class="btn btn-ghost" type="button" data-modal-close>بستن</button>
        </div>
        <p class="hint" style="text-align:center;margin:0">ضبط روی همین دستگاه انجام می‌شود؛ متن پس از توقف با دقت بالاتر بازبینی می‌شود.</p>
      </div>`,
    onMount: (modal) => {
      const recBtn = modal.querySelector('#vd-rec');
      const statusEl = modal.querySelector('#vd-status');
      const liveEl = modal.querySelector('#vd-live');
      const insertBtn = modal.querySelector('#vd-insert');

      const setStatus = (s) => {
        if (!closed) statusEl.textContent = s;
      };
      const setLive = (t) => {
        if (closed) return;
        latestText = t;
        liveEl.textContent = t;
        liveEl.scrollTop = liveEl.scrollHeight;
      };

      const start = async () => {
        if (dictation.isBusy || busyRefining) return;
        const { packId, pack, lang } = currentPackAndLang();
        recBtn.classList.remove('is-recording');
        recBtn.disabled = false;
        insertBtn.disabled = true;
        setLive('');
        setStatus('در حال آماده‌سازی…');
        pending = await dictation.start({
          packId,
          lang,
          onState: (s) => {
            if (s.phase === 'downloading') setStatus(`دانلود مدل ${pack.title}: ${faNum(Math.round((s.percent || 0) * 100), 0)}٪`);
            else if (s.phase === 'loading-model') setStatus('بارگذاری مدل در موتور…');
            else if (s.phase === 'listening') {
              active = true;
              recBtn.classList.add('is-recording');
              setStatus('در حال شنیدن… صحبت کن');
            } else if (s.phase === 'model-ready') setStatus('مدل دانلود شد؛ دوباره دکمه را بزن.');
            else if (s.phase === 'preparing') setStatus('در حال آماده‌سازی…');
          },
          onPartial: (text) => setLive(text),
          onLevel: () => {},
          onError: (msg) => {
            active = false;
            recBtn.classList.remove('is-recording');
            setStatus(msg);
            toast(msg, 'error', { duration: 5500 });
          },
        });
        if (closed) {
          // مودال بسته شده؛ اگر ضبط شروع شده بود متوقفش کن
          if (pending && pending.ok) dictation.stop().catch(() => {});
          return;
        }
        if (!pending || !pending.ok) {
          active = false;
          recBtn.classList.remove('is-recording');
          if (pending && pending.reason === 'model-downloaded') {
            setStatus('مدل آماده شد ✓ دوباره دکمه را بزن.');
          } else if (pending && pending.reason !== 'mic' && pending.reason !== 'error') {
            setStatus('برای شروع دوباره دکمه را بزن.');
          }
        }
      };

      const stop = async () => {
        if (!dictation.active) return;
        active = false;
        recBtn.classList.remove('is-recording');
        recBtn.disabled = true;
        const res = await dictation.stop();
        if (closed) return;
        const live = (res.liveText || '').trim();
        setLive(live);
        if (res.durationSec < 0.25 && !live) {
          recBtn.disabled = false;
          setStatus('صدای کافی ضبط نشد؛ دوباره تلاش کن.');
          return;
        }
        if (res.pcm.length < 4800) {
          recBtn.disabled = false;
          insertBtn.disabled = !live;
          setStatus(live ? 'آماده — متن را درج کن.' : 'متنی تشخیص داده نشد؛ دوباره تلاش کن.');
          return;
        }
        busyRefining = true;
        setStatus('پردازش نهایی با دقت بالاتر…');
        const { packId, lang } = currentPackAndLang();
        try {
          const r = await dictation.refine(res.pcm, packId, lang, {
            onProgress: (p) => setStatus(`پردازش نهایی با دقت بالاتر… ${faNum(Math.round(p * 100), 0)}٪`),
          });
          if (closed) return;
          if (r && r.text) {
            setLive(r.text);
            setStatus('متن نهایی آماده است — درج را بزن.');
          } else {
            setStatus(live ? 'آماده — متن را درج کن.' : 'متنی تشخیص داده نشد؛ دوباره تلاش کن.');
          }
        } catch (err) {
          console.warn('پاس دوم دیکته ناموفق:', err);
          if (!closed) setStatus(live ? 'متن زنده آماده است — درج را بزن.' : 'متنی تشخیص داده نشد.');
        } finally {
          busyRefining = false;
          if (!closed) {
            recBtn.disabled = false;
            insertBtn.disabled = !latestText.trim();
          }
        }
      };

      recBtn.addEventListener('click', () => {
        if (dictation.active) stop();
        else start();
      });

      insertBtn.addEventListener('click', () => {
        if (busyRefining || !latestText.trim()) return;
        const text = latestText.trim();
        const cb = onResult;
        closeModal();
        if (typeof cb === 'function') cb(text);
      });
    },
    onClose: () => {
      closed = true;
      if (dictation.isBusy) {
        dictation.stop().catch(() => {});
      }
    },
  });
}

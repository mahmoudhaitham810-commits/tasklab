// ============================================================
//  timer.js: shared pomodoro, everyone sees the same countdown
//
//  We don't broadcast the remaining seconds every second.
//  We send the end time once (endsAt)
//  and every browser works out the rest. Less traffic and more accurate.
// ============================================================
import { $, esc, mmss } from './ui.js';
import { icon } from './icons.js';
import { DEFAULT_TIMER } from './config.js';
import { notify, play } from './notify.js';

export function createTimer(net, { myName, goTo }) {
  const el = $('#panel-timer');
  let lastKey = null;
  let state = null;

  const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
  const get = () => {
    const s = net.timer.get() || {};
    const phase = ['focus', 'break'].includes(s.phase) && (Number.isFinite(s.endsAt) || s.paused) ? s.phase : 'idle';
    return { ...s, phase, focus: num(s.focus, 1, 180, DEFAULT_TIMER.focus), brk: num(s.brk, 1, 60, DEFAULT_TIMER.brk),
      round: num(s.round, 1, 999, 1), left: num(s.left, 0, 180 * 60000, 0), by: typeof s.by === 'string' ? s.by.slice(0, 24) : '' };
  };
  const left = s => (s.paused ? s.left : s.endsAt - Date.now());

  function set(patch) { net.timer.set(prev => ({ ...(prev || get()), auto: false, ...patch, by: myName() })); }

  const actions = {
    focus() { const s = get(); set({ phase: 'focus', paused: false, endsAt: Date.now() + s.focus * 60000, round: s.phase === 'idle' ? 1 : s.round }); },
    brk()   { const s = get(); set({ phase: 'break', paused: false, endsAt: Date.now() + s.brk * 60000 }); },
    pause() { const s = get(); if (s.phase === 'idle') return; s.paused ? set({ paused: false, endsAt: Date.now() + s.left }) : set({ paused: true, left: left(s) }); },
    stop()  { set({ phase: 'idle', paused: false, round: 1 }); },
  };

  el.innerHTML = `
    <div class="timer-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg"/></svg>
      <div class="timer-center"><div class="timer-phase"></div><div class="timer-time">25:00</div><div class="timer-round"></div></div>
    </div>
    <div class="timer-btns">
      <button class="btn primary" data-a="focus">${icon('book-open')}مذاكرة</button>
      <button class="btn green" data-a="brk">${icon('coffee')}بريك</button>
      <button class="btn" data-a="pause">${icon('pause')}وقفة</button>
      <button class="btn red" data-a="stop">${icon('square')}صفّر</button>
    </div>
    <div class="row gap center small-inputs">
      <label>مذاكرة <input type="number" min="1" max="180" data-k="focus"> د</label>
      <label>بريك <input type="number" min="1" max="60" data-k="brk"> د</label>
    </div>
    <p class="muted timer-by"></p>
    <p class="hint">التايمر مشترك: أي حد يدوس ابدأ بيبدأ للكل. لما المذاكرة تخلص البريك بيبدأ لوحده، ولما البريك يخلص هيرن ويرجعكم للمذاكرة.</p>`;

  el.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) actions[a](); });
  el.addEventListener('change', e => {
    const k = e.target.dataset.k; if (!k) return;
    const v = Math.max(1, Math.min(k === 'brk' ? 60 : 180, parseInt(e.target.value) || DEFAULT_TIMER[k]));
    set({ [k]: v });
  });

  // on every change (mine or someone else's), check whether it is a transition worth an alarm
  net.timer.onChange(s => {
    const key = s ? `${s.phase}:${s.endsAt}` : null;
    if (lastKey && s && key !== lastKey && state && !s.paused) {
      if (state.phase === 'focus' && s.phase === 'break' && s.auto) {
        play('alarm');
        notify(`خلصت جولة المذاكرة! بريك ${s.brk} ${s.brk > 2 && s.brk < 11 ? "دقايق" : "دقيقة"} ☕ روحوا أوضة البريك`, { icon: '⏰', kind: 'green' });
      } else if (state.phase === 'break' && s.phase === 'focus' && s.auto) {
        play('alarm');
        notify('البريك خلص! يلا نرجع نذاكر 📚', { icon: '⏰', kind: 'red' });
        showBackToStudy();
      }
    }
    lastKey = key; state = s;
  }, { replay: true });


  function showBackToStudy() {
    const b = $('#back-to-study');
    b.hidden = false;
    clearTimeout(b._t); b._t = setTimeout(() => (b.hidden = true), 20000);
  }
  $('#back-to-study').onclick = () => { $('#back-to-study').hidden = true; goTo('study'); };

  // twice a second: refresh the UI, and move to the next phase when time is up
  function tick() {
    const s = get();
    const ms = s.phase === 'idle' ? s.focus * 60000 : left(s);
    if (s.phase !== 'idle' && !s.paused && ms <= 0) {
      // every client computes exactly the same value, so it does not matter who writes first
      const next = s.phase === 'focus'
        ? { phase: 'break', endsAt: s.endsAt + s.brk * 60000, auto: true }
        : { phase: 'focus', endsAt: s.endsAt + s.focus * 60000, round: (s.round || 1) + 1, auto: true };
      if (next.endsAt < Date.now()) { net.timer.set({ ...s, phase: 'idle', paused: false }); } // the tab was asleep for too long
      else net.timer.set({ ...s, ...next });
      return;
    }
    const total = (s.phase === 'break' ? s.brk : s.focus) * 60000;
    $('.timer-time', el).textContent = mmss(ms);
    $('.timer-phase', el).textContent = s.phase === 'focus' ? 'مذاكرة' : s.phase === 'break' ? 'بريك' : 'جاهزين؟';
    $('.timer-round', el).textContent = s.phase === 'idle' ? '' : `جولة ${s.round || 1}${s.paused ? ' · متوقف' : ''}`;
    $('.timer-by', el).innerHTML = s.by ? `آخر تحكم: ${esc(s.by)}` : '';
    el.dataset.phase = s.phase;
    const fg = $('.fg', el);
    fg.style.strokeDashoffset = String(327 * (1 - Math.max(0, Math.min(1, ms / total))));
    for (const k of ['focus', 'brk']) { const inp = $(`[data-k=${k}]`, el); if (document.activeElement !== inp) inp.value = s[k]; }
    // top bar pill
    const pill = $('#timer-pill');
    pill.dataset.phase = s.phase;
    const pillHtml = s.phase === 'idle' ? icon('timer') + '<span>التايمر</span>'
      : icon(s.paused ? 'pause' : s.phase === 'focus' ? 'book-open' : 'coffee') + `<span dir="ltr">${mmss(ms)}</span>`;
    if (pill.dataset.html !== pillHtml) { pill.innerHTML = pillHtml; pill.dataset.html = pillHtml; }
    document.title = s.phase === 'idle' ? '7EdTech Lab' : `${mmss(ms)} ${s.phase === 'focus' ? 'مذاكرة' : 'بريك'} · 7EdTech Lab`;
  }
  setInterval(tick, 500); tick();

  return {
    // prayer time: a running pomodoro switches to a break that ends with the prayer break.
    // Everyone in the same city does this at the same moment with the same values, and the
    // key stops a second write for the same prayer.
    prayerBreak(key, endsAt) {
      const s = get();
      if (s.phase === 'idle' || s.paused || s.prayer === key || !Number.isFinite(endsAt) || endsAt <= Date.now()) return;
      if (s.phase === 'break' && s.endsAt >= endsAt) return; // already on a longer break
      net.timer.set(prev => ({ ...(prev || s), phase: 'break', paused: false, endsAt, auto: false, prayer: key, by: myName() }));
    },
    live() {
      const s = get();
      const idle = s.phase === 'idle';
      return { timerPhase: s.phase, timerText: idle ? '⏱ 7EdTech Lab' : `${s.phase === 'focus' ? 'مذاكرة' : 'بريك'} ${mmss(left(s))}`,
        timerTime: idle ? '' : mmss(left(s)), timerPaused: !!s.paused, timerRound: s.round || 1 };
    },
  };
}

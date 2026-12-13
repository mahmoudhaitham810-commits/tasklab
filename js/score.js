// ============================================================
//  score.js: points for finished tasks and the weekly leaderboard
//
//  There is no server, so every person counts their own points on their own
//  device and shares the total with the room (makeUserState 'score'). The
//  rules below make farming points by clicking around useless:
//    - a task gives points only once, ever (undo + redo gives nothing)
//    - a task must sit on your list for MIN_AGE before finishing it counts
//      (so "add + tick" spam does not work)
//    - at most DAILY_CAP scored tasks a day
//  Points reset every Saturday. Everyone also shares the board as they know
//  it, so a newcomer sees people who are offline right now.
//  Note: someone who edits the page with the browser's dev tools can still
//  fake their own total; without a server that cannot be fully prevented,
//  so totals from others are clamped to what is possible in a week.
// ============================================================
import { $, esc } from './ui.js';
import { icon } from './icons.js';
import { toast } from './notify.js';

export const POINTS = 10;            // per finished task
export const DAILY_CAP = 12;         // scored tasks a day
export const MIN_AGE = 2 * 60e3;     // ms a task must exist before finishing it scores
const MAX_WEEK = POINTS * DAILY_CAP * 7;
const TOP_SHARED = 8;                // how many board rows each person shares
const KEEP_IDS = 400;                // remember this many scored task ids

const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// the week starts on Saturday (local time); its key is that Saturday's date
export function weekKey(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
  return dayKey(d);
}

const cleanPts = p => (Number.isFinite(p) ? Math.max(0, Math.min(MAX_WEEK, Math.floor(p))) : 0);
const cleanName = n => (typeof n === 'string' ? n.slice(0, 24) : '');
const isWeek = w => typeof w === 'string' && /^\d{4}-\d\d-\d\d$/.test(w);

const storeKey = roomId => 'tasklab:score:' + roomId;
function loadState(roomId) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(storeKey(roomId))); } catch { /* broken: start over */ }
  if (!s || typeof s !== 'object') s = {};
  return {
    wk: isWeek(s.wk) ? s.wk : weekKey(),
    pts: cleanPts(s.pts),
    day: typeof s.day === 'string' ? s.day : '',
    dayN: Number.isFinite(s.dayN) ? s.dayN : 0,
    got: Array.isArray(s.got) ? s.got.filter(x => typeof x === 'string').slice(-KEEP_IDS) : [],
    seen: s.seen && typeof s.seen === 'object' ? s.seen : {}, // userId -> { n, p, wk } for people not here now
  };
}

export function createScore(net, { roomId, me, nameOf, faceOf, onChange }) {
  const st = loadState(roomId);
  const save = () => { try { localStorage.setItem(storeKey(roomId), JSON.stringify(st)); } catch { /* storage full: points still work this visit */ } };

  // a new week: start from zero (the scored ids stay, so an old task can't score again)
  function rollWeek() {
    const wk = weekKey();
    if (st.wk === wk) return false;
    st.wk = wk; st.pts = 0;
    for (const [id, e] of Object.entries(st.seen)) if (e?.wk !== wk) delete st.seen[id];
    save();
    return true;
  }
  rollWeek();

  // Called by tasks.js when you tick a task. Returns the points given (0 if none).
  function award(task) {
    rollWeek();
    if (!task || typeof task.id !== 'string' || st.got.includes(task.id)) return 0;
    const now = Date.now();
    if (Number.isFinite(task.at) && now - task.at < MIN_AGE) {
      toast('التاسك ده لسه مكتوب حالاً، فمش هياخد نقط. النقط بتتحسب للتاسك اللي فضل في الليستة دقيقتين على الأقل', { icon: 'ℹ️' });
      return 0;
    }
    const today = dayKey(new Date());
    if (st.day !== today) { st.day = today; st.dayN = 0; }
    if (st.dayN >= DAILY_CAP) {
      toast(`خلّصت ${DAILY_CAP} تاسك النهارده وده أقصى عدد بياخد نقط في اليوم. برافو عليك 👏`, { icon: 'ℹ️' });
      return 0;
    }
    st.dayN++; st.pts = cleanPts(st.pts + POINTS);
    st.got.push(task.id); if (st.got.length > KEEP_IDS) st.got.splice(0, st.got.length - KEEP_IDS);
    save(); publish(); refresh();
    toast(`+${POINTS} نقط · مجموعك الأسبوع ده ${st.pts}`, { icon: '⭐', kind: 'green' });
    return POINTS;
  }

  // ---- the board: you, everyone here (what they say about themselves) and what others remember
  function board() {
    const wk = st.wk, rows = new Map();
    const put = (id, n, p, live) => {
      if (typeof id !== 'string' || !id || id.length > 80) return;
      p = cleanPts(p);
      const old = rows.get(id);
      if (old?.live) return;                      // someone here: only their own word counts
      n = cleanName(n) || old?.n || 'حد';
      // higher points win; on a tie the smaller name wins, so every device settles on the
      // same row (otherwise two people could keep sending each other different names forever)
      if (live || !old || p > old.p || (p === old.p && n < old.n)) rows.set(id, { id, n, p, live });
    };
    put(me, nameOf(me), st.pts, true);
    const all = net.score.getAll();
    const online = new Set(Object.keys(net.room.getUsers?.() || {}));
    for (const [id, v] of Object.entries(all)) {
      if (id === me || !v || v.wk !== wk) continue;
      if (online.has(id)) put(id, nameOf(id), v.pts, true);
    }
    for (const [id, v] of Object.entries(all)) {   // what the others remember about people not here
      if (!v || v.wk !== wk || !Array.isArray(v.top)) continue;
      for (const r of v.top.slice(0, TOP_SHARED)) if (Array.isArray(r) && r[0] !== me) put(r[0], r[1], r[2], false);
    }
    for (const [id, e] of Object.entries(st.seen)) if (e?.wk === wk && id !== me) put(id, e.n, e.p, false);
    return [...rows.values()].filter(r => r.p > 0 || r.id === me)
      .sort((a, b) => b.p - a.p || (a.id === me ? -1 : b.id === me ? 1 : a.n.localeCompare(b.n)));
  }

  // remember the others on this device, so the board survives them leaving
  function remember(rows) {
    let changed = false;
    for (const r of rows) {
      if (r.id === me || r.p <= 0) continue;
      const e = st.seen[r.id];
      if (!e || e.wk !== st.wk || e.p !== r.p || e.n !== r.n) { st.seen[r.id] = { n: r.n, p: r.p, wk: st.wk }; changed = true; }
    }
    const ids = Object.keys(st.seen);
    if (ids.length > 40) { ids.sort((a, b) => st.seen[a].p - st.seen[b].p).slice(0, ids.length - 40).forEach(id => delete st.seen[id]); changed = true; }
    if (changed) save();
  }

  let lastSent = '';
  function publish(rows = board()) {
    const top = rows.filter(r => r.id !== me).slice(0, TOP_SHARED).map(r => [r.id, r.n, r.p]);
    const msg = { wk: st.wk, pts: st.pts, top };
    const s = JSON.stringify(msg);
    if (s === lastSent) return;
    lastSent = s;
    net.score.set(msg).catch(() => {});
  }

  // ---- the leaderboard card at the top of the tasks panel
  const medal = i => `<span class="lb-medal m${i + 1}">${i + 1}</span>`;
  let rowsNow = [];
  function render() {
    const el = $('#lb'); if (!el) return;
    const top = rowsNow.filter(r => r.p > 0).slice(0, 3), myRank = st.pts > 0 ? rowsNow.findIndex(r => r.id === me) : -1;
    el.innerHTML = `
      <div class="lb-head">${icon('trophy')}<b>أبطال الأسبوع</b><span class="muted">بيتصفر كل سبت</span></div>
      ${top.length ? top.map((r, i) => `<div class="lb-row ${i ? '' : 'first'} ${r.id === me ? 'me' : ''}">${medal(i)}<span class="lb-name">${esc(r.n)}</span><b class="lb-pts">${r.p}</b></div>`).join('')
        : '<p class="muted lb-empty">لسه محدش خد نقط الأسبوع ده. خلّص تاسك وخد أول +10</p>'}
      <div class="lb-mine">نقطك: <b>${st.pts}</b>${myRank >= 3 ? ` · ترتيبك ${myRank + 1}` : ''} · كل تاسك تخلّصه = ${POINTS} نقط</div>`;
  }

  // what the wall board draws; key changes whenever the picture must be redrawn
  let key = '', liveBoard = { key: '', rows: [] };
  function refresh() {
    if (rollWeek()) lastSent = '';
    rowsNow = board();
    remember(rowsNow);
    publish(rowsNow);
    const rows = rowsNow.filter(r => r.p > 0).slice(0, 3).map(r => ({ n: r.n, p: r.p, me: r.id === me, face: faceOf?.(r.id) || null }));
    const k = JSON.stringify(rows.map(r => [r.n, r.p, r.me, r.face ? r.face.length + r.face.slice(-24) : ''])) + '|' + st.pts;
    if (k !== key) { key = k; liveBoard = { key, rows, mine: st.pts }; render(); onChange?.(); }
  }

  net.score.onChange(() => refresh(), { replay: true });
  net.profile.onChange(() => refresh());       // names change
  const tick = setInterval(refresh, 60e3);    // a new week starts while you sit there
  refresh(); render();

  return {
    award, render,
    get points() { return st.pts; },
    // for the board on the study wall
    live() { return { board: liveBoard }; },
    stop() { clearInterval(tick); },
  };
}

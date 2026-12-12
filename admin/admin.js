// ============================================================
//  7EdTech Admin: live dashboard for 7EdTech Lab
//
//  Reads what js/analytics.js writes to Firebase (users, presence, rooms,
//  events, days) and keeps it on screen, live. Only the account whose uid is
//  written in the database rules can read anything; everyone else gets
//  "permission denied" from Firebase itself and sees the setup screen.
// ============================================================
import { FIREBASE } from '../js/config.js';
import { icon, mountSprite } from '../js/icons.js';

mountSprite();

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeImg = a => (typeof a === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a) ? a : null);

const params = new URLSearchParams(location.search);
const EMU = params.get('emu'); // ?emu=127.0.0.1 = local Firebase emulators (testing)
const TZ = 'Africa/Cairo';
const dayKey = (t = now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t);

let fb, auth, db;
let offset = 0;                       // server clock minus our clock
const now = () => Date.now() + offset;
const S = { users: {}, presence: {}, rooms: {}, events: [], days: {} };
const unsubs = [];

// ---------------------------------------------------------- boot
if ('serviceWorker' in navigator && !EMU) navigator.serviceWorker.register('sw.js').catch(() => {});

let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#install-btn').hidden = false; });
$('#install-btn').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#install-btn').hidden = true; };
addEventListener('appinstalled', () => { $('#install-btn').hidden = true; toast(icon('check') + 'اتسطب، هتلاقيه مع التطبيقات'); });

function gate(which, sub) {
  $('#gate').hidden = false; $('#dash').hidden = true;
  for (const id of ['signin', 'noconfig', 'setup']) $('#gate-' + id).hidden = id !== which;
  $('#gate-sub').textContent = sub || '';
}

async function boot() {
  if (!EMU && !FIREBASE?.databaseURL) return gate('noconfig', 'لسه مفيش داتابيز');
  fb = await import('../js/vendor/firebase.js');
  const app = fb.initializeApp(EMU ? { apiKey: 'demo-key', projectId: 'demo-7edtech', databaseURL: `http://${EMU}:9000?ns=demo-7edtech` } : FIREBASE);
  auth = fb.getAuth(app);
  db = fb.getDatabase(app);
  if (EMU) {
    fb.connectAuthEmulator(auth, `http://${EMU}:9099`, { disableWarnings: true });
    fb.connectDatabaseEmulator(db, EMU, 9000);
    // tests sign in with a fake Google account, no popup needed
    window.__emuLogin = (sub, email) => fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true, name: 'Admin' })));
  }
  fb.getRedirectResult(auth).catch(err => toast('الدخول فشل: ' + (err.code || err.message)));
  fb.onAuthStateChanged(auth, user => {
    stop();
    if (!user || user.isAnonymous) return gate('signin', 'لوحة التحكم بتاعة 7EdTech Lab');
    open(user);
  });
}

$('#google-btn').onclick = async () => {
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await fb.signInWithPopup(auth, provider); }
  catch (err) {
    if (/popup-blocked|operation-not-supported|web-storage-unsupported/.test(err.code || '')) return fb.signInWithRedirect(auth, provider);
    if (!/popup-closed|cancelled-popup/.test(err.code || '')) toast('الدخول فشل: ' + (err.code || err.message));
  }
};
document.addEventListener('click', e => {
  if (e.target.closest('[data-signout]')) fb && fb.signOut(auth);
  const c = e.target.closest('[data-copy]');
  if (c) navigator.clipboard.writeText($(c.dataset.copy).textContent).then(() => toast(icon('copy') + 'اتنسخ')).catch(() => {});
});

// signed in: are we the admin? Firebase answers by allowing or denying the read
async function open(user) {
  gate(null, 'بتأكد من الصلاحيات...');
  try {
    await fb.get(fb.ref(db, 'presence'));
  } catch (err) {
    if (!/permission|denied/i.test(err.code + err.message)) { gate('signin', 'مش قادر أوصل للداتابيز: ' + (err.code || err.message)); return; }
    $('#my-uid').textContent = user.uid;
    const rules = await fetch('rules.json', { cache: 'no-store' }).then(r => r.text()).catch(() => '');
    $('#rules-text').textContent = rules.replaceAll('__ADMIN_UID__', user.uid);
    gate('setup', `أهلاً ${user.displayName || ''}`);
    $('#retry-btn').onclick = () => open(user);
    return;
  }
  $('#gate').hidden = true; $('#dash').hidden = false;
  const pic = $('#me-pic');
  if (user.photoURL) pic.src = user.photoURL; else pic.hidden = true;
  listen();
}

// ---------------------------------------------------------- live data
let firstEvents = true;
const seenEvents = new Set();
function listen() {
  const r = p => fb.ref(db, p);
  const on = (q, fn) => unsubs.push(fb.onValue(q, s => { fn(s.val()); schedule(); }, err => toast('خطأ: ' + err.code)));
  on(r('.info/serverTimeOffset'), v => (offset = v || 0));
  on(r('.info/connected'), v => $('#live').classList.toggle('on', v === true));
  on(r('users'), v => (S.users = v || {}));
  on(r('presence'), v => (S.presence = v || {}));
  on(r('rooms'), v => (S.rooms = v || {}));
  on(fb.query(r('days'), fb.orderByKey(), fb.startAt(dayKey(Date.now() - 15 * 864e5))), v => (S.days = v || {}));
  on(fb.query(r('events'), fb.limitToLast(300)), v => {
    const list = Object.entries(v || {}).map(([id, e]) => ({ id, ...e })).sort((a, b) => b.at - a.at);
    for (const e of list) {
      if (seenEvents.has(e.id)) continue;
      seenEvents.add(e.id);
      if (!firstEvents) announce(e);
    }
    firstEvents = false;
    S.events = list;
  });
}
function stop() { while (unsubs.length) unsubs.pop()(); firstEvents = true; seenEvents.clear(); }

// ---------------------------------------------------------- rendering
let pending = false;
function schedule() { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; render(); }); } }
setInterval(schedule, 30000); // keep "5 minutes ago" fresh

const EV = {
  open:   { ico: 'eye',       text: e => 'فتح الموقع' },
  join:   { ico: 'door-open', text: e => `دخل شقة «${esc(e.roomName || 'شقة')}»` },
  create: { ico: 'house',     text: e => `عمل شقة جديدة «${esc(e.roomName || 'شقة')}»` },
  rename: { ico: 'pencil',    text: e => `غيّر اسم الشقة لـ «${esc(e.roomName || '')}»` },
};

function ago(t) {
  if (!t) return '—';
  const s = Math.max(0, Math.round((now() - t) / 1000));
  if (s < 45) return 'دلوقتي';
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? 'من دقيقة' : m === 2 ? 'من دقيقتين' : `من ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : `من ${h} ساعات`;
  const d = Math.round(h / 24);
  if (d === 1) return 'امبارح';
  if (d < 30) return `من ${d} يوم`;
  return dateStr(t, false);
}
const dateStr = (t, time = true) => (t ? new Date(t).toLocaleString('ar-EG', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: 'numeric', minute: '2-digit' } : {}) }) : '—');
const dur = t => { const m = Math.max(1, Math.round((now() - t) / 60000)); return m < 60 ? `${m} د` : `${Math.floor(m / 60)} س ${m % 60} د`; };
const fmt = n => Number(n || 0).toLocaleString('ar-EG');

function avatar(uid, name, cls = 'av') {
  const u = S.users[uid] || {};
  const src = safeImg(u.avatar);
  if (src) return `<img class="${cls}" src="${src}" alt="">`;
  const nm = String(u.name || name || '').trim();
  const ch = !nm || nm === 'زائر جديد' ? icon('user-round') : esc([...nm][0]);
  return `<span class="${cls}" style="display:grid;place-items:center;background:${esc(/^#[0-9a-f]{3,8}$/i.test(u.color || '') ? u.color : '#3a4160')};font-family:var(--title);color:#fff">${ch}</span>`;
}
const evIco = e => `<span class="ev-ico ${EV[e.t] ? e.t : ''}">${icon(EV[e.t]?.ico || 'zap')}</span>`;
const avWrap = (uid, name) => `<span class="av-wrap ${S.presence[uid] ? 'on' : ''}">${avatar(uid, name)}</span>`;
const nameOf = uid => S.presence[uid]?.name || S.users[uid]?.name || 'زائر';
const whereOf = p => (p?.room ? `في شقة «${esc(p.roomName || 'شقة')}»` : 'في الصفحة الرئيسية');

function setNum(id, n) {
  const el = $('#' + id), t = fmt(n);
  if (el.textContent !== t) { el.textContent = t; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}

function render() {
  if ($('#dash').hidden) return;
  const users = Object.keys(S.users), pres = Object.entries(S.presence), rooms = Object.keys(S.rooms);
  const today = S.days[dayKey()] || {};
  const inRoom = pres.filter(([, p]) => p.room);
  const activeRooms = new Map();
  for (const [uid, p] of inRoom) { if (!activeRooms.has(p.room)) activeRooms.set(p.room, []); activeRooms.get(p.room).push(uid); }
  const roomsToday = rooms.filter(id => S.rooms[id].created && dayKey(S.rooms[id].created) === dayKey()).length;

  setNum('k-users', users.length);
  setNum('k-online', pres.length);
  setNum('k-rooms', rooms.length);
  setNum('k-active-rooms', activeRooms.size);
  $('#k-users-sub').textContent = `${fmt(Object.keys(today.newUsers || {}).length)} جديد النهارده`;
  $('#k-online-sub').textContent = pres.length ? `${fmt(inRoom.length)} جوه شقق · ${fmt(pres.length - inRoom.length)} في الرئيسية` : 'مفيش حد دلوقتي';
  $('#k-rooms-sub').textContent = `${fmt(roomsToday)} اتعملت النهارده`;
  $('#k-active-rooms-sub').textContent = activeRooms.size ? `فيهم ${fmt(inRoom.length)} شخص` : 'كل الشقق فاضية';
  $('#t-users').textContent = fmt(users.length);
  $('#t-rooms').textContent = fmt(rooms.length);
  $('#online-count').textContent = fmt(pres.length);
  document.title = pres.length ? `(${pres.length}) 7EdTech Admin` : '7EdTech Admin';

  // online now
  $('#online-list').innerHTML = pres.length ? pres.sort((a, b) => (a[1].since || 0) - (b[1].since || 0)).map(([uid, p]) => `
    <button class="item" data-user="${esc(uid)}">${avWrap(uid, p.name)}
      <span class="meta"><b dir="auto">${esc(p.name)}</b><small>${whereOf(p)}</small></span>
      <time title="فاتح من">${p.since ? dur(p.since) : ''}</time></button>`).join('')
    : `<div class="empty">${icon('moon')}مفيش حد فاتح الموقع دلوقتي<br>أول ما حد يدخل هيظهر هنا على طول</div>`;

  $('#today').innerHTML = `<span>النهارده: <b>${fmt(Object.keys(today.users || {}).length)}</b> مستخدم</span><span><b>${fmt(today.visits)}</b> زيارة</span><span><b>${fmt(Object.keys(today.rooms || {}).length)}</b> شقة اشتغلت</span>`;
  drawChart();
  renderTab();
}

// ---------------------------------------------------------- chart (one series: no legend, hover for values)
let metric = 'users';
$('#chart-metric').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  metric = b.dataset.m;
  $$('#chart-metric button').forEach(x => x.classList.toggle('on', x === b));
  drawChart();
};
const METRIC_TEXT = { users: 'مستخدم', visits: 'زيارة', newUsers: 'مستخدم جديد', rooms: 'شقة' };
const dayVal = (d, m) => (m === 'visits' ? d?.visits || 0 : Object.keys(d?.[m] || {}).length);

function drawChart() {
  const el = $('#chart');
  const W = Math.max(260, el.clientWidth), H = el.clientHeight || 230;
  const pad = { l: 30, r: 6, t: 18, b: 26 };
  const days = [];
  for (let i = 13; i >= 0; i--) { const t = Date.now() - i * 864e5; days.push({ key: dayKey(t), t }); }
  const vals = days.map(d => dayVal(S.days[d.key], metric));
  const max = Math.max(4, ...vals);
  const step = Math.ceil(max / 4), top = step * 4;
  const slot = (W - pad.l - pad.r) / days.length, bw = Math.min(28, slot * 0.62);
  const y = v => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  let g = '<g class="grid">';
  for (let v = 0; v <= top; v += step) g += `<line class="${v ? '' : 'base'}" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  g += '</g>';
  let bars = '';
  days.forEach((d, i) => {
    const v = vals[i], x = pad.l + slot * i + (slot - bw) / 2, yt = y(v), yb = y(0), rr = Math.min(4, (yb - yt) / 2);
    const label = new Date(d.t).toLocaleDateString('ar-EG', { timeZone: TZ, day: 'numeric', month: 'numeric' });
    const isToday = i === days.length - 1;
    bars += `<rect class="hit" data-i="${i}" x="${pad.l + slot * i}" y="${pad.t}" width="${slot}" height="${H - pad.t - pad.b + 20}"/>`;
    bars += v ? `<path class="bar ${isToday ? 'today' : ''}" d="M${x},${yb} V${yt + rr} Q${x},${yt} ${x + rr},${yt} H${x + bw - rr} Q${x + bw},${yt} ${x + bw},${yt + rr} V${yb} Z"/>` : '<g></g>';
    if (isToday || i % 2 === 1) bars += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${isToday ? 'النهارده' : label}</text>`;
    if (isToday && v) bars += `<text class="val" x="${x + bw / 2}" y="${yt - 5}" text-anchor="middle">${v}</text>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" dir="ltr" role="img" aria-label="رسم بياني آخر 14 يوم">${g}${bars}</svg><div class="tip" hidden></div>`;
  const tip = $('.tip', el);
  $$('.hit', el).forEach(h => {
    h.onmouseenter = () => {
      const i = +h.dataset.i, d = S.days[days[i].key];
      tip.innerHTML = `<b>${new Date(days[i].t).toLocaleDateString('ar-EG', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })}</b>
        ${fmt(dayVal(d, 'users'))} مستخدم · ${fmt(dayVal(d, 'visits'))} زيارة<br>${fmt(dayVal(d, 'newUsers'))} جديد · ${fmt(dayVal(d, 'rooms'))} شقة`;
      tip.hidden = false;
      const x = pad.l + slot * i + slot / 2;
      tip.style.left = Math.min(Math.max(x / W * el.clientWidth - tip.offsetWidth / 2, 0), el.clientWidth - tip.offsetWidth) + 'px';
      tip.style.top = Math.max(y(vals[i]) - 8, tip.offsetHeight) + 'px';
      tip.style.transform = 'translateY(-100%)';
    };
    h.onmouseleave = () => (tip.hidden = true);
  });
}
addEventListener('resize', () => { if (!$('#dash').hidden) drawChart(); });

// ---------------------------------------------------------- tabs: activity / users / rooms
let tab = 'activity', sortBy = { users: 'last', rooms: 'last' };
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) showTab(b.dataset.tab); };
function showTab(t) {
  tab = t;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  for (const x of ['activity', 'users', 'rooms']) $('#tab-' + x).hidden = x !== t;
  renderTab();
}
$('#search').oninput = () => renderTab();
$$('.kpi').forEach(k => (k.onclick = () => {
  const g = k.dataset.goto;
  if (g === 'online') return $('#online-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  showTab(g); $('#tabs').scrollIntoView({ behavior: 'smooth', block: 'start' });
}));
const match = (...s) => { const q = $('#search').value.trim().toLowerCase(); return !q || s.some(x => String(x || '').toLowerCase().includes(q)); };

function renderTab() {
  if (tab === 'activity') {
    const list = S.events.filter(e => match(nameOf(e.uid), e.name, e.roomName));
    $('#tab-activity').innerHTML = list.length ? list.slice(0, 200).map(e => `
      <button class="item" data-user="${esc(e.uid)}">${evIco(e)}${avWrap(e.uid, e.name)}
        <span class="meta"><b dir="auto">${esc(S.users[e.uid]?.name || e.name)}</b><small>${EV[e.t]?.text(e) || esc(e.t)}</small></span>
        <time title="${esc(dateStr(e.at))}">${ago(e.at)}</time></button>`).join('')
      : `<div class="empty">${icon('zap')}لسه مفيش نشاط</div>`;
  } else if (tab === 'users') {
    const roomCount = {};
    for (const r of Object.values(S.rooms)) for (const uid of Object.keys(r.members || {})) roomCount[uid] = (roomCount[uid] || 0) + 1;
    const rows = Object.entries(S.users).filter(([, u]) => match(u.name, u.friendId, u.device)).map(([uid, u]) => ({ uid, ...u, on: S.presence[uid] ? 1 : 0, rooms: roomCount[uid] || 0 }));
    sortRows(rows, sortBy.users);
    $('#tab-users').innerHTML = rows.length ? table('users', [['name', 'الاسم'], ['on', 'الحالة'], ['last', 'آخر ظهور'], ['first', 'أول مرة'], ['visits', 'زيارات'], ['rooms', 'شقق'], ['device', 'الجهاز']], rows.map(u => `
      <tr data-user="${esc(u.uid)}"><td><span class="who">${avWrap(u.uid, u.name)}<b dir="auto">${esc(u.name)}</b></span></td>
        <td>${u.on ? `<span class="tag on">${S.presence[u.uid].room ? 'جوه شقة' : 'أونلاين'}</span>` : '<span class="tag">أوفلاين</span>'}</td>
        <td title="${esc(dateStr(u.last))}">${u.on ? 'دلوقتي' : ago(u.last)}</td><td>${dateStr(u.first, false)}</td>
        <td class="num">${fmt(u.visits)}</td><td class="num">${fmt(u.rooms)}</td><td>${esc(u.device || '—')}</td></tr>`)) : `<div class="empty">${icon('users')}مفيش مستخدمين لسه</div>`;
  } else {
    const active = {};
    for (const p of Object.values(S.presence)) if (p.room) active[p.room] = (active[p.room] || 0) + 1;
    const rows = Object.entries(S.rooms).filter(([, r]) => match(r.name, r.byName)).map(([id, r]) => ({ id, ...r, on: active[id] || 0, members: Object.keys(r.members || {}).length }));
    sortRows(rows, sortBy.rooms);
    $('#tab-rooms').innerHTML = rows.length ? table('rooms', [['name', 'الشقة'], ['on', 'جواها دلوقتي'], ['members', 'دخلها'], ['visits', 'زيارات'], ['byName', 'عملها'], ['created', 'اتعملت'], ['last', 'آخر نشاط']], rows.map(r => `
      <tr data-room="${esc(r.id)}"><td><b dir="auto">${esc(r.name || 'شقة')}</b></td>
        <td>${r.on ? `<span class="tag on">${icon('users')}${fmt(r.on)}</span>` : '<span class="tag">فاضية</span>'}</td>
        <td class="num">${fmt(r.members)}</td><td class="num">${fmt(r.visits)}</td><td dir="auto">${esc(r.byName || '—')}</td>
        <td>${r.created ? dateStr(r.created, false) : '<span class="muted">قبل التتبع</span>'}</td><td title="${esc(dateStr(r.last))}">${r.on ? 'دلوقتي' : ago(r.last)}</td></tr>`)) : `<div class="empty">${icon('house')}مفيش شقق لسه</div>`;
  }
}
function sortRows(rows, key) {
  rows.sort((a, b) => {
    if (key === 'name' || key === 'byName' || key === 'device') return String(a[key] || '').localeCompare(String(b[key] || ''), 'ar');
    return (b.on - a.on) * (key === 'last' ? 1 : 0) || (b[key] || 0) - (a[key] || 0);
  });
}
function table(kind, cols, rows) {
  return `<table><thead><tr>${cols.map(([k, t]) => `<th data-sort="${kind}:${k}" class="${sortBy[kind] === k ? 'sorted' : ''}">${t}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}
document.addEventListener('click', e => {
  const th = e.target.closest('th[data-sort]');
  if (th) { const [kind, k] = th.dataset.sort.split(':'); sortBy[kind] = k; renderTab(); return; }
  const u = e.target.closest('[data-user]'); if (u) return showUser(u.dataset.user);
  const r = e.target.closest('[data-room]'); if (r) return showRoom(r.dataset.room);
});

// ---------------------------------------------------------- details drawer
const drawer = $('#drawer');
$('#drawer-x').onclick = () => drawer.close();
drawer.onclick = e => { if (e.target === drawer) drawer.close(); };
const fact = (k, v) => `<div><small>${k}</small><b>${v}</b></div>`;
function openDrawer(html) { $('#drawer-body').innerHTML = html; if (!drawer.open) drawer.showModal(); }

function showUser(uid) {
  const u = S.users[uid] || {}, p = S.presence[uid];
  const rooms = Object.entries(S.rooms).filter(([, r]) => r.members?.[uid]).sort((a, b) => (b[1].members[uid].last || 0) - (a[1].members[uid].last || 0));
  const evs = S.events.filter(e => e.uid === uid).slice(0, 30);
  openDrawer(`
    <div class="d-head">${avatar(uid, u.name)}<h3 dir="auto">${esc(nameOf(uid))}</h3>
      ${p ? `<span class="tag on">${icon('wifi')}${whereOf(p)} · بقاله ${dur(p.since || now())}</span>` : `<span class="tag">آخر ظهور ${ago(u.last)}</span>`}</div>
    <div class="facts">
      ${fact('أول مرة دخل', dateStr(u.first))}${fact('آخر مرة', dateStr(u.last))}
      ${fact('عدد الزيارات', fmt(u.visits))}${fact('الجهاز', esc(u.device || '—'))}
      ${fact('Friend ID', `<span dir="ltr">${esc(u.friendId || '—')}</span>`)}${fact('شقق دخلها', fmt(rooms.length))}
    </div>
    <h4>${icon('house')}الشقق اللي دخلها</h4>
    <div class="list">${rooms.length ? rooms.map(([id, r]) => `<button class="item" data-room="${esc(id)}"><span class="ev-ico create">${icon('house')}</span>
      <span class="meta"><b dir="auto">${esc(r.name || 'شقة')}</b><small>${fmt(r.members[uid].visits)} مرة${r.by === uid ? ' · هو اللي عملها' : ''}</small></span><time>${ago(r.members[uid].last)}</time></button>`).join('') : '<div class="empty">لسه مدخلش أي شقة</div>'}</div>
    <h4>${icon('zap')}آخر نشاط</h4>
    <div class="list">${evs.length ? evs.map(e => `<div class="item">${evIco(e)}<span class="meta"><small>${EV[e.t]?.text(e) || esc(e.t)}</small></span><time title="${esc(dateStr(e.at))}">${ago(e.at)}</time></div>`).join('') : '<div class="empty">—</div>'}</div>`);
}

function showRoom(id) {
  const r = S.rooms[id] || {};
  const inside = Object.entries(S.presence).filter(([, p]) => p.room === id);
  const members = Object.entries(r.members || {}).sort((a, b) => !!S.presence[b[0]] - !!S.presence[a[0]] || (b[1].last || 0) - (a[1].last || 0));
  openDrawer(`
    <div class="d-head"><span class="big-ico">${icon('house')}</span><h3 dir="auto">${esc(r.name || 'شقة')}</h3>
      ${inside.length ? `<span class="tag on">${icon('users')}جواها ${fmt(inside.length)} دلوقتي</span>` : `<span class="tag">فاضية · آخر نشاط ${ago(r.last)}</span>`}</div>
    <div class="facts">
      ${fact('اتعملت', r.created ? dateStr(r.created) : 'قبل التتبع')}${fact('عملها', r.by ? `<a href="#" data-user="${esc(r.by)}" style="color:var(--primary2)">${esc(r.byName || nameOf(r.by))}</a>` : esc(r.byName || '—'))}
      ${fact('زيارات', fmt(r.visits))}${fact('دخلها', `${fmt(members.length)} شخص`)}
    </div>
    <h4>${icon('users')}الناس اللي دخلوها</h4>
    <div class="list">${members.length ? members.map(([uid, m]) => `<button class="item" data-user="${esc(uid)}">${avWrap(uid, m.name)}
      <span class="meta"><b dir="auto">${esc(m.name)}</b><small>${S.presence[uid]?.room === id ? 'جوه دلوقتي' : `${fmt(m.visits)} مرة`}</small></span><time>${S.presence[uid]?.room === id ? '' : ago(m.last)}</time></button>`).join('') : '<div class="empty">—</div>'}</div>`);
}
document.addEventListener('click', e => { if (e.target.closest('a[data-user]')) e.preventDefault(); }, true);

// ---------------------------------------------------------- toasts + notifications for new activity
function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast'; t.innerHTML = text;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4500);
}
const notifyOn = () => localStorage.getItem('admin:notify') === '1' && 'Notification' in window && Notification.permission === 'granted';
const syncNotifyBtn = () => { const on = notifyOn(); $('#notify-btn').classList.toggle('on', on); $('#notify-btn').innerHTML = icon(on ? 'bell' : 'bell-off'); };
syncNotifyBtn();
$('#notify-btn').onclick = async () => {
  if (!('Notification' in window)) return toast('المتصفح ده مش بيدعم الإشعارات');
  if (notifyOn()) { localStorage.setItem('admin:notify', '0'); toast(icon('bell-off') + 'الإشعارات اتقفلت'); }
  else if ((await Notification.requestPermission()) === 'granted') { localStorage.setItem('admin:notify', '1'); toast(icon('bell') + 'هبلغك لما حد يدخل (واللوحة مفتوحة)'); }
  else toast('لازم تسمح بالإشعارات من إعدادات المتصفح');
  syncNotifyBtn();
};
function announce(e) {
  if (now() - (e.at || 0) > 120000) return; // old event that just arrived late
  const text = `${icon(EV[e.t]?.ico || 'zap')}<span><b>${esc(e.name)}</b> ${EV[e.t]?.text(e) || ''}</span>`;
  toast(text);
  if (notifyOn() && document.hidden) {
    try { new Notification('7EdTech Admin', { body: `${e.name} ${(EV[e.t]?.text(e) || '').replace(/&[^;]+;|<[^>]+>/g, '')}`, icon: 'icon-192.png', tag: e.id }); } catch {}
  }
}

boot().catch(err => gate('signin', 'حصلت مشكلة: ' + (err.message || err)));

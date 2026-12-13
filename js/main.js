// ============================================================
//  main.js: entry point. Lobby, joining an apartment, and wiring the modules together
// ============================================================
import { ROOMS, FURNITURE, SPAWN, SHIRT_COLORS, HOTSPOT_LABELS, ROOM_STATUS, PRESENTER_SPOT, SCREEN_CENTER, MAX_PEOPLE, ANIMALS, ACCESSORIES } from './config.js';
import { moveWithCollision, roomAt, nearestInteractive, freeSeatOf, seatById, findPath } from './map.js';
import { createScene, faceAngle, animalPortrait } from './scene3d.js';
import { connect, makeInviteLink, parseInvite, randomId } from './net.js';
import { fileToAvatar, defaultAvatar, imageFrom } from './avatar.js';
import { settings, profileStore, recentRooms } from './store.js';
import { notify, toast, play, askNotifyPermission } from './notify.js';
import { createMedia, deviceError } from './media.js';
import { createTimer } from './timer.js';
import { createTasks } from './tasks.js';
import { createMusic } from './music.js';
import { createGames } from './games.js';
import { createChat } from './chat.js';
import { createFriends } from './friends.js';
import { createAnalytics } from './analytics.js';
import { createScreenShare } from './screenshare.js';
import { createDeen, CITIES } from './deen.js';
import { setupInstall } from './install.js';
import { $, $$, esc } from './ui.js';
import { icon, mountSprite } from './icons.js';

mountSprite();

const TEST_MODE = new URLSearchParams(location.search).has('test');

// A phone or tablet: touch is the main (and only) way to point.
const IS_MOBILE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const IS_STANDALONE = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;

// Graphics quality: 'auto' (the default) is light on phones and tablets, high on computers.
// Older versions saved 'high' for everyone without asking, so that is read as 'auto' once;
// someone who picked 'low' keeps it.
if (!settings.gfxAuto) { if (settings.quality !== 'low') settings.quality = 'auto'; settings.gfxAuto = 1; }
const gfxFor = q => (q === 'auto' ? (IS_MOBILE ? 'low' : 'high') : q === 'low' ? 'low' : 'high');

// Phones play sideways, like any game. A web page may only lock the screen's direction while
// it is fullscreen (Android); the installed app already opens in landscape from its manifest.
// iPhone can't do either, so there the "turn your phone" screen asks for it.
// Must run inside a tap: browsers refuse fullscreen without one.
function goLandscape() {
  if (!IS_MOBILE || TEST_MODE) return;
  const lock = () => window.screen.orientation?.lock?.('landscape').catch(() => {});
  if (IS_STANDALONE() || document.fullscreenElement || !document.documentElement.requestFullscreen) { lock(); return; }
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {});
}
if (IS_MOBILE) {
  document.body.classList.add('mobile');
  if (sessionStorage.getItem('rotateOk')) document.body.classList.add('rotate-ok');
  // the button only shows where a page can turn the screen itself (not on iPhone)
  $('#rotate-go').hidden = !document.documentElement.requestFullscreen && !(IS_STANDALONE() && window.screen.orientation?.lock);
  $('#rotate-go').onclick = goLandscape;
  $('#rotate-skip').onclick = () => { document.body.classList.add('rotate-ok'); sessionStorage.setItem('rotateOk', '1'); };
}

// a sensible spot in each room for the "Go to" menu
const ROOM_SPOTS = { study: [450, 600], living: [1300, 600], kitchen: [2050, 640], hall: [1200, 810], break: [400, 1100], bed: [1150, 1050], bath: [1700, 1050], bed2: [2150, 1050] };
const PANEL_TITLES = { tasks: ['list-checks', 'التاسكات'], timer: ['timer', 'تايمر المذاكرة'], music: ['tv', 'الشاشة والمزيكا'], games: ['gamepad-2', 'الألعاب'], chat: ['message-circle', 'الشات'] };
const ROOM_ICONS = { study: 'book-open', living: 'sofa', kitchen: 'utensils', hall: 'footprints', break: 'gamepad-2', bed: 'bed', bed2: 'bed', bath: 'bath' };
const HOTSPOT_PANEL = { tasks: 'tasks', timer: 'timer', screen: 'music', games: 'games' };
const SIT_TEXT = { studydesk: 'قاعد على المكتب 📚', sofa: 'قاعد على الكنبة 🛋️', armchair: 'قاعد على الفوتيه 🛋️',
  bed: 'نايم 😴 خد راحتك', gametable: 'قاعد على ترابيزة الألعاب 🎮', beanbag: 'مريّح على البين باج ☕', toilet: 'في الحمام 🚽',
  diningtable: 'قاعد على السفرة 🍽️', island: 'قاعد على البار ☕', sharescreen: 'بيعرض شاشته 🖥️' };

// ============================================================
//  1) Lobby
// ============================================================
let profile = profileStore.get() || { name: '', color: SHIRT_COLORS[(Math.random() * SHIRT_COLORS.length) | 0], avatar: null, style: 'animal', animal: ANIMALS[(Math.random() * ANIMALS.length) | 0].id, acc: 'none' };

function colorRow(container, onPick, selected) {
  container.innerHTML = SHIRT_COLORS.map(c => `<button type="button" data-c="${c}" style="background:${c}" class="${c === selected ? 'sel' : ''}"></button>`).join('');
  container.onclick = e => {
    const c = e.target.dataset.c; if (!c) return;
    $$('button', container).forEach(b => b.classList.toggle('sel', b.dataset.c === c));
    onPick(c);
  };
}
const safeAvatar = a => (typeof a === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(a) ? a : null);
// What someone does at a study desk seat: type on a laptop, write, or read (set per seat in config.js).
const studyAct = seat => seat?.act || null;
const avatarOf = p => safeAvatar(p.avatar) || defaultAvatar(String(p.name || '?'), p.color);

// ---- character look: an animal (default), a realistic human with your photo, or Minecraft blocks.
// Values from other players are checked against these lists, never trusted as they come.
const STYLES = ['animal', 'human', 'block'];
const hashOf = str => [...String(str)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
function lookOf(pr) {
  const style = STYLES.includes(pr.style) ? pr.style : 'animal';
  const animal = ANIMALS.some(a => a.id === pr.animal) ? pr.animal : ANIMALS[hashOf(pr.name || '') % ANIMALS.length].id;
  const acc = ACCESSORIES.some(a => a.id === pr.acc) ? pr.acc : 'none';
  return { style, animal, acc };
}
// the small picture of someone in lists: their animal's face, or their photo
function faceOf(pr) {
  const look = lookOf(pr);
  return (look.style === 'animal' && animalPortrait(look.animal, look.acc, SHIRT_COLORS.includes(pr.color) ? pr.color : SHIRT_COLORS[0])) || avatarOf(pr);
}

// The picker on the start card and in settings: animal tiles, a "human with my photo" tile,
// and a row of accessories. draft is the profile being edited; onPick runs after every change.
function characterPicker(root, draft, onPick) {
  const render = () => {
    const look = lookOf(draft);
    const tile = (id, label, img, on) => `<button type="button" class="ch-tile${on ? ' on' : ''}" data-animal="${id}" title="${esc(label)}" aria-pressed="${on}">
      <img src="${img}" alt=""><span>${esc(label)}</span></button>`;
    root.innerHTML = `<div class="ch-grid">${ANIMALS.map(a => tile(a.id, a.name, animalPortrait(a.id, look.acc, draft.color), look.style === 'animal' && look.animal === a.id)).join('')}
      ${tile('human', 'بصورتك', avatarOf(draft), look.style !== 'animal')}</div>
      <div class="ch-acc"${look.style === 'animal' ? '' : ' hidden'}>${ACCESSORIES.map(a => `<button type="button" data-acc="${a.id}" class="${a.id === look.acc ? 'on' : ''}">${esc(a.name)}</button>`).join('')}</div>`;
  };
  root.onclick = e => {
    const t = e.target.closest('[data-animal], [data-acc]'); if (!t) return;
    if (t.dataset.acc) draft.acc = t.dataset.acc;
    else if (t.dataset.animal === 'human') draft.style = draft.style === 'block' ? 'block' : 'human';
    else { draft.style = 'animal'; draft.animal = t.dataset.animal; }
    render(); onPick?.();
  };
  render();
  return { render };
}

let friends = null, analytics = null;
let showLobbyTab = () => {};

function setupLobby() {
  const nameIn = $('#name-input');
  nameIn.value = profile.name;
  const refresh = () => ($('#avatar-preview').src = faceOf(profile));
  refresh();
  let nameTimer = 0;
  nameIn.oninput = () => {
    profile.name = nameIn.value.trim(); if (!profile.avatar) refresh();
    // let the admin dashboard see the name while they are still in the lobby
    clearTimeout(nameTimer); nameTimer = setTimeout(() => profile.name && analytics?.profileChanged(), 2000);
  };
  const picker = characterPicker($('#char-pick'), profile, () => { profileStore.set(profile); refresh(); });
  colorRow($('#color-row'), c => { profile.color = c; refresh(); picker.render(); }, profile.color);
  $('#avatar-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    profile.avatar = await fileToAvatar(f);
    if (profile.style === 'animal') profile.style = 'human'; // they picked a photo: show it
    refresh(); picker.render();
  };

  // "new apartment" / "friend's apartment" tabs on the start card
  const showTab = showLobbyTab = name => {
    $$('.start-tabs [data-tab]').forEach(b => { b.classList.toggle('on', b.dataset.tab === name); b.setAttribute('aria-selected', b.dataset.tab === name); });
    $$('.start-pane').forEach(p => (p.hidden = p.dataset.pane !== name));
  };
  $('.start-tabs').onclick = e => { const t = e.target.closest('[data-tab]'); if (t) { showTab(t.dataset.tab); $(`[data-pane=${t.dataset.tab}] .input`).focus(); } };

  const inv = parseInvite(location.hash);
  if (inv) {
    showTab('join');
    $('#invite-input').value = location.href;
    $('#join-btn').textContent = `ادخل ${inv.name ? '«' + inv.name + '»' : 'الشقة'}`;
    $('#join-btn').classList.add('primary');
  }

  const ready = () => {
    if (!profile.name) { nameIn.focus(); toast('اكتب اسمك الأول', { icon: '✍️' }); return false; }
    profileStore.set(profile);
    analytics?.profileChanged();
    if (settings.notify) askNotifyPermission();
    return true;
  };

  $('#create-btn').onclick = async () => {
    if (!ready()) return;
    const name = $('#apt-name').value.trim() || `شقة ${profile.name}`;
    // pick friends to call in (optional). null = they pressed "back"
    const invited = await friends.pick();
    if (!invited) return;
    enterRoom({ roomId: randomId(12), password: randomId(16), name, isNew: true });
    if (invited.length) friends.summonMany(invited);
  };
  $('#join-btn').onclick = () => {
    const r = parseInvite($('#invite-input').value);
    if (!r) { toast('اللينك ده مش لينك دعوة صحيح', { icon: '⚠️', kind: 'red' }); return; }
    if (!ready()) return;
    enterRoom(r);
  };

  // the "your apartments" sidebar: every apartment opened on this device
  const draw = () => renderRecent($('#recent'), { activeId: inv?.roomId, activeText: 'من لينك الدعوة' });
  draw();
  $('#recent').onclick = e => {
    const b = e.target.closest('.recent-item'); if (!b) return;
    if (e.target.closest('[data-del]')) { recentRooms.remove(b.dataset.id); draw(); return; }
    const r = recentRooms.list().find(x => x.roomId === b.dataset.id);
    if (r && ready()) enterRoom(r);
  };
  // friends: a summon from a friend lands here
  friends = createFriends({
    getProfile: () => profile,
    avatarOf,
    isFull: () => roomPeople >= MAX_PEOPLE,
    onJoin: inv => {
      const hash = new URL(makeInviteLink(inv)).hash;
      if (currentRoom) { location.hash = hash; return; } // the hashchange listener switches apartments
      $('#invite-input').value = location.origin + location.pathname + hash;
      if (ready()) enterRoom(inv);
    },
  });

  analytics = createAnalytics({ getProfile: () => profile, friendId: friends.myId });

  $('#side-new').onclick = () => { showTab('new'); $('#apt-name').focus(); $('#apt-name').scrollIntoView({ behavior: 'smooth', block: 'center' }); };

  // sent back from an apartment that was full
  const full = sessionStorage.getItem('roomFull');
  if (full !== null) {
    sessionStorage.removeItem('roomFull');
    $('#full-text').textContent = `«${full || 'الشقة'}» فيها ${MAX_PEOPLE} أشخاص، ودي أقصى حاجة عشان الصوت والصورة ميهنجوش.`;
    $('#full-dlg').showModal();
  }

  // coming from the in-app apartment switcher (or a pasted link): go straight in, skip the lobby
  const auto = sessionStorage.getItem('autojoin');
  if (auto) {
    sessionStorage.removeItem('autojoin');
    const r = recentRooms.list().find(x => x.roomId === auto) || (inv?.roomId === auto ? inv : null);
    if (r && profile.name) enterRoom(r);
  }
}

// Pasting a different invite link into the address bar only changes the #hash,
// and the browser does not reload the page for that. Without this listener the
// app would stay in the old apartment.
let currentRoom = null;
let roomPeople = 0; // how many are in the apartment, me included
addEventListener('hashchange', () => {
  const inv = parseInvite(location.hash);
  if (!inv || inv.roomId === currentRoom?.roomId) return;
  if (currentRoom) {
    currentRoom.leave();
    sessionStorage.setItem('autojoin', inv.roomId);
    location.reload();
    return;
  }
  // still in the lobby: point the join box at the new link
  showLobbyTab('join');
  $('#invite-input').value = location.href;
  $('#join-btn').textContent = `ادخل ${inv.name ? '«' + inv.name + '»' : 'الشقة'}`;
  $('#join-btn').classList.add('primary');
});

// "5 minutes ago", "yesterday"... easier to scan than a date
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'دلوقتي';
  if (m < 60) return `من ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'من ساعة' : `من ${h} ساعات`;
  const d = Math.round(h / 24);
  if (d === 1) return 'امبارح';
  if (d < 30) return `من ${d} يوم`;
  return new Date(t).toLocaleDateString('ar-EG');
}
const roomColor = id => SHIRT_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % SHIRT_COLORS.length];

// apartment list, used by the lobby sidebar and the in-room switcher
function renderRecent(el, { activeId, activeText = '', canDeleteActive = true } = {}) {
  const list = recentRooms.list();
  el.innerHTML = list.length ? list.map(r => {
    const name = r.name || 'شقة';
    const active = r.roomId === activeId;
    return `<button type="button" class="recent-item ${active ? 'active' : ''}" data-id="${esc(r.roomId)}">
      <span class="dot" style="background:${roomColor(r.roomId)}">${esc([...name.trim()][0] || 'ش')}</span>
      <span class="meta"><b dir="auto">${esc(name)}</b><small>${active ? activeText : ago(r.at)}</small></span>
      ${active && !canDeleteActive ? '' : `<span class="x" data-del="1" title="شيلها من القايمة">${icon('x')}</span>`}<span class="go">${icon('chevron-down')}</span></button>`;
  }).join('') : '<div class="empty">لسه معندكش شقق.<br>اعمل شقة جديدة أو ادخل بلينك صاحبك</div>';
}

// ============================================================
//  2) Inside an apartment
// ============================================================
async function enterRoom({ roomId, password, name, isNew }) {
  goLandscape();
  // save it to the list first, so it is there even if the connection fails
  recentRooms.add({ roomId, password, name });
  currentRoom = { roomId, leave: () => {} };
  $('#lobby').hidden = true;
  $('#app').hidden = false;
  $('#apt-title').textContent = name || 'الشقة';
  location.hash = new URL(makeInviteLink({ roomId, password, name })).hash;
  friends?.setPlace({ roomId, password, name });

  const net = await connect({ roomId, password, testMode: TEST_MODE });
  currentRoom.leave = () => { screen?.leave(); media?.stopAll(); net.room.leave(); };
  const me = net.self.userId;
  window.__tasklab = net; // handy for poking around from the console
  const joinedAt = Date.now();

  if (isNew) net.meta.set({ name, owner: { id: me, name: profile.name }, created: Date.now() });
  net.meta.onChange(m => {
    if (!m) return;
    $('#apt-title').textContent = m.name;
    recentRooms.add({ roomId, password, name: m.name });
    friends?.setPlace({ roomId, password, name: m.name });
    analytics?.roomRenamed(m.name);
  }, { replay: true });
  const ownerId = () => net.meta.get()?.owner?.id;

  // ---- players
  const players = new Map();
  const remoteVideos = new Map(), speaking = new Map();
  let taskCounts = {};
  const mine = { id: me, x: SPAWN.x + (Math.random() - 0.5) * 120, y: SPAWN.y, angle: 0, pose: null, seat: null, moving: false, walkT: 0, path: null, emojis: [] };
  players.set(me, mine);

  const ensure = id => {
    if (!players.has(id)) players.set(id, { id, x: SPAWN.x, y: SPAWN.y, tx: SPAWN.x, ty: SPAWN.y, angle: 0, pose: null, seat: null, moving: false, walkT: 0, emojis: [], fresh: true });
    return players.get(id);
  };
  const profileOf = id => net.profile.get(id) || {};
  const nameOf = id => String((id === me ? profile.name : profileOf(id).name) || 'حد').slice(0, 24);

  let localVideo = null, media = null, tasks = null, screen = null;
  function publishProfile() {
    const look = lookOf(profile);
    net.profile.set({ name: profile.name, color: profile.color, style: look.style, animal: look.animal, acc: look.acc, avatar: profile.avatar || null, mic: media?.micOn || false, hasMic: media?.hasMic || false, cam: !!localVideo });
  }

  net.profile.onChange((val, { userId, self, removed, online }) => {
    if (self) return;
    if (removed || !online || !val) { if (!online || removed) players.delete(userId); renderPeople(); return; }
    ensure(userId);
    if (!val.cam) remoteVideos.delete(userId);
    renderPeople();
    tasks?.render();
  }, { replay: true });

  // where everyone is, and which seat they are on
  net.pos.onChange((val, { userId, self }) => {
    if (self || !val || !net.room.getUsers()[userId] || !Number.isFinite(val.x) || !Number.isFinite(val.y)) return;
    const p = ensure(userId);
    const seat = val.s ? seatById(val.s) : null;
    p.seat = seat?.id || null; p.pose = seat?.pose || null; p.act = studyAct(seat);
    p.tx = seat ? seat.x : val.x; p.ty = seat ? seat.y : val.y; p.angle = val.a ?? 0;
    p.running = !!val.r;
    if (val.j !== p.jumpN) { if (!p.fresh && val.j) p.jump = 0.001; p.jumpN = val.j; }
    if (p.fresh || seat) { p.x = p.tx; p.y = p.ty; p.fresh = false; }
    // two people took the same seat at the same moment: the lower user id keeps it
    if (seat && seat.id === mine.seat && seat !== PRESENTER_SPOT && userId < me) { stand(); toast('حد قعد هنا قبلك بثانية 😅', { icon: '🪑' }); }
  }, { replay: true });

  const occupied = () => {
    const s = new Set();
    for (const p of players.values()) if (p.seat) s.add(p.seat);
    return s;
  };
  const takenByOthers = () => { const s = occupied(); if (mine.seat) s.delete(mine.seat); return s; };

  // "X came in" is said once they are really let in (see the size limit below),
  // so nobody hears about someone who got turned away because it was full
  let admitted = false, admittedAt = 0, bounced = false, doorTimer = 0; // size limit, see below
  const firstSeen = new Map(), greeted = new Set();
  function greet(id) {
    if (greeted.has(id) || !net.room.getUsers()[id]) return;
    greeted.add(id);
    if ((firstSeen.get(id) ?? 0) - joinedAt < 4000) return; // they were already here when I came
    notify(`${nameOf(id)} دخل الشقة 👋`, { icon: '🚪', sound: 'join' });
  }
  net.room.onUserJoin(({ userId }) => {
    if (userId === me) return;
    firstSeen.set(userId, Date.now());
    ensure(userId);
    renderPeople();
    checkDoor();
    if (net.door.get(userId)?.in) greet(userId);
    // an older version of the app sends no door state: greet them anyway
    setTimeout(() => { if (!net.door.get(userId)) greet(userId); }, 8000);
  });
  net.room.onUserLeave(({ userId }) => {
    if (userId === me) return;
    const n = nameOf(userId), wasIn = greeted.has(userId);
    players.delete(userId); remoteVideos.delete(userId);
    greeted.delete(userId); firstSeen.delete(userId);
    renderPeople();
    checkDoor(); // tell the others I don't see them anymore
    if (wasIn) { toast(`${n} خرج من الشقة`, { icon: '👋' }); play('leave'); }
  });

  // ---- size limit: MAX_PEOPLE per apartment
  // There is no server that could stop a browser from joining, so a newcomer
  // counts the people already inside and walks out by itself when it's full.
  //
  // door = { in, at, see }:
  //   in   false while a newcomer is still checking, true once let in
  //   at   when they were let in (decides who came first)
  //   see  the people they are connected to, with their "at". Two people in the
  //        same apartment are not always connected to each other directly (some
  //        home networks block it), so everyone also passes on who they see.
  // Two newcomers at the same moment: the lower user id wins the last place.
  const othersHere = () => Object.keys(net.room.getUsers()).filter(id => id !== me);
  const validAt = t => (Number.isFinite(t) && t >= 0 ? t : 0);
  // the people I see directly that are inside (not still at the door)
  function directInside() {
    const out = [];
    for (const id of othersHere()) {
      const d = net.door.get(id);
      if (!d) out.push([id, 0]);                 // an older app version: count them in
      else if (d.in) out.push([id, validAt(d.at)]);
    }
    return out;
  }
  // everyone known to be inside: the people I see, plus the people they see
  function knownInside() {
    const all = new Map();
    const add = (id, at) => { if (typeof id === 'string' && id !== me && !(all.get(id) <= at)) all.set(id, at); };
    for (const [id, at] of directInside()) add(id, at);
    for (const id of othersHere()) {
      const see = net.door.get(id)?.see;
      if (Array.isArray(see)) for (const e of see.slice(0, 2 * MAX_PEOPLE)) if (Array.isArray(e)) add(e[0], validAt(e[1]));
    }
    return all;
  }
  function roomIsFull() {
    const inside = knownInside();
    if (!admitted) {
      const waitingAhead = othersHere().filter(id => { const d = net.door.get(id); return d && !d.in && id < me && !inside.has(id); });
      return inside.size + waitingAhead.length >= MAX_PEOPLE;
    }
    // Finding everyone can take a while on a slow connection, so someone may get
    // let in before they saw that it was full. Then the room is over the limit
    // and whoever was let in last leaves. People who came earlier never do.
    let before = 0;
    for (const [id, at] of inside) if (at < admittedAt || (at === admittedAt && id < me)) before++;
    return before >= MAX_PEOPLE;
  }
  // publish what I see, only when it changed (otherwise two people would keep
  // answering each other's updates forever)
  let lastDoor = '';
  function publishDoor() {
    const val = { in: admitted, at: admitted ? admittedAt : joinedAt, see: directInside().sort().slice(0, 2 * MAX_PEOPLE) };
    const s = JSON.stringify(val);
    if (s !== lastDoor) { lastDoor = s; net.door.set(val); }
  }
  function bounce() {
    if (bounced) return;
    bounced = true;
    clearTimeout(doorTimer);
    sessionStorage.setItem('roomFull', net.meta.get()?.name || name || '');
    currentRoom.leave();
    location.hash = '';
    location.reload();
  }
  // Wait a moment after each change so new door states can arrive, and only
  // leave if it is still full a couple of seconds later (someone may have just left).
  let fullSince = 0;
  function checkDoor(wait = 1500, force = false) {
    if (doorTimer && !force) return; // a check is already coming; don't keep pushing it back
    clearTimeout(doorTimer);
    doorTimer = setTimeout(() => {
      doorTimer = 0;
      if (bounced) return;
      publishDoor();
      if (!roomIsFull()) { fullSince = 0; return; }
      if (!fullSince) { fullSince = Date.now(); checkDoor(2000, true); return; }
      if (Date.now() - fullSince >= 1500) bounce(); else checkDoor(2000, true);
    }, wait);
  }
  function admit() {
    if (admitted || bounced) return;
    if (roomIsFull()) { checkDoor(0, true); return; }  // let checkDoor confirm it and send them back
    admitted = true; admittedAt = Date.now();
    publishDoor();
    analytics?.enterRoom({ roomId, name: net.meta.get()?.name || name, isNew });
    checkDoor();
  }
  net.door.onChange((val, { userId, self }) => {
    if (self || bounced) return;
    if (val?.in) greet(userId);
    checkDoor();
  }, { replay: true });
  window.__tasklabDoor = { knownInside, roomIsFull, get admitted() { return admitted; } }; // for tests
  if (isNew) admit();                 // a brand new apartment is empty
  else {
    publishDoor();
    setTimeout(admit, 6000);          // time to find the people already inside
  }
  net.room.onError(err => {
    if (err.code === 'relay-failed') $('#conn-status').textContent = 'مشكلة في الاتصال بالنت...';
  });

  function statusOf(p) {
    if (p.seat) return SIT_TEXT[seatById(p.seat)?.furniture.type] || '🪑 قاعد';
    return ROOM_STATUS[roomAt(p.x, p.y).id];
  }
  function renderPeople() {
    const ids = [me, ...[...players.keys()].filter(id => id !== me)];
    $('#people').innerHTML = ids.slice(0, 10).map(id => {
      const p = id === me ? profile : profileOf(id);
      const pl = players.get(id);
      return `<img src="${esc(faceOf({ ...p, name: p.name || '?' }))}" title="${esc((p.name || '...') + ' · ' + (pl ? statusOf(pl) : ''))}">`;
    }).join('') + `<span class="count">${ids.length}/${MAX_PEOPLE} في الشقة</span>`;
    roomPeople = ids.length;
    const n = ids.length - 1;
    const cs = $('#conn-status');
    cs.textContent = n ? `متصل · ${n} ${n === 1 ? 'صاحب' : 'صحاب'} معاك` : 'انت لوحدك · ابعت اللينك لصحابك';
    cs.classList.toggle('ok', n > 0);
  }
  renderPeople();

  // ---- mic and camera
  media = createMedia(net, {
    onRemoteVideo: (id, v) => (v ? remoteVideos.set(id, v) : remoteVideos.delete(id)),
    onLocalVideo: v => { localVideo = v; },
    onSpeaking: (id, on) => speaking.set(id, on),
    onScreen: (id, stream) => screen?.gotStream(id, stream),
    onDeviceLost: kind => {
      setCtrl($(kind === 'cam' ? '#cam-btn' : '#mic-btn'), false); publishProfile();
      toast(kind === 'cam' ? 'الكاميرا اتقفلت. دوس عليها تاني لو عايز تفتحها' : 'المايك اتفصل. دوس عليه تاني لو عايز تفتحه', { icon: '⚠️', kind: 'red' });
    },
  });
  const setCtrl = (btn, on) => { btn.classList.toggle('on', on); btn.classList.toggle('off', !on); };
  $('#mic-btn').onclick = async () => {
    try { setCtrl($('#mic-btn'), await media.toggleMic()); publishProfile(); }
    catch (err) { console.warn('mic', err); toast(deviceError(err, 'mic'), { icon: '⚠️', kind: 'red' }); }
  };
  $('#cam-btn').onclick = async () => {
    try { setCtrl($('#cam-btn'), await media.toggleCam()); publishProfile(); }
    catch (err) { console.warn('cam', err); toast(deviceError(err, 'cam'), { icon: '⚠️', kind: 'red' }); }
  };

  // ---- panels
  // every chair at a study desk
  const chairs = FURNITURE.filter(f => f.type === 'studydesk').flatMap(f => f.seats);
  const goTo = roomId => {
    if (mine.seat) stand();
    if (roomId === 'study') {
      const seat = chairs.find(s => !takenByOthers().has(s.id));
      if (seat) return sitAt(seat);
    }
    let [x, y] = ROOM_SPOTS[roomId];
    x += (Math.random() - 0.5) * 90; y += (Math.random() - 0.5) * 30;
    walkTo(x, y);
  };
  const timer = createTimer(net, { myName: () => profile.name, goTo });
  tasks = createTasks(net, { roomId, nameOf, onCounts: c => (taskCounts = c) });
  const music = createMusic(net, { myName: () => profile.name });
  const games = createGames(net, { myName: () => profile.name });
  const deen = createDeen({ timer, music, screen: () => screen });
  const chat = createChat(net, {
    nameOf,
    isOpen: () => currentPanel === 'chat',
    onBubble: (id, text) => { const p = players.get(id); if (p) p.bubble = { text, until: performance.now() + 5000 }; },
    onEmoji: (id, e) => { const p = players.get(id); if (p) (p.emojis ||= []).push({ e }); },
  });
  publishProfile();

  // ---- screen share on the study room wall
  // Presenting pins you next to the screen; watching turns your study chair towards it.
  const isStudyChair = seat => !!seat && chairs.includes(seat);
  const screenAngle = seat => Math.atan2(SCREEN_CENTER.x - seat.x, SCREEN_CENTER.y - seat.y);
  function faceTheScreen(on) {
    const seat = seatById(mine.seat);
    if (!isStudyChair(seat)) return;
    mine.angle = on ? screenAngle(seat) : faceAngle(seat.face);
    sendPos(true);
    scene.behind(mine.angle);
  }
  screen = createScreenShare(net, {
    myName: () => profile.name, nameOf,
    onPresent(on) {
      if (on) {
        // leave whatever seat you were on, and stand next to the screen facing the room
        const prev = seatById(mine.seat);
        if (prev && (prev.furniture.type === 'sofa' || prev.furniture.type === 'armchair')) music.theater(false);
        mine.path = null; pendingSeat = null; pendingPanel = null;
        Object.assign(mine, { x: PRESENTER_SPOT.x, y: PRESENTER_SPOT.y, angle: faceAngle(PRESENTER_SPOT.face), pose: null, seat: PRESENTER_SPOT.id, act: null, moving: false });
        sendPos(true);
        scene.behind(faceAngle('n'));     // if you leave the study view: behind you, looking at the screen
        scene.setStudyView(true, faceAngle(PRESENTER_SPOT.face)); syncCamButtons(); // you and the screen behind you
        showSeatBar(presentText(), icon('square') + 'وقف العرض <kbd>X</kbd>');
        if (!media.hasMic) $('#mic-btn').click();       // they will want to talk while presenting
        else if (!media.micOn) toast('المايك مقفول. دوس M عشان صحابك يسمعوك 🎙️', { icon: '🎙️' });
        toast(screen.kind === 'cam' ? 'بتعرض الكاميرا دلوقتي 📷 صحابك شايفينها على شاشة الأوضة' : 'بتعرض دلوقتي 🖥️ تقدر تروح أي تاب أو برنامج والعرض شغال', { icon: '✅' });
      } else if (mine.seat === PRESENTER_SPOT.id) {
        Object.assign(mine, { seat: null, pose: null, act: null });
        studyViewFor(null);
        $('#seat-bar').hidden = true;
        sendPos(true);
      }
      renderPeople();
    },
    onWatch(on) {
      if (!on) return faceTheScreen(false);
      if (mine.seat) return faceTheScreen(true);  // on a study chair: swivel. Anywhere else: just watch
      const free = chairs.filter(c => !takenByOthers().has(c.id))
        .sort((a, b) => Math.hypot(a.x - SCREEN_CENTER.x, a.y - SCREEN_CENTER.y) - Math.hypot(b.x - SCREEN_CENTER.x, b.y - SCREEN_CENTER.y));
      if (free.length) sitAt(free[0]); // not sitting anywhere: take the free study chair nearest the screen
    },
    onRender() { if (mine.seat === PRESENTER_SPOT.id) $('#seat-text').textContent = presentText(); },
  });
  const presentText = () => {
    const n = screen?.viewerCount || 0;
    return `🔴 بتعرض ${screen?.kind === 'cam' ? 'الكاميرا' : 'شاشتك'} · ${n ? `${n} بيتفرجوا 👀` : 'مستني حد يتفرج'}`;
  };
  $('#share-btn').onclick = () => screen.primary();

  // ---- side panel
  let currentPanel = null;
  function openPanel(name, toggle = false) {
    if (!name || (toggle && name === currentPanel)) { closePanel(); return; }
    currentPanel = name;
    $('#side').hidden = false; document.body.classList.add('side-open');
    $('#side-title').innerHTML = icon(PANEL_TITLES[name][0]) + PANEL_TITLES[name][1];
    $$('.bottom-bar [data-panel]').forEach(b => b.classList.toggle('active', b.dataset.panel === name));
    $$('.panel').forEach(p => (p.hidden = p.id !== 'panel-' + name));
    if (name === 'chat') { chat.opened(); setTimeout(() => $('#panel-chat input').focus(), 50); }
  }
  function closePanel() {
    currentPanel = null; $('#side').hidden = true; document.body.classList.remove('side-open');
    $$('.bottom-bar [data-panel]').forEach(b => b.classList.remove('active'));
  }
  $$('.bottom-bar [data-panel]').forEach(b => (b.onclick = () => openPanel(b.dataset.panel, true)));
  $('#side-close').onclick = closePanel;
  $('#timer-pill').onclick = () => openPanel('timer');
  if (!matchMedia('(max-width: 860px)').matches) openPanel('tasks');

  // ---- popups: emoji and "Go to"
  const togglePop = id => { const el = $(id), was = el.hidden; $$('.pop').forEach(p => (p.hidden = true)); el.hidden = !was; };
  $('#emoji-btn').onclick = () => togglePop('#emoji-pop');
  $('#emoji-pop').onclick = e => { const em = e.target.dataset.emoji; if (em) { chat.sendEmoji(em); $('#emoji-pop').hidden = true; } };
  $('#goto-menu').innerHTML = ROOMS.map(r => `<button data-room="${r.id}">${icon(ROOM_ICONS[r.id] || 'house')}${r.name}</button>`).join('');
  $('#goto-btn').onclick = () => togglePop('#goto-menu');
  $('#goto-menu').onclick = e => { const r = e.target.closest('[data-room]')?.dataset.room; if (r) { goTo(r); $('#goto-menu').hidden = true; } };

  // ---- invite + fullscreen
  $('#invite-btn').onclick = () => {
    $('#invite-link').value = makeInviteLink({ roomId, password, name: net.meta.get()?.name || name });
    $('#invite-dlg').showModal();
  };
  $('#copy-invite').onclick = async () => {
    await navigator.clipboard.writeText($('#invite-link').value).catch(() => $('#invite-link').select());
    $('#copy-invite').textContent = 'اتنسخ ✓';
    setTimeout(() => ($('#copy-invite').textContent = 'نسخ'), 1500);
  };
  if (isNew) setTimeout(() => $('#invite-btn').click(), 600);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (IS_MOBILE) goLandscape(); // on a phone, fullscreen also turns the game sideways
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  if (!document.fullscreenEnabled) $('#fs-btn').hidden = true; // iPhone: no fullscreen API at all
  $('#fs-btn').onclick = toggleFullscreen;

  // ============================================================
  //  3) 3D scene and movement
  // ============================================================
  const canvas = $('#canvas');
  const scene = createScene(canvas, { quality: gfxFor(settings.quality) });
  new ResizeObserver(() => scene.resize()).observe(canvas);
  scene.resize();
  // 'auto' graphics on a computer start high; if the first seconds run slower than
  // 24 frames a second, switch to light graphics once.
  const perf = { done: settings.quality !== 'auto' || scene.quality !== 'high', from: performance.now() + 5000, n: 0, ms: 0 };

  setupSettings({
    onSave: () => { publishProfile(); renderPeople(); scene.setQuality(gfxFor(settings.quality)); perf.done = true; friends?.profileChanged(); analytics?.profileChanged(); },
    onLeave: () => { screen.leave(); media.stopAll(); net.room.leave(); location.hash = ''; location.reload(); },
  });

  // ---- apartment switcher in the top bar
  const aptMenu = $('#apt-menu');
  const drawAptMenu = () => {
    aptMenu.innerHTML = '<h4>شققك</h4><div class="recent"></div><button type="button" class="btn wide" data-lobby="1">' + icon('plus') + 'شقة جديدة / الصفحة الرئيسية</button>';
    renderRecent($('.recent', aptMenu), { activeId: roomId, activeText: 'إنت هنا دلوقتي', canDeleteActive: false });
  };
  $('#apt-switch').onclick = e => { e.stopPropagation(); aptMenu.hidden = !aptMenu.hidden; if (!aptMenu.hidden) drawAptMenu(); };
  aptMenu.onclick = e => {
    e.stopPropagation();
    if (e.target.closest('[data-lobby]')) { screen.leave(); media.stopAll(); net.room.leave(); location.hash = ''; location.reload(); return; }
    const b = e.target.closest('.recent-item'); if (!b) return;
    if (e.target.closest('[data-del]')) { recentRooms.remove(b.dataset.id); drawAptMenu(); return; }
    if (b.dataset.id === roomId) { aptMenu.hidden = true; return; }
    const r = recentRooms.list().find(x => x.roomId === b.dataset.id); if (!r) return;
    screen.leave(); media.stopAll(); net.room.leave();
    sessionStorage.setItem('autojoin', r.roomId);
    location.hash = new URL(makeInviteLink(r)).hash;
    location.reload();
  };
  addEventListener('click', e => { if (!aptMenu.hidden && !e.target.closest('#apt-menu')) aptMenu.hidden = true; });

  // ---- sitting and standing
  let pendingPanel = null, pendingSeat = null;
  function walkTo(x, y, panel = null) {
    if (mine.seat) { nudgeStand(); return; }
    mine.path = findPath(mine.x, mine.y, x, y);
    pendingPanel = mine.path ? panel : null;
    pendingSeat = null;
  }
  function sitAt(seat) {
    if (!seat) { toast('مفيش مكان فاضي هنا دلوقتي 😅', { icon: '🪑' }); return; }
    if (mine.seat) { nudgeStand(); return; }
    const path = findPath(mine.x, mine.y, seat.exit.x, seat.exit.y);
    if (!path) { toast('مش لاقي طريق للمكان ده 🤔', { icon: '🧭' }); return; }
    mine.path = path; pendingSeat = seat; pendingPanel = null;
    if (!path.length) arriveSeat();
  }
  function arriveSeat() {
    const seat = pendingSeat; pendingSeat = null; mine.path = null;
    if (!seat || takenByOthers().has(seat.id)) { toast('حد سبقك وقعد هنا 😅', { icon: '🪑' }); return; }
    Object.assign(mine, { x: seat.x, y: seat.y, angle: faceAngle(seat.face), pose: seat.pose, seat: seat.id, moving: false });
    mine.act = studyAct(seat);
    if (screen.watching && isStudyChair(seat)) mine.angle = screenAngle(seat);
    sendPos(true);
    if (seat.pose === 'sit') scene.behind(mine.angle);
    studyViewFor(seat);
    showSeatBar(SIT_TEXT[seat.furniture.type] || 'قاعد 🪑', icon('person-standing') + 'قوم <kbd>X</kbd>');
    const panel = HOTSPOT_PANEL[seat.furniture.hotspot];
    if (panel) openPanel(panel);
    if (seat.furniture.type === 'sofa' || seat.furniture.type === 'armchair') music.theater(true);
    if (seat.furniture.type === 'sofa' && !music.hasVideo) toast('شغّل فيديو من لوحة الشاشة وهيبان على الشاشة الكبيرة 📺', { icon: '🛋️' });
    renderPeople();
  }
  function showSeatBar(text, button) {
    $('#seat-text').textContent = text;
    $('#stand-btn').innerHTML = button;
    $('#seat-bar').hidden = false;
  }
  function stand() {
    const seat = seatById(mine.seat); if (!seat) return;
    if (seat === PRESENTER_SPOT) { screen.stop(); return; } // "stand up" here means stop presenting
    Object.assign(mine, { x: seat.exit.x, y: seat.exit.y, pose: null, seat: null, act: null });
    if (isStudyChair(seat)) studyViewFor(null);
    if (seat.furniture.type === 'sofa' || seat.furniture.type === 'armchair') music.theater(false);
    $('#seat-bar').hidden = true;
    sendPos(true); renderPeople();
  }
  function nudgeStand() {
    const bar = $('#seat-bar');
    bar.animate([{ transform: 'translateX(-50%)' }, { transform: 'translateX(calc(-50% - 8px))' }, { transform: 'translateX(calc(-50% + 8px))' }, { transform: 'translateX(-50%)' }], { duration: 300 });
  }
  $('#stand-btn').onclick = stand;
  window.__tasklabDebug = { sitAt, stand, seatById, goTo }; // for testing from the console

  function interact(f) {
    if (!f) return;
    if (f.hotspot === 'share') return screen.primary();
    if (f.seats) return sitAt(freeSeatOf(f, mine.x, mine.y, takenByOthers()));
    const panel = HOTSPOT_PANEL[f.hotspot];
    if (hint === f) openPanel(panel);
    else walkTo(f.x + f.w / 2, f.y + f.h / 2, panel);
  }

  // ---- mouse: click = walk/sit, drag = rotate camera, wheel = zoom
  let drag = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
    canvas.setPointerCapture(e.pointerId);
    $$('.pop').forEach(p => (p.hidden = true));
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved) { scene.rotate(-dx * 0.008); scene.tilt(dy * 0.005); drag.x = e.clientX; drag.y = e.clientY; }
  });
  canvas.addEventListener('pointerup', e => {
    const d = drag; drag = null;
    if (!d || d.moved || d.button !== 0) return;
    const hit = scene.pick(e.clientX, e.clientY);
    if (!hit) return;
    if (hit.type === 'furniture') interact(hit.f);
    else walkTo(hit.x, hit.y);
  });
  canvas.addEventListener('wheel', e => { e.preventDefault(); scene.zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
  $('.cam-ctrls').onclick = e => {
    const c = e.target.closest('[data-cam]')?.dataset.cam;
    if (c === 'left') scene.rotate(-Math.PI / 4);
    if (c === 'right') scene.rotate(Math.PI / 4);
    if (c === 'in') scene.zoom(0.8);
    if (c === 'out') scene.zoom(1.25);
    if (c === 'overview') { scene.toggleOverview(); syncCamButtons(); }
    if (c === 'study') {
      if (!scene.studyView && roomAt(mine.x, mine.y).id !== 'study') toast('منظر المذاكرة بيشتغل وانت جوه أوضة المذاكرة', { icon: '📚' });
      else { const st = seatById(mine.seat); scene.setStudyView(!scene.studyView, isStudyChair(st) ? faceAngle(st.face) : mine.angle); }
      syncCamButtons();
    }
  };

  function syncCamButtons() {
    $('[data-cam=overview]').classList.toggle('on', scene.overview);
    $('[data-cam=study]').classList.toggle('on', scene.studyView);
  }
  // sitting at a study desk switches to the study view; standing up goes back behind you
  function studyViewFor(seat) { scene.setStudyView(isStudyChair(seat), seat && faceAngle(seat.face)); syncCamButtons(); }

  // ---- keyboard
  const keys = new Set();
  const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || $('dialog[open]');
  const MOVE_KEYS = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'];
  // read the physical key (KeyW), not the typed letter, so WASD still works on an Arabic layout
  const keyOf = e => {
    if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
    if (e.code === 'Space') return ' ';
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') return 'shift';
    return e.key.toLowerCase();
  };
  // Shift runs, Space jumps. Camera turns with the mouse or Q / R
  addEventListener('keydown', e => {
    if (typing()) { if (e.key === 'Escape') document.activeElement.blur(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts (Ctrl+C, Ctrl+R...) alone
    const k = keyOf(e);
    // a focused button would get "clicked" again by Space or the arrows, so drop the focus
    if ((MOVE_KEYS.includes(k) || k === ' ') && document.activeElement?.tagName === 'BUTTON') document.activeElement.blur();
    if (MOVE_KEYS.includes(k)) {
      e.preventDefault();
      if (mine.seat) { if (!e.repeat) nudgeStand(); return; } // seated players stay put until they press Stand
      keys.add(k); mine.path = null; pendingSeat = null;
    }
    if (k === 'q' || k === 'r') keys.add(k);
    if (k === 'shift') keys.add('shift');
    if (k === ' ') {
      e.preventDefault();
      if (!mine.seat && !(mine.jump > 0)) { mine.jump = 0.001; mine.jumpN = (mine.jumpN || 0) + 1; }
    }
    if (e.repeat) return; // holding M should not keep flipping the mic
    if (k === 'e' && hint) interact(hint);
    if (k === 'x' && mine.seat) stand();
    if (k === 'm') $('#mic-btn').click();
    if (k === 'c') $('#cam-btn').click();
    if (k === 'f') toggleFullscreen();
    if (k === 'v') $('[data-cam=overview]').click();
    if (k === 't') $('[data-cam=study]').click();
    if (k === 'enter') openPanel('chat');
    if (k === 'escape') { $$('.pop, #apt-menu').forEach(p => (p.hidden = true)); }
  });
  addEventListener('keyup', e => { keys.delete(keyOf(e)); keys.delete(e.key.toLowerCase()); });
  addEventListener('blur', () => keys.clear());
  $('#hotspot-hint').onclick = () => hint && interact(hint);

  // ---- touch joystick (phones and tablets)
  // The knob position becomes a direction vector; pushing it to the edge runs.
  const joy = { x: 0, y: 0, id: null };
  if (matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch')) {
    document.body.classList.add('touch');
    const pad = $('#joystick'), knob = $('.joy-knob', pad), R = 50;
    pad.hidden = false; $('#jump-btn').hidden = false;
    const moveKnob = e => {
      const r = pad.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      joy.x = dx / R; joy.y = dy / R;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      pad.classList.toggle('run', Math.hypot(joy.x, joy.y) > 0.95);
    };
    const release = () => {
      joy.id = null; joy.x = joy.y = 0;
      knob.style.transform = ''; pad.classList.remove('active', 'run');
    };
    pad.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (mine.seat) { nudgeStand(); return; }
      joy.id = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch {} pad.classList.add('active');
      mine.path = null; pendingSeat = null;
      moveKnob(e);
    });
    pad.addEventListener('pointermove', e => { if (e.pointerId === joy.id) moveKnob(e); });
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);
    $('#jump-btn').addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!mine.seat && !(mine.jump > 0)) { mine.jump = 0.001; mine.jumpN = (mine.jumpN || 0) + 1; }
    });
  }

  // ---- broadcast my position (at most 10 times a second)
  let lastSent = 0, lastSentKey = '';
  function sendPos(force) {
    const key = `${Math.round(mine.x)},${Math.round(mine.y)},${mine.seat},${mine.angle.toFixed(1)},${mine.running},${mine.jumpN}`;
    const now = performance.now();
    if (!force && (key === lastSentKey || now - lastSent < 100)) return;
    net.pos.set({ x: Math.round(mine.x), y: Math.round(mine.y), a: +mine.angle.toFixed(2), s: mine.seat, r: mine.running ? 1 : 0, j: mine.jumpN || 0 });
    lastSent = now; lastSentKey = key;
  }

  let hint = null, lastRoom = null, last = performance.now();

  setTimeout(() => ($('.move-hint').style.opacity = 0), 20000);

  function frame(t) {
    // light graphics draw at most 30 frames a second: half the work (and heat) on a 60 Hz phone
    if (scene.quality === 'low' && t - last < 30) { requestAnimationFrame(frame); return; }
    if (!perf.done && t > perf.from && t - last < 500) {
      perf.n++; perf.ms += t - last;
      if (perf.ms > 6000) {
        perf.done = true;
        if (perf.n * 1000 / perf.ms < 24) { scene.setQuality('low'); toast('خففت الجرافيك عشان اللعبة تبقى أنعم. تقدر ترجعها من الإعدادات', { icon: '⚡' }); }
      }
    }
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    // --- Q/R turn the camera
    if (keys.has('q')) scene.rotate(-dt * 2.2);
    if (keys.has('r')) scene.rotate(dt * 2.2);
    // --- my movement, relative to the camera: W = the way the camera is facing
    let dx = 0, dy = 0, manual = false;
    if (!mine.seat) {
      let f = 0, r = 0;
      if (keys.has('arrowup') || keys.has('w')) f += 1;
      if (keys.has('arrowdown') || keys.has('s')) f -= 1;
      if (keys.has('d') || keys.has('arrowright')) r += 1;
      if (keys.has('a') || keys.has('arrowleft')) r -= 1;
      if (joy.id !== null && Math.hypot(joy.x, joy.y) > 0.15) { f = -joy.y; r = joy.x; }
      if (f || r) {
        manual = true;
        const yaw = scene.yaw;
        dx = -Math.sin(yaw) * f + Math.cos(yaw) * r;
        dy = -Math.cos(yaw) * f - Math.sin(yaw) * r;
      } else if (mine.path?.length) {
        const target = mine.path[0];
        const ddx = target.x - mine.x, ddy = target.y - mine.y, d = Math.hypot(ddx, ddy);
        // if this step would overshoot the waypoint, snap to it instead of bouncing back and forth
        if (d <= Math.max(4, 190 * dt)) {
          mine.x = target.x; mine.y = target.y;
          if (d > 0.5) { mine.angle = Math.atan2(ddx, ddy); mine.walkT += dt; }
          mine.path.shift();
          if (!mine.path.length) {
            mine.path = null;
            if (pendingSeat) arriveSeat();
            else if (pendingPanel) { openPanel(pendingPanel); pendingPanel = null; }
          }
        } else { dx = ddx / d; dy = ddy / d; }
      }
    }
    mine.moving = !!(dx || dy);
    mine.running = manual && (keys.has('shift') || (joy.id !== null && Math.hypot(joy.x, joy.y) > 0.95));
    const speed = mine.running ? 340 : 190;
    if (mine.moving) {
      const n = Math.hypot(dx, dy);
      const bx = mine.x, by = mine.y;
      moveWithCollision(mine, (dx / n) * speed * dt, (dy / n) * speed * dt);
      mine.angle = Math.atan2(dx, dy);
      mine.walkT += dt;
      if (mine.path && Math.hypot(mine.x - bx, mine.y - by) < 0.01) { mine.path = null; pendingSeat = null; }
    }
    sendPos(false);
    // the study view only makes sense inside the study: walking out turns it off
    if (scene.studyView && roomAt(mine.x, mine.y).id !== 'study') { scene.setStudyView(false); syncCamButtons(); }
    // a jump lasts about half a second
    for (const p of players.values()) if (p.jump > 0) { p.jump += dt / 0.55; if (p.jump >= 1) p.jump = 0; }

    // --- other players: ease towards the last position they sent
    for (const p of players.values()) {
      if (p.id !== me) {
        const ddx = p.tx - p.x, ddy = p.ty - p.y, d = Math.hypot(ddx, ddy);
        p.moving = d > 1.5 && !p.seat;
        if (d > 300) { p.x = p.tx; p.y = p.ty; }
        else { const k = Math.min(1, dt * 9); p.x += ddx * k; p.y += ddy * k; }
        if (p.moving) p.walkT += dt;
      }
      const pr = p.id === me ? { ...profile, mic: media.micOn, hasMic: media.hasMic } : profileOf(p.id);
      p.name = pr.name; p.color = pr.color;
      ({ style: p.style, animal: p.animal, acc: p.acc } = lookOf(pr));
      p.img = imageFrom(avatarOf({ ...pr, name: pr.name || '?' }));
      p.video = p.id === me ? localVideo : remoteVideos.get(p.id) || null;
      p.owner = p.id === ownerId();
      p.speaking = speaking.get(p.id);
      p.micOn = pr.mic; p.hasMic = pr.hasMic;
      const c = taskCounts[p.id]; p.tasksDone = c?.done || 0; p.tasksTotal = c?.total || 0;
    }

    // --- which room am I in
    const room = roomAt(mine.x, mine.y);
    if (room.id !== lastRoom) {
      lastRoom = room.id;
      games.setRoom(room.id);
      $$('.bottom-bar [data-panel]').forEach(b => b.classList.toggle('glow',
        (room.id === 'break' && b.dataset.panel === 'games') || (room.id === 'living' && b.dataset.panel === 'music')));
      renderPeople();
    }
    media.updateVolumes(room.id, id => { const p = players.get(id); return p ? roomAt(p.x, p.y).id : null; }, screen.audible());

    // --- what is next to me
    const hs = mine.seat ? null : nearestInteractive(mine.x, mine.y);
    if (hs !== hint) {
      hint = hs;
      const el = $('#hotspot-hint');
      el.hidden = !hs;
      if (hs) {
        const action = hs.seats ? (hs.seats[0].pose === 'lie' ? 'نام على' : 'اقعد على') : 'افتح';
        el.innerHTML = `<kbd>E</kbd> ${action} ${esc(hs.label || HOTSPOT_LABELS[hs.hotspot] || '')}`;
      }
    }

    scene.frame({
      players, meId: me, dt, now: t, focus: mine, hint,
      pathEnd: mine.path?.length ? mine.path[mine.path.length - 1] : null,
      live: { ...timer.live(), ...music.live(), ...screen.live(), ...deen.live() },
    });
    for (const p of players.values()) if (p.emojis?.length) p.emojis = p.emojis.filter(e => !e.shown);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  addEventListener('beforeunload', () => { net.room.leave(); });
}

// ============================================================
//  4) Settings
// ============================================================
function setupSettings({ onSave, onLeave }) {
  const dlg = $('#settings-dlg');
  let draft, picker = null;
  $('#settings-btn').onclick = () => {
    draft = { ...profile };
    $('#set-name').value = profile.name;
    $('#set-avatar').src = faceOf(profile);
    const syncStyle = () => { $(`input[name=style][value=${lookOf(draft).style}]`).checked = true; $('#set-avatar').src = faceOf(draft); };
    picker = characterPicker($('#set-char'), draft, syncStyle);
    $$('input[name=style]').forEach(r => (r.onchange = () => { draft.style = r.value; picker.render(); syncStyle(); }));
    colorRow($('#set-colors'), c => { draft.color = c; picker.render(); syncStyle(); }, profile.color);
    $('#set-sound').checked = settings.sound;
    $('#set-notify').checked = settings.notify;
    $(`input[name=hear][value=${settings.hearMode}]`).checked = true;
    $(`input[name=quality][value=${settings.quality}]`).checked = true;
    syncStyle();
    $('#set-ytkey').value = settings.ytKey;
    $('#set-dhikr').checked = settings.dhikr;
    $('#set-prayer').checked = settings.prayer;
    $('#set-adhan-sound').checked = settings.adhanSound;
    fillCities();
    dlg.showModal();
  };
  $('#set-avatar-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    draft.avatar = await fileToAvatar(f);
    if (draft.style === 'animal') draft.style = 'human'; // they picked a photo: show it
    picker?.render(); $(`input[name=style][value=${draft.style}]`).checked = true; $('#set-avatar').src = faceOf(draft);
  };
  $('#settings-save').onclick = () => {
    draft.name = $('#set-name').value.trim() || profile.name;
    draft.style = $('input[name=style]:checked').value;
    Object.assign(profile, draft);
    profileStore.set(profile);
    settings.sound = $('#set-sound').checked;
    settings.notify = $('#set-notify').checked;
    if (settings.notify) askNotifyPermission();
    settings.hearMode = $('input[name=hear]:checked').value;
    settings.quality = $('input[name=quality]:checked').value;
    settings.ytKey = $('#set-ytkey').value.trim();
    settings.dhikr = $('#set-dhikr').checked;
    settings.prayer = $('#set-prayer').checked;
    settings.adhanSound = $('#set-adhan-sound').checked;
    const city = $('#set-city').value;
    if (city !== 'gps' || settings.prayerGps) settings.prayerCity = city;
    onSave();
  };
  $('#leave-btn').onclick = onLeave;

  // prayer times: a city, or this device's location (asked only when you pick it)
  function fillCities() {
    const sel = $('#set-city');
    sel.innerHTML = Object.entries(CITIES).map(([k, c]) => `<option value="${k}">${esc(c[0])}</option>`).join('')
      + `<option value="gps">${settings.prayerGps ? 'مكاني (من الـ GPS)' : 'حدد مكاني بالـ GPS...'}</option>`;
    sel.value = settings.prayerCity in CITIES || settings.prayerCity === 'gps' ? settings.prayerCity : 'cairo';
    $('#city-msg').textContent = '';
  }
  $('#set-city').onchange = e => {
    if (e.target.value !== 'gps') return;
    const msg = $('#city-msg');
    if (!navigator.geolocation) { msg.textContent = 'الجهاز ده مش بيدعم تحديد المكان. اختار مدينتك من القايمة.'; e.target.value = 'cairo'; return; }
    msg.textContent = 'بنحدد مكانك...';
    navigator.geolocation.getCurrentPosition(pos => {
      // two decimals (about 1 km) are plenty for prayer times, and keep less of your location
      settings.prayerGps = { lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100 };
      settings.prayerCity = 'gps'; // you picked it; it holds even if you close the dialog without saving
      msg.textContent = 'تمام، المواعيد بقت محسوبة على مكانك.';
    }, () => {
      msg.textContent = 'مقدرناش نعرف مكانك. اختار مدينتك من القايمة.';
      e.target.value = settings.prayerCity === 'gps' ? 'cairo' : settings.prayerCity;
    }, { timeout: 15000, maximumAge: 86400000 });
  };
}

setupInstall();
setupLobby();

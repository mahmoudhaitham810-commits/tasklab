// ============================================================
//  main.js — نقطة البداية: اللوبي، الدخول للشقة، وربط كل الأجزاء ببعض
// ============================================================
import { WORLD, ROOMS, FURNITURE, SPAWN, SHIRT_COLORS, HOTSPOT_LABELS, ROOM_STATUS } from './config.js';
import { buildStatic, render, moveWithCollision, roomAt, nearestHotspot, findPath } from './world.js';
import { connect, makeInviteLink, parseInvite, randomId } from './net.js';
import { fileToAvatar, defaultAvatar, imageFrom } from './avatar.js';
import { settings, profileStore, recentRooms } from './store.js';
import { notify, toast, play, askNotifyPermission } from './notify.js';
import { createMedia } from './media.js';
import { createTimer } from './timer.js';
import { createTasks } from './tasks.js';
import { createMusic } from './music.js';
import { createGames } from './games.js';
import { createChat } from './chat.js';
import { $, $$, esc } from './ui.js';

const TEST_MODE = new URLSearchParams(location.search).has('test');

// مكان مريح نروحله في كل أوضة لما تختارها من قايمة "روح لـ"
const ROOM_SPOTS = { study: [380, 300], living: [1130, 480], hall: [800, 610], break: [380, 740], bed: [900, 935], bath: [1300, 900] };

// ============================================================
//  1) اللوبي
// ============================================================
let profile = profileStore.get() || { name: '', color: SHIRT_COLORS[(Math.random() * SHIRT_COLORS.length) | 0], avatar: null };

function colorRow(container, onPick) {
  container.innerHTML = SHIRT_COLORS.map(c => `<button type="button" data-c="${c}" style="background:${c}" class="${c === profile.color ? 'sel' : ''}"></button>`).join('');
  container.onclick = e => {
    const c = e.target.dataset.c; if (!c) return;
    $$('button', container).forEach(b => b.classList.toggle('sel', b.dataset.c === c));
    onPick(c);
  };
}
const avatarOf = p => p.avatar || defaultAvatar(p.name || '?', p.color);

function setupLobby() {
  const nameIn = $('#name-input');
  nameIn.value = profile.name;
  const refresh = () => ($('#avatar-preview').src = avatarOf(profile));
  refresh();
  nameIn.oninput = () => { profile.name = nameIn.value.trim(); if (!profile.avatar) refresh(); };
  colorRow($('#color-row'), c => { profile.color = c; refresh(); });
  $('#avatar-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    profile.avatar = await fileToAvatar(f); refresh();
  };

  // لو جاي من لينك دعوة
  const inv = parseInvite(location.hash);
  if (inv) {
    $('#invite-input').value = location.href;
    $('#join-btn').textContent = `ادخل ${inv.name ? '«' + inv.name + '»' : 'الشقة'}`;
    $('#join-btn').classList.add('primary');
  }

  const ready = () => {
    if (!profile.name) { nameIn.focus(); toast('اكتب اسمك الأول 🙂', { icon: '✍️' }); return false; }
    profileStore.set(profile);
    if (settings.notify) askNotifyPermission();
    return true;
  };

  $('#create-btn').onclick = () => {
    if (!ready()) return;
    const name = $('#apt-name').value.trim() || `شقة ${profile.name}`;
    enterRoom({ roomId: randomId(12), password: randomId(16), name, isNew: true });
  };
  $('#join-btn').onclick = () => {
    const r = parseInvite($('#invite-input').value);
    if (!r) { toast('اللينك ده مش لينك دعوة صحيح', { icon: '⚠️', kind: 'red' }); return; }
    if (!ready()) return;
    enterRoom(r);
  };

  const recent = recentRooms.list();
  $('#recent').innerHTML = recent.length ? '<h4>شققك الأخيرة</h4>' + recent.map(r =>
    `<button class="recent-item" data-id="${esc(r.roomId)}">🏠 <b>${esc(r.name || 'شقة')}</b><span class="x" data-del="1" title="شيلها من القايمة">✕</span></button>`).join('') : '';
  $('#recent').onclick = e => {
    const b = e.target.closest('.recent-item'); if (!b) return;
    if (e.target.dataset.del) { recentRooms.remove(b.dataset.id); b.remove(); return; }
    const r = recent.find(x => x.roomId === b.dataset.id);
    if (ready()) enterRoom(r);
  };
}

// ============================================================
//  2) جوه الشقة
// ============================================================
async function enterRoom({ roomId, password, name, isNew }) {
  $('#lobby').hidden = true;
  $('#app').hidden = false;
  $('#apt-title').textContent = name || 'الشقة';
  location.hash = new URL(makeInviteLink({ roomId, password, name })).hash;

  const net = await connect({ roomId, password, testMode: TEST_MODE });
  const me = net.self.userId;
  window.__tasklab = net; // عشان لو حبيت تجرب حاجات من الـ Console
  recentRooms.add({ roomId, password, name });
  const joinedAt = Date.now();

  // ---- معلومات الشقة (الاسم وصاحبها)
  if (isNew) net.meta.set({ name, owner: { id: me, name: profile.name }, created: Date.now() });
  net.meta.onChange(m => {
    if (!m) return;
    $('#apt-title').textContent = m.name;
    recentRooms.add({ roomId, password, name: m.name });
  }, { replay: true });
  const ownerId = () => net.meta.get()?.owner?.id;

  // ---- الشخصيات
  const players = new Map();
  const remoteVideos = new Map(), speaking = new Map();
  let taskCounts = {};
  const mine = { id: me, x: SPAWN.x + (Math.random() - 0.5) * 120, y: SPAWN.y, dir: 1, moving: false, walkT: 0, path: null, emojis: [] };
  players.set(me, mine);

  const ensure = id => {
    if (!players.has(id)) players.set(id, { id, x: SPAWN.x, y: SPAWN.y, tx: SPAWN.x, ty: SPAWN.y, dir: 1, moving: false, walkT: 0, emojis: [], fresh: true });
    return players.get(id);
  };
  const profileOf = id => net.profile.get(id) || {};
  const nameOf = id => (id === me ? profile.name : profileOf(id).name) || 'حد';

  let localVideo = null, media = null, tasks = null;
  function publishProfile() {
    net.profile.set({ name: profile.name, color: profile.color, avatar: profile.avatar || null, mic: media?.micOn || false, hasMic: media?.hasMic || false, cam: !!localVideo });
  }

  net.profile.onChange((val, { userId, self, removed, online }) => {
    if (self) return;
    if (removed || !online || !val) { if (!online || removed) players.delete(userId); renderPeople(); return; }
    ensure(userId);
    if (!val.cam) remoteVideos.delete(userId);
    renderPeople();
    tasks?.render();
  }, { replay: true });

  net.pos.onChange((val, { userId, self }) => {
    if (self || !val || !net.room.getUsers()[userId]) return;
    const p = ensure(userId);
    p.tx = val.x; p.ty = val.y; p.dir = val.d || 1;
    if (p.fresh) { p.x = val.x; p.y = val.y; p.fresh = false; }
  }, { replay: true });

  net.room.onUserJoin(({ userId }) => {
    if (userId === me) return;
    ensure(userId);
    renderPeople();
    if (Date.now() - joinedAt < 4000) return; // اللي كانوا موجودين قبلي مش محتاجين إشعار
    setTimeout(() => notify(`${nameOf(userId)} دخل الشقة 👋`, { icon: '🚪', sound: 'join' }), 1200);
  });
  net.room.onUserLeave(({ userId }) => {
    if (userId === me) return;
    const n = nameOf(userId);
    players.delete(userId); remoteVideos.delete(userId);
    renderPeople();
    toast(`${n} خرج من الشقة`, { icon: '👋' }); play('leave');
  });
  net.room.onError(err => {
    if (err.code === 'relay-failed') $('#conn-status').textContent = 'مشكلة في الاتصال بالنت...';
  });

  function renderPeople() {
    const ids = [me, ...[...players.keys()].filter(id => id !== me)];
    $('#people').innerHTML = ids.slice(0, 8).map(id => {
      const p = id === me ? profile : profileOf(id);
      const pl = players.get(id);
      const st = pl ? ROOM_STATUS[roomAt(pl.x, pl.y).id] : '';
      return `<img src="${esc(avatarOf({ ...p, name: p.name || '?' }))}" title="${esc((p.name || '...') + ' · ' + st)}">`;
    }).join('') + `<span class="count">${ids.length} في الشقة</span>`;
    const n = ids.length - 1;
    const cs = $('#conn-status');
    cs.textContent = n ? `متصل · ${n} ${n === 1 ? 'صاحب' : 'صحاب'} معاك` : 'انت لوحدك دلوقتي · ابعت اللينك لصحابك';
    cs.classList.toggle('ok', n > 0);
  }
  renderPeople();

  // ---- المايك والكاميرا
  media = createMedia(net, {
    onRemoteVideo: (id, v) => (v ? remoteVideos.set(id, v) : remoteVideos.delete(id)),
    onLocalVideo: v => { localVideo = v; },
    onSpeaking: (id, on) => speaking.set(id, on),
  });
  const setCtrl = (btn, on) => { btn.classList.toggle('on', on); btn.classList.toggle('off', !on); };
  $('#mic-btn').onclick = async () => {
    try { setCtrl($('#mic-btn'), await media.toggleMic()); publishProfile(); }
    catch { toast('مش قادر أوصل للمايك. اسمح للمتصفح يستخدمه 🎙️', { icon: '⚠️', kind: 'red' }); }
  };
  $('#cam-btn').onclick = async () => {
    try { setCtrl($('#cam-btn'), await media.toggleCam()); publishProfile(); }
    catch { toast('مش قادر أوصل للكاميرا. اسمح للمتصفح يستخدمها 📷', { icon: '⚠️', kind: 'red' }); }
  };

  // ---- اللوحات
  // في أوضة المذاكرة بنقعدك على كرسي فاضي قدام مكتب، وفي باقي الأوض مكان قريب من النص
  const chairs = FURNITURE.filter(f => f.type === 'desk').flatMap(d => [0, 1].map(i => [d.x + 60 + i * (d.w / 2), d.y + d.h + 24]));
  const goTo = roomId => {
    let [x, y] = ROOM_SPOTS[roomId];
    if (roomId === 'study') {
      const others = [...players.values()].filter(p => p.id !== me);
      const free = chairs.filter(([cx, cy]) => !others.some(p => Math.hypot(p.x - cx, p.y - cy) < 30));
      [x, y] = free.length ? free[(Math.random() * free.length) | 0] : chairs[0];
    } else { x += (Math.random() - 0.5) * 90; y += (Math.random() - 0.5) * 30; }
    walkTo(x, y);
  };
  const timer = createTimer(net, { myName: () => profile.name, goTo });
  tasks = createTasks(net, { roomId, nameOf, onCounts: c => (taskCounts = c) });
  const music = createMusic(net, { myName: () => profile.name });
  const games = createGames(net, { myName: () => profile.name });
  const chat = createChat(net, {
    nameOf,
    isOpen: () => currentPanel === 'chat' && !$('.dock').classList.contains('collapsed'),
    onBubble: (id, text) => { const p = players.get(id); if (p) p.bubble = { text, until: performance.now() + 5000 }; },
    onEmoji: (id, e) => { const p = players.get(id); if (p) (p.emojis ||= []).push({ e, at: performance.now() }); },
  });
  publishProfile();

  // ---- الدوك
  let currentPanel = 'tasks';
  function openPanel(name, toggle = false) {
    const dock = $('.dock');
    if (toggle && name === currentPanel && !dock.classList.contains('collapsed')) { dock.classList.add('collapsed'); return; }
    dock.classList.remove('collapsed');
    currentPanel = name;
    $$('.dock-tabs button').forEach(b => b.classList.toggle('active', b.dataset.panel === name));
    $$('.panel').forEach(p => (p.hidden = p.id !== 'panel-' + name));
    if (name === 'chat') { chat.opened(); setTimeout(() => $('#panel-chat input').focus(), 50); }
    requestAnimationFrame(resize);
  }
  $('.dock-tabs').onclick = e => { const b = e.target.closest('[data-panel]'); if (b) openPanel(b.dataset.panel, true); };
  $('#timer-pill').onclick = () => openPanel('timer');
  if (matchMedia('(max-width: 860px)').matches) $('.dock').classList.add('collapsed');

  // ---- الإيموجي وقايمة "روح لـ"
  $('.emojis').onclick = e => { const em = e.target.dataset.emoji; if (em) chat.sendEmoji(em); };
  $('#goto-menu').innerHTML = ROOMS.map(r => `<button data-room="${r.id}">${r.emoji} ${r.name}</button>`).join('');
  $('#goto-btn').onclick = () => ($('#goto-menu').hidden = !$('#goto-menu').hidden);
  $('#goto-menu').onclick = e => { const r = e.target.dataset.room; if (r) { goTo(r); $('#goto-menu').hidden = true; } };

  // ---- دعوة الصحاب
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

  // ---- الإعدادات
  setupSettings({ onSave: () => { publishProfile(); renderPeople(); }, onLeave: () => { media.stopAll(); net.room.leave(); location.hash = ''; location.reload(); } });

  // ============================================================
  //  3) الحركة والرسم
  // ============================================================
  const canvas = $('#canvas'), ctx = canvas.getContext('2d');
  const view = { scale: 1, ox: 0, oy: 0, dpr: 1 };
  function resize() {
    const r = canvas.getBoundingClientRect();
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = r.width * view.dpr; canvas.height = r.height * view.dpr;
    view.scale = Math.min(r.width / WORLD.w, (r.height - 70) / WORLD.h);
    view.ox = (r.width - WORLD.w * view.scale) / 2;
    view.oy = Math.max(6, (r.height - 70 - WORLD.h * view.scale) / 2);
  }
  new ResizeObserver(resize).observe(canvas);
  buildStatic();
  document.fonts?.ready.then(buildStatic);

  let pendingPanel = null;
  function walkTo(x, y, panel = null) {
    mine.path = findPath(mine.x, mine.y, x, y);
    pendingPanel = mine.path ? panel : null;
  }

  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left - view.ox) / view.scale, y = (e.clientY - r.top - view.oy) / view.scale;
    const hs = nearestHotspot(x, y + 20, 30);
    walkTo(x, y, hs?.hotspot || null);
    $('#goto-menu').hidden = true;
  });

  const keys = new Set();
  const typing = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) || $('dialog[open]');
  addEventListener('keydown', e => {
    if (typing()) { if (e.key === 'Escape') document.activeElement.blur(); return; }
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { keys.add(k); mine.path = null; e.preventDefault(); }
    if (k === 'e' && hint) openPanel(hint.hotspot);
    if (k === 'm') $('#mic-btn').click();
    if (k === 'c') $('#cam-btn').click();
    if (k === 'enter') openPanel('chat');
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  $('#hotspot-hint').onclick = () => hint && openPanel(hint.hotspot);

  let hint = null, lastSent = 0, lastSentKey = '', lastRoom = null, last = performance.now();
  setTimeout(() => ($('.move-hint').style.opacity = 0), 15000);

  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    const speed = 210;
    // --- حركتي
    let dx = 0, dy = 0;
    if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
    if (keys.has('arrowright') || keys.has('d')) dx += 1;
    if (keys.has('arrowup') || keys.has('w')) dy -= 1;
    if (keys.has('arrowdown') || keys.has('s')) dy += 1;
    if (!dx && !dy && mine.path?.length) {
      const target = mine.path[0];
      const ddx = target.x - mine.x, ddy = target.y - mine.y, d = Math.hypot(ddx, ddy);
      if (d < 4) { mine.path.shift(); if (!mine.path.length) { mine.path = null; if (pendingPanel) { openPanel(pendingPanel); pendingPanel = null; } } }
      else { dx = ddx / d; dy = ddy / d; }
    }
    mine.moving = !!(dx || dy);
    if (mine.moving) {
      const n = Math.hypot(dx, dy);
      const bx = mine.x, by = mine.y;
      moveWithCollision(mine, (dx / n) * speed * dt, (dy / n) * speed * dt);
      if (dx) mine.dir = dx > 0 ? 1 : -1;
      mine.walkT += dt;
      if (mine.path && Math.hypot(mine.x - bx, mine.y - by) < 0.01) mine.path = null; // اتزنق
    }
    // --- نبعت مكاني (10 مرات في الثانية بالكتير)
    const key = `${Math.round(mine.x)},${Math.round(mine.y)}`;
    if (key !== lastSentKey && t - lastSent > 100) {
      net.pos.set({ x: Math.round(mine.x), y: Math.round(mine.y), d: mine.dir });
      lastSent = t; lastSentKey = key;
    }
    // --- الناس التانية: بنتحرك ناحية آخر مكان وصلنا بنعومة (interpolation)
    for (const p of players.values()) {
      if (p.id !== me) {
        const ddx = p.tx - p.x, ddy = p.ty - p.y, d = Math.hypot(ddx, ddy);
        p.moving = d > 1.5;
        if (d > 300) { p.x = p.tx; p.y = p.ty; }
        else { const k = Math.min(1, dt * 9); p.x += ddx * k; p.y += ddy * k; }
        if (p.moving) p.walkT += dt;
      }
      const pr = p.id === me ? { ...profile, mic: media.micOn, hasMic: media.hasMic } : profileOf(p.id);
      p.name = pr.name; p.color = pr.color;
      p.img = imageFrom(avatarOf({ ...pr, name: pr.name || '?' }));
      p.video = p.id === me ? localVideo : remoteVideos.get(p.id) || null;
      p.owner = p.id === ownerId();
      p.speaking = speaking.get(p.id);
      p.micOn = pr.mic; p.hasMic = pr.hasMic;
      const c = taskCounts[p.id]; p.tasksDone = c?.done || 0; p.tasksTotal = c?.total || 0;
    }
    // --- الأوضة اللي أنا فيها
    const room = roomAt(mine.x, mine.y);
    if (room.id !== lastRoom) {
      lastRoom = room.id;
      games.setRoom(room.id);
      $$('.dock-tabs button').forEach(b => b.classList.toggle('glow',
        (room.id === 'break' && b.dataset.panel === 'games') || (room.id === 'living' && b.dataset.panel === 'music')));
      renderPeople();
    }
    media.updateVolumes(room.id, id => { const p = players.get(id); return p ? roomAt(p.x, p.y).id : null; });
    // --- الهوتسبوت القريب
    const hs = nearestHotspot(mine.x, mine.y);
    if (hs !== hint) {
      hint = hs;
      const el = $('#hotspot-hint');
      el.hidden = !hs;
      if (hs) el.innerHTML = `<kbd>E</kbd> افتح ${HOTSPOT_LABELS[hs.hotspot]}`;
    }
    render(ctx, view, players, me, { ...timer.live(), ...music.live() }, t, hint);
    requestAnimationFrame(frame);
  }
  resize();
  requestAnimationFrame(frame);

  addEventListener('beforeunload', () => { net.room.leave(); });
}

// ============================================================
//  4) الإعدادات
// ============================================================
function setupSettings({ onSave, onLeave }) {
  const dlg = $('#settings-dlg');
  let draft;
  $('#settings-btn').onclick = () => {
    draft = { ...profile };
    $('#set-name').value = profile.name;
    $('#set-avatar').src = avatarOf(profile);
    colorRow($('#set-colors'), c => { draft.color = c; if (!draft.avatar) $('#set-avatar').src = avatarOf(draft); });
    $('#set-sound').checked = settings.sound;
    $('#set-notify').checked = settings.notify;
    $(`input[name=hear][value=${settings.hearMode}]`).checked = true;
    $('#set-ytkey').value = settings.ytKey;
    dlg.showModal();
  };
  $('#set-avatar-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    draft.avatar = await fileToAvatar(f); $('#set-avatar').src = draft.avatar;
  };
  $('#settings-save').onclick = () => {
    draft.name = $('#set-name').value.trim() || profile.name;
    Object.assign(profile, draft);
    profileStore.set(profile);
    settings.sound = $('#set-sound').checked;
    settings.notify = $('#set-notify').checked;
    if (settings.notify) askNotifyPermission();
    settings.hearMode = $('input[name=hear]:checked').value;
    settings.ytKey = $('#set-ytkey').value.trim();
    onSave();
  };
  $('#leave-btn').onclick = onLeave;
}

setupLobby();

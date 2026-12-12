// ============================================================
//  friends.js: friend IDs, friend requests, online status and "summon"
//
//  There is no server or database. Everything is built from small P2P rooms:
//
//  inbox:<ID>   Everyone keeps their own inbox room open while the app is open.
//               To add someone you join *their* inbox and leave a request there.
//               The owner announces itself first, so a request is only handed
//               to the real owner and not to other people waiting in the inbox.
//
//  pair:<key>   Each friendship has its own private room. The key is random
//               and is only known to the two friends. Being in this room at the
//               same time means "online", and it carries invites ("summon").
//
//  Friends, requests and your ID are saved in localStorage on this device.
// ============================================================
import { openRoom, randomId } from './net.js';
import { friendStore, FRIEND_ID_RE } from './store.js';
import { notify, toast } from './notify.js';
import { $, esc } from './ui.js';
import { MAX_PEOPLE } from './config.js';
import { icon } from './icons.js';

const MAX_PICK = MAX_PEOPLE - 1;   // you plus the friends you pick
const INVITE_TTL = 15 * 60 * 1000;   // a summon to an offline friend waits up to 15 minutes
const KEY_RE = /^[a-z0-9]{16,40}$/;
const ROOM_RE = /^[\w-]{4,64}$/;

// "7ed ab cd 23" -> "7ED-ABCD23"
export function normalizeId(text) {
  let t = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (t.startsWith('7ED') && t.length === 9) t = t.slice(3);
  const id = '7ED-' + t;
  return FRIEND_ID_RE.test(id) ? id : null;
}

// Search text in a form that ignores how a name was typed: أحمد = احمد = إحمد,
// هدى = هدي, فاطمة = فاطمه, مُحَمَّد = محمد, any letter case,
// and Arabic digits (٣) count the same as 3.
export function searchKey(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '') // tashkeel and tatweel (ـ)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/\s+/g, ' ')
    .trim();
}
// every word of the query has to appear somewhere in the name or the ID
export function matches(query, ...fields) {
  const words = searchKey(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = fields.map(searchKey).join(' ');
  const hayId = hay.replace(/[^a-z0-9]/g, '');  // "7ed abc" finds 7ED-ABC234
  return words.every(w => hay.includes(w) || (/^[a-z0-9-]+$/.test(w) && hayId.includes(w.replace(/-/g, ''))));
}

const cleanName = n => String(n ?? '').trim().slice(0, 24);
const cleanColor = c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#5b8def');
const cleanAvatar = a => (typeof a === 'string' && a.length < 40000 && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(a) ? a : null);

// send without crashing when the peer is already gone
const tx = (action, data, target) => action.send(data, target ? { target } : {}).catch(() => {});

export function createFriends({ getProfile, onJoin, avatarOf, isFull = () => false }) {
  let myId = friendStore.myId();
  let friends = friendStore.friends();     // { id, name, color, avatar, key, status: 'pending' | 'friend', at }
  let requests = friendStore.requests();   // incoming: { id, name, color, avatar, key, at }
  const links = new Map();    // key -> pair room
  const outbox = new Map();   // friend id -> their inbox room (while my request is pending)
  const online = new Map();   // friend id -> { where }
  const queued = new Map();   // friend id -> { invite, at }
  let inbox = null;
  let place = null;           // the apartment I am in: { roomId, password, name }
  const startedAt = Date.now();

  const saveFriends = () => friendStore.saveFriends(friends);
  const saveRequests = () => friendStore.saveRequests(requests);
  const byId = id => friends.find(f => f.id === id);
  const card = () => { const p = getProfile(); return { name: cleanName(p.name) || 'صاحبك', color: cleanColor(p.color), avatar: cleanAvatar(p.avatar) }; };
  const hiMsg = () => ({ id: myId, ...card(), where: place ? cleanName(place.name) || 'شقة' : null });

  // ---------------- my inbox ----------------
  function openInbox() {
    inbox = openRoom('inbox:' + myId, 'inbox');
    const here = inbox.makeAction('here');
    const req = inbox.makeAction('req');
    inbox.onPeerJoin(({ peerId }) => tx(here, { id: myId }, peerId));
    req.onMessage(d => {
      if (!d || d.to !== myId || !FRIEND_ID_RE.test(d.from) || d.from === myId || !KEY_RE.test(d.key)) return;
      gotRequest(d);
    });
  }

  function gotRequest(d) {
    if (friendStore.declined().includes(d.key)) return;
    const f = byId(d.from);
    if (f?.status === 'friend' && f.key === d.key) return; // we are already friends, they will see it in our pair room
    if (f?.status === 'pending') {
      // we both sent a request at the same time: that's a yes from both sides.
      // Both of us keep the smaller key so we end up in the same pair room.
      Object.assign(f, { key: d.key < f.key ? d.key : f.key, status: 'friend', name: cleanName(d.name) || f.name, color: cleanColor(d.color), avatar: cleanAvatar(d.avatar) || f.avatar });
      saveFriends(); sync(); render();
      notify(`انت و${f.name} بقيتوا أصحاب 🎉`, { icon: '🤝', sound: 'join' });
      return;
    }
    const known = requests.find(r => r.id === d.from);
    const r = { id: d.from, name: cleanName(d.name) || d.from, color: cleanColor(d.color), avatar: cleanAvatar(d.avatar), key: d.key, at: known?.at || Date.now() };
    requests = [r, ...requests.filter(x => x.id !== d.from)].slice(0, 50);
    saveRequests(); render();
    if (!known || known.key !== d.key) notify(`${r.name} بعتلك طلب صداقة 👋`, { icon: '👥', sound: 'join' });
  }

  // ---------------- sending a request ----------------
  function add(text) {
    const id = normalizeId(text);
    if (!id) return { error: 'الـ ID ده مش صح. شكله كده: 7ED-ABC234' };
    if (id === myId) return { error: 'ده الـ ID بتاعك انت 😄' };
    const f = byId(id);
    if (f?.status === 'friend') return { error: `${f.name} صاحبك أصلاً` };
    if (f) return { error: 'الطلب متبعت فعلاً، مستنيين يوافق' };
    // they already asked me: adding them back simply accepts
    if (requests.some(r => r.id === id)) { accept(id); return { ok: 'كان باعتلك طلب، بقيتوا أصحاب 🎉' }; }
    friends.push({ id, name: id, color: '#5b8def', avatar: null, key: randomId(24), status: 'pending', at: Date.now() });
    saveFriends(); sync(); render();
    return { ok: 'الطلب اتبعت ✓ أول ما يفتح التطبيق هيوصله' };
  }

  function openOutbox(f) {
    const room = openRoom('inbox:' + f.id, 'inbox');
    const here = room.makeAction('here');
    const req = room.makeAction('req');
    here.onMessage((d, { peerId }) => {
      const cur = byId(f.id);
      if (d?.id === f.id && cur?.status === 'pending') tx(req, { to: f.id, from: myId, key: cur.key, ...card() }, peerId);
    });
    return room;
  }

  // ---------------- answering a request ----------------
  function accept(id) {
    const r = requests.find(x => x.id === id); if (!r) return;
    requests = requests.filter(x => x.id !== id); saveRequests();
    friends = friends.filter(f => f.id !== id);
    friends.push({ id: r.id, name: r.name, color: r.color, avatar: r.avatar, key: r.key, status: 'friend', at: Date.now() });
    saveFriends(); sync(); render();
  }
  function decline(id) {
    const r = requests.find(x => x.id === id); if (!r) return;
    friendStore.saveDeclined([...friendStore.declined(), r.key]);
    requests = requests.filter(x => x.id !== id); saveRequests(); render();
  }
  function remove(id) {
    const f = byId(id); if (!f) return;
    const L = links.get(f.key); if (L) tx(L.bye, { id: myId });
    friends = friends.filter(x => x.id !== id);
    online.delete(id); queued.delete(id);
    saveFriends();
    setTimeout(sync, 800); // give the goodbye a moment to leave
    render();
  }

  // ---------------- a friendship room ----------------
  function openLink(key) {
    const room = openRoom('pair:' + key, key);
    const L = { room, peers: new Set(), hi: room.makeAction('hi'), invite: room.makeAction('invite'), answer: room.makeAction('answer'), knock: room.makeAction('knock'), bye: room.makeAction('bye') };
    const friend = () => friends.find(f => f.key === key);

    room.onPeerJoin(({ peerId }) => tx(L.hi, hiMsg(), peerId));
    room.onPeerLeave(({ peerId }) => {
      L.peers.delete(peerId);
      const f = friend();
      if (f && !L.peers.size && online.delete(f.id)) render();
    });
    L.hi.onMessage((d, { peerId }) => {
      const f = friend();
      if (!f || d?.id !== f.id) return; // only the friend who owns this key
      const wasOnline = online.has(f.id);
      L.peers.add(peerId);
      Object.assign(f, { name: cleanName(d.name) || f.name, color: cleanColor(d.color), avatar: cleanAvatar(d.avatar) || f.avatar });
      online.set(f.id, { where: d.where ? cleanName(d.where) : null });
      if (f.status === 'pending') {
        f.status = 'friend';
        notify(`${f.name} وافق على طلب الصداقة 🎉`, { icon: '🤝', sound: 'join' });
        sync();
      } else if (!wasOnline && Date.now() - startedAt > 6000) {
        toast(`${f.name} فتح 7EdTech Lab دلوقتي`, { icon: '🟢' });
      }
      saveFriends(); render();
      // a summon that was waiting for them to come online
      const q = queued.get(f.id);
      if (q) { queued.delete(f.id); if (Date.now() - q.at < INVITE_TTL) tx(L.invite, q.invite, peerId); }
    });
    L.invite.onMessage((d, { peerId }) => {
      const f = friend();
      if (!f || !L.peers.has(peerId) || !d || !ROOM_RE.test(d.roomId) || !ROOM_RE.test(d.password)) return;
      showCall(f, { roomId: d.roomId, password: d.password, name: cleanName(d.name) }, ok => tx(L.answer, { ok }, peerId));
    });
    L.answer.onMessage((d, { peerId }) => {
      const f = friend(); if (!f || !L.peers.has(peerId)) return;
      if (d?.ok) notify(`${f.name} جاي في السكة 🏃`, { icon: '📣', sound: 'join' });
      else toast(`${f.name} مش فاضي دلوقتي`, { icon: '🙏' });
    });
    L.knock.onMessage((d, { peerId }) => {
      const f = friend(); if (!f || !L.peers.has(peerId)) return;
      if (!place) { toast(`${f.name} عايز ييجي عندك، بس انت مش في شقة دلوقتي`, { icon: '🚪' }); return; }
      showKnock(f);
    });
    L.bye.onMessage((d, { peerId }) => {
      const f = friend(); if (!f || d?.id !== f.id) return;
      friends = friends.filter(x => x.key !== key);
      online.delete(f.id); saveFriends(); render();
      setTimeout(sync, 300);
    });
    return L;
  }

  // open/close rooms so they match the friends list
  function sync() {
    const keys = new Set(friends.map(f => f.key));
    for (const [key, L] of links) if (!keys.has(key)) { L.room.leave(); links.delete(key); }
    for (const key of keys) if (!links.has(key)) links.set(key, openLink(key));
    const pending = new Set(friends.filter(f => f.status === 'pending').map(f => f.id));
    for (const [id, room] of outbox) if (!pending.has(id)) { room.leave(); outbox.delete(id); }
    for (const id of pending) if (!outbox.has(id)) outbox.set(id, openOutbox(byId(id)));
  }

  // ---------------- summon ----------------
  // sends the summon; returns 'sent' (they are online now), 'queued' or null
  function sendSummon(id) {
    const f = byId(id);
    if (!f || f.status !== 'friend' || !place) return null;
    const invite = { roomId: place.roomId, password: place.password, name: cleanName(place.name) };
    const L = links.get(f.key);
    if (online.has(id) && L?.peers.size) { tx(L.invite, invite, [...L.peers]); return 'sent'; }
    queued.set(id, { invite, at: Date.now() });
    return 'queued';
  }
  function summon(id) {
    const f = byId(id);
    if (!f || f.status !== 'friend') return;
    if (!place) { toast('ادخل شقة الأول، وبعدين استدعي صحابك ليها', { icon: '🏠' }); return; }
    if (isFull()) { toast('الشقة مليانة دلوقتي، مفيش مكان لحد كمان 🚪', { icon: '⚠️', kind: 'red' }); return; }
    if (sendSummon(id) === 'sent') toast(`بعتنا لـ${f.name} إنك عايزه 📣`, { icon: '📣', kind: 'green' });
    else toast(`${f.name} مش فاتح دلوقتي. لو فتح خلال ربع ساعة والتطبيق مفتوح عندك هيوصله الاستدعاء`, { icon: '⏳' });
  }
  // the friends picked when making an apartment: one summary toast instead of one each
  function summonMany(ids) {
    const sent = [], waiting = [];
    for (const id of ids) {
      const r = sendSummon(id), name = byId(id)?.name;
      if (r === 'sent') sent.push(name); else if (r === 'queued') waiting.push(name);
    }
    const list = names => names.length > 3 ? `${names.slice(0, 3).join('، ')} و${names.length - 3} كمان` : names.join(' و');
    if (sent.length) toast(`بعتنا الاستدعاء لـ${list(sent)} 📣`, { icon: '📣', kind: 'green' });
    if (waiting.length === 1) toast(`${waiting[0]} مش فاتح دلوقتي. لو فتح خلال ربع ساعة هيوصله الاستدعاء`, { icon: '⏳' });
    else if (waiting.length) toast(`${list(waiting)} مش فاتحين دلوقتي. لو فتحوا خلال ربع ساعة هيوصلهم الاستدعاء`, { icon: '⏳' });
  }

  // ---------------- picking friends before making an apartment ----------------
  // Resolves with the chosen friend ids ([] = nobody), or null if they went back.
  const pickDlg = $('#pick-dlg');
  let picked = new Set();
  function renderPick() {
    const q = $('#pick-search').value;
    const all = friends.filter(f => f.status === 'friend')
      .sort((a, b) => (online.has(b.id) - online.has(a.id)) || a.name.localeCompare(b.name, 'ar'));
    const shown = all.filter(f => matches(q, f.name, f.id));
    $('#pick-list').innerHTML = shown.map(f => {
      const on = online.has(f.id), sel = picked.has(f.id);
      return `<label class="friend-row pick ${on ? 'online' : ''} ${sel ? 'sel' : ''}" data-id="${esc(f.id)}">
        <span class="av"><img src="${esc(avatarOf(f))}" alt=""><i></i></span>
        <div class="meta"><b dir="auto">${esc(f.name)}</b>${statusLine(f)}</div>
        <input type="checkbox" ${sel ? 'checked' : ''}>
      </label>`;
    }).join('') || `<div class="empty">مفيش حد اسمه «<span dir="auto">${esc(q.trim())}</span>» في أصحابك</div>`;
    const n = picked.size;
    $('#pick-go').innerHTML = icon('house') + (n ? `ادخل وابعت لـ ${n}` : 'ادخل الشقة');
    $('#pick-msg').textContent = n >= MAX_PICK ? `اخترت ${n} وانت معاهم، كده الشقة كملت (${MAX_PICK + 1} بالكتير)` : '';
  }
  function pick() {
    const list = friends.filter(f => f.status === 'friend');
    if (!list.length) return Promise.resolve([]); // no friends yet: nothing to choose, go straight in
    picked = new Set();
    $('#pick-search').value = '';
    pickDlg.showModal();
    renderPick();
    $('#pick-search').focus();
    return new Promise(resolve => {
      const done = val => { pickDlg.onclose = null; if (pickDlg.open) pickDlg.close(); resolve(val); };
      $('#pick-go').onclick = () => done([...picked].filter(id => byId(id)?.status === 'friend'));
      $('#pick-cancel').onclick = () => done(null);
      pickDlg.onclose = () => done(null); // Esc
    });
  }
  // ask a friend to let me into the apartment they are in
  function knock(id) {
    const f = byId(id), L = f && links.get(f.key);
    if (!L?.peers.size) return;
    tx(L.knock, { id: myId }, [...L.peers]);
    toast(`استأذنّا من ${f.name} ✋ لما يوافق هيوصلك استدعاء`, { icon: '🚪' });
  }

  // ---------------- popups for incoming summons ----------------
  function popup(html, buttons) {
    document.querySelector('.friend-call')?.remove();
    const el = document.createElement('div');
    el.className = 'friend-call glass';
    el.innerHTML = html + '<div class="row gap end"></div>';
    for (const [text, cls, fn] of buttons) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn small ' + cls; b.textContent = text;
      b.onclick = () => { el.remove(); fn(); };
      el.lastChild.appendChild(b);
    }
    // an open dialog (settings, the friends list...) makes the rest of the page unclickable,
    // so the card goes inside it in that case
    (document.querySelector('dialog[open]') || document.body).appendChild(el);
    return el;
  }
  function showCall(f, inv, reply) {
    if (place?.roomId === inv.roomId) { toast(`${f.name} عايزك... وانت أصلاً في نفس الشقة 😄`, { icon: '📣' }); return; }
    notify(`${f.name} بيستدعيك لشقة «${inv.name || 'شقة'}» 📣`, { icon: '📣', sound: 'alarm' });
    const el = popup(`<img src="${esc(avatarOf(f))}" alt=""><div><b dir="auto">${esc(f.name)}</b> بيستدعيك<br><small>لشقة «<span dir="auto">${esc(inv.name || 'شقة')}</span>»</small></div>`,
      [['مش دلوقتي', 'ghost', () => reply(false)], ['🚪 ادخل', 'primary', () => { reply(true); onJoin(inv); }]]);
    setTimeout(() => { if (el.isConnected) { el.remove(); reply(false); } }, 60000);
  }
  function showKnock(f) {
    notify(`${f.name} عايز ييجي عندك 🚪`, { icon: '🚪', sound: 'join' });
    popup(`<img src="${esc(avatarOf(f))}" alt=""><div><b dir="auto">${esc(f.name)}</b> عايز ييجي عندك<br><small>في «<span dir="auto">${esc(place.name || 'الشقة')}</span>»</small></div>`,
      [['لأ', 'ghost', () => {}], ['📣 ادعيه', 'primary', () => summon(f.id)]]);
  }

  // ---------------- UI ----------------
  const dlg = $('#friends-dlg');
  function statusLine(f) {
    if (f.status === 'pending') return '<span class="st wait">⏳ مستني يوافق على طلبك</span>';
    const o = online.get(f.id);
    if (!o) return '<span class="st">أوفلاين</span>';
    return `<span class="st on">أونلاين · ${o.where ? `في «<span dir="auto">${esc(o.where)}</span>»` : 'في الصفحة الرئيسية'}</span>`;
  }
  function render() {
    if (pickDlg.open) renderPick(); // a friend came online while choosing
    // the red badge on the friends buttons = requests waiting for me
    for (const b of document.querySelectorAll('[data-friends] .badge')) { b.textContent = requests.length; b.hidden = !requests.length; }
    for (const b of document.querySelectorAll('[data-friends] .on-count')) { b.textContent = online.size ? `${online.size} أونلاين` : ''; }
    if (!dlg.open) return;
    const reqHtml = requests.map(r => `
      <div class="friend-row req" data-id="${esc(r.id)}">
        <img src="${esc(avatarOf(r))}" alt="">
        <div class="meta"><b dir="auto">${esc(r.name)}</b><small dir="ltr">${esc(r.id)}</small></div>
        <button type="button" class="btn small green" data-act="accept">قبول</button>
        <button type="button" class="btn small ghost" data-act="decline">رفض</button>
      </div>`).join('');
    const sorted = [...friends].sort((a, b) => (online.has(b.id) - online.has(a.id)) || (a.status === 'pending') - (b.status === 'pending') || a.name.localeCompare(b.name));
    const listHtml = sorted.map(f => {
      const on = online.has(f.id), where = online.get(f.id)?.where;
      const acts = f.status === 'pending' ? '' :
        (place ? `<button type="button" class="btn small primary" data-act="summon" title="ابعتله إنك عايزه في الشقة">${icon('megaphone')}استدعيه</button>` : '') +
        (on && where && where !== cleanName(place?.name) ? `<button type="button" class="btn small" data-act="knock" title="اطلب منه يدخلك شقته">${icon('door-open')}روحله</button>` : '');
      return `<div class="friend-row ${on ? 'online' : ''}" data-id="${esc(f.id)}">
        <span class="av"><img src="${esc(avatarOf(f))}" alt=""><i></i></span>
        <div class="meta"><b dir="auto">${esc(f.name)}</b>${statusLine(f)}</div>
        ${acts}<button type="button" class="x" data-act="remove" title="${f.status === 'pending' ? 'الغي الطلب' : 'شيله من الأصحاب'}">${icon('x')}</button>
      </div>`;
    }).join('');
    $('#friends-lists').innerHTML =
      (requests.length ? `<h4>طلبات صداقة (${requests.length})</h4>${reqHtml}` : '') +
      `<h4>أصحابك ${friends.length ? `(${friends.length})` : ''}</h4>` +
      (listHtml || '<div class="empty">لسه مضفتش حد. ابعت الـ ID بتاعك لصاحبك أو اكتب الـ ID بتاعه فوق 👆</div>');
  }

  function setupUi() {
    for (const b of document.querySelectorAll('[data-friends]')) b.onclick = () => { $('#my-friend-id').textContent = myId; $('#add-friend-msg').textContent = ''; dlg.showModal(); render(); };
    $('#copy-friend-id').onclick = async () => {
      await navigator.clipboard.writeText(myId).catch(() => {});
      $('#copy-friend-id').textContent = 'اتنسخ ✓';
      setTimeout(() => ($('#copy-friend-id').textContent = 'نسخ'), 1500);
    };
    const send = () => {
      const res = add($('#add-friend-input').value);
      const msg = $('#add-friend-msg');
      msg.textContent = res.error || res.ok; msg.className = 'hint ' + (res.error ? 'bad' : 'good');
      if (res.ok) $('#add-friend-input').value = '';
    };
    $('#add-friend-btn').onclick = send;
    $('#pick-search').oninput = renderPick;
    $('#pick-search').onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
    $('#pick-list').onchange = e => {
      const row = e.target.closest('[data-id]'); if (!row) return;
      const id = row.dataset.id;
      if (!e.target.checked) picked.delete(id);
      else if (picked.size >= MAX_PICK) { e.target.checked = false; toast(`الشقة بتساع ${MAX_PICK + 1} بس، يعني تعزم ${MAX_PICK} بالكتير`, { icon: '🚪' }); }
      else picked.add(id);
      renderPick();
    };
    $('#add-friend-input').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); send(); } };
    $('#friends-lists').onclick = e => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const id = btn.closest('[data-id]').dataset.id, act = btn.dataset.act;
      if (act === 'accept') accept(id);
      if (act === 'decline') decline(id);
      if (act === 'summon') summon(id);
      if (act === 'knock') knock(id);
      if (act === 'remove') {
        // two taps to remove, so nobody loses a friend by accident
        if (!btn.classList.contains('sure')) { btn.classList.add('sure'); btn.textContent = 'متأكد؟'; setTimeout(() => btn.isConnected && render(), 3000); return; }
        remove(id);
      }
    };
    // backup: move your ID and friends to another device (or keep a copy)
    $('#friends-export').onclick = () => {
      const data = { v: 1, id: myId, friends: friends.map(({ id, name, color, key, status }) => ({ id, name, color, key, status })) };
      $('#friends-backup').value = '7ED1:' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(data))));
      $('#friends-backup').select();
    };
    $('#friends-import').onclick = () => {
      const msg = $('#backup-msg');
      try {
        const raw = $('#friends-backup').value.trim();
        if (!raw.startsWith('7ED1:')) throw 0;
        const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw.slice(5)), c => c.charCodeAt(0))));
        if (!FRIEND_ID_RE.test(data.id) || !Array.isArray(data.friends)) throw 0;
        const list = data.friends.filter(f => FRIEND_ID_RE.test(f?.id) && KEY_RE.test(f?.key))
          .map(f => ({ id: f.id, name: cleanName(f.name) || f.id, color: cleanColor(f.color), avatar: null, key: f.key, status: f.status === 'pending' ? 'pending' : 'friend', at: Date.now() }));
        friendStore.setMyId(data.id); friendStore.saveFriends(list); friendStore.saveRequests([]);
        msg.textContent = 'تمام ✓ بنحمّل حسابك...'; msg.className = 'hint good';
        setTimeout(() => location.reload(), 700);
      } catch {
        msg.textContent = 'الكود ده مش صح. انسخه كامل من الجهاز التاني.'; msg.className = 'hint bad';
      }
    };
  }

  // another tab changed the friends list: pick it up
  addEventListener('storage', e => {
    if (!e.key?.startsWith('tasklab:')) return;
    if (e.key === 'tasklab:me' && friendStore.myId() !== myId) { location.reload(); return; }
    if (e.key === 'tasklab:friends') { friends = friendStore.friends(); sync(); render(); }
    if (e.key === 'tasklab:requests') { requests = friendStore.requests(); render(); }
  });
  addEventListener('beforeunload', () => {
    inbox?.leave();
    for (const L of links.values()) L.room.leave();
    for (const r of outbox.values()) r.leave();
  });

  setupUi();
  openInbox();
  sync();
  render();

  return {
    get myId() { return myId; },
    // tell friends which apartment I am in (null = lobby)
    setPlace(p) {
      place = p;
      for (const L of links.values()) if (L.peers.size) tx(L.hi, hiMsg(), [...L.peers]);
      render();
    },
    profileChanged() { this.setPlace(place); },
    pick, summonMany,
    add, accept, summon, // used by tests
    debug: () => ({ myId, friends, requests, online: [...online.keys()] }),
  };
}

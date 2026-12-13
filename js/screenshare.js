// ============================================================
//  screenshare.js: share your screen, or a camera, on the big wall screen in the study room
//
//  A camera works everywhere, phones included: phone browsers can't share
//  the screen at all, but they can show the front or back camera (a page of
//  notes, a whiteboard, your face while you explain).
//
//  How it stays free and light:
//  - The picture goes straight from the presenter's browser to each viewer over
//    WebRTC (the same peer-to-peer link as the mic). No server in the middle.
//  - The full video is only sent to people who press "watch". Everyone else gets
//    a tiny preview picture every few seconds, so nobody pays for video they
//    are not looking at.
//  - Only one person can present at a time. Who it is lives in the shared
//    `share` state; the video itself never touches that state.
// ============================================================
import { $ } from './ui.js';
import { icon } from './icons.js';
import { notify, toast } from './notify.js';

const SHOT_W = 320, SHOT_H = 180;   // preview size
const SHOT_EVERY = 3000;            // ms between previews
const WANT_RETRY = 4000;            // ask again if the video has not arrived yet
const shotOk = s => typeof s === 'string' && s.length < 80000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);

export function createScreenShare(net, { myName, nameOf, onPresent, onWatch, onRender }) {
  const { room } = net;
  const me = net.self.userId;

  // ---- presenter side
  let local = null;              // my MediaStream while I present
  let localVideo = null;         // a <video> of my own share, for the wall screen
  const viewers = new Map();     // peerId -> userId: who I am sending my screen to
  let shotTimer = 0, grabbing = false, starting = false;
  const shotCanvas = Object.assign(document.createElement('canvas'), { width: SHOT_W, height: SHOT_H });

  // ---- viewer side
  let watching = false, watchingWho = null, wantTimer = 0;
  let remote = null;             // the presenter's stream once it arrives
  let shot = null, shotN = 0, shotOwner = null; // latest preview picture and whose screen it is
  let announced = '', dismissed = '';

  const win = $('#screen-win'), video = $('video', win), card = $('#share-card');

  // the share state is only trusted while the presenter is actually in the room
  function current() {
    const s = net.share.get();
    if (!s || typeof s.by !== 'string' || !Number.isFinite(s.at)) return null;
    if (s.by === me) return local ? s : null;
    return room.getUsers()[s.by] ? s : null;
  }
  const keyOf = s => (s ? `${s.by}:${s.at}` : '');
  const who = s => (s.by === me ? myName() : nameOf(s.by));
  // what is being shown, in words: "بيعرض شاشته" or "بيعرض الكاميرا"
  const what = s => (s?.kind === 'cam' ? 'الكاميرا' : 'شاشته');
  const canScreen = () => !!navigator.mediaDevices?.getDisplayMedia;
  const canCam = () => !!navigator.mediaDevices?.getUserMedia;
  let kind = 'screen';           // what I'm sharing: 'screen' or 'cam'
  const dlg = $('#share-dlg');

  // ============================================================
  //  presenting
  // ============================================================
  // ask what to show: the screen (computers only) or a camera (front / back on a phone)
  function choose() {
    if (!canScreen() && !canCam()) {
      toast('المتصفح ده مبيقدرش يعرض شاشة ولا كاميرا 😕 جرّب كروم', { icon: '⚠️', kind: 'red' });
      return;
    }
    const phone = matchMedia('(pointer: coarse)').matches;
    $('[data-src=screen]', dlg).hidden = !canScreen();
    $('[data-src=user]', dlg).hidden = !canCam();
    $('[data-src=environment]', dlg).hidden = !canCam() || !phone;   // a laptop has one camera
    $('[data-src=user] span', dlg).textContent = phone ? 'الكاميرا الأمامية' : 'الكاميرا';
    $('.share-phone', dlg).hidden = canScreen();
    dlg.showModal();
  }
  dlg.addEventListener('click', e => {
    const src = e.target.closest('[data-src]')?.dataset.src;
    if (!src) return;
    dlg.close();
    start(src);
  });

  // source: 'screen', or a camera: 'user' (front) / 'environment' (back)
  async function start(source = 'screen') {
    if (local || starting) return;
    const cam = source !== 'screen';
    if (cam ? !canCam() : !canScreen()) {
      toast(cam ? 'المتصفح ده مبيدعمش الكاميرا 😕' : 'المتصفح ده مبيدعمش الشير سكرين. اعرض الكاميرا بدله، أو افتح من كروم على الكمبيوتر 💻', { icon: '🖥️', kind: 'red' });
      return;
    }
    const busy = current();
    if (busy && busy.by !== me) { toast(`${who(busy)} بيعرض دلوقتي، استنى لما يخلص`, { icon: '🖥️' }); return; }

    let stream;
    starting = true;
    try {
      stream = cam
        ? await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: source }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } },
          audio: false,              // your voice already goes out through the mic
        })
        : await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 15, max: 30 }, width: { max: 1920 }, height: { max: 1080 } },
          audio: true,                 // tab or system sound, if the person ticks "share audio"
          selfBrowserSurface: 'exclude', // sharing this same tab would show an endless mirror
          surfaceSwitching: 'include',
          systemAudio: 'include',
        });
    } catch (err) {
      // NotAllowedError = they closed the picker or said no. Closing the picker is not worth shouting about.
      if (err?.name === 'NotAllowedError' && cam) toast('محتاج إذن الكاميرا عشان تعرضها. اسمح بيها من إعدادات المتصفح', { icon: '📷', kind: 'red' });
      else if (err?.name === 'NotReadableError' && cam) toast('الكاميرا مستخدمة دلوقتي (كاميرا وشك أو برنامج تاني). اقفلها وجرّب تاني', { icon: '📷', kind: 'red' });
      else if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') toast(cam ? 'مقدرتش أفتح الكاميرا 😕' : 'مقدرتش أبدأ الشير سكرين 😕', { icon: '⚠️', kind: 'red' });
      return;
    } finally {
      starting = false;
    }
    // someone else may have started while the picker was open
    const now = current();
    if (now && now.by !== me) {
      stream.getTracks().forEach(t => t.stop());
      toast(`${who(now)} سبقك وبدأ يعرض 😅`, { icon: '🖥️' });
      return;
    }

    local = stream; kind = cam ? 'cam' : 'screen';
    const vt = stream.getVideoTracks()[0];
    if (vt) {
      vt.contentHint = cam ? 'motion' : 'detail'; // a screen: keep text sharp. A camera: keep it smooth
      vt.addEventListener('ended', () => stop()); // the browser's own "Stop sharing" button
    }
    localVideo = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: stream });
    localVideo.play().catch(() => {});
    if (watching) unwatch();
    net.share.set({ by: me, at: Date.now(), name: String(myName()).slice(0, 24), kind });
    onPresent(true);
    sendShot();
    shotTimer = setInterval(sendShot, SHOT_EVERY);
    render();
  }

  function stop({ quiet = false } = {}) {
    if (!local) return;
    clearInterval(shotTimer);
    for (const peerId of viewers.keys()) { try { room.removeStream(local, { target: peerId }); } catch {} }
    viewers.clear();
    local.getTracks().forEach(t => t.stop());
    local = null;
    localVideo.srcObject = null; localVideo = null;
    if (net.share.get()?.by === me) net.share.set(null);
    onPresent(false);
    if (!quiet) toast('العرض خلص 👍', { icon: '🖥️' });
    render();
  }

  // a small JPEG of the shared screen, for the preview card and the wall screen
  async function sendShot(target) {
    if (!local || grabbing || !Object.keys(room.getUsers()).length) return;
    grabbing = true;
    let frame = null;
    try {
      const vt = local.getVideoTracks()[0];
      if (!vt || vt.readyState !== 'live') return;
      // ImageCapture still works while this tab is in the background; a <video> may not repaint there
      if ('ImageCapture' in window) { try { frame = await new ImageCapture(vt).grabFrame(); } catch {} }
      const src = frame || localVideo;
      const w = src?.videoWidth || src?.width, h = src?.videoHeight || src?.height;
      if (!w || !h || !local) return;
      const c = shotCanvas.getContext('2d'), k = Math.min(SHOT_W / w, SHOT_H / h);
      c.fillStyle = '#000'; c.fillRect(0, 0, SHOT_W, SHOT_H);
      c.drawImage(src, (SHOT_W - w * k) / 2, (SHOT_H - h * k) / 2, w * k, h * k);
      net.shot.send({ img: shotCanvas.toDataURL('image/jpeg', 0.6) }, target ? { target } : {}).catch(() => {});
    } finally {
      frame?.close?.();
      grabbing = false;
    }
  }

  // viewers ask for the video, and say when they stop watching
  net.screen.onMessage((d, { peerId, userId }) => {
    if (!d || d.to !== me || !local) return;
    if (d.t === 'want' && !viewers.has(peerId)) {
      viewers.set(peerId, userId);
      Promise.resolve(room.addStream(local, { target: peerId, metadata: { kind: 'screen' } })).catch(() => viewers.delete(peerId));
      render();
    }
    if (d.t === 'drop' && viewers.has(peerId)) {
      viewers.delete(peerId);
      try { room.removeStream(local, { target: peerId }); } catch {}
      render();
    }
  });

  room.onPeerJoin(({ peerId }) => { if (local) setTimeout(() => sendShot(peerId), 1500); });
  room.onPeerLeave(({ peerId }) => { if (viewers.delete(peerId)) render(); });

  // ============================================================
  //  watching
  // ============================================================
  function askForVideo() { if (watching && watchingWho) net.screen.send({ t: 'want', to: watchingWho }).catch(() => {}); }

  function watch() {
    const s = current();
    if (!s || s.by === me) return;
    if (watching && watchingWho === s.by) return;
    if (watching) unwatch();
    watching = true; watchingWho = s.by;
    askForVideo();
    // a message can get lost while the connection is still settling, so ask again until it arrives
    wantTimer = setInterval(() => (remote ? clearInterval(wantTimer) : askForVideo()), WANT_RETRY);
    win.dataset.mode = 'side';
    win.hidden = false;
    onWatch(true);
    render();
  }

  function unwatch() {
    if (!watching) return;
    clearInterval(wantTimer);
    if (watchingWho && room.getUsers()[watchingWho]) net.screen.send({ t: 'drop', to: watchingWho }).catch(() => {});
    watching = false; watchingWho = null; remote = null;
    video.srcObject = null;
    if (document.fullscreenElement === win) document.exitFullscreen().catch(() => {});
    win.hidden = true;
    onWatch(false);
    render();
  }

  let held = false; // silenced for the adhan (deen.js)

  // called by media.js when a stream marked "screen" arrives
  function gotStream(userId, stream) {
    if (!watching || userId !== watchingWho) {
      // not wanted (any more): tell them to stop sending
      net.screen.send({ t: 'drop', to: userId }).catch(() => {});
      return;
    }
    remote = stream;
    video.srcObject = stream;
    video.muted = held || !!win.dataset.muted;
    video.play().catch(() => { video.muted = true; win.dataset.muted = '1'; video.play().catch(() => {}); render(); });
    const gone = () => { if (remote === stream) { remote = null; video.srcObject = null; render(); } };
    stream.getVideoTracks().forEach(t => t.addEventListener('ended', gone));
    render();
  }

  net.shot.onMessage((d, { userId }) => {
    const s = current();
    if (!s || userId !== s.by || !shotOk(d?.img)) return;
    const img = new Image();
    img.onload = () => { if (current()?.by === userId) { shot = img; shotN++; render(); } };
    img.src = d.img;
  });

  // ============================================================
  //  state changes
  // ============================================================
  function sync() {
    const raw = net.share.get();
    // a share that says it is mine but I'm not sharing: left over from before I reloaded
    if (raw?.by === me && !local) { net.share.set(null); return render(); }
    // someone else started at the same moment and won: stop mine
    if (local && raw && raw.by !== me) { stop({ quiet: true }); toast(`${nameOf(raw.by)} بدأ يعرض في نفس اللحظة`, { icon: '🖥️' }); }
    // nobody should clear my share, but if a peer does, put it back
    if (local && !raw) net.share.set({ by: me, at: Date.now(), name: String(myName()).slice(0, 24), kind });

    const s = current();
    if (watching && s?.by !== watchingWho) { unwatch(); if (!s) toast('العرض خلص', { icon: '🖥️' }); }
    // a preview picture belongs to one presenter; drop it when the presenter changes
    if ((s?.by || null) !== shotOwner) { shot = null; shotOwner = s?.by || null; }
    // tell people once per share, but don't ring for a share that was already running when they came in
    const key = keyOf(s);
    if (s && s.by !== me && key !== announced) {
      announced = key;
      if (Date.now() - s.at < 30000) notify(`${who(s)} بيعرض ${what(s)} في أوضة المذاكرة 🖥️`, { icon: '🖥️', sound: 'join' });
    }
    render();
  }
  net.share.onChange(sync, { replay: true });
  room.onUserJoin(() => sync());
  room.onUserLeave(({ userId }) => {
    // don't wait for the room's user list to catch up: if the person I'm watching left, stop now
    if (watching && userId === watchingWho) { unwatch(); toast('العرض خلص', { icon: '🖥️' }); }
    sync();
  });

  // ============================================================
  //  UI: bottom bar button, preview card, viewer window
  // ============================================================
  function render() {
    const s = current();
    const btn = $('#share-btn');
    const [ic, label] = local ? ['screen-share-off', 'وقف العرض'] : s ? (watching ? ['eye-off', 'بطّل فرجة'] : ['eye', 'اتفرج']) : ['screen-share', 'شير سكرين'];
    btn.innerHTML = `${icon(ic)}<small>${label}</small>`;
    btn.classList.toggle('live', !!local);
    btn.classList.toggle('glow', !!s && !local && !watching);

    // preview card: someone is presenting and I'm not watching yet
    const showCard = !!s && s.by !== me && !watching && dismissed !== keyOf(s);
    card.hidden = !showCard;
    if (showCard) {
      $('b', card).textContent = `${who(s)} بيعرض ${what(s)}`;
      const img = $('img', card);
      if (shot && img.src !== shot.src) img.src = shot.src;
      img.hidden = !shot;
      $('.sc-wait', card).hidden = !!shot;
    }

    if (watching && s) $('#swin-title').textContent = s.kind === 'cam' ? `كاميرا ${who(s)}` : `شاشة ${who(s)}`;
    $('.swin-wait', win).hidden = !!remote;
    $('[data-s=mute]', win).innerHTML = icon(win.dataset.muted ? 'volume-x' : 'volume-2');
    onRender?.();
  }

  card.addEventListener('click', e => {
    if (e.target.closest('.sc-x')) { dismissed = keyOf(current()); render(); return; }
    watch();
  });

  function fullscreen() {
    if (document.fullscreenElement === win) document.exitFullscreen().catch(() => {});
    else win.requestFullscreen?.().catch(() => (win.dataset.mode = 'theater'));
  }
  $('.vwin-btns', win).addEventListener('click', e => {
    const a = e.target.closest('[data-s]')?.dataset.s; if (!a) return;
    if (a === 'theater') win.dataset.mode = win.dataset.mode === 'theater' ? 'side' : 'theater';
    if (a === 'fs') fullscreen();
    if (a === 'close') unwatch();
    if (a === 'mute') {
      if (win.dataset.muted) delete win.dataset.muted; else win.dataset.muted = '1';
      video.muted = held || !!win.dataset.muted;
      if (!video.muted) video.play().catch(() => {});
      render();
    }
  });
  video.addEventListener('dblclick', fullscreen);
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !win.hidden && win.dataset.mode === 'theater' && !document.fullscreenElement) win.dataset.mode = 'side';
  });

  render();

  return {
    // the bottom bar button and the wall screen both do "the obvious thing"
    primary() {
      if (local) return stop();
      const s = current();
      if (!s) return choose();
      return watching ? unwatch() : watch();
    },
    start, stop, watch, unwatch, gotStream,
    get presenting() { return !!local; },
    get kind() { return kind; },
    get watching() { return watching; },
    get viewerCount() { return viewers.size; },
    // people whose mic you hear at full volume even from another room: the presenter, or your viewers
    audible() {
      if (local) return new Set(viewers.values());
      if (watching && watchingWho) return new Set([watchingWho]);
      return null;
    },
    // what the wall screen in the 3D scene should show
    live() {
      const s = current();
      return {
        shareBy: s ? who(s) : '', shareWhat: what(s),
        shareVideo: local ? localVideo : watching && remote ? video : null,
        shareShot: shot, shareShotN: shotN,
      };
    },
    leave() { if (local) stop({ quiet: true }); else unwatch(); },
    // the adhan silences a share you are watching, until the prayer break is over
    hold(on) { held = !!on; video.muted = held || !!win.dataset.muted; },
  };
}

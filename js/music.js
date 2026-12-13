// ============================================================
//  music.js: shared YouTube screen (watch party)
//
//  Why YouTube instead of uploading songs? Uploads need storage, which costs money,
//  and there is copyright. Here everyone plays the video from YouTube themselves,
//  and we only sync "which video, what position, playing or paused".
// ============================================================
import { $, esc } from './ui.js';
import { icon } from './icons.js';
import { settings } from './store.js';

let ytReady = null;
function loadYT() {
  ytReady ??= new Promise((res, rej) => {
    window.onYouTubeIframeAPIReady = res;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytReady = null; s.remove(); rej(new Error('YouTube did not load')); };
    document.head.appendChild(s);
  });
  return ytReady;
}

export function videoIdFrom(text) {
  const s = (text || '').trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || s.match(/^([\w-]{11})$/);
  return m ? m[1] : null;
}

export function createMusic(net, { myName }) {
  const el = $('#panel-music');
  let player = null, current = null;

  el.innerHTML = `
    <form class="music-search row gap">
      <input class="input grow" placeholder="دوّر على أغنية أو فيديو، أو الصق لينك YouTube">
      <button class="btn primary" title="دوّر">${icon('search')}</button>
    </form>
    <div class="results"></div>
    <div class="now">
      <div class="now-title muted">مفيش حاجة شغالة. دوّر على أغنية</div>
      <div class="row gap center">
        <button class="btn primary" data-a="toggle" title="شغّل / وقّف">${icon('play')}${icon('pause')}</button>
        <button class="btn red" data-a="stop">${icon('square')}وقّف للكل</button>
      </div>
      <label class="row gap vol">${icon('volume-1')}<input type="range" min="0" max="100" class="grow" data-k="vol">${icon('volume-2')}</label>
      <label class="switch"><input type="checkbox" data-k="on"> <span>أسمع المزيكا (ليا أنا بس)</span></label>
    </div>
    <div class="row gap center"><button class="btn" data-a="theater">${icon('maximize')}شاشة كبيرة</button><button class="btn" data-a="fs">${icon('tv')}فول سكرين</button></div>
    <p class="hint">الشاشة مشتركة: أي حد يختار أغنية أو فيديو بيشتغل عند الكل في نفس اللحظة (Watch party). الصوت والكتم لكل واحد لوحده. اقعد على الكنبة في الليفينج والفيديو هيكبر لوحده.</p>`;

  const vol = $('[data-k=vol]', el), on = $('[data-k=on]', el);
  vol.value = settings.musicVolume; on.checked = settings.musicOn;
  vol.oninput = () => { settings.musicVolume = +vol.value; player?.setVolume?.(+vol.value); };
  on.onchange = () => { settings.musicOn = on.checked; applyLocalMute(); };

  function applyLocalMute() {
    if (!player?.mute) return;
    settings.musicOn ? player.unMute() : player.mute();
  }

  // ----- search -----
  $('.music-search', el).addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('input', e.target).value.trim(); if (!q) return;
    const id = videoIdFrom(q);
    if (id) { playVideo(id, ''); $('.results', el).innerHTML = ''; return; }
    if (settings.ytKey) return searchApi(q);
    // no API key: open YouTube search in a new tab and let the user paste a link
    $('.results', el).innerHTML = `<div class="callout">
      فتحتلك البحث في YouTube في تاب جديدة. انسخ لينك الأغنية والصقه هنا فوق.<br>
      <span class="muted">عايز البحث يبقى جوه التطبيق؟ حط مفتاح YouTube API المجاني في الإعدادات ⚙️</span></div>`;
    window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(q), '_blank');
  });

  const decode = t => { const x = document.createElement('textarea'); x.innerHTML = t; return x.value; };
  async function searchApi(q) {
    const r = $('.results', el);
    r.innerHTML = '<p class="muted">بدوّر...</p>';
    try {
      const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q=${encodeURIComponent(q)}&key=${encodeURIComponent(settings.ytKey)}`;
      const data = await (await fetch(url)).json();
      if (data.error) throw new Error(data.error.message);
      r.innerHTML = data.items.map(it => `<button class="result" data-id="${esc(it.id.videoId)}" data-t="${esc(it.snippet.title)}">
          <img src="${esc(it.snippet.thumbnails.default.url)}" alt=""><span>${esc(decode(it.snippet.title))}</span></button>`).join('');
    } catch (err) {
      r.innerHTML = `<p class="muted">البحث وقع: ${esc(err.message)}. اتأكد من المفتاح في الإعدادات.</p>`;
    }
  }
  $('.results', el).addEventListener('click', e => {
    const b = e.target.closest('.result'); if (!b) return;
    const tmp = document.createElement('textarea'); tmp.innerHTML = b.dataset.t; // decode YouTube's HTML entities
    playVideo(b.dataset.id, tmp.value);
    $('.results', el).innerHTML = '';
  });

  el.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const s = net.music.get();
    if (a === 'toggle' && s?.id) {
      const pos = posOf(s);
      net.music.set({ ...s, playing: !s.playing, pos, at: Date.now(), by: myName() });
    }
    if (a === 'stop') net.music.set(null);
    if (a === 'theater') setMode(win.dataset.mode === 'theater' ? 'mini' : 'theater');
    if (a === 'fs') fullscreen();
  });

  // ----- video window: mini (corner) / theater (big) / min (collapsed) -----
  const win = $('#video-win');
  function setMode(m) { win.dataset.mode = m; }
  function fullscreen() {
    if (document.fullscreenElement === win) document.exitFullscreen();
    else win.requestFullscreen?.().catch(() => setMode('theater'));
  }
  win.querySelector('.vwin-btns').addEventListener('click', e => {
    const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return;
    if (v === 'theater') setMode(win.dataset.mode === 'theater' ? 'mini' : 'theater');
    if (v === 'min') setMode(win.dataset.mode === 'min' ? 'mini' : 'min');
    if (v === 'fs') fullscreen();
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && win.dataset.mode === 'theater' && !document.fullscreenElement) setMode('mini'); });

  function playVideo(id, title) {
    net.music.set({ id, title, playing: true, pos: 0, at: Date.now(), by: myName() });
  }

  const posOf = s => {
    const pos = Number.isFinite(s.pos) ? Math.max(0, s.pos) : 0;
    return s.playing && Number.isFinite(s.at) ? pos + Math.max(0, Date.now() - s.at) / 1000 : pos;
  };

  // ----- sync: whenever the shared state changes, apply it to my player -----
  async function apply(s) {
    if (!s?.id) {
      player?.stopVideo?.(); current = null; win.hidden = true;
      $('.now-title', el).textContent = 'مفيش حاجة شغالة. دوّر على أغنية';
      return;
    }
    win.hidden = false;
    $('.now-title', el).innerHTML = `${icon('play')}<b>${esc(s.title || 'YouTube')}</b> <span class="muted">· ${esc(s.by || '')}</span>`;
    $('#vwin-title').textContent = s.title || 'YouTube';
    await loadYT();
    if (!player) {
      await new Promise(res => {
        player = new YT.Player('yt-frame', {
          width: '100%', height: '100%', videoId: s.id,
          playerVars: { autoplay: 1, playsinline: 1, start: Math.floor(posOf(s)) },
          events: {
            onReady: () => { player.setVolume(settings.musicVolume); applyLocalMute(); res(); },
            onStateChange: ev => {
              if (ev.data === YT.PlayerState.ENDED && net.music.get()?.id === current) net.music.set(null);
              if (ev.data === YT.PlayerState.PLAYING) {
                const t = player.getVideoData?.().title, st = net.music.get();
                if (t && st && !st.title && st.id === current) net.music.set({ ...st, title: t });
              }
            },
          },
        });
      });
      current = s.id;
    }
    if (current !== s.id) { player.loadVideoById(s.id, posOf(s)); current = s.id; }
    else if (Math.abs(player.getCurrentTime() - posOf(s)) > 2.5) player.seekTo(posOf(s), true);
    s.playing && !held ? player.playVideo() : player.pauseVideo();
  }
  let queue = Promise.resolve();
  let held = false; // paused for the adhan (deen.js)
  net.music.onChange(s => {
    if (s?.id && !/^[\w-]{11}$/.test(s.id)) return; // not a YouTube id, ignore it
    queue = queue.then(() => apply(s)).catch(err => {
      console.warn('music', err);
      $('.now-title', el).textContent = 'YouTube مش راضي يفتح. اتأكد من النت أو إن مفيش حاجة بتمنعه (زي Ad blocker).';
    });
  }, { replay: true });

  return {
    live: () => ({ musicOn: !!net.music.get()?.playing, musicTitle: net.music.get()?.title || '' }),
    // sitting on the sofa enlarges the video, standing up shrinks it again
    theater(on) { if (!net.music.get()?.id) return; if (on) setMode('theater'); else if (win.dataset.mode === 'theater') setMode('mini'); },
    // the adhan stops the video for you (only for you), until the prayer break is over;
    // then it jumps back to where the others are
    hold(on) {
      if (held === !!on) return;
      held = !!on;
      if (held) player?.pauseVideo?.();
      else { const s = net.music.get(); queue = queue.then(() => apply(s)).catch(() => {}); }
    },
    get hasVideo() { return !!net.music.get()?.id; },
  };
}

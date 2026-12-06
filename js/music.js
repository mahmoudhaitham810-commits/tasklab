// ============================================================
//  music.js — مزيكا مشتركة من YouTube
//
//  ليه YouTube ومش نرفع أغاني؟ عشان رفع الملفات محتاج storage (ده اللي بيتدفع فيه)
//  وكمان حقوق ملكية. هنا كل واحد بيشغّل الفيديو من YouTube عنده،
//  واحنا بنزامن بس "إيه الأغنية + وصلت لفين + شغالة ولا واقفة".
// ============================================================
import { $, esc } from './ui.js';
import { settings } from './store.js';

let ytReady = null;
function loadYT() {
  ytReady ??= new Promise(res => {
    window.onYouTubeIframeAPIReady = res;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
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
      <input class="input grow" placeholder="دوّر على أغنية أو الصق لينك YouTube">
      <button class="btn primary">🔎</button>
    </form>
    <div class="results"></div>
    <div class="now">
      <div class="now-title muted">مفيش حاجة شغالة. دوّر على أغنية 🎵</div>
      <div class="row gap center">
        <button class="btn" data-a="toggle">⏯</button>
        <button class="btn ghost" data-a="stop">⏹ وقّف للكل</button>
      </div>
      <label class="row gap vol">🔈 <input type="range" min="0" max="100" class="grow" data-k="vol"> 🔊</label>
      <label class="switch"><input type="checkbox" data-k="on"> <span>أسمع المزيكا (ليا أنا بس)</span></label>
    </div>
    <p class="hint">المزيكا مشتركة: أي حد يختار أغنية بتشتغل عند الكل في نفس اللحظة. الصوت والكتم لكل واحد لوحده.</p>`;

  const vol = $('[data-k=vol]', el), on = $('[data-k=on]', el);
  vol.value = settings.musicVolume; on.checked = settings.musicOn;
  vol.oninput = () => { settings.musicVolume = +vol.value; player?.setVolume?.(+vol.value); };
  on.onchange = () => { settings.musicOn = on.checked; applyLocalMute(); };

  function applyLocalMute() {
    if (!player?.mute) return;
    settings.musicOn ? player.unMute() : player.mute();
  }

  // ----- البحث -----
  $('.music-search', el).addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('input', e.target).value.trim(); if (!q) return;
    const id = videoIdFrom(q);
    if (id) { playVideo(id, ''); $('.results', el).innerHTML = ''; return; }
    if (settings.ytKey) return searchApi(q);
    // من غير مفتاح API: بنفتح بحث YouTube في تاب جديدة وانت تنسخ اللينك
    $('.results', el).innerHTML = `<div class="callout">
      فتحتلك البحث في YouTube في تاب جديدة. انسخ لينك الأغنية والصقه هنا فوق.<br>
      <span class="muted">عايز البحث يبقى جوه التطبيق؟ حط مفتاح YouTube API المجاني في الإعدادات ⚙️</span></div>`;
    window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(q), '_blank');
  });

  async function searchApi(q) {
    const r = $('.results', el);
    r.innerHTML = '<p class="muted">بدوّر...</p>';
    try {
      const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q=${encodeURIComponent(q)}&key=${encodeURIComponent(settings.ytKey)}`;
      const data = await (await fetch(url)).json();
      if (data.error) throw new Error(data.error.message);
      r.innerHTML = data.items.map(it => `<button class="result" data-id="${esc(it.id.videoId)}" data-t="${esc(it.snippet.title)}">
          <img src="${esc(it.snippet.thumbnails.default.url)}" alt=""><span>${it.snippet.title}</span></button>`).join('');
    } catch (err) {
      r.innerHTML = `<p class="muted">البحث وقع: ${esc(err.message)}. اتأكد من المفتاح في الإعدادات.</p>`;
    }
  }
  $('.results', el).addEventListener('click', e => {
    const b = e.target.closest('.result'); if (!b) return;
    const tmp = document.createElement('textarea'); tmp.innerHTML = b.dataset.t; // نفك الـ HTML entities بتاعة YouTube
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
  });

  function playVideo(id, title) {
    net.music.set({ id, title, playing: true, pos: 0, at: Date.now(), by: myName() });
  }

  const posOf = s => (s.playing ? s.pos + (Date.now() - s.at) / 1000 : s.pos);

  // ----- المزامنة: لما الحالة المشتركة تتغير، نطبقها على البلاير عندي -----
  async function apply(s) {
    const mini = $('#mini-player');
    if (!s?.id) {
      player?.stopVideo?.(); current = null; mini.hidden = true;
      $('.now-title', el).textContent = 'مفيش حاجة شغالة. دوّر على أغنية 🎵';
      return;
    }
    mini.hidden = false;
    $('.now-title', el).innerHTML = `🎵 <b>${esc(s.title || 'YouTube')}</b> <span class="muted">· ${esc(s.by || '')}</span>`;
    $('#mini-title').textContent = s.title || '🎵';
    await loadYT();
    if (!player) {
      await new Promise(res => {
        player = new YT.Player('yt-frame', {
          width: 240, height: 135, videoId: s.id,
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
    s.playing ? player.playVideo() : player.pauseVideo();
  }
  net.music.onChange(s => apply(s), { replay: true });

  return { live: () => ({ musicOn: !!net.music.get()?.playing }) };
}

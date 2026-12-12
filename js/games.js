// ============================================================
//  games.js: break room games. Tic-tac-toe and a reaction game
//  Adding a game? Create a state in net.js and put its UI here.
// ============================================================
import { $, esc } from './ui.js';
import { icon } from './icons.js';
import { play, toast } from './notify.js';

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function winnerOf(b) {
  for (const [a, c, d] of LINES) if (b[a] !== '.' && b[a] === b[c] && b[a] === b[d]) return { mark: b[a], line: [a, c, d] };
  return b.includes('.') ? null : { mark: 'draw', line: [] };
}

export function createGames(net, { myName, myRoom }) {
  const el = $('#panel-games');
  const me = net.self.userId;

  el.innerHTML = `
    <div class="locked callout">🎮 الألعاب في أوضة البريك بس! امشي لهناك وارجع افتح الألعاب.</div>
    <div class="games">
      <div class="game-tabs row gap"><button class="chip active" data-g="xo">${icon('gamepad-2')}XO</button><button class="chip" data-g="react">${icon('timer')}مين أسرع</button></div>
      <div class="game" data-game="xo">
        <div class="xo-players row gap center"></div>
        <div class="xo-board"></div>
        <div class="xo-status muted center"></div>
        <div class="row center"><button class="btn ghost" data-xo="reset">🔄 جيم جديد</button></div>
      </div>
      <div class="game" data-game="react" hidden>
        <button class="react-pad">ابدأ جولة</button>
        <div class="react-results"></div>
        <p class="hint">أول ما المربع يبقى أخضر دوس عليه بأسرع ما يمكن. لو دوست بدري تبقى خسرت الجولة 😅</p>
      </div>
    </div>`;

  // ---------- tabs ----------
  $('.game-tabs', el).addEventListener('click', e => {
    const g = e.target.closest('[data-g]')?.dataset.g; if (!g) return;
    $('.game-tabs .active', el).classList.remove('active'); e.target.classList.add('active');
    el.querySelectorAll('.game').forEach(x => (x.hidden = x.dataset.game !== g));
  });

  // ---------- XO ----------
  const fresh = () => ({ b: '.........', x: null, o: null, turn: 'x' });
  const seatOk = p => (p && typeof p.id === 'string' ? { id: p.id, name: String(p.name ?? '').slice(0, 24) } : null);
  const xoGet = () => {
    const s = net.xo.get();
    if (!s || typeof s.b !== 'string' || !/^[.xo]{9}$/.test(s.b)) return fresh();
    return { b: s.b, x: seatOk(s.x), o: seatOk(s.o), turn: s.turn === 'o' ? 'o' : 'x' };
  };

  el.addEventListener('click', e => {
    const seat = e.target.closest('[data-seat]')?.dataset.seat;
    const cell = e.target.closest('[data-cell]')?.dataset.cell;
    const s = xoGet();
    if (seat) {
      if (s[seat]?.id === me) net.xo.set({ ...s, [seat]: null });
      else if (!s[seat]) net.xo.set({ ...s, [seat]: { id: me, name: myName() }, ...(s[seat === 'x' ? 'o' : 'x']?.id === me ? { [seat === 'x' ? 'o' : 'x']: null } : {}) });
    }
    if (cell != null) {
      const i = +cell;
      if (winnerOf(s.b) || s.b[i] !== '.' || s[s.turn]?.id !== me || !s.x || !s.o) return;
      const b = s.b.slice(0, i) + s.turn + s.b.slice(i + 1);
      net.xo.set({ ...s, b, turn: s.turn === 'x' ? 'o' : 'x' });
      play('pop');
    }
    if (e.target.closest('[data-xo=reset]')) net.xo.set({ ...fresh(), x: s.x, o: s.o });
  });

  let lastWin = null;
  function renderXO() {
    const s = xoGet(), w = winnerOf(s.b);
    const seatBtn = k => {
      const p = s[k], mine = p?.id === me;
      return `<button class="seat ${k} ${mine ? 'mine' : ''} ${s.turn === k && !w ? 'turn' : ''}" data-seat="${k}">
        <b class="mark-${k}">${k.toUpperCase()}</b> ${p ? esc(p.name) + (mine ? ' (انت)' : '') : 'اقعد هنا'}</button>`;
    };
    $('.xo-players', el).innerHTML = seatBtn('x') + '<span class="vs">VS</span>' + seatBtn('o');
    $('.xo-board', el).innerHTML = [...s.b].map((c, i) =>
      `<button data-cell="${i}" class="${w?.line.includes(i) ? 'win' : ''}">${c ? `<b class="mark-${c}">${c.toUpperCase()}</b>` : ''}</button>`).join('');
    let st;
    if (!s.x || !s.o) st = 'محتاجين لاعبين اتنين. دوس "اقعد هنا" 👆';
    else if (w?.mark === 'draw') st = 'تعادل 🤝';
    else if (w) st = `🏆 ${esc(s[w.mark]?.name || '')} كسب!`;
    else st = s[s.turn].id === me ? 'دورك! 👇' : `دور ${esc(s[s.turn].name)}...`;
    $('.xo-status', el).innerHTML = st;
    const key = w ? s.b : null;
    if (w && key !== lastWin && w.mark !== 'draw') { if (s[w.mark]?.id === me) { play('done'); toast('كسبت XO! 🏆', { icon: '🎉' }); } }
    lastWin = key;
  }
  net.xo.onChange(renderXO, { replay: true });
  renderXO();

  // ---------- reaction game ----------
  // someone starts a round -> everyone waits the same random delay -> green -> first tap wins
  const pad = $('.react-pad', el);
  let goAt = 0, phase = 'idle', round = 0, timer = null;

  net.reactGame.onChange(s => {
    if (!s || s.round === round) return;
    round = s.round; phase = 'wait';
    clearTimeout(timer);
    pad.className = 'react-pad wait'; pad.textContent = 'استنى الأخضر... ✋';
    const delay = Math.max(500, Math.min(8000, Number(s.delay) || 2000));
    timer = setTimeout(() => {
      if (phase !== 'wait') return;
      phase = 'go'; goAt = performance.now();
      pad.className = 'react-pad go'; pad.textContent = 'دوووس! ⚡';
    }, delay);
    renderResults();
  }, { replay: false });

  pad.addEventListener('pointerdown', () => {
    if (phase === 'idle' || phase === 'done') {
      net.reactGame.set({ round: Date.now(), delay: 1500 + Math.random() * 3500, by: myName() });
      return;
    }
    if (phase === 'wait') {
      phase = 'done'; clearTimeout(timer);
      pad.className = 'react-pad fail'; pad.textContent = 'بدري! 😅 دوس عشان جولة جديدة';
      net.react.set({ round, ms: -1, name: myName() });
    } else if (phase === 'go') {
      phase = 'done';
      const ms = Math.round(performance.now() - goAt);
      pad.className = 'react-pad'; pad.textContent = `${ms}ms · دوس لجولة جديدة`;
      net.react.set({ round, ms, name: myName() });
    }
  });

  function renderResults() {
    const res = Object.values(net.react.getAll()).filter(r => r && r.round === round && Number.isFinite(r.ms)).map(r => ({ ...r, ms: Math.round(r.ms) }));
    res.sort((a, b) => (a.ms < 0) - (b.ms < 0) || a.ms - b.ms);
    $('.react-results', el).innerHTML = res.map((r, i) =>
      `<div class="rr"><span>${r.ms < 0 ? '💥' : ['🥇', '🥈', '🥉'][i] || '·'} ${esc(r.name)}</span><b>${r.ms < 0 ? 'بدري' : r.ms + 'ms'}</b></div>`).join('');
  }
  net.react.onChange(renderResults);

  return {
    setRoom(roomId) { el.classList.toggle('is-locked', roomId !== 'break'); },
  };
}

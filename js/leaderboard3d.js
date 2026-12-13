// ============================================================
//  leaderboard3d.js: draws the weekly leaderboard that hangs on the study
//  wall (the picture only; the board itself is built in study3d.js and the
//  points come from score.js). Layout follows the Stitch design: navy panel,
//  yellow Lalezar title with a trophy badge, three rows with gold, silver and
//  bronze rank badges, and a footer with the rules.
// ============================================================

const EDGE = '#0a0c1e', PANEL = '#1c2147', ROW = '#2a3068', ROW1 = '#323a7a', TEXT = '#f3f5ff', MUTED = '#a3abd0', YELLOW = '#ffc531';
const MEDALS = [['#ffc531', '#7a5200'], ['#cfd6ee', '#3a4266'], ['#e0905a', '#5a2a10']]; // fill, number
const TROPHY = ['M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2', 'M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2',
  'M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3', 'M4 22h16', 'M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z',
  'M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3'];
const AWARD = ['M15.477 12.89 17 22l-5-3-5 3 1.523-9.11', 'M12 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z'];
const STAR = ['M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'];
const TITLE = '"Lalezar", "Cairo", sans-serif', BODY = '"Cairo", sans-serif';

// a lucide outline icon (24x24 paths) at x, y with the given size
function lucide(c, paths, x, y, size, color, width = 2.2) {
  c.save(); c.translate(x, y); c.scale(size / 24, size / 24);
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = c.lineJoin = 'round';
  for (const d of paths) c.stroke(new Path2D(d));
  c.restore();
}
// cut a long name to fit (with an ellipsis) instead of squeezing it
function fit(c, text, maxW) {
  if (c.measureText(text).width <= maxW) return text;
  const ch = [...text];
  while (ch.length > 1 && c.measureText(ch.join('') + '…').width > maxW) ch.pop();
  return ch.join('').trim() + '…';
}
function rrect(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
// a solid game panel: hard shadow under it, dark outline
function block(c, x, y, w, h, r, fill, edge = EDGE, shadow = 7, line = 4) {
  c.fillStyle = EDGE; rrect(c, x, y + shadow, w, h, r); c.fill();
  c.fillStyle = fill; rrect(c, x, y, w, h, r); c.fill();
  c.lineWidth = line; c.strokeStyle = edge; rrect(c, x, y, w, h, r); c.stroke();
}
function circle(c, x, y, r, fill, edge = EDGE, line = 4) {
  c.fillStyle = EDGE; c.beginPath(); c.arc(x, y + 4, r, 0, 7); c.fill();
  c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.lineWidth = line; c.strokeStyle = edge; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
}

// board = { rows: [{ n, p, me, face }], mine }, face(url) -> a loaded Image or null
export function drawLeaderboard(c, w, h, board, face) {
  c.save();
  c.direction = 'rtl'; c.textBaseline = 'middle';
  c.fillStyle = PANEL; c.fillRect(0, 0, w, h);
  c.lineWidth = 10; c.strokeStyle = EDGE; c.strokeRect(5, 5, w - 10, h - 10);

  // title with the trophy badge on its right
  c.font = `76px ${TITLE}`; c.textAlign = 'center';
  const title = 'أبطال الأسبوع', tw = c.measureText(title).width, badge = 78, gap = 22;
  const tx = w / 2 - (badge + gap) / 2;
  c.fillStyle = EDGE; c.fillText(title, tx, 104 + 5);
  c.fillStyle = YELLOW; c.fillText(title, tx, 104);
  const bx = tx + tw / 2 + gap;
  block(c, bx, 104 - badge / 2, badge, badge, 16, YELLOW, EDGE, 6, 4);
  lucide(c, TROPHY, bx + 15, 104 - badge / 2 + 15, badge - 30, EDGE, 2.4);
  c.fillStyle = EDGE; c.fillRect(48, 172, w - 96, 5);

  const rows = (board?.rows || []).filter(r => r.p > 0);
  if (!rows.length) {
    block(c, 64, 232, w - 128, 330, 24, ROW);
    block(c, w / 2 - 48, 270, 96, 96, 18, ROW1, EDGE, 6, 4);
    lucide(c, AWARD, w / 2 - 30, 288, 60, YELLOW, 2.2);
    c.textAlign = 'center';
    c.fillStyle = TEXT; c.font = `800 52px ${BODY}`; c.fillText('لسه محدش خد نقط الأسبوع ده', w / 2, 430, w - 180);
    c.fillStyle = MUTED; c.font = `700 34px ${BODY}`; c.fillText('خلّص أول تاسك عشان اسمك يطلع على اللوحة', w / 2, 500, w - 180);
  } else {
    let y = 214;
    rows.slice(0, 3).forEach((r, i) => {
      const first = i === 0, rh = first ? 150 : 112, x0 = 52, x1 = w - 52;
      block(c, x0, y, x1 - x0, rh, 22, first ? ROW1 : ROW, first ? YELLOW : EDGE, 7, first ? 6 : 4);
      const cy = y + rh / 2;
      // rank badge (right), then the face, then the name
      const mr = first ? 40 : 32, mx = x1 - 30 - mr;
      circle(c, mx, cy, mr, MEDALS[i][0]);
      c.textAlign = 'center'; c.fillStyle = MEDALS[i][1]; c.font = `${first ? 52 : 42}px ${TITLE}`; c.fillText(String(i + 1), mx, cy + 4);
      const ar = first ? 50 : 38, ax = mx - mr - 22 - ar;
      const img = r.face && face(r.face);
      c.fillStyle = EDGE; c.beginPath(); c.arc(ax, cy, ar + 4, 0, 7); c.fill();
      if (img) {
        c.save(); c.beginPath(); c.arc(ax, cy, ar, 0, 7); c.clip();
        c.fillStyle = '#3a4280'; c.fillRect(ax - ar, cy - ar, ar * 2, ar * 2);
        c.drawImage(img, ax - ar, cy - ar, ar * 2, ar * 2); c.restore();
      } else {
        c.fillStyle = '#4a5294'; c.beginPath(); c.arc(ax, cy, ar, 0, 7); c.fill();
        c.fillStyle = TEXT; c.textAlign = 'center'; c.font = `800 ${Math.round(ar)}px ${BODY}`; c.fillText([...r.n][0] || '?', ax, cy + 4);
      }
      const nx = ax - ar - 24, pillW = first ? 230 : 180, nameW = nx - (x0 + 28 + pillW + 24);
      c.textAlign = 'right';
      // a small label above the name: "first place" and/or "you" (your own row's name is blue)
      const label = [first && 'المركز الأول', r.me && 'إنت'].filter(Boolean).join(' · ');
      c.fillStyle = r.me ? '#94b5ff' : TEXT;
      if (first) {
        c.font = `800 56px ${BODY}`; c.fillText(fit(c, r.n, nameW), nx, cy + 14);
      } else {
        c.font = `800 44px ${BODY}`; c.fillText(fit(c, r.n, nameW), nx, label ? cy + 12 : cy + 2);
      }
      if (label) {
        c.fillStyle = first ? YELLOW : '#94b5ff'; c.font = `800 ${first ? 26 : 22}px ${BODY}`;
        c.fillText(label, nx, first ? cy - 34 : cy - 26, nameW);
      }
      // points pill on the left
      const ph = first ? 82 : 64, px = x0 + 28, py = cy - ph / 2;
      block(c, px, py, pillW, ph, 16, first ? YELLOW : '#1c2147', EDGE, 5, 4);
      c.textAlign = 'center';
      c.font = `${first ? 54 : 42}px ${TITLE}`; const num = String(r.p), nw = c.measureText(num).width;
      c.font = `800 ${first ? 26 : 22}px ${BODY}`; const lw = c.measureText('نقطة').width;
      const both = nw + 12 + lw, start = px + (pillW - both) / 2;
      c.textAlign = 'left'; c.direction = 'ltr';
      c.fillStyle = first ? EDGE : (MEDALS[i][0]); c.font = `${first ? 54 : 42}px ${TITLE}`; c.fillText(num, start, cy + 5);
      c.fillStyle = first ? '#3a2a00' : MUTED; c.font = `800 ${first ? 26 : 22}px ${BODY}`; c.fillText('نقطة', start + nw + 12, cy + 4);
      c.direction = 'rtl';
      y += rh + 24;
    });
  }

  // footer: the rules, and your own points
  block(c, 48, h - 104, w - 96, 66, 16, '#252a52', EDGE, 5, 3);
  c.textAlign = 'center'; c.fillStyle = TEXT; c.font = `700 30px ${BODY}`;
  const foot = `نقطك ${board?.mine ?? 0}  ·  +10 لكل تاسك تخلّصه  ·  بيتصفر كل سبت`;
  c.fillText(foot, w / 2 - 20, h - 69, w - 200);
  const fw = Math.min(c.measureText(foot).width, w - 200);
  lucide(c, STAR, w / 2 - 20 + fw / 2 + 14, h - 86, 32, YELLOW, 2.4);
  c.restore();
}

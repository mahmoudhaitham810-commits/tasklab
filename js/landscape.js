// ============================================================
//  landscape.js: the game always plays sideways on a phone
//
//  Three layers, from best to fallback:
//  1. The installed app: manifest.webmanifest says "orientation": "landscape".
//  2. Android (browser or app): on a tap we go fullscreen and lock the screen
//     to landscape. Browsers only allow the lock in fullscreen, after a tap.
//  3. Everything else (iPhone, a phone with auto-rotate off, a refused lock):
//     while the phone is upright, the whole page is drawn turned by 90 degrees
//     (html.turned in style.css), so the game is landscape anyway and you just
//     hold the phone sideways.
//
//  While the page is turned, the browser still reports touches in the upright
//  screen's coordinates. toLocal() and toLocalDelta() turn them back.
// ============================================================

// a phone (not a tablet or a touch laptop): touch screen whose short side is small
export const IS_PHONE = (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) &&
  Math.min(screen.width, screen.height) < 600;
const TEST = new URLSearchParams(location.search);
const FORCE = TEST.has('turn');            // ?turn: test the turned layout on a computer
const upright = matchMedia('(orientation: portrait)');
const html = document.documentElement;
let inGame = false;

export const turned = () => html.classList.contains('turned');

// Fullscreen + lock. Must run inside a tap; failures are fine (layer 3 takes over).
export function goLandscape() {
  if (!IS_PHONE || TEST.has('test')) return;
  const lock = () => Promise.resolve(screen.orientation?.lock?.('landscape')).catch(() => {});
  if (document.fullscreenElement || !html.requestFullscreen) { lock(); return; }
  html.requestFullscreen({ navigationUI: 'hide' }).then(lock, lock);
}

function update() {
  const on = inGame && (FORCE || (IS_PHONE && upright.matches));
  // the page's own size, before turning: width and height swap places
  html.style.setProperty('--vw', innerWidth + 'px');
  html.style.setProperty('--vh', innerHeight + 'px');
  if (on !== turned()) {
    html.classList.toggle('turned', on);
    dispatchEvent(new Event('resize'));       // the 3D view and anything else that measures itself
  }
}
upright.addEventListener?.('change', update);
addEventListener('resize', () => { if (inGame) update(); });

// the game turns; the lobby stays as the phone is held (typing a name sideways is awkward)
export function setInGame(on) { inGame = on; update(); }

// Touch position on the screen -> position on the turned page.
// The page is turned 90 degrees clockwise, so its left edge runs along the screen's top.
export function toLocal(x, y) {
  return turned() ? { x: y, y: innerWidth - x } : { x, y };
}
// a movement (finger drag) on the screen -> the same movement on the page
export function toLocalDelta(dx, dy) {
  return turned() ? { x: dy, y: -dx } : { x: dx, y: dy };
}

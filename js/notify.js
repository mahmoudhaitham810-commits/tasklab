// ============================================================
//  notify.js: in-page toasts, sounds and browser notifications
// ============================================================
import { settings } from './store.js';
import { iconForEmoji } from './icons.js';
import { esc } from './ui.js';

let audioCtx = null;
function ctx() {
  audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// sounds generated with WebAudio instead of audio files
function tone(freq, start, dur, type = 'sine', vol = 0.18) {
  const c = ctx(), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
}

export const sounds = {
  join()  { tone(660, 0, 0.15); tone(880, 0.12, 0.25); },
  leave() { tone(520, 0, 0.15); tone(390, 0.12, 0.25); },
  pop()   { tone(900, 0, 0.08, 'triangle', 0.1); },
  done()  { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.25, 'triangle', 0.14)); },
  // a soft bell for the dhikr reminders and the prayer: two quiet sine notes that fade out
  ting()  { tone(1318.5, 0, 1.4, 'sine', 0.12); tone(2637, 0, 0.6, 'sine', 0.03); tone(1760, 0.18, 1.6, 'sine', 0.08); },
  // timer alarm: rings three times so nobody misses it
  alarm() { for (let r = 0; r < 3; r++) [880, 1175, 880, 1175].forEach((f, i) => tone(f, r * 1.1 + i * 0.16, 0.22, 'square', 0.08)); },
};

export function play(name) {
  if (!settings.sound) return;
  try { sounds[name](); } catch {}
}

export function toast(text, { icon = '🔔', kind = '' } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span class="ti">${iconForEmoji(icon) || esc(icon)}</span><span></span>`;
  el.lastChild.textContent = text;
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4700);
}

// OS notification, shows up even when you are on another tab
export function systemNotify(title, body) {
  if (!settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus()) return; // you can already see the toast
  try { new Notification(title, { body, icon: 'assets/logo.png', tag: 'tasklab-' + title }); } catch {}
}

export async function askNotifyPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

export function notify(text, opts = {}) {
  toast(text, opts);
  if (opts.sound) play(opts.sound);
  systemNotify('7EdTech Lab', text);
}

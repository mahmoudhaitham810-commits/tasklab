// ============================================================
//  deen.js: dhikr reminders and prayer times
//
//  1) Dhikr: every 5 minutes, for one minute, a reminder shows on the
//     screen, on the study room's wall screen and above every head.
//     It alternates: salawat on the Prophet, then 5 minutes later a dhikr,
//     then salawat again... It is worked out from the clock alone
//     (minute 0, 5, 10...), so everyone in the room sees the same one at
//     the same time without sending anything over the network.
//
//  2) Prayer times: calculated on this device with adhan-js (no API, no
//     key, works offline). They are recalculated for the current day
//     every time we look, so they follow the date and the season by
//     themselves. Each prayer runs through four steps:
//       warn   1 min before:  "the adhan is about to play on the screen"
//       adhan  ADHAN_MS:      the adhan audio (you can mute it)
//       dua    DUA_MS:        the dua after the adhan (Sahih al-Bukhari 614)
//       break  10 min:        "take a 10 minute break, go pray" + countdown
//     Every step is a fixed window after the prayer time, so a reload or
//     a late join lands on the right step.
// ============================================================
import { Coordinates, CalculationMethod, PrayerTimes, Madhab } from './vendor/adhan.js';
import { settings } from './store.js';
import { $, esc, mmss } from './ui.js';
import { icon } from './icons.js';
import { play, toast, systemNotify } from './notify.js';

// The adhan recording: "The Adhan - Muslim Call to Prayer - Aaqib Azeez.mp3"
// from Wikimedia Commons, released under CC0 (public domain) by its uploader.
// https://commons.wikimedia.org/wiki/File:The_Adhan_-_Muslim_Call_to_Prayer_-_Aaqib_Azeez.mp3
// It is 86.5 s long; ADHAN_MS leaves a little room after it ends.
export const ADHAN_URL = 'https://upload.wikimedia.org/wikipedia/commons/7/7d/The_Adhan_-_Muslim_Call_to_Prayer_-_Aaqib_Azeez.mp3';
const ADHAN_MS = 90_000;
const WARN_MS = 60_000;
const DUA_MS = 60_000;
const BREAK_MS = 10 * 60_000;
const DHIKR_EVERY = 5 * 60_000, DHIKR_SHOW = 60_000;

// ---- the texts. Checked against the hadith collections; sources noted.
const SALAWAT = {
  big: 'صلِّ على النبي ﷺ',
  text: 'اللَّهُمَّ صَلِّ وَسَلِّمْ وَبَارِكْ عَلَى نَبِيِّنَا مُحَمَّدٍ',
  sub: '«مَنْ صَلَّى عَلَيَّ وَاحِدَةً صَلَّى اللهُ عَلَيْهِ عَشْرًا» رواه مسلم',
  head: 'صلِّ على النبي ﷺ',
};
const ADHKAR = [
  { text: 'سُبْحَانَ اللهِ، وَالْحَمْدُ لِلَّهِ، وَلَا إِلَهَ إِلَّا اللهُ، وَاللهُ أَكْبَرُ',
    sub: '«أَحَبُّ الْكَلَامِ إِلَى اللهِ أَرْبَعٌ» رواه مسلم', head: 'سبحان الله والحمد لله والله أكبر' },
  { text: 'سُبْحَانَ اللهِ وَبِحَمْدِهِ، سُبْحَانَ اللهِ الْعَظِيمِ',
    sub: '«كَلِمَتَانِ خَفِيفَتَانِ عَلَى اللِّسَانِ، ثَقِيلَتَانِ فِي الْمِيزَانِ، حَبِيبَتَانِ إِلَى الرَّحْمَنِ» متفق عليه', head: 'سبحان الله وبحمده' },
  { text: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللهِ',
    sub: '«كَنْزٌ مِنْ كُنُوزِ الْجَنَّةِ» متفق عليه', head: 'لا حول ولا قوة إلا بالله' },
  { text: 'أَسْتَغْفِرُ اللهَ الْعَظِيمَ وَأَتُوبُ إِلَيْهِ', sub: 'استغفر وانت بتذاكر، ربنا يفتحها عليك', head: 'أستغفر الله العظيم' },
  { text: 'لَا إِلَهَ إِلَّا اللهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
    sub: 'ذكر خفيف وأجره كبير', head: 'لا إله إلا الله' },
];
const DUA = {
  text: 'اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّدًا الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَامًا مَحْمُودًا الَّذِي وَعَدْتَهُ',
  sub: '«مَنْ قَالَ حِينَ يَسْمَعُ النِّدَاءَ ... حَلَّتْ لَهُ شَفَاعَتِي يَوْمَ الْقِيَامَةِ» رواه البخاري',
};
const BREAK_TOP = 'خد بريك عشر دقايق، روح صلّي';
const BREAK_BOTTOM = 'لا بارك الله في عمل يلهيك عن الصلاة';

const PRAYERS = [['fajr', 'الفجر'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']];

// places to pick from. 'gps' uses the device location instead.
export const CITIES = {
  cairo: ['القاهرة', 30.0444, 31.2357], giza: ['الجيزة', 30.0131, 31.2089], alex: ['الإسكندرية', 31.2001, 29.9187],
  mansoura: ['المنصورة', 31.0409, 31.3785], tanta: ['طنطا', 30.7865, 31.0004], zagazig: ['الزقازيق', 30.5877, 31.5020],
  benha: ['بنها', 30.4659, 31.1848], shebin: ['شبين الكوم', 30.5582, 31.0109], damanhour: ['دمنهور', 31.0341, 30.4682],
  kafr: ['كفر الشيخ', 31.1107, 30.9388], damietta: ['دمياط', 31.4165, 31.8133], portsaid: ['بورسعيد', 31.2653, 32.3019],
  ismailia: ['الإسماعيلية', 30.5965, 32.2715], suez: ['السويس', 29.9668, 32.5498], fayoum: ['الفيوم', 29.3084, 30.8428],
  benisuef: ['بني سويف', 29.0661, 31.0994], minya: ['المنيا', 28.0871, 30.7618], assiut: ['أسيوط', 27.1809, 31.1837],
  sohag: ['سوهاج', 26.5591, 31.6957], qena: ['قنا', 26.1551, 32.7160], luxor: ['الأقصر', 25.6872, 32.6396],
  aswan: ['أسوان', 24.0889, 32.8998], hurghada: ['الغردقة', 27.2579, 33.8116], matrouh: ['مرسى مطروح', 31.3543, 27.2373],
  arish: ['العريش', 31.1316, 33.7984], sharm: ['شرم الشيخ', 27.9158, 34.3299],
};

function place() {
  const g = settings.prayerGps;
  if (settings.prayerCity === 'gps' && g && Number.isFinite(g.lat) && Number.isFinite(g.lng)) return { name: 'مكانك', lat: g.lat, lng: g.lng };
  const c = CITIES[settings.prayerCity] || CITIES.cairo;
  return { name: c[0], lat: c[1], lng: c[2] };
}

// Egypt uses the Egyptian General Authority of Survey method; elsewhere Muslim World League
const inEgypt = (lat, lng) => lat > 21.5 && lat < 32 && lng > 24.5 && lng < 37;
function params(lat, lng) {
  const p = inEgypt(lat, lng) ? CalculationMethod.Egyptian() : CalculationMethod.MuslimWorldLeague();
  p.madhab = Madhab.Shafi;
  return p;
}

// prayer times of the day that holds `date` (yesterday, today and tomorrow are asked for
// so a step that crosses midnight is still found)
let cache = { key: '', list: [] };
function prayersAround(now) {
  const { lat, lng } = place();
  const day = new Date(now); day.setHours(12, 0, 0, 0);
  const key = `${lat},${lng},${day.toDateString()}`;
  if (cache.key === key) return cache.list;
  const list = [];
  for (const off of [-1, 0, 1]) {
    const d = new Date(day); d.setDate(d.getDate() + off);
    let t;
    try { t = new PrayerTimes(new Coordinates(lat, lng), d, params(lat, lng)); } catch { continue; }
    for (const [id, name] of PRAYERS) {
      const at = t[id]?.getTime();
      if (!Number.isFinite(at)) continue;
      // Friday noon is Jumu'ah
      const nm = id === 'dhuhr' && d.getDay() === 5 ? 'الجمعة' : name;
      list.push({ id, name: nm, at, key: `${d.toDateString()}:${id}` });
    }
  }
  cache = { key, list };
  return list;
}

export function todayPrayers(now = Date.now()) {
  const today = new Date(now).toDateString();
  return prayersAround(now).filter(p => new Date(p.at).toDateString() === today);
}

// where are we in a prayer's steps right now? null when no prayer is near.
export function prayerStep(now = Date.now()) {
  if (!settings.prayer) return null;
  for (const p of prayersAround(now)) {
    const s = now - p.at;
    if (s < -WARN_MS || s >= ADHAN_MS + DUA_MS + BREAK_MS) continue;
    if (s < 0) return { p, step: 'warn', left: -s };
    if (s < ADHAN_MS) return { p, step: 'adhan', into: s, left: ADHAN_MS - s };
    if (s < ADHAN_MS + DUA_MS) return { p, step: 'dua', left: ADHAN_MS + DUA_MS - s };
    return { p, step: 'break', left: ADHAN_MS + DUA_MS + BREAK_MS - s, endsAt: p.at + ADHAN_MS + DUA_MS + BREAK_MS };
  }
  return null;
}

// which reminder (if any) shows right now
export function dhikrAt(now = Date.now()) {
  if (!settings.dhikr || now % DHIKR_EVERY >= DHIKR_SHOW) return null;
  const slot = Math.floor(now / DHIKR_EVERY);
  const d = slot % 2 === 0 ? { ...SALAWAT, kind: 'salawat' } : { ...ADHKAR[Math.floor(slot / 2) % ADHKAR.length], big: 'اذكر الله', kind: 'dhikr' };
  return { ...d, slot, left: DHIKR_SHOW - (now % DHIKR_EVERY), fresh: now % DHIKR_EVERY < 5000 };
}

const fmt = ms => new Date(ms).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' });

// ---------------------------------------------------------------------------
export function createDeen({ timer, music, screen }) {
  const card = $('#deen-card');
  let shownKey = null, closedKey = null, lastSlot = null, lastStep = null;
  let adhanAudio = null, adhanFailed = false, adhanBlocked = false;
  let holding = false, released = null; // other sound stopped for the adhan; the prayer whose break you closed

  // ---- prayer times list inside the timer panel
  const box = document.createElement('div');
  box.className = 'prayer-box';
  $('#panel-timer').appendChild(box);
  let boxKey = '';
  function renderBox(now) {
    const list = todayPrayers(now), next = list.find(p => p.at > now - ADHAN_MS);
    const key = `${place().name}|${list.map(p => p.at).join()}|${next?.id}|${settings.prayer}`;
    if (key === boxKey) return; boxKey = key;
    box.innerHTML = `<div class="prayer-head">${icon('moon')}<b>مواعيد الصلاة النهارده</b><span class="muted">${esc(place().name)}</span></div>
      <div class="prayer-list">${list.map(p => `<div class="${p === next ? 'next' : ''}"><small>${esc(p.name)}</small><b>${fmt(p.at)}</b></div>`).join('')}</div>
      ${settings.prayer ? '' : '<p class="hint">تنبيه الأذان مقفول من الإعدادات.</p>'}`;
  }

  function audio() {
    if (!adhanAudio) {
      const a = adhanAudio = new Audio();
      a.preload = 'auto';
      a.volume = 0.7;
      // offline or blocked: say so, and start with a fresh element next time
      a.addEventListener('error', () => { if (adhanAudio === a) { adhanAudio = null; adhanFailed = true; render(true); } });
      a.src = ADHAN_URL;
    }
    return adhanAudio;
  }
  function stopAdhan() {
    if (adhanAudio && !adhanAudio.paused) adhanAudio.pause();
  }
  function startAdhan() {
    if (!settings.adhanSound) return;
    const a = audio();
    const go = () => {
      // look again: the file may have taken a while to load
      const st = prayerStep();
      if (st?.step !== 'adhan' || !settings.adhanSound || adhanAudio !== a || !a.paused) return;
      const pos = st.into / 1000;
      if (Number.isFinite(a.duration) && pos >= a.duration - 1) return; // it already ended
      try { a.currentTime = pos; } catch {}
      // the browser refused to play without a click: offer a button (a pause right after play is not that)
      a.play().catch(err => { if (err?.name === 'NotAllowedError') { adhanBlocked = true; render(true); } });
    };
    a.readyState >= 1 ? go() : a.addEventListener('loadedmetadata', go, { once: true });
  }

  // ---- the card on your screen
  function html(st, d) {
    const x = `<button class="deen-x" data-d="close" title="اخفي">${icon('x')}</button>`;
    const snd = `<button class="btn small" data-d="sound">${icon(settings.adhanSound ? 'volume-2' : 'volume-x')}${settings.adhanSound ? 'إيقاف الصوت' : 'تشغيل الصوت'}</button>`;
    if (d) return `${x}<div class="deen-kicker">${icon('heart-handshake')}${esc(d.big)}</div>
      <p class="deen-text">${esc(d.text)}</p><p class="deen-sub">${esc(d.sub)}</p>`;
    const { p, step } = st;
    if (step === 'warn') return `${x}<div class="deen-kicker">${icon('bell')}كمان دقيقة أذان ${esc(p.name)} (${fmt(p.at)})</div>
      <p class="deen-sub">الشاشة هتعرض الأذان بعد شوية. لو بتعمل شير سكرين، شاشة الأوضة هتتغطى لحد ما الأذان يخلص وبعدين ترجع زي ما كانت.</p>
      <div class="row gap center">${snd}</div>`;
    if (step === 'adhan') return `${x}<div class="deen-kicker">${icon('megaphone')}حان الآن موعد أذان ${esc(p.name)}</div>
      <p class="deen-text">اللهُ أكبر، اللهُ أكبر</p>
      <p class="deen-sub">رَدِّد مع المؤذن، وبعد الأذان صلِّ على النبي ﷺ</p>
      ${adhanFailed ? '<p class="deen-sub">مقدرناش نشغّل صوت الأذان، اتأكد من النت.</p>' : ''}
      <div class="row gap center">${adhanBlocked && settings.adhanSound ? `<button class="btn small primary" data-d="play">${icon('play')}تشغيل الصوت</button>` : ''}${snd}</div>`;
    if (step === 'dua') return `${x}<div class="deen-kicker">${icon('heart-handshake')}دعاء بعد الأذان</div>
      <p class="deen-text">${esc(DUA.text)}</p><p class="deen-sub">${esc(DUA.sub)}</p>`;
    return `${x}<div class="deen-kicker">${icon('moon')}${esc(BREAK_TOP)}</div>
      <div class="deen-time" dir="ltr">${mmss(st.left)}</div>
      <p class="deen-text small">${esc(BREAK_BOTTOM)}</p>
      <div class="row gap center"><button class="btn small" data-d="close">${icon('x')}اقفل البريك (لو هتعرض أو تشغّل حاجة)</button></div>`;
  }

  // while someone presents on the room screen, the dhikr stays above the heads only,
  // so it never covers the share (the prayer steps still show, they matter more)
  const sharing = () => !!screen?.()?.live().shareBy;

  function render(force) {
    const now = Date.now();
    const st = prayerStep(now), d = st || sharing() ? null : dhikrAt(now);
    const key = st ? `${st.p.key}:${st.step}` : d ? `dhikr:${d.slot}` : null;
    if (!force && key === shownKey) {
      if (st?.step === 'break') { const t = $('.deen-time', card); if (t) t.textContent = mmss(st.left); }
      return;
    }
    shownKey = key;
    if (!key || key === closedKey) { card.hidden = true; return; }
    card.dataset.kind = st ? st.step : d.kind;
    card.innerHTML = html(st, d);
    card.hidden = false;
  }

  card.addEventListener('click', e => {
    const a = e.target.closest('[data-d]')?.dataset.d;
    if (a === 'close') {
      closedKey = shownKey; card.hidden = true;
      // closing the prayer break gives you the room back: the video and the share come back on
      const st = prayerStep();
      if (st?.step === 'break') { released = st.p.key; setHold(false); }
    }
    if (a === 'sound') {
      settings.adhanSound = !settings.adhanSound;
      const st = prayerStep();
      if (!settings.adhanSound) stopAdhan();
      else if (st?.step === 'adhan') startAdhan();
      render(true);
    }
    if (a === 'play') { adhanBlocked = false; const st = prayerStep(); if (st?.step === 'adhan') startAdhan(); render(true); }
  });

  // From the adhan until the prayer break ends (or you close it), the YouTube video and a
  // screen share you are watching go quiet, for you only. Friends' voices stay on.
  function setHold(on) {
    if (on === holding) return;
    holding = on;
    music?.hold(on);
    screen?.()?.hold(on);
  }

  // ---- once a second: move between steps, play sounds once per step
  function tick() {
    const now = Date.now();
    const st = prayerStep(now);
    const stepKey = st ? `${st.p.key}:${st.step}` : null;
    if (stepKey !== lastStep) {
      const prev = lastStep; lastStep = stepKey;
      if (prev?.endsWith(':adhan')) stopAdhan();
      adhanBlocked = false;
      if (st?.step === 'warn') {
        adhanFailed = false;
        if (settings.adhanSound) audio().load(); // fetch it now so it starts on time
        play('ting');
        toast(`كمان دقيقة أذان ${st.p.name}، الشاشة هتعرض الأذان`, { icon: '🔔' });
        systemNotify('7EdTech Lab', `كمان دقيقة أذان ${st.p.name}`);
      } else if (st?.step === 'adhan') {
        startAdhan();
        systemNotify('7EdTech Lab', `حان الآن موعد أذان ${st.p.name}`);
      } else if (st?.step === 'break') {
        play('ting');
        timer?.prayerBreak(st.p.key, st.endsAt); // the shared pomodoro takes the break too, if it is running
      }
    }
    if (st?.step === 'adhan' && adhanAudio && !adhanAudio.paused && st.left < 300) stopAdhan();
    setHold(!!st && st.step !== 'warn' && released !== st.p.key);
    const d = st ? null : dhikrAt(now);
    if (d && d.slot !== lastSlot) { lastSlot = d.slot; if (d.fresh) play('ting'); }
    if (!d) lastSlot = null;
    render(false);
    renderBox(now);
  }
  setInterval(tick, 1000); tick();

  return {
    // what the 3D scene draws: the wall screen and the text above heads
    live() {
      const now = Date.now(), st = prayerStep(now);
      // you closed the prayer break: the wall screen is yours again (to present or play something)
      if (st?.step === 'break' && released === st.p.key) return { deen: null, headDhikr: null };
      if (st) {
        const { p, step } = st;
        const deen = step === 'warn' ? { key: st.p.key + step, kicker: `كمان دقيقة أذان ${p.name}`, text: 'الشاشة هتعرض الأذان', sub: fmt(p.at), strip: `أذان ${p.name} بعد دقيقة` }
          : step === 'adhan' ? { key: st.p.key + step, kicker: `حان الآن موعد أذان ${p.name}`, text: 'اللهُ أكبر، اللهُ أكبر', sub: fmt(p.at), strip: `أذان ${p.name}` }
          : step === 'dua' ? { key: st.p.key + step, kicker: 'دعاء بعد الأذان', text: DUA.text, sub: 'رواه البخاري', strip: 'دعاء بعد الأذان' }
          : { key: st.p.key + step + mmss(st.left), kicker: BREAK_TOP, time: mmss(st.left), sub: BREAK_BOTTOM, strip: `بريك الصلاة ${mmss(st.left)}` };
        // during the break the shared timer is the countdown; the wall shows the break card
        return { deen, headDhikr: step === 'warn' ? `أذان ${p.name} كمان دقيقة` : step === 'adhan' ? `أذان ${p.name}` : null };
      }
      const d = dhikrAt(now);
      if (!d) return { deen: null, headDhikr: null };
      if (sharing()) return { deen: null, headDhikr: d.head };
      return { deen: { key: 'dhikr' + d.slot, kicker: d.big, text: d.text, sub: d.sub, strip: d.head, dhikr: true }, headDhikr: d.head };
    },
  };
}

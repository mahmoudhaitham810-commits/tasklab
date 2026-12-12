// ============================================================
//  install.js: "Install the app" buttons.
//  Chrome, Edge and Samsung Internet fire beforeinstallprompt, so the button
//  opens the browser's own install dialog. iPhone and iPad have no such event,
//  so the button shows the Add to Home Screen steps instead. Every element with
//  [data-install] is an install button; they hide once the app is installed.
// ============================================================
import { $, $$ } from './ui.js';
import { toast } from './notify.js';
import { icon } from './icons.js';

const ua = navigator.userAgent;
// iPadOS 13+ says it is a Mac, so also check for a touch screen
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// apps like Instagram, Facebook and TikTok open links in their own browser, which can't install anything
const inAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|Line\/|musical_ly|TikTok|Snapchat|MicroMessenger/i.test(ua);
const iosBrowser = /CriOS/.test(ua) ? 'chrome' : /FxiOS|EdgiOS|OPiOS/.test(ua) ? 'other' : 'safari';

export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;

let deferred = null; // the saved beforeinstallprompt event

function refresh() {
  const hide = isInstalled();
  $$('[data-install]').forEach(b => (b.hidden = hide));
}

const IOS_STEPS = {
  safari: [
    ['share', 'دوس على زرار <b>المشاركة</b> (مربع طالع منه سهم). في iOS 26 هتلاقيه لما تدوس <b>⋯</b> جنب العنوان تحت.'],
    ['plus', 'انزل في القايمة واختار <b>Add to Home Screen</b> (إضافة إلى الشاشة الرئيسية). لو مش ظاهرة دوس <b>View More</b>.'],
    ['check', 'سيب <b>Open as Web App</b> متعلم لو ظاهر، ودوس <b>Add</b> (إضافة) فوق على اليمين.'],
    ['smartphone', 'هتلاقي لوجو 7EdTech Lab على الشاشة الرئيسية. افتحه من هناك وهيشتغل زي أي تطبيق.'],
  ],
  chrome: [
    ['share', 'دوس على زرار <b>المشاركة</b> اللي فوق جنب العنوان.'],
    ['plus', 'اختار <b>Add to Home Screen</b> (إضافة إلى الشاشة الرئيسية). لو مش ظاهرة دوس <b>View More</b>.'],
    ['check', 'دوس <b>Add</b> (إضافة).'],
    ['smartphone', 'هتلاقي لوجو 7EdTech Lab على الشاشة الرئيسية.'],
  ],
};

function guide() {
  const dlg = $('#install-dlg');
  let html;
  if (inAppBrowser) {
    html = `<p>إنت فاتح الموقع من جوه تطبيق تاني (زي إنستجرام أو فيسبوك)، وده مش بيقدر ينزّل تطبيقات.</p>
      <ol class="steps"><li><i>⋯</i><span>دوس على النقط اللي فوق واختار <b>Open in browser</b> (افتح في المتصفح)${isIOS ? ' أو افتح اللينك في <b>Safari</b>' : ''}.</span></li>
      <li><i>${icon('smartphone')}</i><span>من هناك دوس «نزّل التطبيق» تاني.</span></li></ol>`;
  } else if (isIOS) {
    const steps = IOS_STEPS[iosBrowser] || IOS_STEPS.safari;
    html = (iosBrowser === 'other' ? '<p class="hint">الأسهل إنك تفتح الموقع في <b>Safari</b> وتعمل الخطوات دي.</p>' : '') +
      `<p>الآيفون مبينزلش التطبيق بدوسة واحدة، بس هي ٤ خطوات بسيطة:</p>
      <ol class="steps">${steps.map(([i, t]) => `<li><i>${icon(i)}</i><span>${t}</span></li>`).join('')}</ol>`;
  } else {
    html = `<p>المتصفح ده مبيعرضش زرار التنزيل لوحده. جرّب كده:</p>
      <ol class="steps"><li><i>⋮</i><span>افتح قايمة المتصفح (النقط التلاتة).</span></li>
      <li><i>${icon('smartphone')}</i><span>اختار <b>Install app</b> أو <b>Add to Home screen</b> (تثبيت التطبيق / إضافة للشاشة الرئيسية).</span></li>
      <li><i>${icon('compass')}</i><span>لو مش لاقيها، افتح الموقع من <b>Chrome</b> أو <b>Edge</b>. ولو نزّلته قبل كده هتلاقيه في التطبيقات عندك.</span></li></ol>`;
  }
  $('#install-body').innerHTML = html;
  dlg.showModal();
}

async function install() {
  if (isInstalled()) return;
  if (deferred) {
    const ev = deferred; deferred = null; // a prompt can only be shown once
    try {
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      if (outcome !== 'accepted') toast('تقدر تنزّله في أي وقت من نفس الزرار', { icon: '📲' });
    } catch { guide(); }
    return;
  }
  guide();
}

export function setupInstall() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; refresh(); });
  addEventListener('appinstalled', () => { deferred = null; refresh(); toast('التطبيق نزل! هتلاقي لوجو 7EdTech Lab في التطبيقات عندك', { icon: '🎉', kind: 'green' }); });
  matchMedia('(display-mode: standalone)').addEventListener?.('change', refresh);
  document.addEventListener('click', e => { if (e.target.closest('[data-install]')) { e.preventDefault(); install(); } });
  refresh();
  // the service worker is what makes Chrome offer installing; skip it for local test runs
  if ('serviceWorker' in navigator && !new URLSearchParams(location.search).has('nosw')) {
    const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {});
    if (document.readyState === 'complete') reg(); else addEventListener('load', reg);
  }
}

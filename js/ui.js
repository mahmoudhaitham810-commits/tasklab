// أدوات صغيرة بنستخدمها في كل حتة
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

// مهم جداً: أي نص جاي من حد تاني لازم نعمله escape قبل ما نحطه في HTML
// عشان محدش يقدر يحقن كود (XSS)
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const mmss = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export const uid = () => Math.random().toString(36).slice(2, 10);

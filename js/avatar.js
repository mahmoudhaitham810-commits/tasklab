// ============================================================
//  avatar.js: shrink the photo to 64x64 so it travels fast to everyone
// ============================================================

// crop the biggest centred square and scale it down to a small JPEG (about 3-5 KB)
export function fileToAvatar(file, size = 64) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const m = Math.min(img.width, img.height);
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const c = cv.getContext('2d');
      c.imageSmoothingQuality = 'high';
      c.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(cv.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// no photo: draw a pixel-art face instead (cached: the main loop asks for it every frame)
const defaults = new Map();
export function defaultAvatar(name = '?', color = '#5b8def') {
  const k = name + '|' + color;
  if (!defaults.has(k)) { if (defaults.size > 200) defaults.clear(); defaults.set(k, drawDefault(color)); }
  return defaults.get(k);
}
function drawDefault(color) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = '#e8b48a'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#4a3020'; c.fillRect(0, 0, 64, 18); c.fillRect(0, 18, 8, 10); c.fillRect(56, 18, 8, 10);
  c.fillStyle = '#fff'; c.fillRect(14, 30, 12, 8); c.fillRect(38, 30, 12, 8);
  c.fillStyle = color; c.fillRect(20, 30, 6, 8); c.fillRect(44, 30, 6, 8);
  c.fillStyle = '#b5735a'; c.fillRect(26, 42, 12, 6);
  c.fillStyle = '#7a3b2e'; c.fillRect(20, 50, 24, 5);
  return cv.toDataURL('image/png');
}

const cache = new Map();
export function imageFrom(dataUrl) {
  if (!dataUrl) return null;
  if (cache.has(dataUrl)) return cache.get(dataUrl);
  const img = new Image();
  img.src = dataUrl;
  cache.set(dataUrl, img);
  return img;
}

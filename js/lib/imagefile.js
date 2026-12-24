// Opening pictures and saving them in different formats. Needs a browser.
import { ext } from '../ui.js';

export async function openImage(file, maxSide = 16384) {
  const e = ext(file.name);
  if (/^(heic|heif)$/.test(e) || /heic|heif/.test(file.type)) {
    const { heicTo } = await import('../../vendor/heic-to/heic-to.js');
    try { return await heicTo({ blob: file, type: 'bitmap' }); } catch { throw new Error(`${file.name} could not be opened. It may be damaged or not a real HEIC photo.`); }
  }
  const svg = e === 'svg' || file.type === 'image/svg+xml';
  const url = URL.createObjectURL(svg ? new Blob([await file.arrayBuffer()], { type: 'image/svg+xml' }) : file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    let w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
    if (!svg) return img;
    // An SVG has no pixels of its own, so small ones are drawn large enough to be useful.
    const k = Math.min(maxSide / Math.max(w, h), Math.max(1, 1024 / Math.max(w, h)));
    w = Math.round(w * k); h = Math.round(h * k);
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c;
  } catch { throw new Error(`${file.name} could not be opened. It may be damaged, or your browser may not support this kind of picture.`); } finally { URL.revokeObjectURL(url); }
}
export const dims = (i) => [i.naturalWidth || i.width, i.naturalHeight || i.height];

export function toCanvas(img, { width, height, fill, contain } = {}) {
  const [w, h] = dims(img);
  const W = Math.max(1, Math.round(width || (height ? w * height / h : w))), H = Math.max(1, Math.round(height || (width ? h * width / w : h)));
  if (W > 16384 || H > 16384 || W * H > 268e6) throw new Error(`${W} × ${H} pixels is too large for a browser.`);
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('This picture is too large for your browser. Try a smaller size.');
  if (fill) { x.fillStyle = fill; x.fillRect(0, 0, W, H); }
  x.imageSmoothingQuality = 'high';
  const k = contain ? Math.min(W / w, H / h) : 0;
  if (k) x.drawImage(img, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k); else x.drawImage(img, 0, 0, W, H);
  return c;
}

const native = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (!b ? no(new Error('This picture is too large for your browser. Try a smaller size.')) : b.type !== type ? no(new Error(`Your browser can’t save ${type.split('/')[1].toUpperCase()} pictures. Choose PNG or JPG.`)) : ok(b)), type, q));

export async function encode(c, format, quality = 0.85) {
  if (format === 'png') return native(c, 'image/png');
  if (format === 'jpg') return native(c, 'image/jpeg', quality);
  if (format === 'webp') return native(c, 'image/webp', quality);
  const { width: w, height: h } = c;
  if (format === 'ico') {
    const png = new Uint8Array(await (await native(c, 'image/png')).arrayBuffer());
    const head = new DataView(new ArrayBuffer(22));
    head.setUint16(2, 1, true); head.setUint16(4, 1, true); head.setUint8(6, w % 256); head.setUint8(7, h % 256);
    head.setUint16(10, 1, true); head.setUint16(12, 32, true); head.setUint32(14, png.length, true); head.setUint32(18, 22, true);
    return new Blob([head, png], { type: 'image/x-icon' });
  }
  const { data } = c.getContext('2d').getImageData(0, 0, w, h);
  if (format === 'bmp') {
    const row = Math.ceil(w * 3 / 4) * 4, b = new Uint8Array(54 + row * h), v = new DataView(b.buffer);
    b.set([66, 77]); v.setUint32(2, b.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true); v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
    for (let y = 0; y < h; y++) for (let x = 0, o = 54 + (h - 1 - y) * row, i = y * w * 4; x < w; x++, i += 4, o += 3) { b[o] = data[i + 2]; b[o + 1] = data[i + 1]; b[o + 2] = data[i]; }
    return new Blob([b], { type: 'image/bmp' });
  }
  const { GIFEncoder, quantize, applyPalette } = await import('../../vendor/gifenc/gifenc.esm.js');
  let clear = false; for (let i = 3; i < data.length; i += 4) if (data[i] < 128) { clear = true; break; }
  const mode = clear ? 'rgba4444' : 'rgb565', pal = quantize(data, 256, { format: mode, oneBitAlpha: clear });
  const t = clear ? pal.findIndex((p) => p[3] === 0) : -1;
  const g = GIFEncoder(); g.writeFrame(applyPalette(data, pal, mode), w, h, { palette: pal, transparent: t >= 0, transparentIndex: Math.max(0, t) }); g.finish();
  return new Blob([g.bytes()], { type: 'image/gif' });
}

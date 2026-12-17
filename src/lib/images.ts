// تصغير صور المعاملات على الجهاز قبل حفظها، حتى لا تثقل الذاكرة والنسخة الاحتياطية.
// لا يُرسل شيء إلى أي خدمة: كل المعالجة داخل المتصفح.

const MAX_SIDE = 1800;
const QUALITY = 0.82;

async function decode(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; done: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { img: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    } catch {
      // نكمل بالطريقة الثانية
    }
  }
  const url = URL.createObjectURL(file);
  const el = new Image();
  el.src = url;
  await el.decode();
  return { img: el, w: el.naturalWidth, h: el.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/** يُرجع صورة JPEG مصغّرة، أو الملف كما هو إن لم يكن صورة أو كان صغيرًا أصلًا. */
export async function prepareImage(file: File): Promise<{ blob: Blob; name: string }> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)) return { blob: file, name: file.name };
  try {
    const { img, w, h, done } = await decode(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    if (scale === 1 && file.size < 700 * 1024 && /jpeg/i.test(file.type)) {
      done();
      return { blob: file, name: file.name };
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    done();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', QUALITY));
    if (!blob || blob.size >= file.size) return { blob: file, name: file.name };
    const base = file.name.replace(/\.[^.]+$/, '') || 'صورة';
    return { blob, name: base + '.jpg' };
  } catch {
    return { blob: file, name: file.name };
  }
}

export const isImage = (mime: string) => mime.startsWith('image/');
export const isPdf = (mime: string) => mime === 'application/pdf';

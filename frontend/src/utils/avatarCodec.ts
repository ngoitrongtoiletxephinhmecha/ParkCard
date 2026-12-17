export function compressPortrait(source: CanvasImageSource, width: number, height: number) {
  const side = Math.min(width, height);
  if (!side) throw new Error('Chưa có khung hình.');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 112, 112);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, 112, 112);
  for (let quality = 94; quality >= 10; quality -= 4) {
    const data = canvas.toDataURL('image/jpeg', quality / 100);
    if (avatarSize(data) < 5632) return data;
  }
  throw new Error('Ảnh quá chi tiết. Hãy thử ảnh khác.');
}

export const avatarSize = (url: string) => (url ? atob(url.split(',')[1]).length : 0);

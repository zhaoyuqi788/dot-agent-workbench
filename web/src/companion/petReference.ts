export async function petReference(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw Error('请选择 12 MB 以内的 JPG、PNG 或 WebP 图片。');
  }
  const image = await createImageBitmap(file).catch(() => {
    throw Error('图片无法读取，请重新选择。');
  });
  try {
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw Error('无法读取参考图。');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/webp', 0.82);
    if (!url.startsWith('data:image/webp;base64,') || url.length > 1400000)
      throw Error('参考图过大，请缩小图片后重试。');
    return url;
  } finally {
    image.close();
  }
}

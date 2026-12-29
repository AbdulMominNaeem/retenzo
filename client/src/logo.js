// Resizes any uploaded image to a small square PNG.
export async function toLogo(file) {
  const image = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 320 });
  const scale = Math.min(320 / image.width, 320 / image.height);
  canvas.getContext('2d').drawImage(image, (320 - image.width * scale) / 2, (320 - image.height * scale) / 2, image.width * scale, image.height * scale);
  return canvas.toDataURL('image/png');
}

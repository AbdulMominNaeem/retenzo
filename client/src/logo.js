// Resizes any uploaded image to a small square PNG.
export async function toLogo(file) {
  const image = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 320 });
  const scale = Math.min(320 / image.width, 320 / image.height);
  canvas.getContext('2d').drawImage(image, (320 - image.width * scale) / 2, (320 - image.height * scale) / 2, image.width * scale, image.height * scale);
  return canvas.toDataURL('image/png');
}

// A product photo, cropped square and kept small enough to send with the menu.
export async function toPhoto(file) {
  const image = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const side = Math.min(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 256, 256);
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL('image/jpeg', 0.82);
}

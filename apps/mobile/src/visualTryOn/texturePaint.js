// Source coordinates are always normalized against the immutable, oriented image.
export function compositePhoto(context, photo, placement, edits, baseColour = '#576273') {
  const size = context.canvas.width;
  context.fillStyle = baseColour;
  context.fillRect(0, 0, size, size);
  if (!photo) return;
  const crop = edits.crop;
  context.save();
  context.translate(size / 2 + placement.x * size, size / 2 + placement.y * size);
  context.rotate(placement.rotation);
  const factor =
    Math.min(size / (photo.width * crop.width), size / (photo.height * crop.height)) *
    placement.scale;
  context.scale(factor, factor);
  context.translate(
    -(crop.x + crop.width / 2) * photo.width,
    -(crop.y + crop.height / 2) * photo.height,
  );
  context.beginPath();
  context.rect(
    crop.x * photo.width,
    crop.y * photo.height,
    crop.width * photo.width,
    crop.height * photo.height,
  );
  context.clip();
  if (edits.polygon.length >= 3) {
    context.beginPath();
    edits.polygon.forEach((p, i) =>
      i
        ? context.lineTo(p.x * photo.width, p.y * photo.height)
        : context.moveTo(p.x * photo.width, p.y * photo.height),
    );
    context.closePath();
    context.clip('evenodd');
  }
  context.drawImage(photo, 0, 0);
  context.restore();
}

import { photoPanels, panelPhotoProblem } from './panelPhoto';
/** Compose only manually assigned front regions. Never mirror a sleeve or paint unseen backs. */
export function paintPanelAtlas(context, image, metadata, layout, mapping, baseColour = '#537277') {
  const problem = panelPhotoProblem(mapping, metadata, layout);
  if (problem) throw Error(problem);
  const size = context.canvas.width;
  if (size !== context.canvas.height || size > 1024 || size < 64)
    throw Error('Unsupported panel atlas size');
  context.fillStyle = baseColour;
  context.fillRect(0, 0, size, size);
  const patch = document.createElement('canvas');
  patch.width = patch.height = size;
  const p = patch.getContext('2d');
  if (!p) throw Error('Panel canvas unavailable');
  const observed = [];
  const path = (points) => {
    context.beginPath();
    points.forEach((v, i) =>
      (i ? context.lineTo : context.moveTo).call(context, v.x * size, v.y * size),
    );
    context.closePath();
  };
  try {
    for (const id of photoPanels) {
      const assigned = mapping.panels[id];
      if (!assigned) continue;
      // Map this manually selected crop onto a unit panel before the explicit
      // quad warp. Unlike the legacy whole-dress painter, no contain-letterbox
      // or implicit sleeve reuse is applied. Shape/print distortion needs review.
      const crop = assigned.edits.crop,
        place = assigned.placement;
      p.fillStyle = baseColour;
      p.fillRect(0, 0, size, size);
      p.save();
      p.translate(size / 2 + place.x * size, size / 2 + place.y * size);
      p.rotate(place.rotation);
      p.scale(place.scale, place.scale);
      p.translate(-size / 2, -size / 2);
      p.scale(size / (image.width * crop.width), size / (image.height * crop.height));
      p.translate(-crop.x * image.width, -crop.y * image.height);
      p.beginPath();
      p.rect(
        crop.x * image.width,
        crop.y * image.height,
        crop.width * image.width,
        crop.height * image.height,
      );
      p.clip();
      p.beginPath();
      assigned.edits.polygon.forEach((v, i) =>
        (i ? p.lineTo : p.moveTo).call(p, v.x * image.width, v.y * image.height),
      );
      p.closePath();
      p.clip('evenodd');
      p.drawImage(image, 0, 0);
      p.restore();
      const region = layout.regions[id],
        q = region.quad.map((v) => ({ x: v.x * size, y: v.y * size }));
      context.save();
      path(region.clip);
      context.clip();
      for (const ids of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const [A, B, C] = ids.map((i) => q[i]);
        context.save();
        context.beginPath();
        context.moveTo(A.x, A.y);
        context.lineTo(B.x, B.y);
        context.lineTo(C.x, C.y);
        context.closePath();
        context.clip();
        if (ids[1] === 1)
          context.transform(
            (B.x - A.x) / size,
            (B.y - A.y) / size,
            (C.x - B.x) / size,
            (C.y - B.y) / size,
            A.x,
            A.y,
          );
        else
          context.transform(
            (B.x - C.x) / size,
            (B.y - C.y) / size,
            (C.x - A.x) / size,
            (C.y - A.y) / size,
            A.x,
            A.y,
          );
        context.drawImage(patch, 0, 0);
        context.restore();
      }
      context.restore();
      observed.push(id);
    }
  } finally {
    patch.width = patch.height = 1;
  }
  return {
    observedPanels: observed,
    unassignedPanels: photoPanels.filter((p) => !observed.includes(p)),
    back: 'plain-unobserved',
    method: 'manual-masked-two-triangle-front-panel-warp',
  };
}

import * as THREE from 'three';
import template from '../visualTryOn/template.generated.json';
import { validPhotoData, validPlacement } from '../visualTryOn/model';
import { emptyPhotoEdits, validEdits } from '../visualTryOn/photo';
import { compositePhoto } from '../visualTryOn/texturePaint';
import { adaptVisualScene } from './visualAdaptation';

export async function addVisualGarment({ body, loader, config, render, avatarGeometry }) {
  const bytes = Uint8Array.from(atob(template.base64), (c) => c.charCodeAt(0));
  const garment = await loader.parseAsync(bytes.buffer, '');
  adaptVisualScene(garment.scene, avatarGeometry);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Texture canvas unavailable');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  const baseColour = '#576273';
  let photo,
    revision = 0,
    disposed = false;
  function paint(placement, edits) {
    compositePhoto(context, photo, placement, edits, baseColour);
    texture.needsUpdate = true;
    render();
  }
  garment.scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.material.color.set(baseColour);
    if (mesh.material.name === 'Photo_front') {
      mesh.material.color.set('#ffffff');
      mesh.material.map = texture;
    }
  });
  body.add(garment.scene);
  async function update(data) {
    if (
      disposed ||
      !data ||
      !Number.isInteger(data.revision) ||
      data.revision <= revision ||
      !validPlacement(data.placement) ||
      (data.edits !== undefined && !validEdits(data.edits)) ||
      (data.photo !== null && !validPhotoData(data.photo))
    )
      return;
    const current = (revision = data.revision);
    if (data.photo === null) photo = undefined;
    else if (data.photo !== photo?.src) {
      const next = new Image();
      await new Promise((resolve, reject) => {
        next.onload = resolve;
        next.onerror = reject;
        next.src = data.photo;
      });
      if (disposed || current !== revision) return;
      if (next.width * next.height > 4_194_304 || next.width > 2048 || next.height > 2048)
        throw new Error('Photo dimensions exceed the local preview limit');
      photo = next;
    }
    paint(data.placement, data.edits ?? emptyPhotoEdits);
    window.ReactNativeWebView?.postMessage(
      JSON.stringify({ type: 'visual-applied', revision: current }),
    );
    parent.postMessage({ visualApplied: current }, '*');
  }
  window.visualTryOnUpdate = (data) => {
    void update(data).catch(() => {
      if (disposed) return;
      window.ReactNativeWebView?.postMessage('error');
      parent.postMessage({ guideError: true }, '*');
    });
  };
  await update(config);
  return () => {
    disposed = true;
    delete window.visualTryOnUpdate;
    revision++;
    photo = undefined;
    texture.dispose();
    canvas.width = canvas.height = 1;
  };
}

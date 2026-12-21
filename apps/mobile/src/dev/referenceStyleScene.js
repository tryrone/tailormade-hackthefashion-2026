// Dev-only inspection bundle; never replaces the normal avatar scene.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { auditAuthoredSurface } from '../../../../scripts/authored-surface-audit.mjs';
import { paintPanelAtlas } from '../visualTryOn/panelPaint';
import { validPhotoData } from '../visualTryOn/model';
import { validMetadata } from '../visualTryOn/photo';
import { inspectWardrobeLayering } from '../body3d/wardrobeLayering';
let releaseTrial = () => {};
async function run() {
  // srcDoc/WebView scripts can run in <head> before an implicit body exists.
  if (!document.body)
    await new Promise((resolve) =>
      document.addEventListener('DOMContentLoaded', resolve, { once: true }),
    );
  const c = window.referenceStyleConfig;
  if (!c || c.enabled !== false || c.body?.enabled !== false || c.asset?.enabled !== false)
    throw Error('Candidate inspection configuration required');
  if (
    c.selection &&
    (c.selection.bodyHash !== c.body.geometryHash ||
      c.selection.topHash !== c.asset.assetHash ||
      c.asset.bodyHash !== c.body.geometryHash ||
      c.asset.bodyId !== c.selection.bodyId ||
      Boolean(c.selection.bottomHash) !== Boolean(c.underlay))
  )
    throw Error('Incompatible family selection identity');
  const decode = (base64, limit) => {
    if (typeof base64 !== 'string' || base64.length > limit * 1.4) throw Error('Asset limit');
    return Uint8Array.from(atob(base64), (v) => v.charCodeAt(0));
  };
  const p = new Float32Array(decode(c.body.positions, 200000).buffer),
    index = new Uint16Array(decode(c.body.indices, 200000).buffer);
  if (
    p.length !== 40140 ||
    index.length !== 80268 ||
    !p.every(Number.isFinite) ||
    index.some((i) => i >= p.length / 3)
  )
    throw Error('Unexpected frozen body');
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.BufferAttribute(p, 3));
  body.setIndex(new THREE.BufferAttribute(index, 1));
  body.computeVertexNormals();
  releaseTrial = () => body.dispose();
  window.referenceBodyBefore = { positions: Array.from(p), indices: Array.from(index) };
  const bytes = decode(c.asset.base64, 1000000),
    asset = await new GLTFLoader().parseAsync(bytes.buffer, '');
  const meshes = [];
  asset.scene.updateMatrixWorld(true);
  asset.scene.traverse((m) => {
    if (m.isMesh) {
      if (!m.matrixWorld.equals(new THREE.Matrix4())) throw Error('Unexpected garment transform');
      meshes.push(m);
    }
  });
  if (meshes.length !== 2) throw Error('Unexpected garment panels');
  const positions = meshes[0].geometry.attributes.position,
    ids = meshes.flatMap((m) => Array.from(m.geometry.index.array));
  if (
    meshes.some(
      (m) => !m.geometry.attributes.position.array.every((v, i) => v === positions.array[i]),
    )
  )
    throw Error('Panel positions differ');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', positions);
  g.setIndex(ids);
  const audit = auditAuthoredSurface(g, body);
  g.dispose();
  if (audit.status !== 'geometric-gates-passed-candidate-only')
    throw Error('Export failed preserved actual-body gates');
  let underlay = null,
    layering = null;
  if (c.underlay) {
    if (
      !c.selection ||
      c.underlay.enabled !== false ||
      c.selection.bottomId !== c.underlay.id ||
      c.selection.bottomHash !== c.underlay.assetHash ||
      c.underlay.bodyHash !== c.body.geometryHash ||
      c.underlay.bodyId !== c.selection.bodyId
    )
      throw Error('Incompatible trouser pair identity');
    const binary = decode(c.underlay.base64, 1000000);
    underlay = await new GLTFLoader().parseAsync(binary.buffer, '');
    const parts = [];
    underlay.scene.updateMatrixWorld(true);
    underlay.scene.traverse((m) => {
      if (m.isMesh) {
        if (!m.matrixWorld.equals(new THREE.Matrix4())) throw Error('Unexpected trouser transform');
        parts.push(m);
      }
    });
    if (parts.length !== 2) throw Error('Unexpected trouser panels');
    const combined = new THREE.BufferGeometry();
    combined.setAttribute('position', parts[0].geometry.attributes.position);
    combined.setIndex(parts.flatMap((m) => Array.from(m.geometry.index.array)));
    const checked = auditAuthoredSurface(combined, body);
    combined.dispose();
    if (
      checked.unassessed ||
      Object.values(checked.intersections).some(Boolean) ||
      checked.minimumLocalSignedMetres < -0.0015
    )
      throw Error('Export failed preserved trouser body gates');
    layering = inspectWardrobeLayering(asset.scene, underlay.scene);
    if (layering.status !== 'geometric-gates-passed')
      throw Error('Export failed preserved pair gates');
  }
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.style.touchAction = 'none';
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f0efeb');
  const root = new THREE.Group();
  scene.add(root);
  root.add(
    new THREE.Mesh(body, new THREE.MeshStandardMaterial({ color: '#bfc1c3', roughness: 0.85 })),
  );
  root.add(asset.scene);
  if (underlay) {
    underlay.scene.traverse((m) => {
      if (m.isMesh) m.material.color.set('#59616e');
    });
    root.add(underlay.scene);
  }
  asset.scene.traverse((m) => {
    if (m.isMesh) m.material.color.set('#537277');
  });
  let panelTexture,
    panelReport = null,
    disposed = false;
  releaseTrial = () => {
    if (disposed) return;
    disposed = true;
    renderer.dispose();
    panelTexture?.dispose();
    if (window.referencePanelAtlas)
      window.referencePanelAtlas.width = window.referencePanelAtlas.height = 1;
    scene.traverse((m) => {
      m.geometry?.dispose();
      m.material?.dispose();
    });
    renderer.domElement.remove();
  };
  addEventListener('pagehide', () => releaseTrial(), { once: true });
  if (c.photo || c.mapping) {
    if (
      !c.photo ||
      !c.mapping ||
      !validPhotoData(c.photo.data) ||
      !validMetadata(c.photo.metadata) ||
      c.asset.panelLayout?.assetHash !== c.asset.assetHash
    )
      throw Error('Incompatible panel photo identity');
    if (!c.photo.data.startsWith('data:image/png;base64,')) throw Error('Normalized PNG required');
    const header = Uint8Array.from(atob(c.photo.data.slice(22, 66)), (v) => v.charCodeAt(0));
    if (
      header.length < 24 ||
      ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => header[i] === v) ||
      String.fromCharCode(...header.slice(12, 16)) !== 'IHDR'
    )
      throw Error('Invalid normalized PNG');
    const dimensions = new DataView(header.buffer);
    if (
      dimensions.getUint32(16) !== c.photo.metadata.width ||
      dimensions.getUint32(20) !== c.photo.metadata.height
    )
      throw Error('Normalized PNG dimensions changed');
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = c.photo.data;
    });
    if (disposed) return;
    if (image.width !== c.photo.metadata.width || image.height !== c.photo.metadata.height)
      throw Error('Normalized photo frame changed');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Photo atlas unavailable');
    panelReport = paintPanelAtlas(ctx, image, c.photo.metadata, c.asset.panelLayout, c.mapping);
    panelTexture = new THREE.CanvasTexture(canvas);
    panelTexture.flipY = false;
    panelTexture.colorSpace = THREE.SRGBColorSpace;
    asset.scene.traverse((m) => {
      if (m.isMesh && m.material.name === 'Photo_front') {
        m.material.map = panelTexture;
        m.material.color.set('#ffffff');
        m.material.needsUpdate = true;
      }
    });
    window.referencePanelAtlas = canvas;
  }
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777b80, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2.8);
  light.position.set(-2, 4, 3);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 30);
  camera.position.set(0, 1, 3.9);
  camera.lookAt(0, 1, 0);
  if (c.selection) {
    const box = new THREE.Box3().setFromObject(root),
      size = box.getSize(new THREE.Vector3()),
      center = box.getCenter(new THREE.Vector3()),
      vertical = THREE.MathUtils.degToRad(camera.fov),
      horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect),
      radius = Math.max(
        ...[box.min.x, box.max.x].flatMap((x) =>
          [box.min.z, box.max.z].map((z) => Math.hypot(x, z)),
        ),
      ),
      distance =
        Math.max(
          size.y / (2 * Math.tan(vertical / 2)) + radius,
          radius / Math.sin(horizontal / 2),
        ) * 1.08;
    camera.position.set(0, center.y, distance);
    camera.lookAt(0, center.y, 0);
  }
  const render = () => renderer.render(scene, camera);
  window.rotateReferenceTrial = (r) => {
    root.rotation.y = r;
    render();
    if (c.selection) {
      const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
        point = new THREE.Vector3();
      root.traverse((m) => {
        if (!m.isMesh) return;
        const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          point.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).project(camera);
          bounds.minX = Math.min(bounds.minX, point.x);
          bounds.maxX = Math.max(bounds.maxX, point.x);
          bounds.minY = Math.min(bounds.minY, point.y);
          bounds.maxY = Math.max(bounds.maxY, point.y);
        }
      });
      window.referenceFrameBounds = bounds;
    }
  };
  let x = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    x = e.clientX;
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (x === null) return;
    root.rotation.y += (e.clientX - x) * 0.01;
    x = e.clientX;
    render();
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    renderer.domElement.addEventListener(event, () => {
      x = null;
    });
  render();
  window.referenceStyleResult = {
    status: 'ready-candidate-only',
    audit,
    panelReport,
    layering,
    materials: meshes.map((m) => ({ name: m.material.name, mapped: !!m.material.map })),
    bodyUnchanged: p.every((v, i) => v === window.referenceBodyBefore.positions[i]),
  };
  window.ReactNativeWebView?.postMessage('ready');
  parent.postMessage({ guideReady: true }, '*');
}
run().catch((e) => {
  releaseTrial();
  window.referenceStyleResult = { status: 'error', reason: e.message };
  window.ReactNativeWebView?.postMessage('error');
  parent.postMessage({ guideError: true }, '*');
});

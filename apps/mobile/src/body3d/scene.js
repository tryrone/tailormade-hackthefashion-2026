import * as THREE from 'three';
import model from './model.json';
import { shapeAndDress } from './outfit';
import { illustrativeShapePositions } from './illustrativeShape';
import { illustrativeMasculineShapePositions } from './illustrativeMasculineShape';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addVisualGarment } from './visualGarment';
// The measurement guide stays generic; outfit previews use local measurement-based shaping.
const config = window.guideConfig;
async function main() {
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    if (config.captureAvatar === true) renderer.setClearColor(0xf0efeb, 1);
    document.body.appendChild(renderer.domElement);
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
    camera.position.set(0, 1.07, 4.1);
    camera.lookAt(0, 1.07, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x777b80, 2.0));
    const light = new THREE.DirectionalLight(0xffffff, 2.8);
    light.position.set(-2, 4, 3);
    scene.add(light);
    const body = new THREE.Group();
    scene.add(body);
    body.rotation.y = (config.back ? Math.PI : 0) + (config.rotation || 0);
    const skin = new THREE.MeshStandardMaterial({
      color: 0xbfc1c3,
      roughness: 0.65,
      metalness: 0.05,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: config.guideAccent ?? 0xb4472a,
      emissive: config.guideAccent ?? 0xb4472a,
      emissiveIntensity: 0.2,
    });
    // A saved garment belongs to its immutable body snapshot. A stale display
    // preference must never put it on a different body model.
    const form = config.preview?.form ?? config.form;
    if (form !== 'feminine' && form !== 'masculine') throw new Error('Body model is required.');
    const female = form === 'feminine';
    document.body.dataset.guideForm = form;
    const geometry = new THREE.BufferGeometry();
    // Presets must never alter a measurement snapshot or any ordinary guide mesh.
    if (config.preview && config.stockModelCapture) throw new Error('Conflicting body modes.');
    const shape =
      config.stockModelCapture === true ? (config.illustrativeShape ?? 'standard') : 'standard';
    const positions =
      config.stockModelCapture === true
        ? female
          ? illustrativeShapePositions(model.female, shape)
          : illustrativeMasculineShapePositions(model.male, shape)
        : female
          ? model.female
          : model.male;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(model.indices);
    geometry.computeVertexNormals();
    const mannequin = new THREE.Mesh(geometry, skin);
    body.add(mannequin);
    if (config.preview)
      shapeAndDress(
        geometry,
        config.preview,
        body,
        Boolean(config.referenceGarment || config.visualTryOn || config.captureAvatar),
      );
    // Provider frames show an opaque fitted base layer, never a bare mannequin.
    // Color the existing shaped mesh only; do not change measurements or other renderers.
    if (config.providerCapture === true && config.captureAvatar === true) {
      const source = model[female ? 'female' : 'male'];
      const pixels = new Float32Array(source.length);
      const base = new THREE.Color(0x8b796f);
      const tee = new THREE.Color(0x8696ae);
      const leggings = new THREE.Color(0x27344e);
      const shoes = new THREE.Color(0x66666b);
      for (let i = 0; i < source.length; i += 3) {
        const x = Math.abs(source[i]),
          y = source[i + 1];
        const color =
          y < 0.12
            ? shoes
            : y < 1.23 && x < 0.31
              ? leggings
              : y > 1.17 && y < 1.77 && x < 0.4
                ? tee
                : base;
        pixels.set([color.r, color.g, color.b], i);
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(pixels, 3));
      skin.color.set(0xffffff);
      skin.vertexColors = true;
    }
    let disposeVisual, removeVisualBridge;
    let wardrobeTexture, wardrobeCanvas;
    if (config.visualTryOn) {
      const manager = new THREE.LoadingManager();
      manager.setURLModifier((url) => {
        if (!url.startsWith('blob:') && !url.startsWith('data:'))
          throw new Error('External template resources forbidden');
        return url;
      });
      disposeVisual = await addVisualGarment({
        body,
        loader: new GLTFLoader(manager),
        config: config.visualTryOn,
        avatarGeometry: geometry,
        render,
      });
    }
    if (config.referenceGarment) {
      const bytes = Uint8Array.from(atob(config.referenceGarment.base64), (c) => c.charCodeAt(0));
      const manager = new THREE.LoadingManager();
      manager.setURLModifier((url) => {
        if (!url.startsWith('blob:') && !url.startsWith('data:'))
          throw new Error('External garment resources are forbidden.');
        return url;
      });
      const garment = await new GLTFLoader(manager).parseAsync(bytes.buffer, '');
      if (config.wardrobeUVGrid) {
        wardrobeCanvas = document.createElement('canvas');
        wardrobeCanvas.width = wardrobeCanvas.height = 512;
        const context = wardrobeCanvas.getContext('2d');
        for (let row = 0; row < 8; row++)
          for (let column = 0; column < 8; column++) {
            context.fillStyle = (row + column) % 2 ? '#cf596a' : '#f5e5b5';
            context.fillRect(column * 64, row * 64, 64, 64);
          }
        context.fillStyle = '#111111';
        context.font = 'bold 42px sans-serif';
        context.fillText('FRONT', (512 - context.measureText('FRONT').width) / 2, 52);
        wardrobeTexture = new THREE.CanvasTexture(wardrobeCanvas);
        wardrobeTexture.flipY = false;
        wardrobeTexture.colorSpace = THREE.SRGBColorSpace;
      }
      garment.scene.traverse((mesh) => {
        if (!mesh.isMesh) return;
        if (wardrobeTexture && mesh.material.name === 'Photo_front') {
          mesh.material.map = wardrobeTexture;
          mesh.material.color.set('#ffffff');
        }
        mesh.morphTargetInfluences?.fill(0);
        for (const [name, weight] of Object.entries(config.referenceGarment.weights)) {
          const index = mesh.morphTargetDictionary?.[name];
          if (index !== undefined) mesh.morphTargetInfluences[index] = weight;
        }
        mesh.frustumCulled = false;
      });
      body.add(garment.scene);
    }
    const fill = new THREE.DirectionalLight(0xdce4f0, 1.2);
    fill.position.set(3, 2, -3);
    scene.add(fill);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 64),
      new THREE.MeshBasicMaterial({ color: 0xdfe1e3, transparent: true, opacity: 0.45 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.008;
    scene.add(floor);
    // Guide anchors correspond to the real model, including limbs and back lengths.
    const anchors = {
      height: [0.65, 1.03, 0, 0.012, 1.02],
      neck: [0, 1.82, 0.04, 0.08, 0.09],
      chest: [0, 1.58, 0.04, 0.24, 0.16],
      waist: [0, 1.34, 0.04, 0.19, 0.14],
      abdomen: [0, 1.24, 0.04, 0.21, 0.15],
      hip: [0, 1.12, 0.02, 0.25, 0.17],
      shoulder: [0, 1.7, 0.1, 0.29, 0.02],
      back: [0, 1.52, -0.12, 0.015, 0.22],
      sleeve: [0.4, 1.44, 0.08, 0.02, 0.32],
      upperArm: [0.33, 1.56, 0.02, 0.085, 0.085],
      wrist: [0.51, 1.19, 0.06, 0.045, 0.05],
      thigh: [0.13, 0.85, 0.04, 0.13, 0.14],
      knee: [0.13, 0.57, 0.04, 0.08, 0.08],
      calf: [0.13, 0.38, 0.02, 0.085, 0.09],
      ankle: [0.13, 0.12, 0, 0.05, 0.055],
      inseam: [0.025, 0.57, 0.12, 0.012, 0.43],
      outseam: [0.25, 0.61, 0.1, 0.012, 0.5],
      crotch: [0, 1.0, 0.17, 0.025, 0.1],
      foot: [0.13, 0.035, 0.09, 0.07, 0.16],
    };
    // Fit torso tapes to this form's actual cross-section, excluding the arms.
    for (const key of ['chest', 'waist', 'abdomen', 'hip']) {
      const anchor = anchors[key],
        positions = geometry.attributes.position;
      const slice = [];
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i),
          y = positions.getY(i),
          z = positions.getZ(i);
        if (Math.abs(y - anchor[1]) < 0.015 && Math.abs(x) < 0.27) slice.push([x, z]);
      }
      if (slice.length) {
        const minZ = Math.min(...slice.map((p) => p[1])),
          maxZ = Math.max(...slice.map((p) => p[1]));
        anchor[2] = (minZ + maxZ) / 2;
        anchor[3] = Math.max(...slice.map((p) => Math.abs(p[0]))) + 0.012;
        anchor[4] = (maxZ - minZ) / 2 + 0.012;
      }
    }
    const [x, y, z, rx, rz] = anchors[config.selected] || anchors.waist;
    const lengths = ['height', 'shoulder', 'back', 'sleeve', 'inseam', 'outseam', 'crotch'];
    let tape;
    if (lengths.includes(config.selected)) {
      const horizontal = config.selected === 'shoulder';
      tape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, horizontal ? rx * 2 : rz * 2, 12),
        accent,
      );
      if (horizontal) tape.rotation.z = Math.PI / 2;
      tape.position.set(x, y, z);
      body.add(tape);
    } else {
      tape = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 8, 64), accent);
      tape.rotation.x = Math.PI / 2;
      tape.scale.set(rx, rz, 0.38);
      tape.position.set(x, y, z);
      body.add(tape);
    }
    // Stock visual captures are illustrations, never measurement guides.
    if (config.preview || config.stockModelCapture === true) {
      tape.visible = false;
      camera.position.z /= config.zoom || 1;
    }
    let previewDistance = 4.1;
    const pointers = new Map();
    let pinchDistance = 0;
    let dragging = false,
      lastX = 0,
      raf;
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.onpointerdown = (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      pinchDistance = 0;
      dragging = true;
      lastX = e.clientX;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    renderer.domElement.onpointermove = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (config.preview && pointers.size === 2) {
        const [a, b] = [...pointers.values()],
          distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinchDistance)
          camera.position.z = THREE.MathUtils.clamp(
            (camera.position.z * pinchDistance) / Math.max(1, distance),
            previewDistance / 1.5,
            previewDistance * 1.25,
          );
        pinchDistance = distance;
        render();
        return;
      }
      if (dragging) {
        body.rotation.y += (e.clientX - lastX) * 0.014;
        lastX = e.clientX;
        render();
      }
    };
    renderer.domElement.onpointerup = (e) => {
      pointers.delete(e.pointerId);
      pinchDistance = 0;
      dragging = false;
    };
    renderer.domElement.onpointercancel = (e) => {
      pointers.delete(e.pointerId);
      pinchDistance = 0;
      dragging = false;
    };
    function render() {
      renderer.render(scene, camera);
    }
    function frameCamera(aspect) {
      camera.aspect = aspect;
      if (config.preview) {
        const rotation = body.rotation.y;
        body.rotation.y = 0;
        const bounds = new THREE.Box3().setFromObject(body),
          size = bounds.getSize(new THREE.Vector3());
        body.rotation.y = rotation;
        const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        previewDistance =
          Math.max(
            size.y / (2 * tangent),
            Math.max(size.x, size.z) / (2 * tangent * camera.aspect),
          ) * 1.12;
        camera.position.set(
          0,
          (bounds.min.y + bounds.max.y) / 2,
          previewDistance / (config.zoom || 1),
        );
        camera.lookAt(0, (bounds.min.y + bounds.max.y) / 2, 0);
      }
      camera.updateProjectionMatrix();
    }
    const resize = () => {
      const w = Math.max(1, innerWidth),
        h = Math.max(1, innerHeight);
      renderer.setSize(w, h);
      frameCamera(w / h);
      render();
      document.body.dataset.guideState = w > 1 && h > 1 ? 'ready' : 'loading';
    };
    addEventListener('resize', resize);
    const observer = new ResizeObserver(resize);
    observer.observe(document.documentElement);
    resize();
    requestAnimationFrame(resize);
    if (config.visualTryOn) {
      const controls = (data) => {
        if (data?.type === 'visual-edit') window.visualTryOnUpdate?.(data.value);
        if (
          data?.type === 'visual-camera' &&
          Number.isFinite(data.rotation) &&
          Number.isFinite(data.zoom)
        ) {
          body.rotation.y = data.rotation;
          camera.position.z = previewDistance / THREE.MathUtils.clamp(data.zoom, 0.8, 1.5);
          render();
        }
      };
      window.visualTryOnCommand = controls;
      const listener = (e) => {
        if (e.source === parent) controls(e.data);
      };
      addEventListener('message', listener);
      removeVisualBridge = () => removeEventListener('message', listener);
    }
    const tapeScale = tape.scale.clone();
    // Rotation is opt-in for measurement guides only. Outfit/capture paths stay unchanged.
    let autoRotate = config.autoRotate;
    const canRotate = config.autoRotate !== undefined;
    const rotates = () => autoRotate === true && !config.preview && !config.stockModelCapture;
    const animated = () =>
      !config.reduced && !config.preview && !config.stockModelCapture && autoRotate !== false;
    let previousFrame = 0,
      inViewport = true;
    function animate(now) {
      raf = undefined;
      if (!animated() || document.hidden || !inViewport) return;
      raf = requestAnimationFrame(animate);
      // Cap drawing at 30fps and avoid catching up after an interruption.
      if (now - previousFrame < 1000 / 30) return;
      const delta = previousFrame ? Math.min((now - previousFrame) / 1000, 0.1) : 0;
      previousFrame = now;
      if (rotates() && !dragging) body.rotation.y += delta * 0.22;
      const t = now / 1000;
      tape.scale.copy(tapeScale).multiplyScalar(1 + Math.max(0, Math.sin(t * 1.5)) * 0.04);
      tape.material.emissiveIntensity = 0.15 + (Math.sin(t * 2) + 1) * 0.18;
      render();
    }
    const motionVisibility = () => {
      cancelAnimationFrame(raf);
      raf = undefined;
      previousFrame = 0;
      document.body.dataset.guideMotion =
        animated() && rotates() && !document.hidden && inViewport ? 'rotating' : 'paused';
      if (animated() && !document.hidden && inViewport) raf = requestAnimationFrame(animate);
    };
    const viewportObserver =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([entry]) => {
            inViewport = entry.isIntersecting;
            motionVisibility();
          })
        : undefined;
    viewportObserver?.observe(renderer.domElement);
    document.addEventListener('visibilitychange', motionVisibility);
    motionVisibility();
    let lastViewRevision = -1,
      lastTurns = 0;
    const guideControls = (value) => {
      if (
        !canRotate ||
        config.preview ||
        config.stockModelCapture ||
        typeof value?.paused !== 'boolean' ||
        typeof value.back !== 'boolean' ||
        !Number.isSafeInteger(value.turns) ||
        !Number.isSafeInteger(value.viewRevision)
      )
        return;
      if (lastViewRevision !== value.viewRevision) {
        body.rotation.y = value.back ? Math.PI : 0;
        lastViewRevision = value.viewRevision;
        lastTurns = value.turns;
      }
      body.rotation.y += ((value.turns - lastTurns) * Math.PI) / 2;
      lastTurns = value.turns;
      autoRotate = !value.paused;
      motionVisibility();
      render();
    };
    const guideListener = (event) => {
      if (event.source === parent && event.data?.type === 'measurement-guide-controls')
        guideControls(event.data.value);
    };
    if (canRotate) {
      window.measurementGuideCommand = guideControls;
      addEventListener('message', guideListener);
    }
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      window.ReactNativeWebView?.postMessage('error');
      parent.postMessage({ guideError: true }, '*');
    });
    window.addEventListener('pagehide', () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      viewportObserver?.disconnect();
      document.removeEventListener('visibilitychange', motionVisibility);
      removeEventListener('message', guideListener);
      delete window.measurementGuideCommand;
      removeEventListener('resize', resize);
      renderer.dispose();
      disposeVisual?.();
      wardrobeTexture?.dispose();
      if (wardrobeCanvas) wardrobeCanvas.width = wardrobeCanvas.height = 1;
      removeVisualBridge?.();
      delete window.visualTryOnCommand;
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.material && o.material !== skin && o.material !== accent) o.material.dispose();
      });
      skin.dispose();
      accent.dispose();
    });
    // Opt-in capture of this exact shaped scene. Render synchronously before readback;
    // ordinary measurement and 3D garment flows retain their existing behavior.
    if (config.captureAvatar === true) {
      requestAnimationFrame(() => {
        try {
          let png;
          if (config.providerCapture === true) {
            // Do not send a screenshot of the small landscape UI preview. Frame
            // the same full-body avatar at a fixed portrait resolution.
            const pixelRatio = renderer.getPixelRatio();
            try {
              renderer.setPixelRatio(1);
              renderer.setSize(768, 1152, false);
              frameCamera(768 / 1152);
              render();
              png = renderer.domElement.toDataURL('image/png');
            } finally {
              renderer.setPixelRatio(pixelRatio);
              resize();
            }
          } else {
            render();
            png = renderer.domElement.toDataURL('image/png');
          }
          const limit = config.providerCapture === true ? 2000060 : 5600000;
          if (png.length > limit) throw new Error('Snapshot exceeds budget');
          window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'avatar-snapshot', png }));
        } catch {
          window.ReactNativeWebView?.postMessage('error');
        }
      });
    }
    window.ReactNativeWebView?.postMessage('ready');
    parent.postMessage({ guideReady: true }, '*');
  } catch (e) {
    if (e?.name === 'VisualAdaptationUnsupported') {
      document.body.dataset.guideState = 'unsupported';
      window.ReactNativeWebView?.postMessage('unsupported-body');
      parent.postMessage({ guideUnsupported: true }, '*');
    } else {
      window.ReactNativeWebView?.postMessage('error');
      parent.postMessage({ guideError: true }, '*');
    }
  }
}
void main();

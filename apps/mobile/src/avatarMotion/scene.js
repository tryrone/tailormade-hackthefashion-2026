import * as THREE from 'three';
import { createMotionRig, applyMotion, motionModesFor } from './rig';
const config = window.avatarMotionConfig;
const stage = document.querySelector('#stage'),
  status = document.querySelector('#status'),
  play = document.querySelector('#play'),
  stop = document.querySelector('#stop'),
  choice = document.querySelector('#motion'),
  adult = document.querySelector('#adult');
let renderer,
  rig,
  disposed = false,
  animation = 0,
  elapsed = 0,
  last = 0,
  playing = false,
  paused = false;
if (config?.nativeControls === true) document.querySelector('.controls').hidden = true;
function publishState() {
  if (!window.ReactNativeWebView) return;
  window.ReactNativeWebView.postMessage(
    JSON.stringify({
      type: 'avatar-motion-state',
      version: 1,
      supported: stage.dataset.state === 'ready',
      mode: choice.value || (config?.form === 'feminine' ? 'dance' : 'walk'),
      angle: Number(document.querySelector('#view').value),
      adult: adult.checked,
      playing,
      paused,
      disabled: play.disabled,
      status: status.textContent.slice(0, 180),
    }),
  );
}
function notify(error = false) {
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(error ? 'error' : 'ready');
  else parent.postMessage(error ? { guideError: true } : { guideReady: true }, '*');
  publishState();
}
function fallback(reason) {
  playing = false;
  paused = false;
  cancelAnimationFrame(animation);
  stage.dataset.state = 'fallback';
  const canvas = stage.querySelector('canvas');
  if (canvas) canvas.hidden = true;
  document.querySelector('#fallback').hidden = false;
  status.textContent = reason + ' Static placeholder shown. Your outfit image is unchanged.';
  play.disabled = true;
  stop.disabled = true;
  choice.disabled = true;
  notify(); // Fallback is a handled, readable result, not a failed image capture.
}
try {
  if (
    config?.version !== 1 ||
    !['feminine', 'masculine'].includes(config.form) ||
    config.stockAdultModel !== true
  )
    throw Error('Invalid adult model configuration');
  if (
    Object.keys(config).some(
      (key) =>
        ![
          'version',
          'form',
          'shape',
          'stockAdultModel',
          'reducedMotion',
          'nativeControls',
        ].includes(key),
    )
  )
    throw Error('Motion cannot accept measurements or image data');
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = config.reducedMotion === true || media.matches;
  rig = createMotionRig(config.form, config.shape);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.setClearColor('#eeece6', 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
  const body = new THREE.Group();
  body.add(rig.mesh);
  scene.add(body);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x849099, 2.2));
  const key = new THREE.DirectionalLight(0xfff4e7, 3);
  key.position.set(-2, 4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc5d3ed, 2);
  rim.position.set(2, 3, -3);
  scene.add(rim);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1.05, 64),
    new THREE.MeshBasicMaterial({ color: 0xdedbd3 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.005;
  scene.add(floor);
  const render = () => {
    if (!disposed) renderer.render(scene, camera);
  };
  const resize = () => {
    const w = Math.max(1, stage.clientWidth),
      h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.position.set(0, 1.08, Math.max(4.2, 2.8 / camera.aspect));
    camera.lookAt(0, 1.07, 0);
    camera.updateProjectionMatrix();
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  const modeLabel = () => choice.options[choice.selectedIndex].text;
  function reset(message = 'Stopped. Neutral model restored.') {
    playing = false;
    paused = false;
    cancelAnimationFrame(animation);
    elapsed = 0;
    last = 0;
    applyMotion(rig, 'still', 0);
    stage.dataset.playing = 'false';
    stage.dataset.elapsed = '0';
    play.textContent = 'Play';
    status.textContent = message;
    render();
  }
  function availability() {
    if (!motionModesFor(config.form).length) {
      play.disabled = true;
      stop.disabled = true;
      choice.disabled = true;
      status.textContent = 'No approved motion is available for this model.';
      return;
    }
    const gated = choice.value === 'dance' && !adult.checked;
    play.disabled = reduced || gated || document.hidden;
    if (reduced)
      status.textContent =
        'Reduced motion is on. The model stays still; you can change its viewing angle.';
    else if (gated) status.textContent = 'Enable the optional adult dance, then select Play.';
    else status.textContent = 'Ready. Select Play to preview ' + modeLabel().toLowerCase() + '.';
  }
  function tick(now) {
    if (!playing || disposed) return;
    if (last && now - last < 1000 / 30) {
      animation = requestAnimationFrame(tick);
      return;
    }
    elapsed += last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    applyMotion(rig, choice.value, elapsed);
    render();
    stage.dataset.elapsed = String(elapsed);
    // Bounded authored-motion preview.
    if (elapsed >= 8) {
      reset('Preview finished. Select Play to replay.');
      return;
    }
    animation = requestAnimationFrame(tick);
  }
  for (const mode of motionModesFor(config.form)) {
    const option = document.createElement('option');
    option.value = mode;
    option.textContent = mode === 'dance' ? 'Dance' : 'Walk (in place)';
    choice.appendChild(option);
  }
  if (config.form !== 'feminine') document.querySelector('#adult-label').hidden = true;
  play.addEventListener('click', () => {
    if (
      !motionModesFor(config.form).length ||
      reduced ||
      document.hidden ||
      (choice.value === 'dance' && !adult.checked) ||
      disposed
    )
      return;
    if (playing) {
      playing = false;
      paused = true;
      cancelAnimationFrame(animation);
      last = 0;
      stage.dataset.playing = 'false';
      play.textContent = 'Resume';
      status.textContent = 'Paused. Select Resume or Stop.';
      return;
    }
    playing = true;
    paused = false;
    last = 0;
    stage.dataset.playing = 'true';
    play.textContent = 'Pause';
    status.textContent = modeLabel() + ' · licensed authored motion, local visual-only';
    animation = requestAnimationFrame(tick);
  });
  stop.addEventListener('click', () => {
    reset();
    availability();
  });
  choice.addEventListener('change', () => {
    reset();
    availability();
  });
  adult.addEventListener('change', () => {
    reset();
    availability();
  });
  document.querySelector('#view').addEventListener('change', (event) => {
    body.rotation.y = Number(event.target.value);
    render();
  });
  const onVisibility = () => {
    if (document.hidden) {
      reset('Paused while the app is in the background. Select Play to restart.');
      play.disabled = true;
    } else availability();
  };
  document.addEventListener('visibilitychange', onVisibility);
  const onReduced = () => {
    reduced = config.reducedMotion === true || media.matches;
    reset();
    availability();
  };
  media.addEventListener('change', onReduced);
  // Local, validated UI commands only. No capture, uploads or account actions.
  window.avatarMotionCommand = (command) => {
    if (disposed || stage.dataset.state !== 'ready' || !command || typeof command !== 'object')
      return false;
    if (command.type === 'play') play.click();
    else if (command.type === 'stop') stop.click();
    else if (command.type === 'mode' && motionModesFor(config.form).includes(command.value)) {
      choice.value = command.value;
      choice.dispatchEvent(new Event('change'));
    } else if (command.type === 'adult' && typeof command.value === 'boolean') {
      adult.checked = command.value;
      adult.dispatchEvent(new Event('change'));
    } else if (command.type === 'view' && [0, 0.7, Math.PI / 2, Math.PI].includes(command.value)) {
      const view = document.querySelector('#view');
      view.value = String(command.value);
      view.dispatchEvent(new Event('change'));
    } else return false;
    publishState();
    return true;
  };
  const stateObserver = new MutationObserver(publishState);
  stateObserver.observe(status, { childList: true, subtree: true });
  stateObserver.observe(play, { childList: true, attributes: true, attributeFilter: ['disabled'] });
  stateObserver.observe(stage, {
    attributes: true,
    attributeFilter: ['data-playing', 'data-state'],
  });
  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    fallback('3D motion became unavailable.');
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    playing = false;
    paused = false;
    cancelAnimationFrame(animation);
    observer.disconnect();
    stateObserver.disconnect();
    delete window.avatarMotionCommand;
    media.removeEventListener('change', onReduced);
    document.removeEventListener('visibilitychange', onVisibility);
    rig.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    renderer.dispose();
  }
  window.addEventListener('pagehide', dispose, { once: true });
  stage.dataset.state = 'ready';
  stage.dataset.form = config.form;
  stage.dataset.shape = config.shape;
  stage.dataset.playing = 'false';
  stage.dataset.elapsed = '0';
  resize();
  availability();
  notify();
} catch {
  rig?.dispose();
  renderer?.dispose();
  fallback('3D motion is unavailable on this device.');
}

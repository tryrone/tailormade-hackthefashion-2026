import * as THREE from 'three';
import { validateMeasurements, missingMeasurements } from '@tailormade/core';
import { adaptVisualScene } from './visualAdaptation';
function unsupported(message) {
  const error = new Error(message);
  error.name = 'VisualAdaptationUnsupported';
  return error;
}
export function adaptWardrobeCandidate(scene, targetGeometry, sourceSnapshot, targetSnapshot) {
  if (
    sourceSnapshot.form !== 'masculine' ||
    targetSnapshot.form !== sourceSnapshot.form ||
    targetSnapshot.model !== sourceSnapshot.model ||
    targetSnapshot.model !== 'hm08-shaped-v1'
  )
    throw unsupported('This candidate requires its explicit masculine source body');
  if (
    validateMeasurements(targetSnapshot.measurements).length ||
    missingMeasurements(targetSnapshot.measurements, 'matching_set').length
  )
    throw unsupported('Complete valid candidate-body measurements are required');
  for (const [key, value] of Object.entries(sourceSnapshot.measurements)) {
    const target = targetSnapshot.measurements[key];
    if (!Number.isFinite(target) || target / value < 0.85 || target / value > 1.15)
      throw unsupported('Candidate body exceeds the provisional 15 percent adaptation envelope');
  }
  // Own fixtures use identity groups with transformed decorative mesh nodes.
  // Bake those nodes before adapting so buttons follow the same world-space body.
  scene.updateMatrixWorld(true);
  if (!scene.matrixWorld.equals(new THREE.Matrix4()))
    throw unsupported('Candidate root transform requires a reviewed binding');
  const cache = new Map();
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    for (let parent = mesh.parent; parent && parent !== scene; parent = parent.parent)
      if (!parent.matrix.equals(new THREE.Matrix4()))
        throw unsupported('Nested transformed candidate groups require a reviewed binding');
    const source = mesh.geometry,
      identity = mesh.matrixWorld.elements.join(','),
      key = source.attributes.position.array;
    if (!cache.has(key)) cache.set(key, new Map());
    const transforms = cache.get(key);
    if (!transforms.has(identity)) {
      const baked = source.clone().applyMatrix4(mesh.matrixWorld);
      transforms.set(identity, {
        position: baked.attributes.position,
        normal: baked.attributes.normal,
      });
      baked.dispose();
    }
    mesh.geometry = source.clone();
    const attributes = transforms.get(identity);
    mesh.geometry.setAttribute('position', attributes.position);
    mesh.geometry.setAttribute('normal', attributes.normal);
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.updateMatrix();
  });
  scene.updateMatrixWorld(true);
  // Same bounded clearance and bidirectional intersection gates as the dress.
  adaptVisualScene(scene, targetGeometry, sourceSnapshot, {
    averagedFaces: true,
    alternatingRepairs: true,
    rejectSelfCrossings: true,
  });
  return scene.userData.visualClearance;
}

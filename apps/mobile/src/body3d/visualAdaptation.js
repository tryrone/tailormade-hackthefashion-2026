import * as THREE from 'three';
import model from './model.json';
import { shapeAndDress } from './outfit';
import { visualTrialBody } from '../visualTryOn/model';
import { correctVisualClearance, bodySurface } from './visualClearance';
const cell = 0.08;
function unsupported(message) {
  const error = new Error(message);
  error.name = 'VisualAdaptationUnsupported';
  return error;
}
function key(x, y, z) {
  return `${x},${y},${z}`;
}
export function shapedVisualBody(snapshot) {
  const geometry = new THREE.BufferGeometry();
  const positions =
    snapshot.form === 'masculine' ? model.male : snapshot.form === 'feminine' ? model.female : null;
  if (!positions) throw unsupported('Unsupported explicit body form');
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(model.indices);
  shapeAndDress(geometry, snapshot, new THREE.Group(), true);
  return geometry;
}
export function visualDeformation(targetGeometry, sourceSnapshot = visualTrialBody) {
  const source = shapedVisualBody(sourceSnapshot),
    from = source.attributes.position,
    to = targetGeometry.attributes.position;
  if (
    from.count !== to.count ||
    targetGeometry.index.count !== source.index.count ||
    !targetGeometry.index.array.every((value, i) => value === source.index.array[i])
  )
    throw unsupported('Avatar topology mismatch');
  if (from.array.every((value, i) => value === to.array[i]))
    return { deform: (positions) => new Float32Array(positions), dispose: () => source.dispose() };
  const grid = new Map();
  for (let i = 0; i < from.count; i++) {
    const k = key(
      Math.floor(from.getX(i) / cell),
      Math.floor(from.getY(i) / cell),
      Math.floor(from.getZ(i) / cell),
    );
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  // Smooth body-displacement field sampled on a cached lattice. A hard nearest-vertex
  // switch can tear the apparent centre seam when left/right legs move differently.
  const lattice = new Map(),
    spacing = 0.06,
    sigma = 0.09;
  function sample(ix, iy, iz) {
    const cacheKey = key(ix, iy, iz);
    if (lattice.has(cacheKey)) return lattice.get(cacheKey);
    const x = ix * spacing,
      y = iy * spacing,
      z = iz * spacing;
    const gx = Math.floor(x / cell),
      gy = Math.floor(y / cell),
      gz = Math.floor(z / cell);
    let delta = [0, 0, 0],
      weights = 0,
      closest = Infinity;
    for (const radius of [4, 6]) {
      delta = [0, 0, 0];
      weights = 0;
      const reach = radius * cell,
        reachSquared = reach * reach;
      for (let dx = -radius; dx <= radius; dx++)
        for (let dy = -radius; dy <= radius; dy++)
          for (let dz = -radius; dz <= radius; dz++) {
            for (const i of grid.get(key(gx + dx, gy + dy, gz + dz)) ?? []) {
              const d2 =
                (x - from.getX(i)) ** 2 + (y - from.getY(i)) ** 2 + (z - from.getZ(i)) ** 2;
              closest = Math.min(closest, d2);
              if (d2 >= reachSquared) continue;
              const weight = Math.exp(-d2 / (2 * sigma * sigma)) * (1 - d2 / reachSquared) ** 2;
              weights += weight;
              delta[0] += (to.getX(i) - from.getX(i)) * weight;
              delta[1] += (to.getY(i) - from.getY(i)) * weight;
              delta[2] += (to.getZ(i) - from.getZ(i)) * weight;
            }
          }
      if (weights > 1e-8) break;
    }
    if (!weights || closest > 0.42 ** 2)
      throw unsupported('Template lies outside supported avatar adaptation');
    const value = delta.map((v) => v / weights);
    lattice.set(cacheKey, value);
    return value;
  }
  function deform(positions) {
    const result = new Float32Array(positions.length);
    for (let p = 0; p < positions.length; p += 3) {
      const point = [positions[p], positions[p + 1], positions[p + 2]],
        base = point.map((v) => Math.floor(v / spacing)),
        fraction = point.map((v, i) => v / spacing - base[i]);
      const delta = [0, 0, 0];
      for (let dx = 0; dx <= 1; dx++)
        for (let dy = 0; dy <= 1; dy++)
          for (let dz = 0; dz <= 1; dz++) {
            const weight =
              (dx ? fraction[0] : 1 - fraction[0]) *
              (dy ? fraction[1] : 1 - fraction[1]) *
              (dz ? fraction[2] : 1 - fraction[2]);
            const value = sample(base[0] + dx, base[1] + dy, base[2] + dz);
            for (let axis = 0; axis < 3; axis++) delta[axis] += value[axis] * weight;
          }
      if (delta.some((v) => !Number.isFinite(v)) || Math.hypot(...delta) > 0.38)
        throw unsupported('Body change exceeds local visual adaptation limits');
      for (let axis = 0; axis < 3; axis++) result[p + axis] = point[axis] + delta[axis];
    }
    return result;
  }
  return { deform, dispose: () => source.dispose() };
}
export function adaptVisualScene(
  scene,
  targetGeometry,
  sourceSnapshot = visualTrialBody,
  clearanceOptions = {},
) {
  scene.userData.visualClearanceGroups = [];
  scene.userData.visualIntersectionGroups = [];
  const deformation = visualDeformation(targetGeometry, sourceSnapshot),
    groups = new Map();
  try {
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const original = mesh.geometry,
        positions = original.attributes.position.array;
      if (!groups.has(positions)) groups.set(positions, []);
      groups.get(positions).push(mesh);
    });
    for (const [positions, meshes] of groups) {
      const indices = meshes.flatMap((mesh) => Array.from(mesh.geometry.index.array));
      const clearance = correctVisualClearance(
        deformation.deform(positions),
        indices,
        targetGeometry,
        clearanceOptions,
      );
      const adapted = clearance.positions;
      scene.userData.visualClearance = clearance.report;
      scene.userData.visualClearanceGroups.push(clearance.report);
      if (clearance.report.penetrating)
        throw unsupported('Residual sampled clipping exceeds this template’s visual limits');
      const combined = new THREE.BufferGeometry();
      combined.setAttribute('position', new THREE.BufferAttribute(adapted, 3));
      combined.setIndex(indices);
      const intersections = {
        garmentEdgesThroughBody: bodySurface(targetGeometry).edgeCrossings(adapted, indices),
        bodyEdgesThroughGarment: bodySurface(combined).edgeCrossings(
          targetGeometry.attributes.position.array,
          targetGeometry.index.array,
        ),
      };
      if (clearanceOptions.rejectSelfCrossings)
        intersections.selfEdgesThroughGarment = bodySurface(combined).selfCrossings();
      scene.userData.visualIntersections = intersections;
      scene.userData.visualIntersectionGroups.push(intersections);
      if (
        intersections.garmentEdgesThroughBody ||
        intersections.bodyEdgesThroughGarment ||
        intersections.selfEdgesThroughGarment
      ) {
        combined.dispose();
        throw unsupported('Unresolved body/garment or garment self intersections');
      }
      combined.computeVertexNormals();
      for (const mesh of meshes) {
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.setAttribute('position', combined.attributes.position);
        mesh.geometry.setAttribute('normal', combined.attributes.normal);
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
      }
      combined.dispose();
    }
  } finally {
    deformation.dispose();
  }
}

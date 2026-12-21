import * as THREE from 'three';
import { bodySurface } from './visualClearance';

function combined(scene) {
  const positions = [],
    indices = [];
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const p = mesh.geometry.attributes.position,
      index = mesh.geometry.index;
    if (
      !p ||
      p.itemSize !== 3 ||
      !index ||
      positions.length / 3 + p.count > 50000 ||
      indices.length + index.count > 300000 ||
      index.count % 3 !== 0 ||
      mesh.isSkinnedMesh ||
      (mesh.geometry.morphAttributes.position?.length &&
        mesh.morphTargetInfluences?.some((v) => v !== 0))
    )
      throw Error('Unsupported layering geometry');
    const offset = positions.length / 3,
      v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      if (!v.toArray().every((value) => Number.isFinite(value) && Math.abs(value) <= 100))
        throw Error('Unsupported layering coordinates');
      positions.push(...v.toArray());
    }
    for (const id of index.array) {
      if (!Number.isInteger(id) || id < 0 || id >= p.count)
        throw Error('Invalid layering triangle index');
      indices.push(id + offset);
    }
  });
  if (!indices.length) throw Error('Layering requires nonempty indexed garments');
  let gridWork = 0;
  for (let i = 0; i < indices.length; i += 3) {
    let cells = 1;
    for (let a = 0; a < 3; a++) {
      const values = [0, 1, 2].map((n) => positions[indices[i + n] * 3 + a]);
      cells *= Math.ceil((Math.max(...values) - Math.min(...values)) / 0.06) + 2;
    }
    gridWork += cells;
    if (cells > 4096 || gridWork > 1000000) throw Error('Unsupported layering spatial budget');
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  return geometry;
}

/** Diagnostic only: outer top over inner trousers. Does not grant registry approval.
 * Checks transverse crossings and local outer vertex/face gap in their shared
 * height range. It is not a complete coplanar, containment or self-contact proof.
 */
export function inspectWardrobeLayering(outerScene, innerScene) {
  const outer = combined(outerScene);
  let inner;
  try {
    inner = combined(innerScene);
    const outerSurface = bodySurface(outer),
      innerSurface = bodySurface(inner),
      p = outer.attributes.position.array,
      indices = outer.index.array,
      overlapMin = Math.max(outer.boundingBox.min.y, inner.boundingBox.min.y),
      overlapMax = Math.min(outer.boundingBox.max.y, inner.boundingBox.max.y),
      minimumGapMetres = 0.004;
    let samples = 0,
      insufficientGap = 0,
      minimumObservedGapMetres = null;
    const sample = (x, y, z) => {
      if (y < overlapMin || y > overlapMax) return;
      const contact = innerSurface(x, y, z);
      if (!contact || contact.distance >= 0.035) return;
      samples++;
      minimumObservedGapMetres = Math.min(minimumObservedGapMetres ?? Infinity, contact.signed);
      if (contact.signed < minimumGapMetres) insufficientGap++;
    };
    for (let i = 0; i < p.length; i += 3) sample(p[i], p[i + 1], p[i + 2]);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3,
        b = indices[i + 1] * 3,
        c = indices[i + 2] * 3;
      sample(
        (p[a] + p[b] + p[c]) / 3,
        (p[a + 1] + p[b + 1] + p[c + 1]) / 3,
        (p[a + 2] + p[b + 2] + p[c + 2]) / 3,
      );
    }
    const outerEdgesThroughInner = innerSurface.edgeCrossings(p, indices),
      innerEdgesThroughOuter = outerSurface.edgeCrossings(
        inner.attributes.position.array,
        inner.index.array,
      );
    const issues = [];
    if (overlapMax <= overlapMin) issues.push('no-overlapping-height');
    if (!samples) issues.push('no-local-gap-samples');
    return {
      status:
        outerEdgesThroughInner || innerEdgesThroughOuter || insufficientGap || issues.length
          ? 'unsupported'
          : 'geometric-gates-passed',
      outerEdgesThroughInner,
      innerEdgesThroughOuter,
      insufficientGap,
      samples,
      minimumGapMetres,
      minimumObservedGapMetres,
      overlappingHeightMetres: Math.max(0, overlapMax - overlapMin),
      customerApproved: false,
      issues,
      scope:
        'Transverse intersections and local sampled outer-layer gap only; excludes full coplanar, containment and self-intersection proof',
    };
  } finally {
    outer.dispose();
    inner?.dispose();
  }
}

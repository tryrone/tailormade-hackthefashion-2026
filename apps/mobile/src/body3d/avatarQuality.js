import * as THREE from 'three';
import { bodySurface } from './visualClearance';

// Read-only diagnostic. It neither repairs the avatar nor authorizes a garment.
export function inspectAvatarRegion(geometry, region) {
  const p = geometry.attributes.position,
    indices = geometry.index?.array;
  if (
    !p ||
    p.itemSize !== 3 ||
    p.isInterleavedBufferAttribute ||
    !indices?.length ||
    indices.length % 3 ||
    !p.array.every(Number.isFinite) ||
    indices.some((id) => !Number.isInteger(id) || id < 0 || id >= p.count)
  )
    throw Error('Unsupported avatar diagnostic geometry');
  let minY = Infinity,
    maxY = -Infinity;
  for (let i = 0; i < p.count; i++) {
    minY = Math.min(minY, p.getY(i));
    maxY = Math.max(maxY, p.getY(i));
  }
  const height = maxY - minY,
    selected = [],
    edges = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const ids = [indices[i], indices[i + 1], indices[i + 2]],
      x = ids.reduce((s, id) => s + p.getX(id), 0) / 3,
      y = ids.reduce((s, id) => s + p.getY(id), 0) / 3;
    if (
      y < minY + height * region.minY ||
      y > minY + height * region.maxY ||
      Math.abs(x) < height * region.minX ||
      Math.abs(x) > height * region.maxX
    )
      continue;
    selected.push(...ids);
    for (let j = 0; j < 3; j++) {
      const a = ids[j],
        b = ids[(j + 1) % 3],
        key = [Math.min(a, b), Math.max(a, b)].join(',');
      if (!edges.has(key)) edges.set(key, [a, b]);
    }
  }
  const surface = bodySurface(geometry),
    crossings = surface.edgeCrossings(p.array, selected, true),
    witnesses = [],
    point = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    weights = new THREE.Vector3(),
    nearest = new THREE.Vector3(),
    line = new THREE.Line3(u, v),
    triangle = new THREE.Triangle(a, b, c);
  for (const hit of surface.lastCrossings) {
    if (witnesses.length >= 8) break;
    const targetIds = [0, 1, 2].map((n) => indices[hit.face * 3 + n]);
    a.fromBufferAttribute(p, targetIds[0]);
    b.fromBufferAttribute(p, targetIds[1]);
    c.fromBufferAttribute(p, targetIds[2]);
    point.fromArray(hit.point);
    triangle.getNormal(normal);
    triangle.getBarycoord(point, weights);
    // Strict face-interior evidence excludes boundary/tangential contact.
    if (Math.min(weights.x, weights.y, weights.z) <= 1e-5) continue;
    for (const [i, j] of edges.values()) {
      if (targetIds.includes(i) || targetIds.includes(j)) continue;
      u.fromBufferAttribute(p, i);
      v.fromBufferAttribute(p, j);
      line.closestPointToPoint(point, true, nearest);
      if (nearest.distanceTo(point) > 1e-7) continue;
      const du = normal.dot(u.clone().sub(a)),
        dv = normal.dot(v.clone().sub(a));
      if (du * dv >= 0 || Math.min(Math.abs(du), Math.abs(dv)) < 1e-5) continue;
      witnesses.push({
        sourceEdge: [i, j],
        targetFace: hit.face,
        signedPlaneDistancesMetres: [du, dv],
        minimumBarycentricWeight: Math.min(weights.x, weights.y, weights.z),
      });
      break;
    }
  }
  return {
    region: region.name,
    testedFaces: selected.length / 3,
    nonAdjacentCrossings: crossings,
    strictInteriorWitnesses: witnesses,
    status: !selected.length
      ? 'unassessed-empty-region'
      : witnesses.length
        ? 'crossings-confirmed'
        : crossings
          ? 'contacts-unconfirmed'
          : 'no-transverse-crossings-detected',
    scope:
      'Selected source edges against all body triangles; excludes adjacent/coplanar self contact and is not a complete body-quality certificate',
  };
}

export function inspectAvatarQuality(geometry) {
  return [
    { name: 'upper-lateral-torso-and-arm', minY: 0.63, maxY: 0.91, minX: 0.08, maxX: 0.3 },
    { name: 'hips-and-crotch', minY: 0.35, maxY: 0.65, minX: 0, maxX: 0.25 },
  ].map((region) => inspectAvatarRegion(geometry, region));
}

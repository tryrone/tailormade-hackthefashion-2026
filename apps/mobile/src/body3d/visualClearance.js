import * as THREE from 'three';
const cell = 0.06;
const key = (x, y, z) => `${x},${y},${z}`;
// Local signed-distance proxy against real body triangles. This is not cloth simulation.
export function bodySurface(geometry) {
  const positions = geometry.attributes.position,
    index = geometry.index.array,
    grid = new Map(),
    triangles = [];
  for (let i = 0; i < index.length; i += 3) {
    const vertices = [0, 1, 2].map((n) =>
      new THREE.Vector3().fromBufferAttribute(positions, index[i + n]),
    );
    const triangle = new THREE.Triangle(...vertices),
      normal = triangle.getNormal(new THREE.Vector3());
    if (normal.lengthSq() < 0.5) continue;
    const id =
      triangles.push({
        triangle,
        normal,
        originalFace: i / 3,
        minX: Math.min(...vertices.map((v) => v.x)),
        maxX: Math.max(...vertices.map((v) => v.x)),
        minY: Math.min(...vertices.map((v) => v.y)),
        maxY: Math.max(...vertices.map((v) => v.y)),
        minZ: Math.min(...vertices.map((v) => v.z)),
        maxZ: Math.max(...vertices.map((v) => v.z)),
      }) - 1;
    const min = [0, 1, 2].map((axis) =>
      Math.floor(Math.min(...vertices.map((v) => v.getComponent(axis))) / cell),
    );
    const max = [0, 1, 2].map((axis) =>
      Math.floor(Math.max(...vertices.map((v) => v.getComponent(axis))) / cell),
    );
    for (let x = min[0]; x <= max[0]; x++)
      for (let y = min[1]; y <= max[1]; y++)
        for (let z = min[2]; z <= max[2]; z++) {
          const k = key(x, y, z);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(id);
        }
  }
  const candidates = new Map();
  const closest = new THREE.Vector3(),
    point = new THREE.Vector3();
  const query = (x, y, z) => {
    point.set(x, y, z);
    const gx = Math.floor(x / cell),
      gy = Math.floor(y / cell),
      gz = Math.floor(z / cell),
      cacheKey = key(gx, gy, gz);
    if (!candidates.has(cacheKey)) {
      const ids = new Set();
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++)
            for (const id of grid.get(key(gx + dx, gy + dy, gz + dz)) ?? []) ids.add(id);
      candidates.set(cacheKey, [...ids]);
    }
    let best = 0.06 ** 2,
      bestId = -1,
      bestX = 0,
      bestY = 0,
      bestZ = 0;
    for (const id of candidates.get(cacheKey)) {
      const face = triangles[id];
      const bx = Math.max(face.minX - x, 0, x - face.maxX),
        by = Math.max(face.minY - y, 0, y - face.maxY),
        bz = Math.max(face.minZ - z, 0, z - face.maxZ);
      // AABB distance is a lower bound: skip only triangles that cannot improve the exact nearest result.
      if (bx * bx + by * by + bz * bz > best + 1e-15) continue;
      face.triangle.closestPointToPoint(point, closest);
      const d2 = point.distanceToSquared(closest);
      if (d2 < best) {
        best = d2;
        bestId = id;
        bestX = closest.x;
        bestY = closest.y;
        bestZ = closest.z;
      }
    }
    const normal = bestId < 0 ? undefined : triangles[bestId].normal;
    const found = normal
      ? {
          distance: Math.sqrt(best),
          signed: (x - bestX) * normal.x + (y - bestY) * normal.y + (z - bestZ) * normal.z,
          point: new THREE.Vector3(bestX, bestY, bestZ),
          normal,
          face: bestId,
        }
      : undefined;
    return found;
  };
  query.edgeCrossings = (points, edges, self = false) => {
    const seenEdges = new Set(),
      visited = new Int32Array(triangles.length),
      ray = new THREE.Ray(),
      start = new THREE.Vector3(),
      end = new THREE.Vector3(),
      hit = new THREE.Vector3();
    query.lastCrossings = [];
    let count = 0,
      stamp = 0;
    for (let n = 0; n < edges.length; n += 3)
      for (const [a, b] of [
        [edges[n], edges[n + 1]],
        [edges[n + 1], edges[n + 2]],
        [edges[n + 2], edges[n]],
      ]) {
        const edgeKey = Math.min(a, b) * (points.length / 3) + Math.max(a, b);
        if (seenEdges.has(edgeKey)) continue;
        seenEdges.add(edgeKey);
        start.fromArray(points, a * 3);
        end.fromArray(points, b * 3);
        const length = start.distanceTo(end);
        if (length < 1e-7) continue;
        ray.set(start, end.clone().sub(start).divideScalar(length));
        stamp++;
        let crossed = false;
        const min = [0, 1, 2].map((axis) =>
          Math.floor(Math.min(start.getComponent(axis), end.getComponent(axis)) / cell),
        );
        const max = [0, 1, 2].map((axis) =>
          Math.floor(Math.max(start.getComponent(axis), end.getComponent(axis)) / cell),
        );
        for (let x = min[0]; x <= max[0] && !crossed; x++)
          for (let y = min[1]; y <= max[1] && !crossed; y++)
            for (let z = min[2]; z <= max[2] && !crossed; z++)
              for (const id of grid.get(key(x, y, z)) ?? []) {
                if (visited[id] === stamp) continue;
                visited[id] = stamp;
                const face = triangles[id],
                  padding = 1e-9;
                if (self) {
                  const f = face.originalFace * 3;
                  // Incident faces may share this edge/vertex. Those contacts
                  // are mesh connectivity, not transverse non-adjacent crossings.
                  if (
                    index[f] === a ||
                    index[f + 1] === a ||
                    index[f + 2] === a ||
                    index[f] === b ||
                    index[f + 1] === b ||
                    index[f + 2] === b ||
                    Math.abs(ray.direction.dot(face.normal)) < 1e-8
                  )
                    continue;
                }
                if (
                  Math.max(start.x, end.x) < face.minX - padding ||
                  Math.min(start.x, end.x) > face.maxX + padding ||
                  Math.max(start.y, end.y) < face.minY - padding ||
                  Math.min(start.y, end.y) > face.maxY + padding ||
                  Math.max(start.z, end.z) < face.minZ - padding ||
                  Math.min(start.z, end.z) > face.maxZ + padding
                )
                  continue;
                const t = face.triangle;
                if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) {
                  const d = start.distanceTo(hit);
                  if (d > 1e-6 && d < length - 1e-6) {
                    if (query.lastCrossings.length < 32)
                      query.lastCrossings.push({
                        face: triangles[id].originalFace,
                        point: hit.toArray(),
                      });
                    crossed = true;
                    break;
                  }
                }
              }
        if (crossed) count++;
      }
    return count;
  };
  // Uses this same indexed geometry, so face/edge vertex IDs are comparable.
  // Coplanar contacts and adjacent-face fold-over still require separate review.
  query.selfCrossings = () => query.edgeCrossings(positions.array, index, true);
  return query;
}
export function correctVisualClearance(positions, indices, targetBody, options = {}) {
  if (
    !positions.length ||
    positions.length % 3 ||
    positions.some((value) => !Number.isFinite(value))
  )
    throw unsupported({ stage: 'invalid-garment-positions' });
  if (
    !indices.length ||
    indices.length % 3 ||
    indices.some((id) => !Number.isInteger(id) || id < 0 || id >= positions.length / 3)
  )
    throw unsupported({ stage: 'invalid-garment-indices' });
  const surface = bodySurface(targetBody),
    result = new Float32Array(positions),
    margin = 0.008;
  let corrected = 0;
  function addShift(ids, normal, shift, pending, counts) {
    for (const id of ids) {
      if (pending) {
        pending[id] += normal.x * shift;
        pending[id + 1] += normal.y * shift;
        pending[id + 2] += normal.z * shift;
        counts[id / 3]++;
      } else {
        result[id] += normal.x * shift;
        result[id + 1] += normal.y * shift;
        result[id + 2] += normal.z * shift;
      }
    }
  }
  function applyPending(pending, counts) {
    if (!pending) return;
    for (let i = 0; i < result.length; i += 3)
      if (counts[i / 3]) {
        result[i] += pending[i] / counts[i / 3];
        result[i + 1] += pending[i + 1] / counts[i / 3];
        result[i + 2] += pending[i + 2] / counts[i / 3];
      }
  }
  // Settle only the upper outer shoulder band onto nearby body surface, keeping
  // neckline centre and lower armhole untouched. Never move the avatar.
  targetBody.computeBoundingBox();
  const bodyHeight = targetBody.boundingBox.max.y;
  for (let i = 0; i < result.length; i += 3) {
    if (result[i + 1] < bodyHeight * 0.82 || Math.abs(result[i]) < bodyHeight * 0.055) continue;
    const contact = surface(result[i], result[i + 1], result[i + 2]);
    if (!contact || contact.signed <= margin || contact.distance > 0.04) continue;
    result[i] = contact.point.x + contact.normal.x * margin;
    result[i + 1] = contact.point.y + contact.normal.y * margin;
    result[i + 2] = contact.point.z + contact.normal.z * margin;
    corrected++;
  }
  // Face/edge repairs can reintroduce a vertex contact. Candidate assets get one
  // bounded settling cycle, then the same final penetration/intersection gates.
  // The existing dress path retains its original single cycle.
  for (let cycle = 0; cycle < (options.alternatingRepairs ? 2 : 1); cycle++) {
    // Only move clothing. Local correction is bounded; large repairs are unsupported.
    for (let iteration = 0; iteration < 3; iteration++) {
      let moved = 0;
      for (let i = 0; i < result.length; i += 3) {
        const contact = surface(result[i], result[i + 1], result[i + 2]);
        if (!contact || contact.signed >= margin || contact.distance > 0.035) continue;
        const shift = margin - contact.signed;
        if (shift > 0.04)
          throw unsupported({ stage: 'vertex', vertex: i / 3, requiredShiftMetres: shift });
        result[i] += contact.normal.x * shift;
        result[i + 1] += contact.normal.y * shift;
        result[i + 2] += contact.normal.z * shift;
        moved++;
        corrected++;
      }
      if (!moved) break;
    }
    // Repair the few faces whose centres cross skin although all three vertices clear it.
    for (let pass = 0; pass < 4; pass++) {
      const pending = options.averagedFaces ? new Float64Array(result.length) : null,
        counts = pending ? new Uint16Array(result.length / 3) : null;
      let repaired = 0;
      for (let i = 0; i < indices.length; i += 3) {
        const ids = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
        const contact = surface(
          ...[0, 1, 2].map((axis) => ids.reduce((sum, id) => sum + result[id + axis], 0) / 3),
        );
        if (!contact || contact.distance >= 0.035 || contact.signed >= -0.0015) continue;
        const shift = margin - contact.signed;
        if (shift > 0.04)
          throw unsupported({ stage: 'face', face: i / 3, requiredShiftMetres: shift });
        addShift(ids, contact.normal, shift, pending, counts);
        repaired++;
        corrected++;
      }
      applyPending(pending, counts);
      if (!repaired) break;
    }
    // A body vertex can poke through a face away from its centre. Repair contacts
    // found by actual body-edge/garment-triangle tests, then re-audit below.
    for (let pass = 0; pass < 2; pass++) {
      const pending = options.averagedFaces ? new Float64Array(result.length) : null,
        counts = pending ? new Uint16Array(result.length / 3) : null;
      const cloth = new THREE.BufferGeometry();
      cloth.setAttribute('position', new THREE.BufferAttribute(result, 3));
      cloth.setIndex(Array.from(indices));
      const audit = bodySurface(cloth);
      audit.edgeCrossings(targetBody.attributes.position.array, targetBody.index.array);
      cloth.dispose();
      const repaired = new Set();
      for (const contact of audit.lastCrossings) {
        if (repaired.has(contact.face)) continue;
        repaired.add(contact.face);
        const bodyContact = surface(...contact.point);
        if (!bodyContact) continue;
        addShift(
          [0, 1, 2].map((corner) => indices[contact.face * 3 + corner] * 3),
          bodyContact.normal,
          margin,
          pending,
          counts,
        );
        corrected++;
      }
      applyPending(pending, counts);
      if (!repaired.size) break;
    }
  }
  const issues = [];
  let penetrating = 0,
    samples = 0,
    maxCorrectionMetres = 0,
    maxCorrectionVertex = -1;
  for (let i = 0; i < result.length; i += 3) {
    const distance = Math.hypot(
      result[i] - positions[i],
      result[i + 1] - positions[i + 1],
      result[i + 2] - positions[i + 2],
    );
    if (distance > maxCorrectionMetres) {
      maxCorrectionMetres = distance;
      maxCorrectionVertex = i / 3;
    }
  }
  if (maxCorrectionMetres > 0.04)
    throw unsupported({ stage: 'cumulative', maxCorrectionMetres, vertex: maxCorrectionVertex });
  // Vertex and face-centre checks remain separate from a full triangle-intersection proof.
  for (let i = 0; i < result.length; i += 3) {
    const c = surface(result[i], result[i + 1], result[i + 2]);
    samples++;
    if (c && c.distance < 0.035 && c.signed < -0.0015) {
      penetrating++;
      if (issues.length < 8) issues.push({ kind: 'vertex', index: i / 3, depth: c.signed });
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const contact = surface(
      (result[a] + result[b] + result[c]) / 3,
      (result[a + 1] + result[b + 1] + result[c + 1]) / 3,
      (result[a + 2] + result[b + 2] + result[c + 2]) / 3,
    );
    samples++;
    if (contact && contact.distance < 0.035 && contact.signed < -0.0015) {
      penetrating++;
      if (issues.length < 8) issues.push({ kind: 'face', index: i / 3, depth: contact.signed });
    }
  }
  return {
    positions: result,
    report: {
      corrected,
      penetrating,
      samples,
      marginMetres: margin,
      maxCorrectionMetres,
      issues,
    },
  };
}
function unsupported(diagnostic) {
  const error = new Error('Required clearance repair exceeds this template');
  error.name = 'VisualAdaptationUnsupported';
  error.diagnostic = diagnostic;
  return error;
}

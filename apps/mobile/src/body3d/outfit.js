import * as THREE from 'three';
// All units are metres. Circumferences shape local sections; unmeasured anatomy remains generic.
export function shapeAndDress(geometry, preview, group, bodyOnly = false) {
  // New automatic captures fail closed when the legacy mapper would clamp a
  // supplied measurement. Historical garment snapshots keep their old behavior.
  const strictBody = preview.kind === 'avatar-body';
  if (strictBody && (preview.version !== 1 || !bodyOnly))
    throw new Error('Unsupported avatar body snapshot.');
  const scale = (value, min, max, field) => {
    if (strictBody && (!Number.isFinite(value) || value < min || value > max))
      throw new Error(`Unsupported avatar body mapping: ${field} would be clamped.`);
    return THREE.MathUtils.clamp(value, min, max);
  };
  const v = preview.measurements,
    p = geometry.attributes.position;
  const source = new Float32Array(p.array);
  geometry.computeBoundingBox();
  const heightScale = v.height / ((geometry.boundingBox.max.y - geometry.boundingBox.min.y) * 100);
  const upperArmScale = v.upperArm ? scale(v.upperArm / 33, 0.65, 1.5, 'upperArm') : null,
    inseamScale = v.inseam ? scale(v.inseam / (79 * heightScale), 0.8, 1.2, 'inseam') : null,
    sleeveScale = v.sleeve ? scale(v.sleeve / (62 * heightScale), 0.8, 1.2, 'sleeve') : null;
  const levels = [
    [0.12, 'ankle'],
    [0.38, 'calf'],
    [0.57, 'knee'],
    [0.85, 'thigh'],
    [1.12, 'hip'],
    [1.24, 'abdomen'],
    [1.34, 'waist'],
    [1.58, 'chest'],
    [1.82, 'neck'],
  ];
  const factors = levels.map(([y, key]) => {
    const rows = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      if (
        Math.abs(p.getY(i) - y) < 0.018 &&
        (y < 1 ? x > 0.025 : Math.abs(x) < (y > 1.7 ? 0.1 : 0.27))
      )
        rows.push([x, z]);
    }
    if (strictBody && v[key] && rows.length < 4)
      throw new Error(`Unsupported avatar body mapping: ${key} has no usable section.`);
    if (!v[key] || rows.length < 4) return [y, 1];
    const xs = rows.map((r) => r[0]),
      zs = rows.map((r) => r[1]);
    const a = (Math.max(...xs) - Math.min(...xs)) / 2,
      b = (Math.max(...zs) - Math.min(...zs)) / 2;
    const circumference =
      Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))) * 100 * heightScale;
    return [y, scale(v[key] / circumference, 0.65, 1.65, key)];
  });
  const factor = (y) => {
    if (y >= 1.9) return 1;
    for (let j = 1; j < factors.length; j++)
      if (y <= factors[j][0]) {
        const t = THREE.MathUtils.clamp(
          (y - factors[j - 1][0]) / (factors[j][0] - factors[j - 1][0]),
          0,
          1,
        );
        return THREE.MathUtils.lerp(factors[j - 1][1], factors[j][1], t);
      }
    return factors.at(-1)[1];
  };
  // Validate the entire result before changing the caller-owned geometry.
  // A rejected capture must not leave a partially reshaped body for retries.
  const shaped = new Float32Array(p.array.length);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const leg = y < 1.03,
      arm = y > 1.03 && y < 1.76 && Math.abs(x) > 0.28;
    const centre = leg ? Math.sign(x) * 0.13 : arm ? Math.sign(x) * (0.33 + (1.56 - y) * 0.42) : 0;
    const f = arm && upperArmScale !== null ? upperArmScale : factor(y);
    const shoulder = v.shoulder ? v.shoulder / 46 : 1;
    let nx = centre + (x - centre) * f;
    if (arm || (y > 1.62 && y < 1.78)) nx *= shoulder;
    let ny = y;
    // Lengths influence the corresponding limb proportions, blended at joins.
    if (leg && inseamScale !== null) ny = 1.03 - (1.03 - y) * inseamScale;
    if (arm && sleeveScale !== null) ny = 1.7 - (1.7 - y) * sleeveScale;
    if (strictBody && ny < 0)
      throw new Error('Unsupported avatar body mapping: inseam would clip at the floor.');
    shaped[i * 3] = nx * heightScale;
    shaped[i * 3 + 1] = Math.max(0, ny) * heightScale;
    shaped[i * 3 + 2] = z * f * heightScale;
  }
  p.array.set(shaped);
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  if (bodyOnly) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return;
  }
  const ease = { fitted: 0.012, regular: 0.025, relaxed: 0.045, oversized: 0.07 }[preview.fit];
  const material = new THREE.MeshStandardMaterial({
    color: preview.hex,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  // Continuous ring templates avoid gaps from clipping anatomical triangles.
  // They approximate a garment envelope, with open neck/cuffs and overlapping joins.
  function rings(name, rows, cap = false) {
    const positions = [],
      indices = [],
      count = 48;
    rows.forEach((row) => {
      const [cx, cy, cz, rx, rz, tilt = 0] = row;
      for (let j = 0; j < count; j++) {
        const angle = (j / count) * Math.PI * 2;
        positions.push(
          cx + Math.cos(angle) * rx * Math.cos(tilt),
          cy + Math.cos(angle) * rx * Math.sin(tilt),
          cz + Math.sin(angle) * rz,
        );
      }
    });
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < count; j++) {
        const a = i * count + j,
          b = i * count + ((j + 1) % count);
        indices.push(a, b, a + count, b, b + count, a + count);
      }
    if (cap) {
      const last = rows.at(-1),
        centre = positions.length / 3;
      positions.push(last[0], last[1], last[2]);
      for (let j = 0; j < count; j++)
        indices.push(
          centre,
          (rows.length - 1) * count + j,
          (rows.length - 1) * count + ((j + 1) % count),
        );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    group.add(mesh);
  }
  function section(y, side = 0) {
    const rows = [];
    for (let i = 0; i < p.count; i++) {
      const sx = source[i * 3],
        sy = source[i * 3 + 1];
      if (
        Math.abs(sy - y) < 0.035 &&
        (side ? sx * side > 0.025 && Math.abs(sx) < 0.29 : Math.abs(sx) < (y > 1.75 ? 0.11 : 0.3))
      )
        rows.push([p.getX(i), p.getY(i), p.getZ(i)]);
    }
    if (!rows.length)
      return [0, y * heightScale, 0, 0.2 * heightScale + ease, 0.16 * heightScale + ease];
    const xs = rows.map((r) => r[0]),
      ys = rows.map((r) => r[1]),
      zs = rows.map((r) => r[2]);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2,
      cz = (Math.max(...zs) + Math.min(...zs)) / 2;
    // The enclosing ellipse adds clearance at diagonals as well as cardinal points.
    return [
      cx,
      ys.reduce((a, b) => a + b, 0) / ys.length,
      cz,
      (Math.max(...xs) - Math.min(...xs)) * 0.56 + ease,
      (Math.max(...zs) - Math.min(...zs)) * 0.58 + ease,
    ];
  }
  if (preview.garment !== 'trousers') {
    const torso = [1.19, 1.24, 1.34, 1.44, 1.58, 1.68, 1.73].map((y) => section(y));
    const neck = section(1.82);
    neck[3] = Math.max(neck[3], 0.095 * heightScale);
    neck[4] = Math.max(neck[4], 0.095 * heightScale);
    torso.push(neck);
    rings('shirt', torso);
    for (const side of [-1, 1]) {
      const rows = [1.71, 1.64, 1.55, 1.44, 1.34, 1.22].map((y) => {
        const points = [];
        for (let i = 0; i < p.count; i++)
          if (
            source[i * 3] * side > (y > 1.68 ? 0.24 : 0.28) &&
            Math.abs(source[i * 3 + 1] - y) < 0.03
          )
            points.push([p.getX(i), p.getY(i), p.getZ(i)]);
        if (!points.length)
          return [side * 0.4 * heightScale, y * heightScale, 0, 0.07, 0.07, side * 0.4];
        const xs = points.map((r) => r[0]),
          ys = points.map((r) => r[1]),
          zs = points.map((r) => r[2]);
        const cx = (Math.max(...xs) + Math.min(...xs)) / 2,
          cy = ys.reduce((a, b) => a + b, 0) / ys.length,
          cz = (Math.max(...zs) + Math.min(...zs)) / 2;
        const t = THREE.MathUtils.clamp((1.71 - y) / 0.49, 0, 1);
        const target =
          THREE.MathUtils.lerp(
            (v.upperArm || 33) / 100 / (2 * Math.PI),
            (v.wrist || 17) / 100 / (2 * Math.PI),
            t,
          ) + ease;
        const rx = Math.max(target, (Math.max(...xs) - Math.min(...xs)) * 0.51 + 0.008),
          rz = Math.max(target, (Math.max(...zs) - Math.min(...zs)) * 0.51 + 0.008);
        return [cx, cy, cz, rx, rz, side * 0.4];
      });
      rings('shirt-sleeve', rows);
    }
  }
  if (preview.garment !== 'shirt') {
    rings(
      'trousers-waist',
      [1.345, 1.29, 1.2, 1.12, 1.04].map((y) => section(y)),
      true,
    );
    for (const side of [-1, 1]) {
      const rows = [1.08, 0.98, 0.85, 0.72, 0.57, 0.45, 0.38, 0.25, 0.12].map((y) =>
        section(y, side),
      );
      for (let i = rows.length - 2; i >= 0; i--) {
        rows[i][3] = Math.max(rows[i][3], rows[i + 1][3]);
        rows[i][4] = Math.max(rows[i][4], rows[i + 1][4]);
      }
      rings('trousers-leg', rows);
    }
  }
  // Conceal the covered mannequin under opaque templates so skin cannot poke through seams.
  const visible = [],
    index = geometry.index.array;
  const covered = (i) => {
    const x = Math.abs(source[i * 3]),
      y = source[i * 3 + 1];
    return (
      (preview.garment !== 'trousers' && y > 1.19 && y < 1.815) ||
      (preview.garment !== 'shirt' && y > 0.12 && y < 1.345 && x < 0.29)
    );
  };
  for (let j = 0; j < index.length; j += 3)
    if (![index[j], index[j + 1], index[j + 2]].every(covered))
      visible.push(index[j], index[j + 1], index[j + 2]);
  geometry.setIndex(visible);
  geometry.computeBoundingBox();
}

import type { GarmentAssetManifest } from './referencePreview.ts';
import { garmentProblem } from './referencePreview.ts';
import type { OutfitPreview } from './outfitPreview.ts';
import { garmentDesignProblem } from './garmentDesign.ts';
/** Existing template contracts remain unchanged. Geometry safety is shared with reconstruction. */
export function inspectGarmentAsset(
  bytes: Uint8Array,
  manifest: GarmentAssetManifest,
  snapshot: OutfitPreview,
) {
  return inspectGlb(bytes, manifest?.version === 1 ? snapshot : undefined, () => {
    if (
      !manifest ||
      ![1, 2].includes(manifest.version) ||
      manifest.model !== 'hm08-shaped-v1' ||
      !Number.isFinite(manifest.base_height) ||
      manifest.base_height < 140 ||
      manifest.base_height > 210
    )
      throw new Error('Invalid garment calibration manifest.');
    if (manifest.version === 2) {
      if (
        manifest.mode !== 'simulated_snapshot' ||
        manifest.base_height !== snapshot.measurements.height ||
        !['tm-pattern-blender-v1', 'tm-pattern-blender-v2'].includes(
          manifest.provenance?.pipeline,
        ) ||
        !/^[a-f0-9]{64}$/.test(manifest.provenance.reference_sha256) ||
        garmentDesignProblem(manifest.provenance.design, snapshot.garment)
      )
        throw new Error('Invalid simulated garment provenance.');
    } else {
      if (!manifest.measurements) throw new Error('Invalid garment calibration manifest.');
      for (const [key, range] of Object.entries(manifest.measurements)) {
        if (
          !range ||
          ![range.min, range.base, range.max].every(Number.isFinite) ||
          range.min <= 0 ||
          range.min >= range.base ||
          range.base >= range.max
        )
          throw new Error(`Invalid calibration range: ${key}.`);
      }
      if (manifest.measurements.height?.base !== manifest.base_height)
        throw new Error('Height baseline must match the calibration manifest.');
    }
    const problem = garmentProblem(manifest, snapshot);
    if (problem) throw new Error(problem);
  });
}
/** Structural validation only: this does not prove wearability, likeness or measured fit. */
export function inspectStaticGarmentGlb(bytes: Uint8Array) {
  return inspectGlb(bytes);
}
/** Strict offline glTF subset: no external fetches, scripts, extensions, animation or skeleton. */
function inspectGlb(bytes: Uint8Array, calibration?: OutfitPreview, validateManifest?: () => void) {
  if (bytes.byteLength < 28 || bytes.byteLength > 10 * 1024 * 1024)
    throw new Error('Choose a self-contained GLB under 10 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== bytes.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a
  )
    throw new Error('Invalid GLB 2 file.');
  const length = view.getUint32(12, true);
  if (length > 2 * 1024 * 1024 || 20 + length + 8 > bytes.byteLength)
    throw new Error('Invalid GLB metadata.');
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
  const binStart = 20 + length;
  if (
    view.getUint32(binStart + 4, true) !== 0x004e4942 ||
    binStart + 8 + view.getUint32(binStart, true) !== bytes.byteLength
  )
    throw new Error('A single embedded binary buffer is required.');
  const binLength = view.getUint32(binStart, true);
  if (
    gltf.asset?.version !== '2.0' ||
    gltf.buffers?.length !== 1 ||
    gltf.buffers[0].uri ||
    gltf.buffers[0].byteLength > binLength ||
    gltf.extensionsUsed?.length ||
    gltf.extensionsRequired?.length ||
    gltf.animations?.length ||
    gltf.skins?.length
  )
    throw new Error(
      'Unsupported garment format. Export a static, self-contained GLB without extensions.',
    );
  validateManifest?.();
  const binary = new DataView(bytes.buffer, bytes.byteOffset + binStart + 8, binLength);
  if (
    !Array.isArray(gltf.bufferViews) ||
    !Array.isArray(gltf.accessors) ||
    !Array.isArray(gltf.meshes) ||
    !gltf.meshes.length ||
    gltf.meshes.length > 32 ||
    gltf.nodes?.length > 128
  )
    throw new Error('Invalid garment geometry.');
  for (const b of gltf.bufferViews)
    if (
      b.buffer !== 0 ||
      !Number.isInteger(b.byteLength) ||
      b.byteLength < 0 ||
      !Number.isInteger(b.byteOffset ?? 0) ||
      (b.byteOffset ?? 0) < 0 ||
      (b.byteOffset ?? 0) + b.byteLength > binLength
    )
      throw new Error('Invalid embedded buffer range.');
  const components: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  let decodedValues = 0;
  for (const a of gltf.accessors) {
    const b = gltf.bufferViews[a.bufferView],
      componentBytes =
        a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 0,
      count = components[a.type];
    if (
      !b ||
      a.sparse ||
      !componentBytes ||
      !count ||
      !Number.isInteger(a.count) ||
      a.count < 1 ||
      a.count > 200000 ||
      !Number.isInteger(a.byteOffset ?? 0) ||
      (a.byteOffset ?? 0) < 0
    )
      throw new Error('Unsupported garment accessor.');
    decodedValues += a.count * count;
    if (decodedValues > 3000000) throw new Error('Garment accessor budget exceeded.');
    const stride = b.byteStride ?? componentBytes * count;
    if (
      !Number.isInteger(stride) ||
      stride < componentBytes * count ||
      stride > 252 ||
      stride % componentBytes ||
      (a.byteOffset ?? 0) + (a.count - 1) * stride + componentBytes * count > b.byteLength
    )
      throw new Error('Invalid garment accessor bounds.');
    if (a.componentType === 5126)
      for (let i = 0; i < a.count; i++)
        for (let k = 0; k < count; k++)
          if (
            !Number.isFinite(
              binary.getFloat32(
                (b.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * stride + k * 4,
                true,
              ),
            )
          )
            throw new Error('Non-finite garment vertices.');
  }
  const names = new Set<string>();
  let triangles = 0;
  for (const mesh of gltf.meshes) {
    const targets = mesh.extras?.targetNames ?? (calibration ? undefined : []);
    if (
      !Array.isArray(targets) ||
      targets.length > 48 ||
      new Set(targets).size !== targets.length ||
      targets.some(
        (s: unknown) =>
          typeof s !== 'string' ||
          !/^[a-zA-Z]+_(low|high|fitted|regular|relaxed|oversized)$/.test(s),
      )
    )
      throw new Error('Named calibration morph targets are required.');
    targets.forEach((s: string) => names.add(s));
    for (const p of mesh.primitives ?? []) {
      if (
        (p.mode ?? 4) !== 4 ||
        p.attributes?.POSITION === undefined ||
        (p.targets?.length ?? 0) !== targets.length
      )
        throw new Error('Triangular calibrated garment meshes are required.');
      const position = gltf.accessors[p.attributes.POSITION];
      if (!position || position.type !== 'VEC3' || position.componentType !== 5126)
        throw new Error('Invalid garment positions.');
      const index = p.indices === undefined ? null : gltf.accessors[p.indices];
      if (
        p.indices !== undefined &&
        (!index || index.type !== 'SCALAR' || ![5123, 5125].includes(index.componentType))
      )
        throw new Error('Invalid garment indices.');
      const n = index?.count ?? position.count;
      if (n % 3) throw new Error('Invalid triangle count.');
      triangles += n / 3;
      if (index) {
        const b = gltf.bufferViews[index.bufferView],
          stride = b.byteStride ?? (index.componentType === 5125 ? 4 : 2);
        for (let i = 0; i < index.count; i++) {
          const offset = (b.byteOffset ?? 0) + (index.byteOffset ?? 0) + i * stride;
          const v =
            index.componentType === 5125
              ? binary.getUint32(offset, true)
              : binary.getUint16(offset, true);
          if (v >= position.count) throw new Error('Garment index outside vertex range.');
        }
      }
      for (const t of p.targets ?? []) {
        const a = gltf.accessors[t.POSITION];
        if (!a || a.type !== 'VEC3' || a.componentType !== 5126 || a.count !== position.count)
          throw new Error('Invalid calibration morph.');
      }
    }
  }
  if (triangles > 50000 || triangles < 1)
    throw new Error('Garment must contain 1–50,000 triangles.');
  if (calibration) {
    const snapshot = calibration;
    for (const key of Object.keys(snapshot.measurements))
      for (const suffix of ['low', 'high'])
        if (!names.has(`${key}_${suffix}`))
          throw new Error(`Missing measurement morph: ${key}_${suffix}.`);
    for (const fit of ['fitted', 'regular', 'relaxed', 'oversized'])
      if (!names.has(`fit_${fit}`)) throw new Error(`Missing fit morph: ${fit}.`);
  } else if (names.size) throw new Error('Snapshot garments must not contain unreviewed morphs.');
  for (const node of gltf.nodes ?? []) {
    if (node.skin !== undefined || node.camera !== undefined || node.extensions)
      throw new Error('Unsupported garment node.');
    for (const key of ['matrix', 'translation', 'rotation', 'scale'])
      if (
        node[key] &&
        !node[key].every(
          (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10,
        )
      )
        throw new Error('Invalid garment transform.');
  }
  if (!Array.isArray(gltf.nodes) || !Array.isArray(gltf.scenes) || !gltf.scenes.length)
    throw new Error('A garment scene is required.');
  const visited = new Set<number>(),
    meshes = new Set<number>();
  function visit(index: number) {
    const node = gltf.nodes[index];
    if (!Number.isInteger(index) || !node || visited.has(index))
      throw new Error('Invalid or cyclic garment scene.');
    visited.add(index);
    if (node.mesh !== undefined) {
      if (!Number.isInteger(node.mesh) || !gltf.meshes[node.mesh] || meshes.has(node.mesh))
        throw new Error('Duplicated or missing garment mesh.');
      meshes.add(node.mesh);
    }
    for (const child of node.children ?? []) visit(child);
  }
  const roots = gltf.scenes[gltf.scene ?? 0]?.nodes;
  if (!Array.isArray(roots) || !roots.length)
    throw new Error('A default garment scene is required.');
  roots.forEach(visit);
  if (meshes.size !== gltf.meshes.length || visited.size !== gltf.nodes.length)
    throw new Error('Hidden garment nodes are not supported.');
  for (const image of gltf.images ?? []) {
    if (
      image.uri ||
      !gltf.bufferViews[image.bufferView] ||
      !['image/png', 'image/jpeg'].includes(image.mimeType)
    )
      throw new Error('Textures must be embedded PNG/JPEG.');
    const b = gltf.bufferViews[image.bufferView],
      data = bytes.subarray(
        binStart + 8 + (b.byteOffset ?? 0),
        binStart + 8 + (b.byteOffset ?? 0) + b.byteLength,
      );
    const [w, h] = imageSize(data, image.mimeType);
    if (!w || !h || w > 2048 || h > 2048)
      throw new Error('Textures must be no larger than 2048 pixels.');
  }
  return { triangles, morphs: [...names] };
}
function imageSize(data: Uint8Array, mime: string): [number, number] {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (mime === 'image/png') {
    if (
      data.length < 24 ||
      v.getUint32(0) !== 0x89504e47 ||
      v.getUint32(4) !== 0x0d0a1a0a ||
      v.getUint32(12) !== 0x49484452
    )
      throw new Error('Invalid PNG.');
    return [v.getUint32(16), v.getUint32(20)];
  }
  if (data.length < 4 || v.getUint16(0) !== 0xffd8) throw new Error('Invalid JPEG.');
  let p = 2;
  while (p + 4 <= data.length) {
    if (data[p++] !== 255) throw new Error('Invalid JPEG marker.');
    while (data[p] === 255) p++;
    const marker = data[p++];
    if (marker === 0xda || marker === 0xd9) break;
    const size = v.getUint16(p);
    if (size < 2 || p + size > data.length) throw new Error('Invalid JPEG segment.');
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (size < 7) throw new Error('Invalid JPEG size.');
      return [v.getUint16(p + 5), v.getUint16(p + 3)];
    }
    p += size;
  }
  throw new Error('JPEG dimensions unavailable.');
}

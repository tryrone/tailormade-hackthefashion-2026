import * as THREE from 'three';
import model from '../body3d/model.json';
import authored from './authoredRig.generated.json';
import dances from './authoredDance.generated.json';
import walks from './authoredWalk.generated.json';
import { illustrativeShapePositions } from '../body3d/illustrativeShape';
import { illustrativeMasculineShapePositions } from '../body3d/illustrativeMasculineShape';
export const motionModesFor = (form) =>
  form === 'feminine' ? ['dance'] : form === 'masculine' ? ['walk'] : [];
const shapePositions = (form, p, shape) =>
  form === 'feminine'
    ? illustrativeShapePositions(p, shape)
    : illustrativeMasculineShapePositions(p, shape);
/** Actual stock mesh + source-authored CC0 skinning. No measured bodies or capture imports. */
export function createMotionRig(form, shape = 'standard') {
  if (!authored.rest[form]) throw Error('Unsupported adult illustration model');
  const source = form === 'feminine' ? model.female : model.male,
    positions = shapePositions(form, source, shape),
    points = shapePositions(form, authored.rest[form].flat(), shape);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(model.indices);
  geometry.computeVertexNormals();
  for (let group = 0; group < 2; group++) {
    const indices = [],
      weights = [];
    for (let v = 0; v < positions.length / 3; v++)
      for (let k = 0; k < 4; k++) {
        indices.push(authored.skinIndex[v * 8 + group * 4 + k]);
        weights.push(authored.skinWeight[v * 8 + group * 4 + k]);
      }
    geometry.setAttribute(
      group ? 'skinIndex2' : 'skinIndex',
      new THREE.Uint16BufferAttribute(indices, 4),
    );
    geometry.setAttribute(
      group ? 'skinWeight2' : 'skinWeight',
      new THREE.Float32BufferAttribute(weights, 4),
    );
  }
  const bones = [],
    named = {},
    rest = {},
    local = [];
  for (let i = 0; i < authored.bones.length; i++) {
    const def = authored.bones[i],
      b = new THREE.Bone();
    b.name = def.name;
    const point = new THREE.Vector3().fromArray(points, i * 3);
    rest[def.name] = point.toArray();
    b.position.copy(point);
    if (def.parent >= 0) {
      b.position.sub(new THREE.Vector3().fromArray(points, def.parent * 3));
      bones[def.parent].add(b);
    }
    bones.push(b);
    named[def.name] = b;
    local.push(b.position.clone());
  }
  const suit = new THREE.Color('#435963'),
    exposed = new THREE.Color('#c4bbb1'),
    colors = [];
  for (let i = 0; i < positions.length / 3; i++) {
    let skin = 0;
    for (let k = 0; k < 8; k++) {
      const n = authored.bones[authored.skinIndex[i * 8 + k]].name;
      if (n === 'head' || n === 'neck' || /Hand|thumb|index|middle|ring|pinky/.test(n))
        skin += authored.skinWeight[i * 8 + k];
    }
    const c = suit.clone().lerp(exposed, skin > 0.8 ? 1 : 0);
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0,
    }),
    mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  preserveExtraWeights(mesh);
  const rig = {
    mesh,
    geometry,
    bones: named,
    boneList: bones,
    rest,
    local,
    form,
    shape,
    source: 'makehuman-authored-weights',
    dispose() {
      mesh.skeleton.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
  applyMotion(rig, 'still', 0);
  return rig;
}
export function motionPose(form, mode, time, shape = 'standard') {
  if (!Number.isFinite(time) || time < 0) throw Error('Invalid animation time');
  if (!motionModesFor(form).includes(mode)) throw Error('Motion is not approved for this form');
  const clip = form === 'feminine' ? dances.feminine[shape] : walks.masculine[shape];
  const expectedClip = form === 'feminine' ? 'Dance_Loop' : 'Walk_Loop';
  if (!clip || clip.sourceClip !== expectedClip || clip.license !== 'CC0')
    throw Error('Missing approved authored motion');
  const lead = clip.entryDuration,
    entry = time < lead,
    blend = time < lead ? (time / lead) ** 2 * (3 - (2 * time) / lead) : 1,
    phase = time < lead ? 0 : (time - lead) % clip.duration,
    frame = (entry ? time : phase) * clip.fps,
    a = Math.floor(frame),
    b = Math.min(a + 1, (entry ? clip.entryFrames : clip.frames).length - 1),
    t = frame - a;
  return { clip, a, b, t, blend, phase, entry, sourceClip: clip.sourceClip };
}
export function applyMotion(rig, mode, time) {
  if (!Number.isFinite(time) || time < 0) throw Error('Invalid animation time');
  for (let i = 0; i < rig.boneList.length; i++) {
    rig.boneList[i].position.copy(rig.local[i]);
    rig.boneList[i].quaternion.identity();
  }
  rig.mesh.position.set(0, 0, 0);
  if (mode !== 'still') {
    const { clip, a, b, t, entry } = motionPose(rig.form, mode, time, rig.shape),
      fa = (entry ? clip.entryFrames : clip.frames)[a],
      fb = (entry ? clip.entryFrames : clip.frames)[b];
    const p = new THREE.Vector3().fromArray(fa, 0).lerp(new THREE.Vector3().fromArray(fb, 0), t);
    rig.boneList[0].position.copy(p);
    const qa = new THREE.Quaternion(),
      qb = new THREE.Quaternion();
    for (let i = 0; i < rig.boneList.length; i++) {
      qa.fromArray(fa, 3 + i * 4);
      qb.fromArray(fb, 3 + i * 4);
      qa.slerp(qb, t);
      rig.boneList[i].quaternion.copy(qa);
    }
  }
  rig.mesh.updateMatrixWorld(true);
  rig.mesh.skeleton.update();
  return rig;
}

// MakeHuman uses up to six authored drivers at the shoulders. Preserve them on GPU and CPU.
function preserveExtraWeights(mesh) {
  mesh.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinning_pars_vertex>',
      THREE.ShaderChunk.skinning_pars_vertex +
        '\nattribute vec4 skinIndex2;\nattribute vec4 skinWeight2;',
    );
    const mats = ['E', 'F', 'G', 'H'],
      comps = ['x', 'y', 'z', 'w'];
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinbase_vertex>',
      THREE.ShaderChunk.skinbase_vertex +
        mats.map((n, i) => `\nmat4 boneMat${n}=getBoneMatrix(skinIndex2.${comps[i]});`).join(''),
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinning_vertex>',
      THREE.ShaderChunk.skinning_vertex.replace(
        'transformed =',
        mats
          .map((n, i) => `skinned += boneMat${n} * skinVertex * skinWeight2.${comps[i]};`)
          .join('\n') + '\ntransformed =',
      ),
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinnormal_vertex>',
      THREE.ShaderChunk.skinnormal_vertex.replace(
        'skinMatrix = bindMatrixInverse',
        mats.map((n, i) => `skinMatrix += skinWeight2.${comps[i]} * boneMat${n};`).join('\n') +
          '\nskinMatrix = bindMatrixInverse',
      ),
    );
  };
  mesh.material.customProgramCacheKey = () => 'authored-eight-influences-v1';
  mesh.applyBoneTransform = function (index, target) {
    const base = new THREE.Vector4(
        target.x,
        target.y,
        target.z,
        target.isVector4 ? target.w : 1,
      ).applyMatrix4(this.bindMatrix),
      sum = new THREE.Vector4(0, 0, 0, 0),
      m = new THREE.Matrix4();
    for (let k = 0; k < 8; k++) {
      const w = authored.skinWeight[index * 8 + k],
        id = authored.skinIndex[index * 8 + k];
      if (w) {
        m.multiplyMatrices(this.skeleton.bones[id].matrixWorld, this.skeleton.boneInverses[id]);
        sum.addScaledVector(base.clone().applyMatrix4(m), w);
      }
    }
    sum.w = base.w;
    sum.applyMatrix4(this.bindMatrixInverse);
    target.set(sum.x, sum.y, sum.z);
    if (target.isVector4) target.w = sum.w;
    return target;
  };
}

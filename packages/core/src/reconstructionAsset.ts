import { inspectStaticGarmentGlb } from './garmentAsset.ts';
import {
  reconstructionBodyProblem,
  validateReconstructedManifest,
  type FrozenBodyIdentity,
  type ReconstructedGarmentManifest,
} from './reconstruction.ts';

/** Candidate inspection only. Publication requires separate fidelity, collision and review gates. */
export function inspectReconstructedGarmentAsset(
  bytes: Uint8Array,
  manifest: ReconstructedGarmentManifest,
  expectedBody: FrozenBodyIdentity,
  expectedRequestSha256: string,
) {
  validateReconstructedManifest(manifest);
  if (
    !/^[a-f0-9]{64}$/.test(expectedRequestSha256) ||
    manifest.request_sha256 !== expectedRequestSha256
  )
    throw new Error('This garment belongs to a different frozen reconstruction request.');
  const problem = reconstructionBodyProblem(manifest.body, expectedBody);
  if (problem) throw new Error(problem);
  return inspectStaticGarmentGlb(bytes);
}

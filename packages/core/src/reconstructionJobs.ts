import type { ReconstructionRequest } from './reconstruction.ts';
import { validateReconstructionRequest } from './reconstruction.ts';

/** This queue cannot publish. Review candidates remain private until a separate release integration. */
export const reconstructionJobStates = [
  'queued',
  'preflight',
  'reconstructing',
  'fitting',
  'appearance',
  'validating',
  'review',
  'blocked',
  'unsupported',
  'failed',
  'cancelled',
] as const;
export type ReconstructionJobState = (typeof reconstructionJobStates)[number];
export const reconstructionDiagnosticCodes = [
  'provider_not_configured',
  'weights_missing',
  'gpu_unavailable',
  'input_unsupported',
  'reference_unavailable',
  'body_mismatch',
  'invalid_output',
  'construction_failed',
  'simulation_unstable',
  'appearance_unavailable',
  'quality_rejected',
  'lease_expired',
  'cancelled',
  'runtime_failed',
] as const;
export type ReconstructionDiagnosticCode = (typeof reconstructionDiagnosticCodes)[number];
export type ReconstructionJob = {
  id: string;
  order_id: string;
  request_id: string;
  input: ReconstructionRequest;
  request_sha256: string;
  attempt: number;
  retry_of: string | null;
  status: ReconstructionJobState;
  revision: number;
  diagnostic_code: ReconstructionDiagnosticCode | null;
  created_at: string;
};
export const reconstructionJobLabels: Record<ReconstructionJobState, string> = {
  queued: 'Waiting to prepare your dress',
  preflight: 'Checking the reference and body',
  reconstructing: 'Reconstructing your dress',
  fitting: 'Fitting the garment to your saved body',
  appearance: 'Preparing fabric appearance',
  validating: 'Checking the garment',
  review: 'Private reconstruction awaiting review',
  blocked: 'Reconstruction needs additional setup',
  unsupported: 'This reference cannot currently be reconstructed',
  failed: 'Reconstruction could not complete',
  cancelled: 'Reconstruction cancelled',
};
const stages: ReconstructionJobState[] = [
  'preflight',
  'reconstructing',
  'fitting',
  'appearance',
  'validating',
];
export function reconstructionCanAdvance(from: ReconstructionJobState, to: ReconstructionJobState) {
  return stages.indexOf(from) >= 0 && stages.indexOf(to) === stages.indexOf(from) + 1;
}
export function reconstructionCanCancel(state: ReconstructionJobState) {
  return state === 'queued' || state === 'review' || stages.includes(state);
}
export function reconstructionCanRetry(state: ReconstructionJobState) {
  return ['blocked', 'unsupported', 'failed', 'cancelled'].includes(state);
}

type RpcClient = {
  rpc: (
    name: string,
    input: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};
/** Explicit separate API: existing template requests never enter this queue as a fallback. */
export function reconstructionJobsApi(client: RpcClient) {
  async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(name, args);
    if (error) throw error;
    return data as T;
  }
  return {
    request(
      orderId: string,
      requestId: string,
      input: ReconstructionRequest,
      requestSha256: string,
      consent: 'reconstruction-local-v1',
      retryOf: string | null = null,
    ) {
      validateReconstructionRequest(input);
      if (!/^[a-f0-9]{64}$/.test(requestSha256))
        throw new Error('Canonical reconstruction request SHA-256 required.');
      if (consent !== 'reconstruction-local-v1')
        throw new Error('Review and accept reconstruction processing first.');
      return call<{ id: string }>('request_reconstruction', {
        oid: orderId,
        rid: requestId,
        input,
        input_hash: requestSha256,
        consent,
        retry_of: retryOf,
      });
    },
    page(orderId: string) {
      return call<{
        enabled: boolean;
        processor: string;
        disclosure: string;
        consent_version: 'reconstruction-local-v1';
        jobs: ReconstructionJob[];
      }>('reconstruction_page', { oid: orderId });
    },
    cancel(jobId: string, revision: number) {
      return call<{ id: string; revision: number }>('cancel_reconstruction', {
        jid: jobId,
        expected_revision: revision,
      });
    },
  };
}

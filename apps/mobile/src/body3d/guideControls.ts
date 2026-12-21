/** Local, idempotent controls for the measurement guide. Never used by outfit capture. */
export type MeasurementGuideControls = {
  paused: boolean;
  back: boolean;
  turns: number;
  viewRevision: number;
};

/** Motion is local-only. This flag does not authorize any upload or generation. */
export function motionPreviewAllowed({
  development,
  appEnvironment,
  stagingOptIn,
  backendUrl,
}: {
  development: boolean;
  appEnvironment: unknown;
  stagingOptIn: unknown;
  backendUrl: unknown;
}) {
  return (
    development ||
    (appEnvironment === 'staging' &&
      stagingOptIn === 'true' &&
      backendUrl === 'https://rlrwcwrkwtwlunpxlzuw.supabase.co')
  );
}

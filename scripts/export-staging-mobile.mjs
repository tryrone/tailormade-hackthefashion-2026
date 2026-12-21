import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const expected = 'rlrwcwrkwtwlunpxlzuw';
const source = readFileSync('apps/mobile/.env.local', 'utf8');
const value = (name) =>
  source
    .match(new RegExp('^' + name + '=(.*)$', 'm'))?.[1]
    .replaceAll(/['"]/g, '')
    .trim();
const url = value('EXPO_PUBLIC_SUPABASE_URL'),
  key = value('EXPO_PUBLIC_SUPABASE_ANON_KEY');
if (
  url !== `https://${expected}.supabase.co` ||
  JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).ref !== expected
)
  throw new Error('Explicit staging credentials required');
const publicClaims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url'));
if (publicClaims.role !== 'anon') throw new Error('Only the public anon key may be bundled');
const out = resolve(process.argv[2] || '/tmp/tailormade-backend-staging-web-20261116');
const receipt = resolve(
  process.argv[3] || 'docs/releases/backend-staging-20261116-web-binding.json',
);
const run = spawnSync(
  'npx',
  ['--no-install', 'expo', 'export', '--platform', 'web', '--clear', '--output-dir', out],
  {
    cwd: 'apps/mobile',
    env: {
      ...process.env,
      APP_ENV: 'staging',
      EXPO_NO_DOTENV: '1',
      EXPO_PUBLIC_SUPABASE_URL: url,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: key,
      EXPO_PUBLIC_LOCAL_ONLY_PREVIEW: 'false',
      EXPO_PUBLIC_STAGING_IMAGE_QA: 'false',
      EXPO_PUBLIC_REFERENCE_PREVIEW_ENABLED: 'true',
      EXPO_PUBLIC_DRESS_REQUESTS_ENABLED: 'true',
      EXPO_PUBLIC_PLACES_ENABLED: 'auto',
    },
    stdio: 'inherit',
  },
);
if (run.status !== 0) process.exit(run.status || 1);
const html = readFileSync(out + '/index.html', 'utf8'),
  entry = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
if (!entry) throw new Error('Missing web entry');
const js = readFileSync(out + entry, 'utf8');
const start = js.indexOf('Object.defineProperty(e,"configured"');
const end = js.indexOf('\n__d(', start);
const clientModule = js.slice(start, end < 0 ? undefined : end);
if (
  start < 0 ||
  !clientModule.includes(`https://${expected}.supabase.co`) ||
  clientModule.includes('kfcbfrnbghmivolaskuf')
)
  throw new Error('Compiled client has unexpected backend binding');
const jwts = clientModule.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) || [];
if (
  !jwts.length ||
  jwts.some((token) => {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
    return claims.ref !== expected || claims.role !== 'anon';
  })
)
  throw new Error('Compiled client has an unexpected API key');
mkdirSync(dirname(receipt), { recursive: true });
writeFileSync(
  receipt,
  JSON.stringify(
    {
      project: expected,
      checked_at: new Date().toISOString(),
      output: out,
      entry,
      compiled_client_verified: true,
      public_keys_verified: true,
    },
    null,
    2,
  ) + '\n',
);
console.log('Verified compiled staging client and public key binding. Output: ' + out);

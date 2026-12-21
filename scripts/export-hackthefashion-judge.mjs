import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [site, receipt] = process.argv.slice(2);
if (!site || !receipt || !isAbsolute(site) || !isAbsolute(receipt))
  throw new Error(
    'Usage: node scripts/export-hackthefashion-judge.mjs ABSOLUTE_DIR ABSOLUTE_RECEIPT',
  );
const mode = {
  EXPO_PUBLIC_CLOTHSY_SELECTED: 'true',
  EXPO_PUBLIC_CLOTHSY_DEMO: 'false',
  EXPO_PUBLIC_CLOTHSY_MOCK_DEMO: 'false',
  EXPO_PUBLIC_JUDGE_BROWSER: 'true',
};
const exportRun = spawnSync(
  process.execPath,
  ['scripts/export-staging-mobile.mjs', site, receipt],
  {
    cwd: root,
    env: { ...process.env, ...mode, EXPO_OFFLINE: '1' },
    stdio: 'inherit',
  },
);
if (exportRun.status !== 0) process.exit(exportRun.status || 1);
const bundlesDir = join(site, '_expo/static/js/web');
const bundles = readdirSync(bundlesDir)
  .filter((file) => file.endsWith('.js'))
  .map((file) => readFileSync(join(bundlesDir, file), 'utf8'));
if (
  !bundles.some(
    (js) =>
      js.includes('Sign in as judge') &&
      js.includes('judge_access') &&
      js.includes('judge-stock-avatar.png'),
  )
)
  throw new Error('Restricted judge web entry was not compiled');
if (
  bundles.some((js) =>
    /clothsy_(?:live|test)_[A-Za-z0-9_-]{12,}|sb_secret_[A-Za-z0-9_-]{12,}/.test(js),
  )
)
  throw new Error('Do not deploy a browser bundle containing a provider or server credential');
for (const name of ['judge-sample-dress.jpg', 'judge-stock-avatar.png'])
  copyFileSync(resolve(root, 'docs/fixtures/hackthefashion', name), join(site, name));
writeFileSync(
  join(site, '_headers'),
  '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n',
);
writeFileSync(join(site, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
console.log('Verified restricted judge browser export and bundled synthetic fixtures.');

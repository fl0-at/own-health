import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The pseudo-locale and the plural test locale are for automated tests only
// (docs/adr/0012). The image build and the running image refuse them; these checks
// keep the deployment configuration from even asking for them.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

const DEPLOYMENT_FILES = [
  ...readdirSync(path.join(root, 'infra'))
    .filter((name) => /^compose(?:\.(?!dev\.)[\w-]+)?\.yaml$/.test(name))
    .map((name) => `infra/${name}`),
  ...readdirSync(path.join(root, 'infra', 'docker')).map((name) => `infra/docker/${name}`),
];

test('deployment files never enable test locales', () => {
  assert.ok(DEPLOYMENT_FILES.includes('infra/compose.yaml'));
  assert.ok(DEPLOYMENT_FILES.includes('infra/docker/Dockerfile'));
  for (const file of DEPLOYMENT_FILES) {
    assert.doesNotMatch(read(file), /OWNHEALTH_TEST_LOCALES/, file);
  }
});

test('the image build is the standalone build that refuses test locales', () => {
  const dockerfile = read('infra/docker/Dockerfile');
  const build = dockerfile.match(/^FROM \S+ AS build$([\s\S]*?)^FROM /m);
  assert.ok(build, 'Dockerfile build stage is missing');
  assert.match(build[1], /^ENV OWNHEALTH_STANDALONE=1$/m);
  assert.match(read('apps/web/next.config.ts'), /testLocalesEnabled\([^)]*imageBuild: standalone/);
  // The runtime loader reads the catalogues from the image, not from the bundle.
  assert.match(
    dockerfile,
    /^COPY --from=build \/repo\/packages\/i18n\/catalogues \.\/packages\/i18n\/catalogues$/m,
  );
});

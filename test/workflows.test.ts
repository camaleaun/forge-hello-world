import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const workflows = ['.github/workflows/ci.yml', '.github/workflows/release.yml'];
const hasActionlint = spawnSync('actionlint', ['--version']).status === 0;

describe('given the repository workflows', () => {
  for (const workflow of workflows) {
    it(`when looked up, then ${workflow} exists`, () => {
      assert.ok(existsSync(workflow), `${workflow} is missing`);
    });
  }

  it('when linted with actionlint, then it reports nothing', { skip: !hasActionlint && 'actionlint not installed' }, () => {
    const result = spawnSync('actionlint', workflows.filter(existsSync), { encoding: 'utf8' });
    assert.equal(result.stdout + result.stderr, '');
    assert.equal(result.status, 0);
  });

  const release = () => readFileSync('.github/workflows/release.yml', 'utf8');

  it('when the Linux build of a release tests the app, then it has every package the CI tests with', () => {
    const packages = (path: string) => /apt-get install -y --no-install-recommends ((?:[^\n]*\\\n)*[^\n]*)/.exec(readFileSync(path, 'utf8'))![1].split(/[\s\\]+/).filter(Boolean);
    assert.ok(packages('.github/workflows/ci.yml').includes('xdotool'), 'the whole CI list is read, both of its lines');
    const installed = packages('.github/workflows/release.yml');
    assert.deepEqual(packages('.github/workflows/ci.yml').filter((name) => !installed.includes(name)), []);
  });
  // The text of one top-level job (from "  name:" to the next job).
  const job = (name: string) => {
    const match = release().match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z-]+:\\n|(?![\\s\\S]))`, 'm'));
    assert.ok(match, `job ${name} is missing`);
    return match[0];
  };

  it('when release.yml builds, then it uses the reusable forge-action pinned to one commit or exact version (with target windows), not the moving v1 and not trunk', () => {
    const text = release();
    const pins = [...text.matchAll(/uses: camaleaun\/forge-action(?:\/publish)?@(\S+)/g)].map((match) => match[1]);
    assert.equal(pins.length, 2);
    assert.match(pins[0], /^([0-9a-f]{40}|v\d+\.\d+\.\d+)$/);
    assert.equal(pins[1], pins[0], 'build and publish come from the same version');
    assert.ok(!/forge-action(\/publish)?@v1\s*$/m.test(text), 'never the moving v1');
    assert.ok(!/forge-action(\/publish)?@trunk/.test(text), 'never trunk');
  });

  it('when release.yml is read, then a Snap Store outage does not block a release: SNAP_REQUIRED (workflow env) feeds the action input snap-required and the manifest check expects the snap only when it is required', () => {
    const text = release();
    assert.match(text, /\nenv:\n(?: {2}.*\n)*? {2}SNAP_REQUIRED: '(true|false)'/);
    assert.match(text, /snap-required: \$\{\{ env\.SNAP_REQUIRED \}\}/);
    const manifest = job('manifest');
    assert.match(manifest, /SNAP_REQUIRED: \$\{\{ env\.SNAP_REQUIRED \}\}/);
    assert.match(manifest, /\[ "\$SNAP_REQUIRED" = "false" \]/);
  });

  it('when release.yml builds, then the matrix is one job per platform, with artifact names dist-<platform>', () => {
    const build = job('build');
    for (const [os, target, artifact] of [
      ['macos-latest', 'macos', 'dist-macos'],
      ['ubuntu-24.04', 'linux', 'dist-linux-x86_64'],
      ['ubuntu-24.04-arm', 'linux', 'dist-linux-arm64'],
      ['windows-2025', 'windows', 'dist-windows-x86_64'],
      ['windows-11-arm', 'windows', 'dist-windows-arm64'],
    ]) assert.match(build, new RegExp(`os: ${os}\\n\\s+target: ${target}\\n\\s+artifact: ${artifact}\\n`), artifact);
    assert.equal((build.match(/^\s+- os: /gm) ?? []).length, 5, 'exactly five build jobs');
    assert.match(build, /runs-on: \$\{\{ matrix\.os \}\}/);
    assert.match(build, /target: \$\{\{ matrix\.target \}\}/);
    assert.match(build, /artifact-name: \$\{\{ matrix\.artifact \}\}/);
    assert.match(build, /fail-fast: false/);
  });

  it('when release.yml is read, then it takes the default packages of the action: no other format and no language variant', () => {
    assert.doesNotMatch(release(), /^ *(dmg|zip|deb|rpm|targz|snap|appimage|msi|locale):/m);
    assert.doesNotMatch(release(), /pt-BR|\.lang/);
  });

  it('when release.yml pins forge, then .forge-ref is read once in the check job and passed to every action', () => {
    const text = release();
    assert.match(job('check'), /cat \.forge-ref/);
    assert.equal((text.match(/cat \.forge-ref/g) ?? []).length, 1);
    assert.ok(!/forge-ref: trunk/.test(text), 'never build from the moving trunk');
    assert.equal((text.match(/needs\.check\.outputs\.forge-ref/g) ?? []).length, 4, 'build checkout, build action, manifest checkout and publish');
    assert.match(job('build'), /forge-ref: \$\{\{ needs\.check\.outputs\.forge-ref \}\}/);
    assert.match(job('publish'), /forge-ref: \$\{\{ needs\.check\.outputs\.forge-ref \}\}/);
  });

  it('when release.yml builds, then the tests run before the action, with a forge checkout and the GTK packages on Linux', () => {
    const build = job('build');
    assert.ok(build.indexOf('npm test') > 0 && build.indexOf('npm test') < build.indexOf('camaleaun/forge-action@'));
    assert.match(build, /FORGE_HOME: \$\{\{ github\.workspace \}\}\/forge/);
    assert.match(build, /name: Test\n\s+run: npm test/);
    assert.match(build, /if: matrix\.target == 'linux'[\s\S]*apt-get install[^\n]*libgtk-4-dev/);
  });

  it('when release.yml checks the tag, then the tag must equal v + the package.json version exactly (prereleases included)', () => {
    const check = job('check');
    assert.ok(!check.includes('%%-*'), 'the tag must not be stripped of its prerelease suffix');
    assert.match(check, /"v\$\{version\}" != "\$GITHUB_REF_NAME"/);
    assert.match(check, /if: startsWith\(github\.ref, 'refs\/tags\/v'\)/);
    assert.match(job('build'), /needs: check/);
  });

  it('when the packages job is read, then on both Linux runners it installs the .deb on ubuntu:24.04 and the .rpm on fedora and runs the installed app', () => {
    const packages = job('packages');
    assert.match(packages, /needs: \[check, build\]/);
    assert.match(packages, /ubuntu-24\.04-arm/);
    assert.match(packages, /name: dist-linux-\$\{\{ matrix\.arch \}\}/);
    assert.match(packages, /ubuntu:24\.04/);
    assert.match(packages, /fedora:41/);
    assert.match(packages, /apt-get install[^\n]*\.deb/);
    assert.match(packages, /dnf install[^\n]*\.rpm/);
    for (const word of ['hello-forge --version', 'hello-forge --greet', 'Hello, world!']) assert.ok(packages.includes(word), word);
  });

  it('when the packages-macos job is read, then it mounts the .dmg and runs the app in it', () => {
    const packages = job('packages-macos');
    assert.match(packages, /needs: \[check, build\]/);
    for (const word of ['name: dist-macos', 'hdiutil attach', '--version', '--greet']) assert.ok(packages.includes(word), word);
  });

  it('when the packages-windows job is read, then on x64 and arm64 it runs the portable .exe, which has no setup, checks that UPX 5.3.1 packed it and limits its size', () => {
    const packages = job('packages-windows');
    assert.match(packages, /needs: \[check, build\]/);
    assert.match(packages, /windows-2025, arch: x86_64/);
    assert.match(packages, /windows-11-arm, arch: arm64/);
    for (const word of ['--version', '--greet', "'Hello, world!'", '--forge-install', '-ne 2', '-gt 27KB', "5.31`0UPX!"]) assert.ok(packages.includes(word), word);
  });

  it('when the manifest job is read, then it checks the merged files with scripts/check-manifest.mjs and expects each package', () => {
    const manifest = job('manifest');
    assert.match(manifest, /node scripts\/check-manifest\.mjs latest\.json dist/);
    assert.match(manifest, /linux="deb,rpm,snap"/);
    assert.ok(manifest.includes('--expect "darwin-arm64:dmg;linux-x86_64:${linux};linux-arm64:${linux};windows-x86_64:exe;windows-arm64:exe"'));
  });

  it('when release.yml needs the version, then it asks forge info instead of reading forge.json', () => {
    const text = release();
    assert.ok(!text.includes('forge.json'), 'forge.json no longer exists');
    assert.ok(text.includes('forge/bin/forge info --field version'));
  });

  it('when release.yml signs, then macOS secrets are optional inputs of the action (ad-hoc without them)', () => {
    const build = job('build');
    for (const [input, secret] of [
      ['macos-certificate-p12', 'MACOS_CERTIFICATE_P12'],
      ['macos-certificate-password', 'MACOS_CERTIFICATE_PASSWORD'],
      ['macos-signing-identity', 'MACOS_SIGNING_IDENTITY'],
      ['notary-key-p8', 'NOTARY_KEY_P8'],
      ['notary-key-id', 'NOTARY_KEY_ID'],
      ['notary-issuer-id', 'NOTARY_ISSUER_ID'],
    ]) assert.ok(build.includes(`${input}: \${{ secrets.${secret} }}`), input);
    assert.ok(!release().includes('codesign'), 'signing goes through the action');
  });

  it('when release.yml runs as a dry run, then the manifest job still checks the merged files and latest.json', () => {
    const manifest = job('manifest');
    assert.match(manifest, /needs: \[check, build\]/);
    assert.ok(!/^\s+if:/m.test(manifest), 'the manifest must also run without a tag');
    assert.match(manifest, /pattern: dist-\*/);
    assert.match(manifest, /forge\/bin\/forge manifest --dir dist --tag/);
  });

  it('when release.yml publishes, then there is one publish job, only on v* tags, with a checkout and the dist-* artifacts', () => {
    const text = release();
    const publish = job('publish');
    assert.equal((text.match(/forge-action\/publish@/g) ?? []).length, 1);
    assert.match(publish, /if: startsWith\(github\.ref, 'refs\/tags\/v'\)/);
    assert.match(publish, /needs: \[check, manifest, packages, packages-macos, packages-windows\]/);
    assert.match(publish, /contents: write/);
    assert.ok(publish.indexOf('actions/checkout@v4') < publish.indexOf('forge-action/publish@'), 'gh release create needs a repository');
    assert.match(publish, /pattern: dist-\*/);
    assert.ok(!text.includes('gh release create'), 'the publish action creates the release');
  });

  it('when release.yml uploads, then it leaves packaging and artifact paths to the action', () => {
    const text = release();
    assert.ok(!/^\s*cpack /m.test(text), 'cpack runs inside the action');
    assert.ok(!/path: dist\/\*\s*$/m.test(text));
    assert.ok(!text.includes('macos-dmg.sh'), 'the DMG is built by the action');
  });
});

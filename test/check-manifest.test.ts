import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = join(import.meta.dirname, '..', 'scripts', 'check-manifest.mjs');
const BASE = 'https://github.com/o/r/releases/download/v1.0.0/';
const entry = (name: string, content: string) => ({ url: BASE + name, sha256: createHash('sha256').update(content).digest('hex'), size: Buffer.byteLength(content) });

// Writes the files and a latest.json that lists them: the kinds of package this app releases.
function withFixture(change: (manifest: any, dir: string) => void, run: (json: string, dir: string) => void) {
  const root = mkdtempSync(join(tmpdir(), 'check-manifest-'));
  const dir = join(root, 'dist');
  try {
    mkdirSync(dir);
    const files: Record<string, string> = { 'app-1.0.0-darwin-arm64.dmg': 'a', 'app-1.0.0-linux-x86_64.deb': 'b', 'app-1.0.0-windows-x86_64.exe': 'c' };
    for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
    const dmg = entry('app-1.0.0-darwin-arm64.dmg', 'a');
    const exe = entry('app-1.0.0-windows-x86_64.exe', 'c');
    const manifest = {
      version: '1.0.0',
      platforms: { 'darwin-arm64': dmg, 'windows-x86_64': exe },
      packages: { 'darwin-arm64': { dmg }, 'linux-x86_64': { deb: entry('app-1.0.0-linux-x86_64.deb', 'b') }, 'windows-x86_64': { exe } },
    };
    change(manifest, dir);
    const json = join(root, 'latest.json');
    writeFileSync(json, JSON.stringify(manifest));
    run(json, dir);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const check = (json: string, dir: string, ...extra: string[]) => spawnSync(process.execPath, [script, json, dir, ...extra], { encoding: 'utf8' });

describe('given latest.json and the merged release files', () => {
  it('when every file is listed with its real sha256 and size, then it exits 0', () => {
    withFixture(() => {}, (json, dir) => {
      const result = check(json, dir);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /3 files match latest\.json/);
    });
  });
  it('when a file has another sha256 than latest.json, then it fails naming the file', () => {
    withFixture((manifest) => { manifest.packages['linux-x86_64'].deb.sha256 = '0'.repeat(64); }, (json, dir) => {
      const result = check(json, dir);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /app-1\.0\.0-linux-x86_64\.deb: sha256 differs/);
    });
  });
  it('when the size differs, or a file is not listed at all, then it fails', () => {
    withFixture((manifest, dir) => {
      manifest.packages['linux-x86_64'].deb.size = 99;
      writeFileSync(join(dir, 'stray-1.0.0-linux-arm64.deb'), 'x');
    }, (json, dir) => {
      const result = check(json, dir);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /app-1\.0\.0-linux-x86_64\.deb: size differs/);
      assert.match(result.stderr, /stray-1\.0\.0-linux-arm64\.deb: not listed in latest\.json/);
    });
  });
  it('when --expect needs a platform or a kind that latest.json lacks, then it fails listing only what is missing', () => {
    withFixture(() => {}, (json, dir) => {
      const result = check(json, dir, '--expect', 'darwin-arm64:dmg;linux-arm64:deb;linux-x86_64:deb,rpm');
      assert.equal(result.status, 1);
      assert.match(result.stderr, /packages\.linux-arm64\.deb is missing/);
      assert.match(result.stderr, /packages\.linux-x86_64\.rpm is missing/);
      assert.doesNotMatch(result.stderr, /darwin|x86_64\.deb/);
    });
  });
  it('when everything expected is there, then --expect passes', () => {
    withFixture(() => {}, (json, dir) => {
      assert.equal(check(json, dir, '--expect', 'darwin-arm64:dmg;linux-x86_64:deb;windows-x86_64:exe').status, 0);
    });
  });
});

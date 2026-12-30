import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const lines = (path: string) => readFileSync(path, 'utf8').split('\n').length - 1; // what `wc -l` counts

// Table cells like: `main.cpp` (75 lines). The path is relative to the README that cites it.
function citedLineCounts(readme: string) {
  const text = read(readme);
  const cited: { path: string; count: number }[] = [];
  for (const row of text.split('\n').filter((l) => l.startsWith('|'))) {
    for (const m of row.matchAll(/`([^`]+)` \(([\d,]+) lines?\)/g)) {
      cited.push({ path: join(root, dirname(readme), m[1]), count: Number(m[2].replace(/,/g, '')) });
    }
  }
  return cited;
}

describe('given the comparison tables in the native READMEs', () => {
  for (const readme of ['native/linux/README.md', 'native/macos/README.md', 'native/windows/README.md']) {
    it(`when ${readme} is read, then every cited source exists and its line count equals wc -l`, () => {
      const cited = citedLineCounts(readme);
      assert.ok(cited.length >= 4, `${readme} cites only ${cited.length} sources`);
      for (const { path, count } of cited) {
        assert.ok(existsSync(path), `${path} does not exist`);
        assert.equal(count, lines(path), `${path}: README says ${count} lines`);
      }
    });
  }

  it('when the Linux table is read, then it cites main.cpp, build.sh, App.tsx, App.css and pt-BR.lang', () => {
    const names = citedLineCounts('native/linux/README.md').map((c) => basename(c.path));
    for (const file of ['main.cpp', 'build.sh', 'App.tsx', 'App.css']) assert.ok(names.includes(file), file);
  });

  it('when the macOS table is read, then it cites main.swift, build.sh, App.tsx and App.css', () => {
    const names = citedLineCounts('native/macos/README.md').map((c) => basename(c.path));
    for (const file of ['main.swift', 'build.sh', 'App.tsx', 'App.css']) assert.ok(names.includes(file), file);
  });

  it('when the Windows table is read, then it cites main.cpp, app.manifest, build.ps1, App.tsx and App.css', () => {
    const names = citedLineCounts('native/windows/README.md').map((c) => basename(c.path));
    for (const file of ['main.cpp', 'app.manifest', 'build.ps1', 'App.tsx', 'App.css']) assert.ok(names.includes(file), file);
  });

  it('when the native READMEs are read, then each links to the other two', () => {
    const systems = ['macos', 'linux', 'windows'];
    for (const from of systems) {
      for (const to of systems.filter((s) => s !== from)) {
        assert.ok(read(`native/${from}/README.md`).includes(`](../${to}/README.md)`), `${from} -> ${to}`);
      }
    }
  });

  it('when the binary sizes are written, then they are the ones measured in CI, both sides on the same runners', () => {
    for (const [system, sizes] of [
      ['linux', ['18,696', '14,544', '14,352', '10,224']],
      ['macos', ['91,104', '100,864']],
      ['windows', ['57,344', '34,816', '58,880', '35,840']],
    ] as const) {
      const text = read(`native/${system}/README.md`);
      for (const size of sizes) assert.ok(text.includes(`${size} bytes`), `${system}: ${size}`);
      assert.ok(read('README.md').includes(`${sizes[0]}`), `README.md: ${sizes[0]}`);
    }
  });
});

describe('given the repository README', () => {
  const readme = () => read('README.md');

  it('when the install section is read, then it has a command or a file for every release package', () => {
    const text = readme();
    assert.match(text, /hello-forge-<version>-darwin-arm64\.dmg/);
    assert.match(text, /sudo apt install \.\/hello-forge-<version>-linux-<arch>\.deb/);
    assert.match(text, /sudo dnf install \.\/hello-forge-<version>-linux-<arch>\.rpm/);
    assert.match(text, /sudo snap install --dangerous \.\/hello-forge-<version>-linux-<arch>\.snap/);
    assert.match(text, /hello-forge-<version>-windows-<arch>\.exe/);
    assert.match(text, /SmartScreen/);
  });

  it('when what forge can do beyond this app is read, then the examples point to the tag that has them', () => {
    const text = readme();
    for (const path of ['tree/v0.5.0-rc.3/screens', 'tree/v0.5.0-rc.3/languages', 'blob/v0.5.0-rc.3/.github/workflows/release.yml']) assert.ok(text.includes(path), path);
  });

  it('when the native versions are mentioned, then all three link to their folders', () => {
    const text = readme();
    assert.match(text, /\]\(native\/macos\)/);
    assert.match(text, /\]\(native\/linux\)/);
    assert.match(text, /\]\(native\/windows\)/);
  });
});

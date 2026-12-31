// The app is the same program as the hand-written ones in native/: one window, a text and a button, in English.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const forgeHome = process.env.FORGE_HOME ?? fileURLToPath(new URL('../../forge', import.meta.url));
const version: string = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')).version;
const read = (file: string) => readFileSync(join(project, file), 'utf8');

describe('given the app sources', () => {
  it('when App.tsx is read, then it is one window with the text and the Greet button (Enter), without translations or screens', () => {
    const app = read('App.tsx');
    assert.match(app, /<window title="Hello, forge">\s*<text class="message">\{message\}<\/text>\s*<button primary onClick=\{greet\}>Greet<\/button>\s*<\/window>/);
    assert.doesNotMatch(app, /__\(|<steps|<select|<progress/);
    for (const gone of ['screens', 'languages']) assert.ok(!existsSync(join(project, gone)), gone);
  });

  it('when App.css is read, then the window has the size of the hand-written ones and no color is hardcoded', () => {
    const css = read('App.css');
    assert.match(css, /window\s*\{ width: 320px; height: 120px; padding: 20px; gap: 12px; align-items: start; \}/);
    assert.match(css, /button\s*\{ width: 100px; \}/);
    assert.doesNotMatch(css, /color|background/);
  });

  it('when package.json is read, then the app leaves out the setup and dark mode, packs the Windows download with UPX, and has no translation settings', () => {
    assert.deepEqual(JSON.parse(read('package.json')).forge, { install: false, darkMode: false, windows: { compress: 'upx' } });
  });
});

describe('given the sources generated for each target', () => {
  const out: Record<string, string> = {};
  before(() => {
    for (const target of ['macos', 'linux', 'windows']) {
      out[target] = mkdtempSync(join(tmpdir(), `hello-forge-${target}-`));
      const result = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(forgeHome, 'src/cli/forge.ts'), 'build', '--strict-i18n', '--target', target, '--project', project, '--out', out[target]], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
    }
  });
  after(() => { for (const dir of Object.values(out)) rmSync(dir, { recursive: true, force: true }); });
  const files = (target: string) => readdirSync(out[target], { recursive: true, encoding: 'utf8' });

  it('when they are listed, then there is no language, download, setup or theme code', () => {
    for (const target of Object.keys(out)) {
      assert.deepEqual(files(target).filter((name) => /^(i18n|http|messages|lang|win_setup|win_wizard|win_theme\.cpp|setup\.cpp)/.test(name)), [], target);
    }
  });

  it('when the Linux ones are read, then the app id uses underscores, the package is hello-forge and the desktop theme is not followed', () => {
    assert.ok(existsSync(join(out.linux, 'local.forge.hello_forge.desktop')), files('linux').join(', '));
    const cmake = readFileSync(join(out.linux, 'CMakeLists.txt'), 'utf8');
    assert.ok(cmake.includes(`CPACK_PACKAGE_FILE_NAME "hello-forge-${version}-linux-\${FORGE_ARCH}\${FORGE_VARIANT_SUFFIX}"`));
    assert.doesNotMatch(cmake, /soup/);
    assert.doesNotMatch(readFileSync(join(out.linux, 'ui_linux.cpp'), 'utf8'), /color-scheme/);
  });

  it('when the Windows one is read, then the hand-written build downloads the same UPX, checks the same SHA-256 and packs with the same parameters', () => {
    const cmake = readFileSync(join(out.windows, 'CMakeLists.txt'), 'utf8');
    const pinned = /forge_upx\(FORGE_UPX_PROGRAM\s+"([^"]+)"\s+"([0-9a-f]{64})"\)/.exec(cmake);
    const flags = /COMMAND "\$\{FORGE_UPX_PROGRAM\}" (--best .*?) -o /.exec(cmake);
    assert.ok(pinned && flags, 'forge packs with UPX');
    const ps1 = read('native/windows/build.ps1');
    for (const part of [`'${pinned[1]}'`, `'${pinned[2]}'`, ` ${flags[1]} -o `]) assert.ok(ps1.includes(part), part);
  });

  it('when the icons are compared, then the hand-written macOS and Windows apps carry the same files', () => {
    assert.deepEqual(readFileSync(join(project, 'native/macos/AppIcon.icns')), readFileSync(join(out.macos, 'AppIcon.icns')));
    assert.deepEqual(readFileSync(join(project, 'native/windows/app.ico')), readFileSync(join(out.windows, 'app.ico')));
  });
});

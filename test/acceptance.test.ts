import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { upxHeader } from './upx.ts';

const project = fileURLToPath(new URL('../', import.meta.url));
const forgeHome = process.env.FORGE_HOME ?? fileURLToPath(new URL('../../forge', import.meta.url));
const isLinux = process.platform === 'linux';
const isWindows = process.platform === 'win32';
const hasCmake = spawnSync('cmake', ['--version']).status === 0;
const hasGtk = isLinux && spawnSync('pkg-config', ['--exists', 'gtk4']).status === 0;
// vswhere ships with every Visual Studio since 2017 and always lives here.
const hasMsvc = isWindows && existsSync(join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft Visual Studio/Installer/vswhere.exe'));
const canBuild = hasCmake && (process.platform === 'darwin' || hasGtk || hasMsvc);
const target = isWindows ? 'windows' : isLinux ? 'linux' : 'macos';
// The Linux program links GTK 4 dynamically and the macOS one AppKit; the Windows one carries the C++ runtime.
const MAX_BINARY_BYTES = (isWindows ? 37 : 200) * 1024;
// Below the size of the program, so that a release file that was not packed fails.
const MAX_WINDOWS_RELEASE_BYTES = 27 * 1024;
const version: string = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')).version;
let work = '';
let binary = '';

const run = (...args: string[]) => spawnSync(binary, args, { encoding: 'utf8' });

describe('given the hello-world sources and a forge checkout', { skip: !canBuild && 'needs cmake and macOS, Windows with the Visual Studio C++ tools, or Linux with GTK 4 (libgtk-4-dev)' }, () => {
  before(() => {
    assert.ok(existsSync(join(forgeHome, 'bin/forge')), `forge not found at ${forgeHome} (set FORGE_HOME)`);
    work = mkdtempSync(join(tmpdir(), 'forge-hello-'));
    const generated = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(forgeHome, 'src/cli/forge.ts'), 'build', '--strict-i18n', '--target', target, '--project', project, '--out', join(work, 'src')], { encoding: 'utf8' });
    assert.equal(generated.status, 0, generated.stderr);
    const configure = spawnSync('cmake', ['-S', join(work, 'src'), '-B', join(work, 'build'), ...(isWindows ? [] : ['-G', 'Unix Makefiles'])], { encoding: 'utf8' });
    assert.equal(configure.status, 0, configure.stdout + configure.stderr);
    const build = spawnSync('cmake', ['--build', join(work, 'build'), '--config', 'Release'], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stdout + build.stderr);
    binary = isWindows ? join(work, 'build/hello-forge.exe') : isLinux ? join(work, 'build/hello-forge') : join(work, 'build/hello-forge.app/Contents/MacOS/hello-forge');
    // Measured as it is released, with the ad-hoc signature, like the hand-written app.
    if (target === 'macos') assert.equal(spawnSync('codesign', ['--force', '--deep', '-s', '-', join(work, 'build/hello-forge.app')]).status, 0);
  });
  after(() => rmSync(work, { recursive: true, force: true }));

  it('when "hello-forge --greet" runs, then it prints the greeting', () => {
    assert.equal(run('--greet').stdout, 'Hello, world!\n');
  });

  it('when "hello-forge --version" runs, then it prints the version from package.json', () => {
    assert.equal(run('--version').stdout, `${version}\n`);
  });

  it('when "hello-forge --help" runs, then it lists the options', () => {
    const { stdout } = run('--help');
    for (const flag of ['--greet', '--version', '--help']) assert.ok(stdout.includes(flag), flag);
  });

  it('when it runs with an option it does not have, then the exit code is 2', () => {
    for (const option of ['--nope', '--forge-install']) assert.equal(run(option).status, 2, option);
  });

  // On Windows the file that is downloaded is the program packed by UPX; the other systems download packages.
  describe('and the Windows release file', { skip: !isWindows && 'UPX packs only Windows programs' }, () => {
    const release = () => join(work, `build/hello-forge-${version}-windows-${process.arch === 'arm64' ? 'arm64' : 'x86_64'}.exe`);

    it('when it is read, then UPX 5.3.1 packed it with LZMA and it is smaller than the program', () => {
      assert.equal(upxHeader(binary), null);
      assert.deepEqual([upxHeader(release())?.version, upxHeader(release())?.method], ['5.31', 14]);
      console.log(`# hello-forge release file size: ${statSync(release()).size} bytes`);
      assert.ok(statSync(release()).size < MAX_WINDOWS_RELEASE_BYTES, `${statSync(release()).size} bytes`);
    });

    it('when it runs the commands, then it prints and exits as the program does', () => {
      for (const args of [['--greet'], ['--version'], ['--help'], ['--nope'], ['--forge-install', '--quiet']]) {
        const [plain, packed] = [run(...args), spawnSync(release(), args, { encoding: 'utf8' })];
        assert.deepEqual([packed.stdout, packed.stderr, packed.status], [plain.stdout, plain.stderr, plain.status], args.join(' '));
      }
      assert.equal(spawnSync(release(), ['--version'], { encoding: 'utf8' }).stdout, `${version}\n`);
    });
  });

  it('when the binary size is measured, then it is under the limit of its system', () => {
    const size = statSync(binary).size;
    console.log(`# hello-forge binary size: ${size} bytes`);
    assert.ok(size < MAX_BINARY_BYTES, `${size} bytes`);
  });
});

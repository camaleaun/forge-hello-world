// The hand-written app of this system does everything the forge app does: every check runs on both and expects the same,
// so that comparing their sizes is fair. What cannot be watched from outside is read in the sources.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { upxHeader } from './upx.ts';

const project = fileURLToPath(new URL('../', import.meta.url));
const forgeHome = process.env.FORGE_HOME ?? fileURLToPath(new URL('../../forge', import.meta.url));
const isMac = process.platform === 'darwin';
const isLinux = process.platform === 'linux';
const isWindows = process.platform === 'win32';
const has = (command: string, ...args: string[]) => spawnSync(command, args).status === 0;
const vswhere = join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft Visual Studio/Installer/vswhere.exe');
const canBuild = has('cmake', '--version') && (isMac ? has('swiftc', '--version') : isWindows ? existsSync(vswhere)
  : isLinux && has('pkg-config', '--exists', 'gtk4') && ['xvfb-run', 'xdotool', 'import', 'xprop', 'dbus-run-session'].every((tool) => has('which', tool)));
const skip = !canBuild && !process.env.CI && 'needs cmake and the tools of this system (on Linux also xvfb, xdotool, imagemagick, x11-utils and dbus)';
const read = (file: string) => readFileSync(join(project, file), 'utf8');
const version: string = JSON.parse(read('package.json')).version;

function run(command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; timeout?: number } = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 120_000, ...options });
  assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stdout}${result.stderr}`);
  return result.stdout;
}

let work = '';
let forge = '';
let native = '';
// Windows only: the two as they are downloaded, packed by UPX.
let forgePacked = '';
let nativePacked = '';

function build() {
  work = mkdtempSync(join(tmpdir(), 'hello-parity-'));
  const target = isWindows ? 'windows' : isLinux ? 'linux' : 'macos';
  run(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(forgeHome, 'src/cli/forge.ts'), 'build', '--target', target, '--project', project, '--out', join(work, 'src')]);
  run('cmake', ['-S', join(work, 'src'), '-B', join(work, 'build'), ...(isWindows ? [] : ['-G', 'Unix Makefiles'])]);
  run('cmake', ['--build', join(work, 'build'), '--config', 'Release']);
  const out = join(work, 'native');
  if (isWindows) run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(project, 'native/windows/build.ps1'), out]);
  else run('bash', [join(project, `native/${isLinux ? 'linux' : 'macos'}/build.sh`), out]);
  const app = 'hello-forge.app/Contents/MacOS/hello-forge';
  forge = join(work, 'build', isWindows ? 'hello-forge.exe' : isLinux ? 'hello-forge' : app);
  // PARITY_BINARY: another program to hold against the forge one (an experiment).
  native = process.env.PARITY_BINARY ?? join(out, isWindows ? 'hello-forge.exe' : isLinux ? 'hello-forge' : app);
  forgePacked = join(work, 'build', `hello-forge-${version}-windows-${process.arch === 'arm64' ? 'arm64' : 'x86_64'}.exe`);
  nativePacked = join(out, 'hello-forge-upx.exe');
  if (isMac) run('codesign', ['--force', '--deep', '-s', '-', join(work, 'build/hello-forge.app')]);
}

describe('given the forge app and the hand-written one of this system', { skip }, () => {
  before(build, { timeout: 600_000 });
  after(() => rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it('when both are run with commands and unknown options, then they print the same and exit the same', () => {
    const cli = (binary: string, args: string[]) => {
      const { stdout, stderr, status } = spawnSync(binary, args, { encoding: 'utf8', timeout: 20_000 });
      return { stdout, stderr, status };
    };
    // --version is each app's own number; a lone -psn_ argument opens a window only on macOS (checked below).
    for (const args of [['--greet'], ['--help'], ['--nope'], ['--greet', 'more'], ['-psn_0', 'more'], [''], ...(isMac ? [] : [['-psn_0']])]) assert.deepEqual(cli(native, args), cli(forge, args), args.join(' '));
  });

  describe('and on Windows', { skip: !isWindows && 'Windows only' }, () => {
    let probe = '';
    let host = '';
    before(() => {
      const vs = run(vswhere, ['-latest', '-products', '*', '-property', 'installationPath']).trim();
      const vcvars = join(vs, 'VC/Auxiliary/Build', process.arch === 'arm64' ? 'vcvarsarm64.bat' : 'vcvars64.bat');
      probe = join(work, 'win-probe.exe');
      const env = { ...process.env, PATH: `${join(vswhere, '..')};${process.env.PATH}`, HF_VCVARS: vcvars, HF_SRC: join(project, 'test/gui/win-probe.cpp') };
      const result = spawnSync('cmd.exe', ['/d', '/s', '/c', '"call "%HF_VCVARS%" >nul && cl /nologo /std:c++20 /EHsc /W4 /WX "%HF_SRC%" /Fe:win-probe.exe user32.lib gdi32.lib"'], { cwd: work, env, encoding: 'utf8', windowsVerbatimArguments: true });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      // forge's test program that gives another one a real console and writes down what appeared on it.
      host = join(work, 'console-host.exe');
      const built = spawnSync('cmd.exe', ['/d', '/s', '/c', '"call "%HF_VCVARS%" >nul && cl /nologo /std:c++20 /EHsc /utf-8 "%HF_SRC%" /Fe:console-host.exe user32.lib"'], { cwd: work, env: { ...env, HF_SRC: join(forgeHome, 'test/gen/fixtures/win_console_host.cpp') }, encoding: 'utf8', windowsVerbatimArguments: true });
      assert.equal(built.status, 0, built.stdout + built.stderr);
    });

    it('when the four programs run in a console with nothing redirected, then the same text appears on it', () => {
      const screen = (binary: string, option: string) => {
        const file = join(work, 'screen.txt');
        rmSync(file, { force: true });
        const { status } = spawnSync(host, [file, binary, option], { encoding: 'utf8', timeout: 40_000 });
        return { status, text: readFileSync(file, 'utf8') };
      };
      for (const option of ['--greet', '--help', '--nope']) {
        const expected = screen(forge, option);
        // In a real console forge's program writes no error message (only the exit code 2 tells), and the hand-written
        // one does the same: the error is asserted to be equal here, and read through a pipe below.
        if (option !== '--nope') assert.match(expected.text, /Hello, world!|--greet/);
        for (const binary of [forgePacked, native, nativePacked]) assert.deepEqual(screen(binary, option), expected, `${binary} ${option}`);
      }
    });

    it('when the packed ones are read, then the same UPX packed both with the same method and level', () => {
      assert.ok(upxHeader(forgePacked), 'forge packed its release file');
      assert.deepEqual(upxHeader(nativePacked), upxHeader(forgePacked));
    });

    for (const [kind, packed] of [['as built', false], ['packed by UPX', true]] as const) {
      describe(`and both ${kind}`, () => {
        it('when commands run through a pipe, then they print the same and exit the same', () => {
          const cli = (binary: string, args: string[]) => {
            const { stdout, stderr, status } = spawnSync(binary, args, { encoding: 'utf8', timeout: 20_000 });
            return { stdout, stderr, status };
          };
          for (const args of [['--greet'], ['--help'], ['--nope'], ['--greet', 'more'], ['-psn_0', 'more'], [''], ['-psn_0']]) assert.deepEqual(cli(packed ? nativePacked : native, args), cli(packed ? forgePacked : forge, args), args.join(' '));
        });

      async function watch(binary: string, commands: string[], args: string[] = []) {
        const child = spawn(binary, args, { stdio: 'ignore' });
        const exit = new Promise<number | null>((resolve) => child.on('exit', resolve));
        try {
          const lines = run(probe, [String(child.pid), ...commands], { timeout: 30_000 });
          return { lines: lines.trim().split(/\r?\n/), exit: commands.includes('close') ? await exit : null };
        } finally {
          child.kill();
        }
      }
      const [forgeOne, nativeOne] = [() => (packed ? forgePacked : forge), () => (packed ? nativePacked : native)];
      const same = async (commands: string[], args: string[] = []) => {
        const expected = await watch(forgeOne(), commands, args);
        assert.deepEqual(await watch(nativeOne(), commands, args), expected);
        return expected;
      };

      it('when they open, then the window, its icon and the controls (placed by the size of their texts) are the same', async () => {
        const { lines } = await same(['back', 'state']);
        assert.match(lines[0], / icon=1$/);
        assert.match(lines.join('\n'), /^Button .* focus=1 "Greet"$/m);
      });
      it('when Enter is pressed, then the label says hello and is measured again; a key held down does nothing', async () => {
        const { lines } = await same(['back', 'held', 'state', 'enter', 'state']);
        assert.match(lines[1], /"Press the button"$/);
        assert.match(lines[4], /"Hello, world!"$/);
      });
      it('when another window takes the front and the user returns, then the focus is where it was', async () => {
        await same(['back', 'back', 'state']);
      });
      it('when the scale of the monitor changes, then fonts, sizes and places follow', async () => {
        await same(['back', 'dpi', '144', 'state', 'dpi', '192', 'enter', 'state']);
      });
      it('when resized smaller, then it keeps its first size; closed, it exits 0', async () => {
        assert.equal((await same(['resize', '100', '50', 'state', 'close'])).exit, 0);
      });
      it('when drawn, then the client areas are the same pixel by pixel', async () => {
        const picture = async (binary: string, name: string) => {
          await watch(binary, ['back', 'shot', join(work, `${name}-open.raw`), 'enter', 'shot', join(work, `${name}-enter.raw`)]);
          return ['open', 'enter'].map((step) => readFileSync(join(work, `${name}-${step}.raw`)));
        };
        const [expected, actual] = [await picture(forgeOne(), 'forge'), await picture(nativeOne(), 'native')];
        expected.forEach((pixels, i) => assert.ok(pixels.equals(actual[i]), `picture ${i} differs`));
      });
      it('when the manifests are read, then both ask Windows for the same things', () => {
        const asks = (binary: string) => {
          const manifest = /<assembly[\s\S]*?<\/assembly>/.exec(readFileSync(binary, 'latin1'))?.[0] ?? '';
          return ['Microsoft.Windows.Common-Controls', 'requestedExecutionLevel', 'PerMonitorV2', '>UTF-8<', '{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}', 'type="win32" name="local.']
            .filter((part) => manifest.includes(part));
        };
        assert.deepEqual(asks(nativeOne()), asks(forgeOne()));
        assert.equal(asks(nativeOne()).length, 6);
      });
      });
    }
  });

  describe('and on Linux', { skip: !isLinux && 'Linux only' }, () => {
    const watch = (binary: string, name: string, args: string[] = []) => {
      const out = join(work, `shots-${name}`);
      run('mkdir', ['-p', out]);
      run('xvfb-run', ['-a', '-s', '-screen 0 1280x800x24', 'dbus-run-session', '--', 'bash', join(project, 'test/gui/linux-probe.sh'), binary, out, ...args], { timeout: 90_000 });
      return { out, seen: readFileSync(join(out, 'seen.txt'), 'utf8') };
    };
    for (const [what, args] of [['they are opened', []]] as const) {
      it(`when ${what}, then size, class, Enter, minimum size, Ctrl+Q and the pictures are the same`, () => {
        const expected = watch(forge, 'forge', [...args]);
        const actual = watch(native, 'native', [...args]);
        assert.match(expected.seen, /Ctrl\+Q: exit 0/);
        assert.equal(actual.seen, expected.seen);
        for (const picture of ['open.png', 'enter.png']) {
          const difference = spawnSync('compare', ['-metric', 'AE', join(expected.out, picture), join(actual.out, picture), 'null:'], { encoding: 'utf8' });
          assert.equal(difference.stderr.trim(), '0', `pixels of ${picture} that differ`);
        }
      });
    }
  });

  describe('and on macOS', { skip: !isMac && 'macOS only' }, () => {
    let probe = '';
    before(() => {
      probe = join(work, 'mac-probe.dylib');
      run('clang', ['-dynamiclib', '-fobjc-arc', '-framework', 'Cocoa', '-o', probe, join(project, 'test/gui/mac-probe.m')]);
    });
    // macOS adds "Quit and Keep Windows" to the menu on its own, sometimes after the probe has already read it.
    const watch = (binary: string, args: string[] = []) => run(binary, args, { env: { ...process.env, DYLD_INSERT_LIBRARIES: probe }, timeout: 30_000 })
      .replace(/^menu "Quit and Keep Windows".*\n/m, '');

    it('when they open, then window, menu, controls, the Enter key and quitting on close are the same', () => {
      for (const args of [[], ['-psn_0']]) {
        const [expected, actual] = [watch(forge, args), watch(native, args)];
        assert.match(expected, /enter handled=1/);
        // Where center() puts the window: the runners round that half point differently for each of the two programs.
        const at = (seen: string) => /at=(\d+),(\d+)/.exec(seen)!.slice(1).map(Number);
        at(actual).forEach((value, i) => assert.ok(Math.abs(value - at(expected)[i]) <= 1, `centered at ${at(actual)}, forge at ${at(expected)}`));
        assert.equal(actual.replace(/at=\S+/, ''), expected.replace(/at=\S+/, ''));
      }
    });
  });
});

describe('given what cannot be watched from outside, read in the hand-written sources', () => {
  it('when Windows main.cpp is read, then the console gets UTF-8 and gets its code page back', () => {
    const cpp = read('native/windows/main.cpp');
    assert.match(cpp, /SetConsoleOutputCP\(CP_UTF8\)/);
    assert.match(cpp, /SetConsoleOutputCP\(code_page\)/);
  });
  it('when Windows main.cpp is read, then a window that opens on a monitor with another scale is sized again', () => {
    assert.match(read('native/windows/main.cpp'), /dpi != GetDpiForSystem\(\)[\s\S]*SetWindowPos\(window, nullptr, 0, 0[\s\S]*ShowWindow/);
  });
});

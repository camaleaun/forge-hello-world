import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { upxHeader } from './upx.ts';

const dir = fileURLToPath(new URL('../native/windows/', import.meta.url));
const buildScript = join(dir, 'build.ps1');
const read = (file: string) => readFileSync(join(dir, file), 'utf8');
const swift = readFileSync(new URL('../native/macos/main.swift', import.meta.url), 'utf8');

// vswhere ships with every Visual Studio since 2017 and always lives here.
const vswhere = join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft Visual Studio/Installer/vswhere.exe');
const hasMsvc = process.platform === 'win32' && existsSync(vswhere)
  && spawnSync(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { encoding: 'utf8' }).stdout.trim() !== '';
const skipReason = 'needs Windows with the Visual Studio C++ tools';

function helpOf(source: string, pattern: RegExp) {
  const match = source.match(pattern);
  assert.ok(match, `help text not found with ${pattern}`);
  return match[1];
}
const swiftHelp = () => helpOf(swift, /let help = """\n([\s\S]*?)\n"""/);
const build = (out: string, cwd?: string) =>
  spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', buildScript, out], { encoding: 'utf8', cwd });

describe('given the hand-written native Windows hello (C++ + Win32), read as text', () => {
  it('when the folder is listed, then main.cpp, app.manifest, build.ps1 and README.md exist', () => {
    for (const file of ['main.cpp', 'app.manifest', 'build.ps1', 'README.md']) assert.ok(existsSync(join(dir, file)), file);
  });

  it('when main.cpp is read, then the texts and the version are the same as in the Swift version', () => {
    const cpp = read('main.cpp');
    for (const text of ['Press the button', 'Greet', 'Hello, world!', 'Hello, forge']) {
      assert.ok(cpp.includes(`"${text}"`), text);
      assert.ok(swift.includes(`"${text}"`), `${text} (swift)`);
    }
    assert.match(cpp, /"0\.1\.0"/);
  });

  it('when the help texts are extracted, then C++ and Swift print the same help', () => {
    assert.equal(helpOf(read('main.cpp'), /R"HELP\(([\s\S]*?)\)HELP"/), swiftHelp());
  });

  it('when main.cpp is read, then the command line is handled before any window exists', () => {
    const cpp = read('main.cpp');
    assert.ok(cpp.indexOf('"--greet"') > 0 && cpp.indexOf('"--greet"') < cpp.indexOf('RegisterClassExW('), 'the CLI comes first');
  });

  it('when main.cpp is read, then a parent console is attached only when stdout is not already a pipe or a file', () => {
    const cpp = read('main.cpp');
    assert.match(cpp, /GetFileType/);
    assert.match(cpp, /AttachConsole\(ATTACH_PARENT_PROCESS\)/);
  });

  it('when app.manifest is read, then it asks for the modern controls, per-monitor DPI and no administrator', () => {
    const manifest = read('app.manifest');
    assert.match(manifest, /Microsoft\.Windows\.Common-Controls/);
    assert.match(manifest, /PerMonitorV2/);
    assert.match(manifest, /level="asInvoker"/);
  });

  it('when build.ps1 is read, then it is ASCII (Windows PowerShell 5.1 misreads UTF-8 without a BOM), finds MSVC with vswhere and links the C runtime as forge does (the system UCRT, the rest inside)', () => {
    const ps1 = read('build.ps1');
    assert.ok(/^[\x00-\x7f]*$/.test(ps1), 'ASCII only');
    assert.match(ps1, /vswhere\.exe/);
    assert.match(ps1, /\/MT /);
    assert.match(ps1, /\/NODEFAULTLIB:libucrt\.lib \/DEFAULTLIB:ucrt\.lib/);
    assert.match(ps1, /\/O1/);
  });
});

describe('given the size comparison with forge must be fair', () => {
  it('when build.ps1 is read, then it compiles and links with the parameters forge uses', () => {
    const ps1 = read('build.ps1');
    for (const flag of ['/O1', '/DNDEBUG', '/D_HAS_EXCEPTIONS=0', '/GR-', '/Gy', '/Gw', '/MT', '/utf-8', '/OPT:REF', '/OPT:ICF', '/INCREMENTAL:NO', '/NODEFAULTLIB:libucrt.lib', '/DEFAULTLIB:ucrt.lib']) assert.ok(ps1.includes(`${flag} `), flag);
  });

  it('when the resources are read, then the .exe carries the app icon and the version information, as the forge one does', () => {
    const rc = read('app.rc');
    assert.match(rc, /^1 ICON "app\.ico"$/m);
    assert.match(rc, /VS_VERSION_INFO VERSIONINFO/);
    assert.ok(existsSync(join(dir, 'app.ico')), 'app.ico');
    const ps1 = read('build.ps1');
    assert.match(ps1, /rc \/nologo .*app\.rc/);
    assert.ok(ps1.includes('app.res'), 'the resources are linked');
  });
});

describe('given the native Windows hello and a Windows machine with the Visual Studio C++ tools', { skip: !hasMsvc && !(process.platform === 'win32' && process.env.CI) && skipReason }, () => {
  let out = '';
  let binary = '';
  let buildErrors = '';
  const run = (...args: string[]) => spawnSync(binary, args, { encoding: 'utf8' });

  before(() => {
    out = mkdtempSync(join(tmpdir(), 'hello native windows-'));
    const result = build(out);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    buildErrors = result.stderr;
    binary = join(out, 'hello-forge.exe');
  });
  after(() => rmSync(out, { recursive: true, force: true }));

  it('when built into a folder with spaces, then the program and the program packed by UPX are the only files there', () => {
    assert.deepEqual(readdirSync(out).sort(), ['hello-forge-upx.exe', 'hello-forge.exe']);
    console.log(`# native windows hello-forge binary size: ${statSync(binary).size} bytes, ${statSync(join(out, 'hello-forge-upx.exe')).size} with UPX`);
  });

  it('when the packed one is read, then UPX 5.3.1 packed it with LZMA and it is smaller', () => {
    const packed = join(out, 'hello-forge-upx.exe');
    assert.equal(upxHeader(binary), null);
    assert.deepEqual([upxHeader(packed)?.version, upxHeader(packed)?.method], ['5.31', 14]);
    assert.ok(statSync(packed).size < statSync(binary).size);
  });

  it('when the packed one runs the commands, then it prints and exits as the program', () => {
    for (const args of [['--greet'], ['--version'], ['--help'], ['--nope']]) {
      const [plain, packed] = [run(...args), spawnSync(join(out, 'hello-forge-upx.exe'), args, { encoding: 'utf8' })];
      assert.deepEqual([packed.stdout, packed.stderr, packed.status], [plain.stdout, plain.stderr, plain.status], args.join(' '));
    }
  });

  it('when built, then nothing is printed on stderr', () => {
    assert.equal(buildErrors, '');
  });

  it('when run with --greet, then it prints the greeting with a plain newline (no \\r)', () => {
    const result = run('--greet');
    assert.equal(result.stdout, 'Hello, world!\n');
    assert.equal(result.status, 0);
  });

  it('when run with --version, then it prints 0.1.0', () => {
    assert.equal(run('--version').stdout, '0.1.0\n');
  });

  it('when run with --help, then it prints the Swift help text', () => {
    assert.equal(run('--help').stdout, swiftHelp() + '\n');
  });

  it('when run with an unknown option, then the exit code is 2 and stderr points to --help', () => {
    const result = run('--nope');
    assert.equal(result.status, 2);
    assert.equal(result.stderr, 'unknown option: --nope (see --help)\n');
  });

  it('when the output folder is a relative path, then it is relative to where the script was called from', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'hello-native-windows-cwd-'));
    try {
      const result = build('rel-out', cwd);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.ok(existsSync(join(cwd, 'rel-out/hello-forge.exe')));
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});

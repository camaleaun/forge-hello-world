<p align="center"><img src="icon.svg" alt="hello-forge icon" width="128"></p>

# forge-hello-world

The app is called **hello-forge** (`hello` is too generic and may clash with other programs). The window title "Hello, forge" and this repository's name stay.

The smallest [forge](https://github.com/camaleaun/forge) app: one window with a text and a **Greet** button, and a command line (`--greet`, `--version`, `--help`). It is written as a tiny web app, and it is the same program as the three written by hand in [`native/macos`](native/macos) (Swift + AppKit), [`native/linux`](native/linux) (C++ + GTK 4) and [`native/windows`](native/windows) (C++ + Win32), so that their code and size can be compared.

- `App.tsx`: the window, the button and the command.
- `App.css`: the sizes; no colors.
- `package.json`: name and version, and `"forge": { "install": false, "darkMode": false, "windows": { "compress": "upx" } }`.
- `icon.svg`: the app icon.

```tsx
const message = state('Press the button');
function greet() { message.set('Hello, world!'); }
```

## What this app leaves out

forge does more than this app uses. It is English only; the Windows `.exe` never installs itself; and Windows and Linux are always light (macOS follows the system, which costs no code). All of that is there for an app that asks for it, as [fTorrent](https://github.com/camaleaun/ftorrent) does, and the [forge documentation](https://github.com/camaleaun/forge) explains it. Up to tag `v0.5.0-rc.3` this repository was the example of it: [several screens](https://github.com/camaleaun/forge-hello-world/tree/v0.5.0-rc.3/screens), [translations](https://github.com/camaleaun/forge-hello-world/tree/v0.5.0-rc.3/languages) with language variants and downloads, the Windows setup and [a release with every package](https://github.com/camaleaun/forge-hello-world/blob/v0.5.0-rc.3/.github/workflows/release.yml).

## Size

| Program | forge | hand-written |
|---|---|---|
| macOS arm64 | 91,072 bytes (10% smaller) | 100,912 bytes (11% bigger) |
| Linux x86_64 | 18,696 bytes (0% bigger) | 18,640 bytes (0% smaller) |
| Linux arm64 | 14,352 bytes (40% bigger) | 10,224 bytes (29% smaller) |
| Windows x64 | 36,864 bytes (1% bigger) | 36,352 bytes (1% smaller) |
| Windows x64, with UPX | 26,112 bytes (2% smaller) | 26,624 bytes (2% bigger) |
| Windows arm64 | 36,864 bytes (same size) | 36,864 bytes (same size) |
| Windows arm64, with UPX | 26,112 bytes (same size) | 26,112 bytes (same size) |

The program only (not the package), measured in CI, both sides on the same runners. Details in each `native` README.

UPX applies only to Windows: the macOS and Linux programs are not packed. The released Windows `.exe` is packed with [UPX](https://upx.github.io/) 5.3.1 (`--best --lzma`), and the hand-written build packs its program with the same release, checked by the same SHA-256, and the same parameters. A packed program unpacks itself in memory when it starts, and some antivirus programs look at packed files with more suspicion.

The comparison is between programs that do the same things: [`test/parity.test.ts`](test/parity.test.ts) runs the forge app and the hand-written one of each system and expects the same output, the same window and controls, the same answer to keys (and, on Windows and Linux, the same pixels). On Windows both the programs as built and the packed ones are compared. The two differ only in the version number, the description and the identifier.

## Try it
With a forge checkout next to this repository (`../forge`, or set `FORGE_HOME`):

```sh
../forge/bin/forge start                      # live preview in the browser (open the URL it prints on your phone; add --local to keep it on this Mac)
../forge/bin/forge build --out build/src      # generate the native sources
cmake -S build/src -B build/out && cmake --build build/out
build/out/hello-forge.app/Contents/MacOS/hello-forge --greet   # Hello, world!
open build/out/hello-forge.app                       # the window
```

On Linux add `--target linux` to `forge build` and run `build/out/hello-forge`.

On Windows (Visual Studio Build Tools with "Desktop development with C++", CMake and Node 24), in PowerShell:

```powershell
..\forge\bin\forge.cmd build --target windows --out build\src
cmake -S build\src -B build\out; cmake --build build\out --config Release
build\out\hello-forge.exe --greet | Out-Host   # Hello, world!
build\out\hello-forge.exe                      # the window
```

`build\out\hello-forge.exe` is the program as built; the packed one that releases publish is `build\out\hello-forge-<version>-windows-<arch>.exe`. The first build downloads UPX, so it needs a connection.

`.forge-ref` pins the forge commit that CI and releases use.

## Install

The releases made from this version on have these files (`<arch>` is `x86_64` or `arm64`):

**macOS** (Apple silicon): open `hello-forge-<version>-darwin-arm64.dmg` and drag the app to Applications.

**Linux**:

```sh
sudo apt install ./hello-forge-<version>-linux-<arch>.deb                  # Debian, Ubuntu
sudo dnf install ./hello-forge-<version>-linux-<arch>.rpm                  # Fedora, RHEL
sudo snap install --dangerous ./hello-forge-<version>-linux-<arch>.snap    # snap (not from the store, so --dangerous)
```

It needs GTK 4. The `.deb` and `.rpm` are built on ubuntu-24.04, so they need glibc >= 2.39 (Ubuntu 24.04 or newer, Debian 13, Fedora 40 or newer). A release made while the Snap Store is down has no `.snap`.

**Windows** (10 or newer): `hello-forge-<version>-windows-<arch>.exe` is the program itself, packed with UPX; there is nothing to install. A terminal does not wait for a window program, so pipe it to see the text in order: `hello-forge.exe --greet | Out-Host`.

The files are not signed yet: Windows shows a SmartScreen warning for a downloaded file (**More info**, then **Run anyway**).

## macOS signing and notarization
Without secrets, releases are signed ad-hoc and not notarized: on first launch macOS may refuse to open the app
(System Settings > Privacy & Security > "Open Anyway", or `xattr -dr com.apple.quarantine /Applications/hello-forge.app`).

To ship signed and notarized builds, add these repository secrets (Settings > Secrets and variables > Actions).
The release workflow uses them automatically through `forge/scripts/macos-sign.sh`; nothing else changes.

| Secret | What it is |
|---|---|
| `MACOS_CERTIFICATE_P12` | base64 of your "Developer ID Application" certificate exported as `.p12` (`base64 -i cert.p12 \| pbcopy`) |
| `MACOS_CERTIFICATE_PASSWORD` | the password you set when exporting the `.p12` |
| `MACOS_SIGNING_IDENTITY` | e.g. `Developer ID Application: Your Name (TEAMID)` |
| `NOTARY_KEY_P8` | base64 of the App Store Connect API key (`AuthKey_XXXX.p8`) |
| `NOTARY_KEY_ID` | the API key id |
| `NOTARY_ISSUER_ID` | the API issuer id |

It needs a paid Apple Developer account. The app and the `.dmg` are signed with the hardened runtime, submitted to `notarytool` and stapled.

## Tests
`npm test` runs the acceptance test (needs cmake, a forge checkout, and macOS, Windows with the Visual Studio C++ tools, or Linux with GTK 4), compares the behaviour of the forge app with the hand-written one (on Linux it also needs xvfb, xdotool, imagemagick, x11-utils and dbus), checks the native versions and the READMEs, and lints the workflows. The native Linux build test runs only on Linux with g++ and `libgtk-4-dev`; elsewhere it is skipped.

## License
MIT

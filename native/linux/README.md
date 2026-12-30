# The same hello, written by hand for Linux

`main.cpp` is the whole app: C++20 + GTK 4, no build system, no dependencies besides GTK. It is the twin of [`../macos/main.swift`](../macos/README.md) and does what `../../App.tsx` + `App.css` do
(without forge): a window (320x120 at first, resizable, 320x120 minimum) titled "Hello, forge", a label ("Press the button") and a "Greet" button that changes the label,
Ctrl+Q to quit, and the same command line (`--greet`, `--version`, `--help`, exit code 2 for unknown options) in the same binary.
The command line is handled before GTK starts. Like the forge version of this app it asks GTK for the light theme.

```sh
native/linux/build.sh              # builds native/linux/build/hello-forge
native/linux/build/hello-forge --greet
native/linux/build/hello-forge     # the window
```

`build.sh [out]` writes `<out>/hello-forge`; a relative `out` is relative to where you run the script.

## Dependencies (Debian and Ubuntu)
```sh
sudo apt install g++ pkg-config libgtk-4-dev
```
`build.sh` checks that `pkg-config` finds `gtk4` and says what to install when it does not. The program needs GTK 4 at run time.

## Side by side

| | forge version | hand-written C++ |
|---|---|---|
| What you write | `../../App.tsx` (21 lines) + `../../App.css` (3 lines) | `main.cpp` (89 lines) + `build.sh` (17 lines) |
| Program, x86_64 (CI, `ubuntu-24.04`) | 18,696 bytes (0% bigger) | 18,640 bytes (0% smaller) |
| Program, arm64 (CI, `ubuntu-24.04-arm`) | 14,352 bytes (40% bigger) | 10,224 bytes (29% smaller) |
| Same source also runs | on macOS, Windows and in the browser preview (`forge start`) | Linux only |
| Packages | `.deb`, `.rpm`, `.snap` (and `.tar.gz`, AppImage) with desktop entry, AppStream data and icons | none: you get one binary |

Both are compiled and linked with the same parameters (`-std=c++20 -Os -DNDEBUG -fno-exceptions -fno-rtti -ffunction-sections -fdata-sections -fvisibility=hidden`, `--gc-sections`, 4 KB pages, stripped) and link GTK 4 dynamically. Neither binary holds the icon: forge installs it as separate files, which only its packages have. The file sizes move in steps of 4 KB (the page size), so they say less than the sections inside: forge's add up to 9,822 bytes against 7,313 on x86_64 and 9,702 against 7,210 on arm64 (`size -A`), about 2.5 KB more, of which about 0.8 KB is code (`.text`, x86_64: 1,814 against 1,013) and the rest mostly the tables for more GTK and C++ symbols. On x86_64 both files end up almost equal; on arm64 forge's crosses one page more.

### 4 KB alignment
An aarch64 linker aligns segments to 64 KB pages by default and pads the file to match, so the same program comes out several times larger than on x86_64. Both builds pass `-Wl,-z,max-page-size=4096 -Wl,-z,common-page-size=4096`.

The macOS twin is compared in [`../macos/README.md`](../macos/README.md), the Windows one in [`../windows/README.md`](../windows/README.md).

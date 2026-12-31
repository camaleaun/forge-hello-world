# The same hello, written by hand for macOS

`main.swift` is the whole app: Swift + AppKit, no Xcode project, no dependencies. It does what `../../App.tsx` + `App.css` do:
a window (320x120 at first, resizable) titled "Hello, forge", a label ("Press the button") and a "Greet" button that changes the label, Enter pressing the button, a Quit menu (Cmd+Q),
and the same command line (`--greet`, `--version`, `--help`, exit code 2 for unknown options) in the same binary. [`../../test/parity.test.ts`](../../test/parity.test.ts) runs both versions and expects the same.

```sh
native/macos/build.sh              # builds native/macos/build/hello-forge.app (needs macOS and swiftc)
native/macos/build/hello-forge.app/Contents/MacOS/hello-forge --greet
open native/macos/build/hello-forge.app
```

## Side by side

| | forge version | hand-written Swift |
|---|---|---|
| What you write | `../../App.tsx` (20 lines) + `../../App.css` (3 lines) | `main.swift` (77 lines) + `build.sh` (34 lines) that makes the `.app` |
| Program, arm64 (CI, `macos-latest`) | 91,072 bytes (10% smaller) | 100,912 bytes (11% bigger) |
| Same source also runs | in the browser preview (`forge start`), on Linux and Windows | macOS only |
| Full AppKit access | no (the elements of forge) | yes |

Both are built for size, without dead code, for the macOS of the machine that builds them, with the same `AppIcon.icns` and an ad-hoc signature. Neither is packed: UPX applies only to Windows. The languages differ: forge generates Objective-C++ (`-Os`), the hand-written one is Swift (`-Osize`), which links the Swift runtime of the system. Dark mode follows the system in both, with no code for it.

The same comparison for Linux (C++ + GTK 4) is in [`../linux/README.md`](../linux/README.md), and for Windows (C++ + Win32) in [`../windows/README.md`](../windows/README.md).

## Is a fixed size or a fixed position required? No.
- **Size:** it is decided by the window's *style mask*. This hello passes `[.titled, .closable, .miniaturizable, .resizable]`, so it can be
  resized and maximized (`.resizable` is what enables the green button), and `window.contentMinSize` stops it from shrinking below 320x120.
  Leave `.resizable` out and the window is a fixed size. A window created from Xcode's template is resizable by default.
  forge does the same: the width and height in `App.css` are the initial and minimum size of the window.
- **Position:** nothing is required either. The window opens where its `contentRect` origin says, which is the bottom-left corner of the screen
  when you pass `(0, 0)`. That is why the code calls `window.center()`. Real apps usually call `window.setFrameAutosaveName("main")`
  instead, and AppKit remembers where the user left the window.
- The **DMG window** (the one with the app icon and the Applications shortcut) is a different thing: it is a Finder window of the disk image,
  and its fixed size and icon positions come from the setup script that forge generates.

# The same hello, written by hand for Windows

`main.cpp` is the whole app: C++20 + Win32, no Visual Studio project, no dependencies. It is the twin of [`../macos/main.swift`](../macos/README.md) and [`../linux/main.cpp`](../linux/README.md):
a window (320x120 at first, resizable, 320x120 minimum) titled "Hello, forge", a label ("Press the button") and a "Greet" button that changes the label (Enter presses it),
and the same command line (`--greet`, `--version`, `--help`, exit code 2 for unknown options) in the same `.exe`. It does everything the forge version does, and [`../../test/parity.test.ts`](../../test/parity.test.ts) checks it.

```powershell
powershell -ExecutionPolicy Bypass -File native\windows\build.ps1   # builds native\windows\build\hello-forge.exe
native\windows\build\hello-forge.exe --greet | Out-Host
native\windows\build\hello-forge.exe                                # the window
```

`build.ps1 [out]` writes `<out>\hello-forge.exe` and nothing else; a relative `out` is relative to where you run the script.

## Dependencies
Visual Studio Build Tools (or any Visual Studio edition) with "Desktop development with C++". `build.ps1` finds it with `vswhere` and says what to install when it is missing.
The script builds for the machine it runs on: x64, or arm64 with the ARM64 C++ tools. The program needs nothing at run time: the Visual C++ runtime is linked in and the C runtime is the one that is part of Windows 10 and later (the same choice as forge), so there is no Visual C++ Redistributable to install.

## Side by side

| | forge version | hand-written C++ |
|---|---|---|
| What you write | `../../App.tsx` (20 lines) + `../../App.css` (3 lines) | `main.cpp` (185 lines) + `app.rc` + `app.manifest` (28 lines) + `build.ps1` (33 lines) |
| `.exe`, x64 (CI, `windows-2025`) | 43,520 bytes (20% bigger) | 36,352 bytes (16% smaller) |
| `.exe`, arm64 (CI, `windows-11-arm`) | 43,520 bytes (18% bigger) | 36,864 bytes (15% smaller) |
| Same source also runs | on macOS, on Linux and in the browser preview (`forge start`) | Windows only |

Both are built with the same compiler and linker parameters, the C runtime linked the same way, and both carry the app icon and the version information. Both are light only.

forge's program is still bigger: about 7 KB on x64 and 6.5 KB on arm64. Most of it is forge's generic window code, which lays out whatever the app declares, where the hand-written program places its two controls itself. It was 22 KB before forge stopped using the C++ standard library in apps like this one and started to compile only the features an app uses.

## What Windows makes you do by hand
- **One `.exe` for the window and the command line.** Windows marks a program as either "console" or "GUI". This one is a GUI program, so no black console window opens with it; when it gets an argument it borrows the console of the terminal that called it (`AttachConsole`).
  The price: a terminal does not wait for a GUI program, so the prompt can come back before the text. Pipe it (`| Out-Host` in PowerShell) or redirect it to make the terminal wait.
- **`app.manifest`.** Without it the buttons look like Windows 95, the window is blurry on a scaled monitor, and text is not UTF-8. It also says that the program never asks for an administrator.
- **Scaling.** Sizes are written for 96 DPI and multiplied by hand, when the window opens (on whichever monitor) and again each time it moves to one with another scale.
- **Text sizes.** The label and the button are measured with their fonts, again when the text changes.
- **Focus.** Windows gives the focus to the window itself when the user returns to it: the program remembers the control that had it.
- **The console's code page** is set to UTF-8 while the program writes to it, and put back.
- **No dark mode.** Plain Win32 controls stay light when Windows is dark; the forge version leaves its dark mode out here too.

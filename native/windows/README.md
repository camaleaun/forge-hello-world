# The same hello, written by hand for Windows

`main.cpp` is the whole app: C++20 + Win32, no Visual Studio project, no dependencies. It is the twin of [`../macos/main.swift`](../macos/README.md) and [`../linux/main.cpp`](../linux/README.md):
a window (320x120 at first, resizable, 320x120 minimum) titled "Hello, forge", a label ("Press the button") and a "Greet" button that changes the label (Enter presses it),
and the same command line (`--greet`, `--version`, `--help`, exit code 2 for unknown options) in the same `.exe`.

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
| What you write | `../../App.tsx` (19 lines) + `../../App.css` (7 lines) + `../../screens/Language.tsx` (23 lines) + `../../screens/Language.css` (11 lines) + `../../screens/Hello.tsx` (28 lines) + `../../screens/Hello.css` (14 lines) + `../../languages/pt-BR.lang` (13 lines) | `main.cpp` (141 lines) + `app.rc` + `app.manifest` (22 lines) + `build.ps1` (33 lines) |
| Binary size (x64) | 243,200 bytes (release 0.5.0-rc.3) | 34,816 bytes (built on the same CI runner image, `windows-2025`) |
| Same source also runs | on macOS, on Linux and in the browser preview (`forge start`) | Windows only |
| Screens | a language screen and the greeting | the greeting only |
| Languages | a dropdown, the choice is remembered, language packs are downloaded | English only |
| Install, update, remove | the `.exe` does it itself, with a wizard | none |
| Dark mode | yes | no |

Both sizes are built with the same compiler and linker parameters, the C runtime linked the same way, and both carry the app icon and the version information. The programs do not do the same things (the rows above), so the difference is the price of those features, not of writing the app with forge alone.

The hand-written version stays at the 0.2 feature set, like its macOS and Linux twins.

## What Windows makes you do by hand
- **One `.exe` for the window and the command line.** Windows marks a program as either "console" or "GUI". This one is a GUI program, so no black console window opens with it; when it gets an argument it borrows the console of the terminal that called it (`AttachConsole`).
  The price: a terminal does not wait for a GUI program, so the prompt can come back before the text. Pipe it (`| Out-Host` in PowerShell) or redirect it to make the terminal wait.
- **`app.manifest`.** Without it the buttons look like Windows 95, the window is blurry on a scaled monitor, and text is not UTF-8. It also says that the program never asks for an administrator.
- **Scaling.** Sizes are written for 96 DPI and multiplied by hand, again each time the window moves to a monitor with another scale.
- **No dark mode.** Plain Win32 controls stay light when Windows is dark.

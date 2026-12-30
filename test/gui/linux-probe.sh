#!/usr/bin/env bash
# Looks at, and drives, the window of hello-forge under a virtual X11 display, the same way for the forge version and the
# hand-written one. What it sees goes to <dir>/seen.txt (the session bus logs on stdout), the pictures of the window to <dir>.
# Usage: xvfb-run -a dbus-run-session -- bash linux-probe.sh <binary> <dir> [argument]
set -euo pipefail
binary="$1"
out="$2"
export GDK_BACKEND=x11 LC_ALL=C.UTF-8 NO_AT_BRIDGE=1
exec >"$out/seen.txt"

"$binary" "${@:3}" >/dev/null 2>&1 &
app=$!
trap 'kill "$app" 2>/dev/null || true' EXIT
window="$(timeout 20 xdotool search --sync --name '^Hello, forge$' | head -n 1)" || true
[ -n "$window" ] || { echo "no window"; exit 0; }
sleep 1
size() { xdotool getwindowgeometry --shell "$window" | grep -E '^(WIDTH|HEIGHT)=' | tr '\n' ' '; echo; }
echo "size $(size)"
xprop -id "$window" WM_CLASS
import -window "$window" "$out/open.png"
xdotool windowfocus --sync "$window"
xdotool key Return
sleep 1
import -window "$window" "$out/enter.png"
echo "pixels changed by Enter: $(compare -metric AE "$out/open.png" "$out/enter.png" null: 2>&1 || true)"
xdotool windowsize "$window" 100 50
sleep 1
echo "made smaller $(size)"
xdotool key ctrl+q
for _ in $(seq 50); do kill -0 "$app" 2>/dev/null || break; sleep 0.1; done
if kill -0 "$app" 2>/dev/null; then echo "still open after Ctrl+Q"; else status=0; wait "$app" || status=$?; echo "Ctrl+Q: exit $status"; fi

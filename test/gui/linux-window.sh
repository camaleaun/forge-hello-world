#!/usr/bin/env bash
# Starts a hello-forge binary under a (virtual) X11 display, looks at its window and clicks the Greet button.
#
# Usage: linux-window.sh <binary> <label>
#   binary          the hello-forge executable to start
#   label           "forge" (generated from App.tsx) or "native" (hand-written, native/linux); names the screenshots
#
# Environment:
#   SHOTS_DIR       where the screenshots go (default ./shots)
#   BUTTON_Y_OFFSET extra pixels between the top of the window and the label (default 0)
#
# Run it under a display and a session bus, for example:
#   xvfb-run -a -s '-screen 0 1280x800x24' dbus-run-session -- bash test/gui/linux-window.sh build/hello-forge forge
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <binary> <label>" >&2
  exit 2
fi

binary="$1"
label="$2"
SHOTS_DIR="${SHOTS_DIR:-./shots}"
mkdir -p "$SHOTS_DIR"

export GDK_BACKEND=x11
export LC_ALL=C.UTF-8

# Both versions are one window: where the Greet button is, from padding 20 and gap 12:
#
#   +----------------------------+  y = 0
#   | padding 20                 |
#   |   Press the button         |  label, 15px font: LABEL_HEIGHT 20
#   |   gap 12                   |
#   |   [      Greet      ]      |  button, width 100: BUTTON_WIDTH, BUTTON_HEIGHT 34
#   +----------------------------+
#
#   click_x = padding + half the button width            = 20 + 100 / 2 = 70
#   click_y = padding + label + gap + half the button height (+ BUTTON_Y_OFFSET)
#           = 20 + 20 + 12 + 34 / 2                      = 69
PADDING=20
GAP=12
LABEL_HEIGHT=20
BUTTON_WIDTH=100
BUTTON_HEIGHT=34
BUTTON_Y_OFFSET="${BUTTON_Y_OFFSET:-0}"
click_x=$(( PADDING + BUTTON_WIDTH / 2 ))
click_y=$(( PADDING + LABEL_HEIGHT + GAP + BUTTON_HEIGHT / 2 + BUTTON_Y_OFFSET ))

app=""
stop_app() {
  if [ -n "$app" ] && kill -0 "$app" 2>/dev/null; then
    kill "$app" 2>/dev/null || true
    wait "$app" 2>/dev/null || true
  fi
  app=""
}
trap stop_app EXIT

fail() { echo "FAIL ($label): $*" >&2; exit 1; }

# Prints the id of the window with this exact title; fails if it does not appear within 20 seconds.
wait_for_window() {
  local title="$1" id
  id="$(timeout 20 xdotool search --sync --name "$title" | head -n 1)" || true
  [ -n "$id" ] || fail "no window titled '$title' within 20 s"
  echo "$id"
}

# The pixels that differ between two screenshots (compare exits 1 when there are some, so its status is ignored).
pixel_difference() { compare -metric AE "$1" "$2" null: 2>&1 || true; }

start_app() { "$binary" >/dev/null 2>&1 & app=$!; }

# --- Window, geometry, click ------------------------------------------------------------------------
start_app
window="$(wait_for_window '^Hello, forge$')"
sleep 1

eval "$(xdotool getwindowgeometry --shell "$window")"
echo "$label window $window: ${WIDTH}x${HEIGHT}"
before="$SHOTS_DIR/$label-before.png"
after="$SHOTS_DIR/$label-after.png"
import -window "$window" "$before"

# Moves the pointer into the window, clicks, waits, and takes the "after" picture.
click() { xdotool mousemove --window "$window" "$1" "$2" click 1; sleep 1; import -window "$window" "$after"; }

[ "$WIDTH" -ge 320 ] || fail "width $WIDTH < 320"
[ "$HEIGHT" -ge 120 ] || fail "height $HEIGHT < 120"
click "$click_x" "$click_y"
changed="$(pixel_difference "$before" "$after")"
if [ "$changed" = 0 ]; then
  # The computed spot missed (a title bar or a different font size moves everything): scan down the button column
  # so the run says where the button really is, and report it; the computed spot above stays the documented one.
  for y in $(seq 20 8 $(( HEIGHT - 8 ))); do
    click "$click_x" "$y"
    changed="$(pixel_difference "$before" "$after")"
    if [ "$changed" != 0 ]; then echo "$label: the click at y=$click_y missed, y=$y worked"; break; fi
  done
fi
echo "$label: $changed pixels changed after the click at ($click_x, $click_y)"
[ "$changed" -gt 0 ] || fail "the label did not change after clicking Greet (0 pixels differ)"
stop_app

# --- Side by side, when both builds have been looked at ---------------------------------------------
if [ -f "$SHOTS_DIR/forge-after.png" ] && [ -f "$SHOTS_DIR/native-after.png" ]; then
  # No labels: they need a default font the runners do not have. Native is on the left, forge on the right.
  montage "$SHOTS_DIR/native-after.png" "$SHOTS_DIR/forge-after.png" \
    -tile 2x1 -geometry +10+10 -background white "$SHOTS_DIR/compare.png" || echo "montage failed; the checks above are what matter"
fi
echo "OK ($label): screenshots in $SHOTS_DIR"

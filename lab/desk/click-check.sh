#!/bin/bash
# Run on a TEST Mac, never on one in use: it opens and closes Finder and TextEdit windows and clicks.
# Checks that ax clicks reach the named app, and are still refused on the Dock and on a covered window,
# and that Return really is pressed (Go to Folder ignores the accessibility confirm action).
# usage: click-check.sh <path to ax>
AX=${1:?usage: click-check.sh <path to ax>}
D=$(mktemp -d /tmp/click-check.XXXX); echo hi > "$D/cover.txt"; mkdir "$D/inner"; fails=0
is() { if echo "$2" | grep -q "$3"; then echo "ok    $1"; else echo "FAIL  $1: $2"; fails=$((fails + 1)); fi; }
click() { "$AX" click "$1" "$2" --target-app Finder --headed; sleep 1; }
place() { osascript -e "tell application \"$1\" to set bounds of front window to {300, 150, 900, 600}" >/dev/null; sleep 1; }
open "$D"; sleep 2; place Finder
is 'a click in the Finder window' "$(click 700 480)" 'clicked 700,480'
is 'again, with the pointer already there' "$(click 700 480)" 'clicked 700,480'
read -r X Y <<<"$(osascript -e 'tell application "System Events" to tell process "Dock" to get {position, size} of UI element 1 of list 1' | awk -F', ' '{print int($1+$3/2), int($2+$4/2)}')"
is 'refused on a Dock icon' "$(click "$X" "$Y")" "covered by Dock's window"
open -a TextEdit "$D/cover.txt"; sleep 3; place TextEdit
is 'refused where TextEdit covers Finder' "$(click 700 480)" "covered by TextEdit's window"
osascript -e 'quit app "TextEdit"' >/dev/null; open "$D"; sleep 1
"$AX" key Finder cmd+shift+g --headed >/dev/null; sleep 2
osascript -e "tell application \"System Events\" to set value of text field 1 of sheet 1 of window 1 of process \"Finder\" to \"$D/inner\"" >/dev/null; sleep 2
"$AX" key Finder return --headed >/dev/null; sleep 2
is 'Return works in Go to Folder' "$(osascript -e 'tell application "Finder" to get name of front window')" '^inner$'
osascript -e 'tell application "Finder" to close every window' >/dev/null; rm -rf "$D"
exit $fails

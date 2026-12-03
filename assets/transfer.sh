#!/bin/sh
# Runs one Magic Wormhole transfer for the Raycast extension, detached from Raycast.
#
# Usage: transfer.sh <transfer id> <wormhole> [wormhole arguments...]
#
# The transfer id is only there so the process can be recognised in `ps` before it is signalled.
# Settings come in through the environment:
#   WH_DIR         the transfer's state folder: exit-status and received-path are written here
#   WH_STAGING     receive only: the empty folder wormhole receives into (the working directory)
#   WH_DEST        receive only: the folder the received item is moved into
#   WH_NOTIFY      non-empty to show a notification when wormhole exits
#   WH_DONE_MSG    notification text on success
#   WH_FAILED_MSG  notification text on failure
#   WH_EXPIRED_MSG notification text when the other computer didn't connect in time
#   WH_TIMEOUT     seconds to wait for the other computer to connect; 0 or empty waits forever

shift # the transfer id
: "${WH_DIR:?WH_DIR must be set}"

cleanup_staging() {
  if [ -n "${WH_STAGING:-}" ]; then
    rm -rf "$WH_STAGING"
  fi
}

# Whether the other computer has connected: wormhole prints these once the transfer starts.
connected() {
  grep -qE '^(Sending \(|Receiving (file|directory|text))' "$WH_DIR/stderr.log" 2> /dev/null
}

# Whether a send is still compressing a folder, before it has a code. That doesn't count as waiting.
compressing() {
  grep -q '^Building zipfile' "$WH_DIR/stderr.log" 2> /dev/null &&
    ! grep -q '^Wormhole code is:' "$WH_DIR/stderr.log" 2> /dev/null
}

# Stops wormhole (process $1) if the other computer hasn't connected after WH_TIMEOUT seconds.
watch_for_timeout() {
  waited=0
  while kill -0 "$1" 2> /dev/null; do
    if connected; then
      return
    fi
    if ! compressing; then
      waited=$((waited + 1))
    fi
    if [ "$waited" -gt "${WH_TIMEOUT:-0}" ]; then
      : > "$WH_DIR/timed-out"
      kill -TERM "$1" 2> /dev/null
      return
    fi
    sleep 1
  done
}

# Cancelled from Raycast: drop any partial download. No exit-status, no notification.
trap 'cleanup_staging; exit 143' TERM INT HUP

"$@" &
wormhole=$!
watcher=
case ${WH_TIMEOUT:-0} in
  '' | *[!0-9]* | 0) ;;
  *)
    watch_for_timeout "$wormhole" &
    watcher=$!
    ;;
esac
wait "$wormhole"
status=$?
if [ -n "$watcher" ]; then
  kill "$watcher" 2> /dev/null
fi

if [ -n "${WH_STAGING:-}" ]; then
  if [ "$status" -eq 0 ]; then
    # wormhole received at most one file or folder. Move it into WH_DEST without replacing
    # anything there: "name.ext" becomes "name 2.ext", "name 3.ext" and so on if taken.
    for src in "$WH_STAGING"/* "$WH_STAGING"/.[!.]* "$WH_STAGING"/..?*; do
      [ -e "$src" ] || [ -L "$src" ] || continue
      name=${src##*/}
      base=$name
      ext=
      if [ ! -d "$src" ]; then
        case $name in
          ?*.*)
            base=${name%.*}
            ext=.${name##*.}
            ;;
          *) ;;
        esac
      fi
      dest=${WH_DEST:?WH_DEST must be set}/$name
      n=2
      while [ -e "$dest" ] || [ -L "$dest" ]; do
        dest="$WH_DEST/$base $n$ext"
        n=$((n + 1))
      done
      # -n never replaces a file that appeared since the check; then the item stays in staging.
      mv -n "$src" "$dest"
      if [ ! -e "$src" ] && [ ! -L "$src" ]; then
        printf '%s' "$dest" > "$WH_DIR/received-path"
        WH_DONE_MSG="Received \"${dest##*/}\""
      else
        printf '%s' "$src" > "$WH_DIR/received-path"
      fi
      break
    done
    rmdir "$WH_STAGING" 2> /dev/null
  else
    cleanup_staging
  fi
fi

echo "$status" > "$WH_DIR/exit-status"

if [ -n "${WH_NOTIFY:-}" ] && [ -x /usr/bin/osascript ]; then
  if [ "$status" -eq 0 ]; then
    msg=${WH_DONE_MSG:-}
  elif [ -e "$WH_DIR/timed-out" ]; then
    msg=${WH_EXPIRED_MSG:-}
  else
    msg=${WH_FAILED_MSG:-}
  fi
  # The message is passed as an argument, never as part of the script.
  /usr/bin/osascript \
    -e 'on run argv' \
    -e 'display notification (item 1 of argv) with title "Magic Wormhole"' \
    -e 'end run' \
    "$msg" > /dev/null 2>&1
fi

exit "$status"

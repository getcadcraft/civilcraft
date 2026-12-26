#!/usr/bin/env bash
# debug.sh - build and launch the desktop CivilCraft app from this checkout.
#
# CivilCraft's full desktop edition is the app inside CadCraft Studio (a native GTK/WebKitGTK
# window with native file dialogs, engines, bundled add-ons and the MCP bridge). The old dev shell
# (devshell/serve.mjs) served the browser edition instead, which is why it was incomplete.
# This script rebuilds apps/civilcraft from the checkout on every run and opens it in a local,
# writable copy of the installed Studio, so local edits show up in the desktop program.
#
# Run it by double-clicking the file in a file manager, or from a terminal:
#   bash scripts/debug.sh
# It is interactive: press Enter to accept every default. The terminal stays open
# when the script finishes (on success and on error), so a double-click launch can
# be read. Nothing is installed system-wide and no root privileges are needed.
#
# Requirements: Bash 4+, Node.js 20.19+, an installed cadcraft-studio 0.16 package
# (/usr/bin/cadcraft-studio and /usr/lib/CadCraft Studio), pgrep, setsid, tail.
# Environment / editable defaults below:
#   CIVILCRAFT_DIR       folder of the CivilCraft GitHub checkout
#   CIVILCRAFT_BUILD_DIR folder where the desktop build is assembled
#   STUDIO_BIN           installed Studio executable
#   STUDIO_LIB           installed Studio resources
set -euo pipefail

here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname -- "$here")"

# Change these defaults if your checkout or Studio install is elsewhere.
civilcraft_dir="${CIVILCRAFT_DIR:-$root/civilcraft-003}"
build_dir="${CIVILCRAFT_BUILD_DIR:-$HOME/.local/share/civilcraft-desktop-debug}"
studio_bin="${STUDIO_BIN:-/usr/bin/cadcraft-studio}"
studio_lib="${STUDIO_LIB:-/usr/lib/CadCraft Studio}"
studio_data="${XDG_DATA_HOME:-$HOME/.local/share}/com.getcadcraft.studio"

log_file="${TMPDIR:-/tmp}/civilcraft-desktop-$(id -u).log"
startup_log="$studio_data/startup.log"
wait_up_to_seconds=30

pause() {
    echo
    read -n 1 -s -r -p "Press any key to close this window..." || true
    echo
}

die() {
    echo "error: $*" >&2
    exit 1
}

warn() {
    echo "warning: $*" >&2
}

# Keep the terminal open after success, `exit 1`, and `set -e` aborts alike.
trap 'rc=$?; echo "error: a command failed at line $LINENO (status $rc)" >&2' ERR
trap pause EXIT

need() {
    local tool="$1"
    command -v "$tool" >/dev/null 2>&1 || die "$tool is required but was not found in PATH"
}

ask_text() {
    local prompt="$1" default="$2" answer=""
    read -r -p "$prompt" answer || true
    printf '%s' "${answer:-$default}"
}

# Yes/no question, defaulting to yes: echoes "yes" or "no".
ask_yes() {
    local prompt="$1" answer=""
    read -r -p "$prompt" answer || true
    case "${answer,,}" in
        n | no) printf 'no' ;;
        *) printf 'yes' ;;
    esac
}

# Yes/no question, defaulting to no: echoes "yes" or "no".
ask_no() {
    local prompt="$1" answer=""
    read -r -p "$prompt" answer || true
    case "${answer,,}" in
        y | yes) printf 'yes' ;;
        *) printf 'no' ;;
    esac
}

node_version_ok() {
    local version major minor
    version="$(node --version 2>/dev/null || true)"
    [[ "$version" == v* ]] || return 1
    version="${version#v}"
    IFS=. read -r major minor _ <<<"$version"
    [[ "$major" =~ ^[0-9]+$ && "$minor" =~ ^[0-9]+$ ]] || return 1
    (( major > 20 || ( major == 20 && minor >= 19 ) ))
}

# Live PIDs of cadcraft-studio processes (zombies cannot be signalled).
# Live PIDs of this debug build only, so a parallel installed/old Studio instance is never closed.
live_studio_pids() {
    local want="${1:-$build_dir/bin/cadcraft-studio}"
    local pid state exe
    { pgrep -x cadcraft-studio 2>/dev/null || true; } | while read -r pid; do
        state="$(ps -o stat= -p "$pid" 2>/dev/null || true)"
        case "$state" in
            "" | Z*) continue ;;
        esac
        exe="$(realpath "/proc/$pid/exe" 2>/dev/null || true)"
        [ "$exe" = "$want" ] || continue
        printf '%s\n' "$pid"
    done
    return 0
}

# Resolve CIVILCRAFT_DIR before building. It may point to a full checkout or to the independent
# patch set (apply.mjs + patches/ + src/). In the patch-set case we ask for a stock CivilCraft 0.16
# checkout and apply the patches there, so changing the path to civilcraft-003 never fails.
resolve_checkout() {
    local candidate="$1" default_target="" first_full="" target="" d=""
    for d in "$root"/civilcraft-*; do
        [ -d "$d" ] || continue
        [ -f "$d/app/manifest.json" ] || continue
        [ -n "$first_full" ] || first_full="$d"
        [ -f "$d/.civilcraft-003-applied.json" ] && continue
        default_target="$d"
        break
    done
    if [ -f "$candidate/app/manifest.json" ] && [ -f "$candidate/app/civilcraft.js" ]; then
        printf '%s' "$candidate"
        return 0
    fi
    if [ -f "$candidate/apply.mjs" ] && [ -d "$candidate/patches" ]; then
        echo "Selected path is an independent patch set: $candidate"
        target="$(ask_text "Stock CivilCraft 0.16 checkout to patch [${default_target:-<enter a path>}]: " "$default_target")"
        [ -n "$target" ] || die "a full CivilCraft checkout is required to build the desktop app"
        [ -f "$target/app/manifest.json" ] || die "not a CivilCraft checkout: $target"
        if [ -f "$target/.civilcraft-003-applied.json" ]; then
            echo "Patch set already applied to $target."
        else
            echo "Applying the patch set to $target ..."
            node "$candidate/apply.mjs" --target "$target" --check
            node "$candidate/apply.mjs" --target "$target"
        fi
        printf '%s' "$target"
        return 0
    fi
    warn "no full CivilCraft checkout or patch set at: $candidate"
    candidate="$(ask_text "Path to a CivilCraft checkout (or patch set) [${default_target:-$first_full}]: " "${default_target:-$first_full}")"
    if [ -f "$candidate/app/manifest.json" ] && [ -f "$candidate/app/civilcraft.js" ]; then
        printf '%s' "$candidate"
        return 0
    fi
    if [ -f "$candidate/apply.mjs" ] && [ -d "$candidate/patches" ]; then
        resolve_checkout "$candidate"
        return $?
    fi
    die "no usable CivilCraft checkout or patch set at: $candidate"
}

main() {
    need node
    need pgrep
    need setsid
    need tail
    node_version_ok || die "Node.js 20.19 or newer is required (found: $(node --version 2>/dev/null || echo none))"

    civilcraft_dir="$(resolve_checkout "$civilcraft_dir")"
    [ -f "$here/build-desktop.mjs" ] || die "build-desktop.mjs not found next to this script"
    [ -x "$studio_bin" ] || die "installed CadCraft Studio executable not found at: $studio_bin"
    [ -f "$studio_lib/app/apps/civilcraft/index.html" ] || die "installed Studio desktop resources not found at: $studio_lib"

    echo "CivilCraft desktop build"
    echo "------------------------"
    echo "Checkout:      $civilcraft_dir"
    echo "Build folder:  $build_dir"
    echo "Studio binary: $studio_bin"
    echo "Studio data:   $studio_lib"
    echo "Node.js:       $(node --version)"
    echo

    local tests="skipped" build="skipped"
    if command -v pnpm >/dev/null 2>&1 &&
       [ "$(ask_no "Run the test suite first (pnpm test)? [y/N] ")" = "yes" ]; then
        echo "Running pnpm test..."
        if (cd "$civilcraft_dir" && pnpm test); then
            tests="passed"
        else
            tests="FAILED (see output above)"
            warn "Continuing to build the desktop app anyway."
        fi
        echo
    fi

    if [ "$(ask_yes "Rebuild the CivilCraft desktop app from the checkout? [Y/n] ")" = "yes" ]; then
        echo "Building desktop CivilCraft from $civilcraft_dir ..."
        CIVILCRAFT_DIR="$civilcraft_dir" CIVILCRAFT_BUILD_DIR="$build_dir" \
            STUDIO_BIN="$studio_bin" STUDIO_LIB="$studio_lib" \
            node "$here/build-desktop.mjs"
        build="done"
        echo
    else
        warn "Using the existing desktop build at $build_dir (local edits will not be picked up)."
    fi

    local desktop_bin="$build_dir/bin/cadcraft-studio"
    [ -x "$desktop_bin" ] || die "desktop build is missing its executable: $desktop_bin"

    local running
    running="$(live_studio_pids "$desktop_bin")"
    if [ -n "$running" ]; then
        echo "The debug build is already running (single instance):"
        ps -o pid=,ppid=,etime=,cmd= -p "$(printf '%s' "$running" | tr '\n' ',' | sed 's/,$//')" || true
        warn "Closing it discards unsaved work in its windows; other Studio instances stay open."
        if [ "$(ask_yes "Stop it and launch the rebuilt desktop CivilCraft? [Y/n] ")" = "yes" ]; then
            echo "Stopping the running debug build..."
            kill $running 2>/dev/null || true
            local waited=0
            while [ "$waited" -lt 10 ] && [ -n "$(live_studio_pids "$desktop_bin")" ]; do
                sleep 1
                waited=$((waited + 1))
            done
            if [ -n "$(live_studio_pids "$desktop_bin")" ]; then
                kill -9 $(live_studio_pids "$desktop_bin") 2>/dev/null || true
                sleep 1
            fi
            [ -z "$(live_studio_pids "$desktop_bin")" ] || die "the running debug build survived SIGKILL"
        else
            echo "Keeping the running debug build; nothing was started."
            exit 0
        fi
    fi

    local startup_offset=0 startup_inode=""
    if [ -f "$startup_log" ]; then
        startup_offset="$(stat -c %s "$startup_log")"
        startup_inode="$(stat -c %i "$startup_log")"
    fi

    echo "Starting desktop app: setsid nohup \"$desktop_bin\" --app=civilcraft"
    (cd "$build_dir" && exec setsid nohup "$desktop_bin" --app=civilcraft </dev/null >"$log_file" 2>&1) &
    local pid=$!
    disown || true

    local waited=0 window_seen="no" status="" inode="" size=0
    while [ "$waited" -lt "$wait_up_to_seconds" ]; do
        if ! kill -0 "$pid" >/dev/null 2>&1 && [ -z "$(live_studio_pids "$desktop_bin")" ]; then
            echo "error: the desktop app exited at once; its log:" >&2
            tail -n 20 "$log_file" >&2 || true
            exit 1
        fi
        if [ -f "$startup_log" ]; then
            inode="$(stat -c %i "$startup_log")"
            size="$(stat -c %s "$startup_log")"
            if [ "$inode" != "$startup_inode" ] || (( size < startup_offset )); then
                status="$(cat "$startup_log")"
            else
                status="$(tail -c "+$((startup_offset + 1))" "$startup_log" 2>/dev/null || true)"
            fi
            if [[ "$status" == *"window app-civilcraft-"* ]]; then
                window_seen="yes"
                break
            fi
        fi
        sleep 1
        waited=$((waited + 1))
    done
    if [ "$window_seen" != "yes" ] && ! kill -0 "$pid" >/dev/null 2>&1; then
        echo "error: the desktop app did not stay up within ${wait_up_to_seconds}s" >&2
        echo "Check the log: $log_file" >&2
        exit 1
    fi
    if [ "$window_seen" != "yes" ]; then
        warn "CivilCraft window was not confirmed in $startup_log within ${wait_up_to_seconds}s; Studio is still running."
    else
        echo "VERIFICATION: the desktop CivilCraft window opened after ${waited}s"
    fi
    echo

    cat <<EOF
VERIFICATION
  Checkout:      $civilcraft_dir
  Desktop build: $build_dir
  Desktop app:   $desktop_bin --app=civilcraft
  Studio PID:    $pid
  App log:       $log_file
  Startup log:   $startup_log
  Node.js:       $(node --version)
  Tests:         $tests
  Desktop build: $build

Edit JS/CSS/JSON in $civilcraft_dir/app/ and run this script again to rebuild.
Changes to help text (app/help/*.md) and app/ui.inc require PHP 8.1+ to recompile.
The desktop app provides its own MCP server for assistants; no separate MCP server was started.
Live logs follow below (Ctrl+C stops the log output only; the desktop app keeps running).
To close the desktop app later: pkill -x cadcraft-studio

EOF

    local -a active_logs=("$log_file")
    [ -f "$startup_log" ] && active_logs+=("$startup_log")
    set +e
    tail -n 0 -f "${active_logs[@]}"
    local tail_rc=$?
    set -e
    if [ "$tail_rc" -ne 130 ]; then
        warn "log output stopped (status $tail_rc)"
    fi
}

main

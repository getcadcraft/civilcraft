#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# janitor.sh — tidy the workstation's run folders (owner 2026-12-20: "clean them up every 3-5 days"; ~/cc-runs had grown to 196 GB).
#   tools/gpu-remote/janitor.sh [--days 4] [--dry-run]
# Run from THIS machine (cron: /etc/cron.d/cadcraft-gpu-janitor, every 4 days). It ssh-es to the workstation and removes
#   * every folder in ~/cc-runs and in C:\Users\Public\cc-runs that is older than --days, EXCEPT the two A/B slot folders (ab-A, ab-B),
#     the Playwright root (_pw) and the two lock files;
#   * the slot folders' leftovers (repo/tmp, rc, job.sh, run.log) older than a day;
#   * Playwright's temp Chrome profiles in the Windows temp folder older than a day.
# It does nothing while a run is active (either slot lock is held), and prints what it removed and the free disk before and after.
set -euo pipefail
HOST=${CC_GPU_HOST:-ws11a}; DAYS=4; DRY=0
while [ $# -gt 0 ]; do case "$1" in --days) DAYS=$2; shift 2 ;; --dry-run) DRY=1; shift ;; *) echo "unknown option $1" >&2; exit 2 ;; esac; done
ssh -o BatchMode=yes -o ConnectTimeout=20 "$HOST" "DAYS=$DAYS DRY=$DRY bash -s" <<'REMOTE'
set -u
free() { df -BG / | awk 'NR==2{print $4" free of "$2}'; }
echo "disk before: $(free)"
# a run in progress? (the slot locks are held for the whole run)
busy=0
for f in ~/cc-runs/gpu.lock ~/cc-runs/gpu.2.lock; do
  [ -e "$f" ] || continue
  exec 9>"$f"; if ! flock -n 9; then busy=1; fi; exec 9>&-
done
if [ $busy = 1 ]; then echo "a run is active: nothing removed"; exit 0; fi
tidy() {  # $1 = a cc-runs folder
  d=$1; [ -d "$d" ] || return 0
  while IFS= read -r x; do
    n=$(basename "$x")
    case "$n" in ab-A|ab-B|_pw|gpu.lock|gpu.2.lock) continue ;; esac
    sz=$(timeout 4 du -sm "$x" 2>/dev/null | cut -f1); sz=${sz:-?}
    echo "remove $x (${sz} MB)"
    [ "$DRY" = 1 ] || rm -rf -- "$x"
  done < <(find "$d" -maxdepth 1 -mindepth 1 -mtime +"$DAYS")
  for s in ab-A ab-B; do
    [ -d "$d/$s" ] || continue
    [ "$DRY" = 1 ] || { rm -rf "$d/$s/repo/tmp" 2>/dev/null; find "$d/$s" -maxdepth 1 \( -name rc -o -name rc.tmp -o -name job.sh -o -name run.log \) -mtime +1 -delete 2>/dev/null; }
  done
}
tidy ~/cc-runs
tidy /mnt/c/Users/Public/cc-runs
# Playwright temp profiles left by a killed browser
T=/mnt/c/Users/Public/AppData/Local/Temp; for t in "$T" /mnt/c/Windows/Temp; do
  [ -d "$t" ] && find "$t" -maxdepth 1 -name 'playwright_chrom*' -mtime +1 -print 2>/dev/null | while IFS= read -r x; do echo "remove $x"; [ "$DRY" = 1 ] || rm -rf -- "$x"; done
done
echo "disk after: $(free)"
REMOTE

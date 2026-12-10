#!/usr/bin/env bash
#
# Stop ONLY YourCMS project-owned processes: API (:4100), Web (:3100),
# Redis (:6379), MySQL (:3308).
#
# SAFETY: every candidate PID is ownership-verified before any signal —
# its working directory must be under the repo or ~/.yourcms-dev, or its
# command line must reference the project-local binaries. Foreign processes
# sharing a port are reported and left untouched. Ports 3000/4000 and all
# other system services are never examined or signalled.
#
set -u

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEV_HOME="${YOURCMS_DEV_HOME:-$HOME/.yourcms-dev}"

owned_by_project() {
  local pid="$1" cmd cwd
  cmd="$(ps -o command= -p "$pid" 2>/dev/null || true)"
  cwd="$(lsof -a -d cwd -p "$pid" -Fn 2>/dev/null | sed -n 's/^n//p' | head -1 || true)"
  case "$cwd" in
    "$REPO"|"$REPO"/*|"$DEV_HOME"|"$DEV_HOME"/*) return 0 ;;
  esac
  case "$cmd" in
    *"$DEV_HOME"*) return 0 ;;
  esac
  return 1
}

stop_port() {
  local port="$1" label="$2" pids pid waited
  pids="$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
  if [ -z "$pids" ]; then
    echo "[stop] $label (:$port): not running"
    return 0
  fi
  for pid in $pids; do
    if ! owned_by_project "$pid"; then
      echo "[stop] $label (:$port): pid $pid is NOT a project process — leaving it alone"
      continue
    fi
    echo "[stop] $label (:$port): stopping pid $pid (SIGTERM)"
    kill "$pid" 2>/dev/null || true
    waited=0
    while [ "$waited" -lt 12 ]; do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
      waited=$((waited + 1))
    done
    if kill -0 "$pid" 2>/dev/null; then
      echo "[stop] $label (:$port): pid $pid ignored TERM — SIGKILL"
      kill -9 "$pid" 2>/dev/null || true
    fi
  done
}

# Apps first (so the API isn't spamming a dying database), then infra.
# MySQL gets a clean SIGTERM shutdown; the wait loop covers checkpointing.
stop_port 4100 "API"
stop_port 3100 "Web"
stop_port 6379 "Redis"
stop_port 3308 "MySQL"

echo "[stop] done"

#!/usr/bin/env bash
#
# YourCMS local development startup (macOS, project-local infrastructure).
#
# Idempotent: every component is health-checked before being started.
#   1. MySQL   127.0.0.1:3308  (~/.yourcms-dev, override with YOURCMS_DEV_HOME)
#   2. Redis   127.0.0.1:6379  (optional — the API does not use it at runtime yet)
#   3. API     http://localhost:4100  (apps/api/dist/main.js; Swagger at /api/docs)
#   4. Web     http://localhost:3100  (apps/web production build)
#
# Flags:
#   --build   run `pnpm build` (packages + API + web) before starting
#   --stop    stop project-owned services first (see stop-services.sh)
#
# Never touches ports 3000/4000 or any process it cannot verify as ours.
#
set -u

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEV_HOME="${YOURCMS_DEV_HOME:-$HOME/.yourcms-dev}"
LOG_DIR="$DEV_HOME/logs"
mkdir -p "$LOG_DIR"
export PATH="$HOME/bin:$PATH"
# Fallback for shells that start with a minimal PATH (node.org pkg installs
# live in /usr/local/bin; corepack shims need node resolvable).
command -v node >/dev/null 2>&1 || export PATH="/usr/local/bin:$PATH"

DO_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --build) DO_BUILD=1 ;;
    --stop) "$REPO/scripts/stop-services.sh" || true ;;
    *) echo "unknown flag: $arg" >&2; exit 2 ;;
  esac
done

port_up() { nc -z -w 2 127.0.0.1 "$1" 2>/dev/null; }
http_ok() { curl -s -o /dev/null --max-time 3 "$1" 2>/dev/null; }

if [ "$DO_BUILD" = "1" ]; then
  echo "[dev] building workspace (packages -> api -> web)…"
  (cd "$REPO" && pnpm build) || { echo "[dev] build FAILED"; exit 1; }
fi

# ---------------------------------------------------------------- 1. MySQL
if port_up 3308; then
  echo "[dev] MySQL already up on 3308"
elif [ -x "$DEV_HOME/mysql-8.0.31-macos12-x86_64/bin/mysqld" ] && [ -f "$DEV_HOME/my.cnf" ]; then
  echo "[dev] starting MySQL on 3308…"
  nohup "$DEV_HOME/mysql-8.0.31-macos12-x86_64/bin/mysqld" --defaults-file="$DEV_HOME/my.cnf" </dev/null >>"$LOG_DIR/mysql.log" 2>&1 &
  for _ in $(seq 1 60); do port_up 3308 && break; sleep 1; done
  if port_up 3308; then echo "[dev] MySQL up"; else echo "[dev] MySQL FAILED — see $LOG_DIR/mysql.log" >&2; exit 1; fi
else
  echo "[dev] MySQL not provisioned at $DEV_HOME — see MORNING_REVIEW.md section 1 for setup." >&2
  exit 1
fi

# ----------------------------------------------------------------- 2. Redis
if port_up 6379; then
  echo "[dev] Redis already up on 6379"
elif [ -x "$DEV_HOME/redis-7.2.7/src/redis-server" ]; then
  echo "[dev] starting Redis on 6379…"
  nohup "$DEV_HOME/redis-7.2.7/src/redis-server" --port 6379 --bind 127.0.0.1 --save '' --appendonly no </dev/null >>"$LOG_DIR/redis.log" 2>&1 &
  sleep 1
  port_up 6379 && echo "[dev] Redis up" || echo "[dev] Redis FAILED (non-fatal — API boots without it)"
else
  echo "[dev] Redis not provisioned (non-fatal — API does not use it yet)"
fi

# ------------------------------------------------------------------ 3. API
if http_ok "http://127.0.0.1:4100/api/v1/health"; then
  echo "[dev] API already up on 4100"
else
  if [ ! -f "$REPO/apps/api/.env" ]; then
    echo "[dev] apps/api/.env missing — the API cannot boot without it (see MORNING_REVIEW.md)." >&2
    exit 1
  fi
  if [ ! -f "$REPO/apps/api/dist/main.js" ]; then
    echo "[dev] API dist missing — building…"
    (cd "$REPO" && pnpm build) || { echo "[dev] build FAILED"; exit 1; }
  fi
  echo "[dev] starting API on 4100…"
  (cd "$REPO/apps/api" && nohup node dist/main.js </dev/null >>"$LOG_DIR/api.log" 2>&1 &)
  # Cold Nest boots (TypeORM init + full module wiring) can exceed 45s right
  # after a machine reboot — wait up to 120s before declaring failure.
  for _ in $(seq 1 120); do http_ok "http://127.0.0.1:4100/api/v1/health" && break; sleep 1; done
  if http_ok "http://127.0.0.1:4100/api/v1/health"; then echo "[dev] API up"; else echo "[dev] API FAILED — see $LOG_DIR/api.log (the process may still be booting; re-run this script)" >&2; exit 1; fi
fi

# ------------------------------------------------------------------- 4. Web
if http_ok "http://localhost:3100/login"; then
  echo "[dev] Web already up on 3100"
else
  if [ ! -d "$REPO/apps/web/.next" ]; then
    echo "[dev] web build missing — building…"
    (cd "$REPO/apps/web" && npx next build) || { echo "[dev] web build FAILED"; exit 1; }
  fi
  echo "[dev] starting Web on 3100…"
  (cd "$REPO/apps/web" && nohup npx next start -p 3100 </dev/null >>"$LOG_DIR/web.log" 2>&1 &)
  for _ in $(seq 1 45); do http_ok "http://localhost:3100/login" && break; sleep 1; done
  if http_ok "http://localhost:3100/login"; then echo "[dev] Web up"; else echo "[dev] Web FAILED — see $LOG_DIR/web.log" >&2; exit 1; fi
fi

echo ""
echo "[dev] YourCMS is up:"
echo "      Dashboard   http://localhost:3100"
echo "      API + docs  http://localhost:4100/api/v1/health  ·  http://localhost:4100/api/docs"
echo "      Public dev  http://localhost:4100/s/<site-slug>"
echo "      Logs        $LOG_DIR/{mysql,redis,api,web}.log"
echo "      Stop with   scripts/stop-services.sh (ownership-verified; never touches foreign processes)"

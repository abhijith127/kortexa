#!/bin/sh
set -eu

EDGE_API_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
RUNTIME_DIR="$EDGE_API_DIR/.wrangler/runtime"
mkdir -p "$RUNTIME_DIR/config" "$RUNTIME_DIR/cache" "$RUNTIME_DIR/data" "$RUNTIME_DIR/state" "$RUNTIME_DIR/logs"

export XDG_CONFIG_HOME="$RUNTIME_DIR/config"
export XDG_CACHE_HOME="$RUNTIME_DIR/cache"
export XDG_DATA_HOME="$RUNTIME_DIR/data"
export XDG_STATE_HOME="$RUNTIME_DIR/state"
export WRANGLER_LOG_PATH="$RUNTIME_DIR/logs"

cd "$EDGE_API_DIR"
exec ./node_modules/.bin/wrangler "$@"

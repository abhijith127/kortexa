#!/bin/sh
set -eu

SERVICE_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
if [ -x "$SERVICE_DIR/.venv/bin/python" ]; then
  PYTHON="$SERVICE_DIR/.venv/bin/python"
else
  PYTHON="python3"
fi

cd "$SERVICE_DIR"
exec "$PYTHON" -m uvicorn main:app --host 0.0.0.0 --port 8000

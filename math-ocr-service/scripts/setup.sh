#!/bin/sh
set -eu

SERVICE_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$SERVICE_DIR"
python3 -m venv --system-site-packages .venv
.venv/bin/python -m pip install -r requirements.txt

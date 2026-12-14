#!/usr/bin/env bash
# Installs the clone voice (Chatterbox, CPU) in its own environment, only when the job's narrator uses it.
# Reads SPEC_B64 (or CLONE_FORCE=1); writes CLONE_PY to $GITHUB_ENV.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
need="${CLONE_FORCE:-}"
if [ -z "$need" ] && [ -n "${SPEC_B64:-}" ]; then
  need=$(echo "$SPEC_B64" | base64 -d | python3 -c "import json,sys
d=json.load(sys.stdin)
print(1 if any((d.get(k) or {}).get('engine')=='clone' for k in ('narrator','slides_narrator')) else '')")
fi
[ -z "$need" ] && { echo "no clone voice in this job"; exit 0; }
V="$HOME/.venv-clone"
if [ ! -x "$V/bin/python" ] || ! "$V/bin/python" -c "import chatterbox" 2>/dev/null; then
  python3 -m venv "$V"
  "$V/bin/pip" install -q --upgrade pip
  "$V/bin/pip" install -q torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu
  "$V/bin/pip" install -q -r "$HERE/requirements-clone.txt"
fi
echo "CLONE_PY=$V/bin/python" >> "${GITHUB_ENV:-/dev/null}"
echo "clone voice ready"

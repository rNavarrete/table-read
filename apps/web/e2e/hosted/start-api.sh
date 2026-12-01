#!/usr/bin/env bash
# The hosted-mode e2e server (T12.1): the real api in TABLEREAD_MODE=hosted,
# serving the built web app from its own origin, as a hosted deploy does.
# Sign-in links go to /api/v1/auth/dev-last-link (TABLEREAD_DEV_AUTH=1)
# instead of email. Like ../start-api.sh: a disposable fixture-seeded DB,
# MockLlmClient, and no ANTHROPIC_API_KEY, so nothing reaches the network.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
API_DIR="$(cd "$WEB_DIR/../api" && pwd)"
PORT="${E2E_HOSTED_PORT:-8200}"
DB_FILE="$(mktemp -u -t tableread-e2e-hosted.XXXXXX).db"

export DATABASE_URL="sqlite:///$DB_FILE"
export TABLEREAD_IMPORT_DIAGNOSTICS_LOG="${DB_FILE%.db}-import-diagnostics.log"
export TABLEREAD_ALLOW_MOCK_LLM=1
export TABLEREAD_MODE=hosted
export TABLEREAD_DEV_AUTH=1
export TABLEREAD_APP_ORIGIN="http://localhost:$PORT"
export TABLEREAD_WEB_DIST="$WEB_DIR/dist"
# A throwaway master key for this run's encrypted API keys (T12.3). Key
# checks never reach Anthropic under TABLEREAD_DEV_AUTH=1 (auth/keys.py).
TABLEREAD_KEY_ENCRYPTION_KEY="$(head -c 32 /dev/urandom | base64)"
export TABLEREAD_KEY_ENCRYPTION_KEY
unset ANTHROPIC_API_KEY RESEND_API_KEY

cd "$WEB_DIR"
npx vite build --logLevel warn
cd "$API_DIR"
.venv/bin/python -m storage.seed
exec .venv/bin/uvicorn --app-dir . main:app --port "$PORT"

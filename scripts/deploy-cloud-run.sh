#!/usr/bin/env bash
# Budget-safe Cloud Run deploy: asia-south1, min 0 / max 1, 512Mi, port 8080.
# Requires one-time admin setup (see scripts/cloud-run-prereqs.md).

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PROJECT_ID="${PROJECT_ID:-tvc-int-demo-gen}"
REGION="${REGION:-asia-south1}"
SERVICE="${SERVICE:-the-garage-re}"

if [[ ! -f .env.local ]]; then
  echo "Missing .env.local (need GEMINI_API_KEY)" >&2
  exit 1
fi

GEMINI_KEY="$(grep '^GEMINI_API_KEY=' .env.local | cut -d '=' -f2- | tr -d '"' | tr -d "'")"
if [[ -z "$GEMINI_KEY" ]]; then
  echo "GEMINI_API_KEY empty in .env.local" >&2
  exit 1
fi

# Public demo link (no login). Omit --allow-unauthenticated if org policy requires auth-only.
gcloud run deploy "$SERVICE" \
  --source . \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --port 8080 \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 1 \
  --session-affinity \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,GEMINI_API_KEY=${GEMINI_KEY}" \
  --quiet

echo ""
gcloud run services describe "$SERVICE" \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --format='value(status.url,status.conditions.status)'
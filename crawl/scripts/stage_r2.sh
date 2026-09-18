#!/usr/bin/env bash
set -euo pipefail

DEST_PREFIX="askthebio:askthebio-data/diego-giorgini-y4tfirbg"
TODAY=$(date -u +%Y%m%d)

# Backup current latest
rclone copy "${DEST_PREFIX}/latest" "${DEST_PREFIX}/backup/${TODAY}" \
  --exclude "logs/**" --exclude ".DS_Store" --exclude "history.json"

# Stage canonical extraction files
STAGE_DIR=$(mktemp -d)
trap 'rm -rf "${STAGE_DIR}"' EXIT

cp crawl/out/extraction.md "${STAGE_DIR}/"
cp crawl/out/extraction.json "${STAGE_DIR}/"

# Upload to latest
rclone copy "${STAGE_DIR}" "${DEST_PREFIX}/latest/"

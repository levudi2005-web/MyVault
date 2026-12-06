#!/usr/bin/env bash
# Regenerates database/schema.sql from the versioned migrations.
# Usage: bash scripts/build-schema.sh
set -euo pipefail
cd "$(dirname "$0")/.."

{
  echo '-- MyVault consolidated schema (generated from database/migrations by scripts/build-schema.sh).'
  echo '-- Apply migrations with wrangler; use this file only to review or bootstrap tests.'
  echo
  for file in database/migrations/*.sql; do
    echo "-- >>> ${file}"
    cat "${file}"
    echo
  done
} > database/schema.sql

echo "database/schema.sql rebuilt from $(ls database/migrations/*.sql | wc -l) migrations."

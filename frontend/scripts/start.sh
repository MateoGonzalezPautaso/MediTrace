#!/bin/sh
# Compose keeps node_modules in a volume: rebuilding the image does not replace
# an existing volume. Reconcile it with the checked-out manifests before Vite.
set -eu

cd "$(dirname "$0")/.."
dependency_stamp="node_modules/.meditrace-dependencies.sha256"

if [ ! -f "$dependency_stamp" ] || ! sha256sum -c "$dependency_stamp" >/dev/null 2>&1; then
    echo "Updating frontend dependencies to match the lockfile..."
    npm ci --no-audit --no-fund
    sha256sum package.json package-lock.json > "$dependency_stamp"
fi

if [ "$#" -eq 0 ]; then
    set -- npm run dev -- --host
fi
exec "$@"

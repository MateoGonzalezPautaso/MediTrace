#!/bin/sh
# Start the API: apply the pending database migrations, then hand the process over
# to uvicorn. Extra arguments go to uvicorn (docker-compose passes --reload).
#
# The schema is owned by Alembic, so the server never starts on a database that is
# behind the models. If the migration fails, the container stops here.
set -eu

cd "$(dirname "$0")/.."

alembic upgrade head
python -m app.cli.import_catalog data/medicamentos.csv --extracted-on 2026-10-15 \
    --complete-snapshot --if-empty

# A hosting platform sets PORT (Render uses 10000); without it, as in docker
# compose, the API listens on 8000.
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" "$@"

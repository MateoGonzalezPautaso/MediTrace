FROM python:3.11-slim

# PYTHONPATH: los scripts de backend/scripts (demo_seed.py, consent_demo.py) se
# corren como `python /app/scripts/<script>.py`; sin esto, Python busca módulos
# solo en /app/scripts y no encuentra el paquete `app`.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Tesseract (motor de OCR) para leer fotos de envases. pytesseract es solo un
# wrapper de Python: necesita el binario y los idiomas spa+eng instalados acá.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-spa tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*
# Every dependency ships manylinux wheels for Python 3.11 (asyncpg, bcrypt,
# uvloop, ...), so no compiler or libpq headers are needed in the image.
#
# INSTALL_DEV=true also installs pytest, ruff and httpx. docker-compose sets it
# so that `docker compose exec backend pytest` works in development; a production
# build leaves it at false and gets only the runtime dependencies.
ARG INSTALL_DEV=false
COPY requirements.txt requirements-dev.txt ./
RUN pip install -r requirements.txt \
    && if [ "$INSTALL_DEV" = "true" ]; then pip install -r requirements-dev.txt; fi

# Run as an unprivileged user: a compromise of the API must not get root in the
# container.
RUN groupadd --system --gid 1000 meditrace \
    && useradd --system --uid 1000 --gid meditrace --home-dir /app --no-create-home meditrace

COPY --chown=meditrace:meditrace . .

USER meditrace

EXPOSE 8000

# Applies the Alembic migrations (`alembic upgrade head`) and then starts uvicorn.
# Run through `sh` so it works even if the executable bit is lost on checkout.
# No --reload here: that is for development and docker-compose adds it itself.
CMD ["sh", "scripts/start.sh"]

# syntax=docker/dockerfile:1

# Python version of the final image; docker-compose.yml passes PYTHON_VERSION from .env
ARG PYTHON_VERSION=3.15

# ---------------------------------------------------------------
# Stage 1: compile the TypeScript in src/desire4memes/typescript
# into src/desire4memes/static/js
# ---------------------------------------------------------------
FROM node:24-slim AS frontend

WORKDIR /build

COPY package.json package-lock.json ./
# --ignore-scripts: only the compiler and type definitions are needed here,
# not fabric's optional native "canvas" build
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src/desire4memes/typescript ./src/desire4memes/typescript
RUN npx tsc


# ---------------------------------------------------------------
# Stage 2: the Flask app, served by gunicorn
# ---------------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim

# DESIRE4MEMES_DATA_DIR: where data.db, pepper.bin and .appenv live (a volume, see docker-compose.yml)
# WEB_CONCURRENCY: gunicorn's worker count
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONPATH=/app/src \
    DESIRE4MEMES_DATA_DIR=/data \
    WEB_CONCURRENCY=2

WORKDIR /app

COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY src ./src
# Replace any committed JS with a fresh build of the TypeScript
COPY --from=frontend /build/src/desire4memes/static/js ./src/desire4memes/static/js

# Run as an unprivileged user that owns only the data folder
RUN useradd --system --uid 10001 --no-create-home app \
    && mkdir -p /data \
    && chown app:app /data
USER app

VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/home', timeout=4)" || exit 1

# --preload: create the app once, before forking workers, so first-run setup
# (database tables, pepper.bin, .appenv) happens in a single process
CMD ["gunicorn", "--preload", "--bind", "0.0.0.0:8000", "--access-logfile", "-", "desire4memes.wsgi:app"]

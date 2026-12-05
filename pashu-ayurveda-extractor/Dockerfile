FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# Install Tesseract OCR runtime (fallback only for scanned PDF pages)
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        tesseract-ocr \
        tesseract-ocr-eng \
        libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY app ./app

RUN useradd --create-home --shell /bin/bash extractor \
    && chown -R extractor:extractor /app
USER extractor

ENV RUN_EMBEDDED_WORKERS=true

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.getenv(\"PORT\", \"8000\")}/health', timeout=3)"

# Starts FastAPI on $PORT plus embedded Stage 4 & Stage 5A polling threads for single-container free tiers (e.g. Render Web Service).
CMD ["python", "-m", "app.server"]

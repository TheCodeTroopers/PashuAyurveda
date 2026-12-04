# Pashu Ayurveda Extractor Service

Independently deployable Python 3.11+ FastAPI and polling worker service for Stage 4 document extraction and structural parsing of PDF and DOCX veterinary Ayurveda reference documents.

## Responsibilities

- Poll PostgreSQL `public.ingestion_jobs` atomically via `claim_next_ingestion_job` (`SELECT ... FOR UPDATE SKIP LOCKED`)
- Download original PDF/DOCX binaries from the private Supabase `source-documents` Storage bucket (never modifies or deletes original source files)
- Validate file magic signatures and SHA-256 checksums before parsing
- Extract digital PDF text, layout blocks, page numbers, and tables (`PyMuPDF` + `pdfplumber`)
- Extract DOCX paragraphs, headings, lists, and tables in document order (`python-docx`) with nullable page provenance (`start_page = null`, `end_page = null`)
- Apply page-level OCR fallback (`pytesseract` + `Pillow`) **only** when PDF pages lack usable digital text
- Segment extracted content deterministically by heading hierarchy and write `document_segments` transactionally via `complete_ingestion_job_with_segments`

## Out of Scope (Stage 4 Boundaries)

- No LLMs, biomedical NER, embeddings, concept detection, or auto-entry publishing
- No FastAPI `BackgroundTasks` as a durable queue; Supabase PostgreSQL handles coordination

## Prerequisites

1. Apply database migration `supabase/migrations/005_stage4_extraction_worker.sql` in your Supabase SQL Editor.
2. Python 3.11+ and system Tesseract (`tesseract-ocr` + `tesseract-ocr-eng` on Linux, or Windows installer on PATH if running OCR locally).

## Local Setup

```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux/macOS:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit .env with your SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and INTERNAL_API_TOKEN
```

## Running Tests

```bash
pytest -v
```

## Running the API & Worker

API server (health + internal endpoints):

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Background polling worker (run as a separate persistent process):

```bash
python -m app.worker.runner
```

## Docker Deployment

Build image:

```bash
docker build -t pashu-ayurveda-extractor .
```

Run FastAPI service container:

```bash
docker run --rm --env-file .env -p 8000:8000 pashu-ayurveda-extractor
```

Run Worker container:

```bash
docker run --rm --env-file .env pashu-ayurveda-extractor python -m app.worker.runner
```

> **Note:** Deploy the API and worker on an always-on container host (e.g., Cloud Run worker/service, Railway, Render, Fly.io, or VM) rather than Vercel serverless functions, since PDF/DOCX extraction and OCR require native dependencies and persistent polling.

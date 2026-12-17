# LegalEase AI

**LegalEase AI** is an AI-powered legal document analysis workspace that helps users read contracts, ask document-grounded questions with page/section citations, understand clauses in plain language, inspect potential risks, obligations, and deadlines, and export an evidence-backed PDF or printable HTML report.

> **Informational Disclaimer:** LegalEase AI is an informational document-understanding tool—not a law firm and not a substitute for qualified legal advice. Outputs must never be treated as definitive legal conclusions.

---

## Architecture & Key Decisions

- **Frontend (`frontend/`)**: React 19 + TypeScript + Vite single-page workspace featuring a split document reader with citation jump/highlighting and tabs for **Ask**, **Clauses**, **Review**, and **Report**.
  - *Decision*: Built as a clean Vite + React + TypeScript SPA rather than duplicating routing/server layers in Next.js, because all file intake, parsing, RAG indexing, persistence, and report generation live in FastAPI. In development Vite proxies `/api` to FastAPI; in production FastAPI can directly serve `frontend/dist`.
- **Backend (`backend/`)**: Python FastAPI service with structured Pydantic v2 validation and clean modular separation:
  - `app/services/parser.py`: Server-side validation (extension, size limit, magic-byte/archive checks), PDF extraction via **PyMuPDF**, scanned/image-only PDF detection with optional **Tesseract OCR** (`pytesseract` + `Pillow`), **python-docx** paragraph/table extraction, and safe plain-text decoding.
  - `app/services/chunker.py`: Clause-aware chunking and clause segmentation retaining `document_id`, `page_number` (nullable for DOCX/TXT), `section_title`, `paragraph_ref`, and character offsets.
  - `app/services/embeddings.py` & `app/services/vector_store.py`: Replaceable `EmbeddingProvider` and `VectorStore` protocols.
    - *Decision*: Defaults to `SqliteNumpyVectorStore` (SQLite BLOB persistence + NumPy cosine similarity + legal lexical boosting) paired with a deterministic 384-dim `LocalHashEmbeddingProvider` when API keys are absent. An optional `ChromaHttpVectorStore` adapter is included for external Chroma server deployments (`VECTOR_STORE_BACKEND=chroma`), avoiding Python 3.15 native C++/ONNX wheel incompatibilities (`onnxruntime` / `chroma-hnswlib`) during local setup.
  - `app/services/ai_provider.py`: Adapter supporting **OpenAI**, **Google Gemini**, and deterministic **Demo Mode**. Treats all extracted document text as untrusted data inside `<untrusted_document_excerpts>` delimiters, validates structured JSON outputs, and checks cited `chunk_id`s against retrieved chunks.
  - `app/services/database.py`: SQLite (WAL mode, foreign-key cascading) storing documents, units, chunks, vectors, clauses, clause explanations, structured reviews, and per-document chat history.
  - `app/services/report.py`: Escaped **ReportLab** PDF report generator and printable **HTML** exporter.
  - `app/core/security.py`: HMAC-signed `HttpOnly` workspace session cookie (`legalease_session`) + optional signed `X-Workspace-Token` header, path-traversal-safe private file storage (`backend/data/uploads/`), and secret redaction.

---

## Local Setup & Run Instructions

### Prerequisites
- **Python 3.11+** (verified on Python 3.15.3 on Windows)
- **Node.js 20+** (or install `backend/requirements-tools.txt`, which provides `nodejs-wheel` with `node` and `npm` inside the Python virtual environment)
- **Optional:** [Tesseract OCR](https://github.com/tesseract-ocr/tesseract) binary for scanning image-only PDF pages
- **Optional:** `OPENAI_API_KEY` or `GEMINI_API_KEY` for live LLM analysis (otherwise **Demo Mode** runs automatically)

### 1. Configure Environment Variables

Copy `.env.example` to `.env` in the repository root:

```powershell
Copy-Item .env.example .env
```

Key variables:
- `LLM_PROVIDER`: `auto` (default), `demo`, `openai`, or `gemini`
- `EMBEDDING_PROVIDER`: `auto` (default), `local`, `openai`, or `gemini`
- `OPENAI_API_KEY` / `OPENAI_MODEL` / `OPENAI_EMBEDDING_MODEL`
- `GEMINI_API_KEY` / `GEMINI_MODEL` / `GEMINI_EMBEDDING_MODEL`
- `VECTOR_STORE_BACKEND`: `sqlite` (default) or `chroma` (with `CHROMA_SERVER_URL`)
- `TESSERACT_CMD`: optional full path to `tesseract.exe` if not on system `PATH`
- `MAX_UPLOAD_MB`: default `20`
- `SESSION_SECRET`: optional HMAC key (in development, if omitted, an auto-generated secret is saved to `backend/data/.session_secret`)

### 2. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# Optional if Node.js is not installed globally on your machine:
.\.venv\Scripts\python.exe -m pip install -r requirements-tools.txt
```

Start the FastAPI backend:

```powershell
cd c:\LegalEase-AI\backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 3. Frontend Setup

If using global `node`/`npm`, run inside `frontend/`. If using `nodejs-wheel` from `backend\.venv`, prepend `c:\LegalEase-AI\backend\.venv\Scripts` to `PATH`:

```powershell
cd c:\LegalEase-AI\frontend
# If needed: $env:PATH = "c:\LegalEase-AI\backend\.venv\Scripts;" + $env:PATH
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

### Production Single-Server Mode

Build the frontend once (`npm run build` in `frontend/`), then start `uvicorn` (`app.main:app`). FastAPI automatically serves `frontend/dist` at `/` while keeping `/api/*` active and keeping `backend/data/uploads/` strictly private.

---

## Demo Mode vs. Live AI Providers

- **Demo Mode (`LLM_PROVIDER=demo` or no API keys set)**:
  - Clearly labeled in the UI header, Q&A answers, clause explanations, review cards, and exported reports.
  - Uses real file parsing, real clause-aware chunking, and real local hybrid vector+lexical retrieval on your uploaded documents (or the one-click 4-page sample contract).
  - Performs deterministic extractive Q&A, legal-glossary clause explanations, and pattern-based risk/obligation/deadline extraction without external network calls.
- **Live OpenAI / Gemini**:
  - Set `OPENAI_API_KEY` or `GEMINI_API_KEY` in `.env` and restart the backend (`LLM_PROVIDER=auto` detects the configured key automatically).

---

## OCR Setup (Scanned PDFs)

- Text-based PDFs, DOCX, and TXT work out of the box without OCR.
- When a PDF page contains little/no selectable text and includes raster images/drawings, LegalEase AI attempts OCR via `pytesseract`.
- If Tesseract is **not** installed, LegalEase AI reports the exact unreadable page numbers in the document header, text reader, structured review, and exported report instead of silently skipping them.
- On Windows, install Tesseract OCR and either add its install directory to `PATH` or set `TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe` in `.env`.

---

## Security, Privacy & Known Limitations

- **Local Prototype Session Isolation**: Documents and derived analyses are isolated per signed `HttpOnly` browser session cookie (`legalease_session`) or signed `X-Workspace-Token` header. There is no multi-user password login in this MVP; clearing cookies starts a new session workspace.
- **Private File Storage**: Uploaded files are validated server-side (extension, size, magic bytes/ZIP structure), stored with sanitized UUID-prefixed names under `backend/data/uploads/`, and never exposed via public static URLs. Deleting a document removes its file, database rows, chunks, vectors, chat history, and reviews.
- **Pagination Differences**: PDFs preserve real page numbers. DOCX and TXT files do not carry fixed rendered page boundaries, so citations reference section headings and paragraph numbers and note that page numbers are unavailable.
- **Untrusted Document Handling**: Uploaded text is treated as passive data inside explicit prompt delimiters; embedded prompt-injection text cannot override instructions or read environment secrets.
- **External Dependencies**: Live LLM reasoning requires `OPENAI_API_KEY` or `GEMINI_API_KEY`; scanned-image PDF OCR requires the external `tesseract` binary; Chroma vector backend requires `VECTOR_STORE_BACKEND=chroma` and a running Chroma HTTP server.

---

## Verification & Troubleshooting

Run backend tests:
```powershell
cd c:\LegalEase-AI
$env:PYTHONPATH = "c:\LegalEase-AI\backend"
.\backend\.venv\Scripts\pytest.exe backend\tests -v
```

Run frontend checks:
```powershell
cd c:\LegalEase-AI\frontend
# $env:PATH = "c:\LegalEase-AI\backend\.venv\Scripts;" + $env:PATH
npm run typecheck
npm run lint
npm run build
```

**Troubleshooting:**
- *`'node' is not recognized`*: Install Node.js globally or prepend `backend\.venv\Scripts` to `PATH` after installing `backend/requirements-tools.txt`.
- *Unreadable PDF pages*: Check the Document Reader warning banner to see which page numbers need OCR, then install Tesseract and re-upload.
- *Port already in use*: Adjust `APP_PORT` in `.env` and update `frontend/vite.config.ts` proxy target if changing from `8000`.

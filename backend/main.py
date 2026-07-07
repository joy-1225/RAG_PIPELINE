"""
main.py — FastAPI application with exactly three endpoints: /upload, /chat, /health.
"""

import uuid
from pathlib import Path


from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

# Load GOOGLE_API_KEY from backend/.env before importing rag (which uses it)
load_dotenv()

from rag import RagStore  # noqa: E402 — must be after load_dotenv

# Directory for temporarily saving uploaded files (gitignored)
UPLOAD_DIR = Path(__file__).parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

app = FastAPI(title="Document AI Assistant")

# Allow requests from the Vite dev server on localhost:5173
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Single RagStore instance shared across requests
rag = RagStore()


# --- Request / Response Models ---

class ChatRequest(BaseModel):
    question: str
    document_id: str


# --- Endpoints ---

@app.get("/health")
def health():
    """Basic liveness check."""
    return {"status": "ok"}


@app.post("/upload")
async def upload(file: UploadFile = File(...)):
    """
    Accept a PDF or .txt file, extract text, chunk + embed it into Chroma.

    Returns:
        status:      "ok"
        chunks:      number of chunks stored
        document_id: UUID string — the client must pass this back on /chat
    """
    suffix = Path(file.filename).suffix.lower()
    if suffix not in {".pdf", ".txt"}:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Please upload a PDF or .txt file.",
        )

    # Generate a unique ID for this document (used as Chroma collection name)
    doc_id = str(uuid.uuid4())
    save_path = UPLOAD_DIR / f"{doc_id}{suffix}"

    # Persist the file so pypdf / text reader can work with it
    raw_bytes = await file.read()
    save_path.write_bytes(raw_bytes)

    # Extract text with page metadata
    if suffix == ".pdf":
        pages = _extract_pdf_pages(save_path)
    else:
        text = save_path.read_text(encoding="utf-8", errors="ignore")
        pages = [{"text": text, "page": 1}]

    # Guard: make sure we actually got some text
    if not any(p["text"].strip() for p in pages):
        raise HTTPException(
            status_code=422,
            detail="No readable text found in the document.",
        )

    chunk_count = rag.ingest(pages, doc_id)

    return {"status": "ok", "chunks": chunk_count, "document_id": doc_id}


@app.post("/chat")
def chat(req: ChatRequest):
    """
    Retrieve relevant chunks for the question and return an LLM-generated answer
    with source citations (chunk_id + page number).

    Body:  { "question": "...", "document_id": "..." }
    Returns: { "answer": "...", "sources": [{"chunk_id": 3, "page": 2}, ...] }
    """
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    answer, sources = rag.query(req.question, req.document_id)
    return {"answer": answer, "sources": sources}


# --- Helpers ---

def _extract_pdf_pages(path: Path) -> list[dict]:
    """
    Extract text page-by-page from a PDF using pypdf.
    Returns a list of {"text": str, "page": int} dicts.
    Page numbers are 1-indexed to match human-readable citations.
    """
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    pages = []
    for i, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        pages.append({"text": text, "page": i + 1})
    return pages

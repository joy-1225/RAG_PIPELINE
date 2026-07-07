# DocChat — Document AI Assistant

Upload a PDF or text document, ask questions about it, and get answers grounded in the document with chunk and page citations.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python · FastAPI · Uvicorn |
| RAG Orchestration | LangChain (splitter + retriever + chain only) |
| Embeddings | Google Gemini `gemini-embedding-001` |
| LLM | Google Gemini `gemini-2.0-flash` |
| Vector Store | Chroma (local, persisted to disk) |
| PDF Parsing | `pypdf` |
| Frontend | React · Vite · Tailwind CSS |
| Config | `python-dotenv` |

---

## How Chunking Works

When a document is uploaded, the text is split using LangChain's **`RecursiveCharacterTextSplitter`** with:
- **chunk_size = 500 characters**
- **chunk_overlap = 50 characters**

**Why recursive over naive fixed-size slicing?**  
A naive splitter simply cuts text every N characters, which can slice mid-sentence or mid-word, destroying context. `RecursiveCharacterTextSplitter` tries to split on *natural boundaries in this priority order*: paragraph break (`\n\n`) → line break (`\n`) → space (word boundary). It only falls back to the next level if a chunk still exceeds the limit. This keeps chunks semantically coherent — a chunk is much more likely to contain a complete thought.

**Why 500 / 50?**  
500 characters is roughly 80–120 words — enough context for a meaningful passage, small enough for precise retrieval. A 50-character overlap ensures that sentences straddling a chunk boundary appear in at least one chunk fully, preventing edge-case misses.

---

## How Retrieval Works

1. **Embed the query** — the user's question is passed through Gemini's `gemini-embedding-001` to produce a vector.
2. **Similarity search** — Chroma compares that vector against all stored chunk vectors using cosine similarity and returns the **top-4 most relevant chunks** (`k=4`).
3. **Format context** — the retrieved chunks are numbered and injected into a `PromptTemplate` along with the question. Each chunk label includes its `chunk_id` and page number so the LLM can cite them.
4. **Generate** — `gemini-2.0-flash` reads the context and produces an answer, citing which chunks it used. The prompt explicitly instructs: *"Answer using only the provided context. If not found, say you don't know."*
5. **Return citations** — the API response includes both the answer string and a `sources` array `[{ chunk_id, page }, ...]` that the frontend renders as badges.

There is no re-ranking, no hybrid BM25 search, no query rewriting — just one retrieve → one generate step, which is all a single-document Q&A tool needs.

---

## Why LangChain (and why only for this layer)

LangChain was used specifically for three things it handles cleanly:
1. `RecursiveCharacterTextSplitter` — battle-tested chunking with the boundary-priority logic above.
2. `Chroma` retriever interface (`vectordb.as_retriever()`) — wraps similarity search in a standard LangChain interface.
3. LCEL chain (`prompt | llm | StrOutputParser()`) — a simple, readable one-liner to connect prompt → LLM → string output.

It was **not** used as an agent framework. There are no LangGraph state machines, no multi-step tool-calling loops, no autonomous decision-making — just the retrieval and generation primitives. That complexity belongs to agentic systems; it would be overkill (and harder to explain) for a single-document Q&A app.

---

## How to Run

### Prerequisites
- Python 3.10+
- Node.js 18+
- A Google Gemini API key (free tier) — get one at [aistudio.google.com](https://aistudio.google.com)
  > **Free-tier rate limits (separate quotas per model):**
  > - `gemini-2.0-flash` (chat): 15 RPM / 1,500 req/day
  > - `gemini-embedding-001` (embeddings): 100 req/min
  >
  > Embedding has a tighter quota than chat. A large document can
  > produce enough chunks to briefly exceed the embedding quota during
  > upload — see Known Limitation below.

### Known Limitation

This project uses Gemini's free tier instead of OpenAI. On large document uploads, the embedding step can hit Gemini free-tier rate limits and return `429 RESOURCE_EXHAUSTED` errors. The backend batches embedding requests and retries on `429`, but very large uploads can still fail if the quota is exhausted.

### 1. Backend

```bash
cd backend

# Create and activate a virtual environment
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # macOS / Linux

# Install dependencies
pip install -r requirements.txt

# Add your Google Gemini API key
# Copy backend/.env.example to backend/.env and replace the placeholder:
# GOOGLE_API_KEY=your-key-here

# Start the server
uvicorn main:app --reload
```

The API will be available at `http://localhost:8000`.  
Interactive docs: `http://localhost:8000/docs`

### 2. Frontend

```bash
cd frontend
npm run dev
```

The UI will be available at `http://localhost:5173`.

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Liveness check |
| `POST` | `/upload` | Upload PDF or .txt; returns `{status, chunks, document_id}` |
| `POST` | `/chat` | Body: `{question, document_id}`; returns `{answer, sources}` |

---

## Project Structure

```
RAG_E2M/
├── README.md
├── .gitignore
├── backend/
│   ├── main.py           # FastAPI app, 3 endpoints
│   ├── rag.py            # RagStore: chunking, embedding, retrieval, chain
│   ├── requirements.txt
│   ├── .env.example      # Example environment file
│   ├── .env              # GOOGLE_API_KEY (not committed)
│   ├── storage/
│   │   └── chroma_db/    # Persisted vector store (gitignored)
│   └── uploads/          # Temp uploaded files (gitignored)
└── frontend/
    ├── src/
    │   ├── App.jsx
    │   ├── main.jsx
    │   └── components/
    │       ├── UploadPanel.jsx   # File upload + chunk count
    │       ├── ChatWindow.jsx    # Question input + message list
    │       └── SourceList.jsx    # Chunk/page citation badges
    ├── index.html
    ├── package.json
    └── vite.config.js
```

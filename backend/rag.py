"""
rag.py — RAG logic: chunking, embedding, retrieval, and chain.

Uses LangChain only for the retrieval/chunking layer:
  - RecursiveCharacterTextSplitter for chunking
  - Chroma as the vector store (local, persisted to disk)
  - Google Gemini embeddings (gemini-embedding-001) + gemini-2.0-flash for generation

No agents, no LangGraph, and no multi-step tool-calling.
The flow is retrieve → generate.
"""

import os
import time
from typing import List, Dict, Any, Tuple

from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
from langchain_chroma import Chroma
from langchain_core.documents import Document
from langchain_core.prompts import PromptTemplate
from langchain_core.output_parsers import StrOutputParser


# Absolute path to the persisted Chroma directory
CHROMA_PERSIST_DIR = os.path.join(os.path.dirname(__file__), "storage", "chroma_db")

# Chunking parameters
# 500 chars per chunk, 50-char overlap so context at boundaries isn't lost.
# RecursiveCharacterTextSplitter tries to split on paragraph → sentence →
# word boundaries in that order instead of fixed-size slicing.
CHUNK_SIZE = 500
CHUNK_OVERLAP = 50

# Number of chunks retrieved per query
RETRIEVER_K = 4

# Embedding batch size and sleep between batches.
# Gemini's free tier allows 100 embed_content requests per minute for
# gemini-embedding-001. Batching 20 chunks per call with a 2-second pause
# between batches reduces the chance of hitting that cap on large PDFs.
EMBED_BATCH_SIZE = 20
BATCH_SLEEP_SECONDS = 2.0
# Max retry attempts on a 429 RESOURCE_EXHAUSTED response
MAX_RETRY_ATTEMPTS = 3

# Prompt — instructs the model to answer only from context and cite chunks.
# Uses a PromptTemplate rather than an agent-style workflow.
PROMPT_TEMPLATE = PromptTemplate.from_template(
    """You are a helpful assistant. Answer the question using ONLY the context provided below.
If the answer is not in the context, say exactly: "I don't know based on the provided document."
Always cite which chunk numbers you used (e.g., "Based on Chunk 2 and Chunk 5...").

Context:
{context}

Question: {question}

Answer:"""
)


class RagStore:
    """
    Wraps Chroma + LangChain chain for a single-document RAG flow.

    Each uploaded document gets its own Chroma collection (named by doc_id)
    so queries are always scoped to the right document.
    """

    def __init__(self) -> None:
        # GoogleGenerativeAIEmbeddings reads GOOGLE_API_KEY from the environment.
        # gemini-embedding-001 is the stable (non-preview) embedding model available
        # on the free tier. Confirmed available via client.models.list() / ListModels.
        self.embeddings = GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")
        # gemini-2.0-flash is used for answer generation on the free tier.
        self.llm = ChatGoogleGenerativeAI(model="gemini-2.0-flash", temperature=0)
        self.splitter = RecursiveCharacterTextSplitter(
            chunk_size=CHUNK_SIZE,
            chunk_overlap=CHUNK_OVERLAP,
        )

    def ingest(self, pages: List[Dict[str, Any]], doc_id: str) -> int:
        """
        Chunk, embed, and persist document pages into Chroma.

        Args:
            pages:  list of {"text": str, "page": int} — one dict per PDF page
                    (for .txt files this is always a single item with page=1)
            doc_id: UUID used as the Chroma collection name for this document

        Returns:
            Number of chunks stored.
        """
        # Build LangChain Documents with page metadata.
        # When split_documents runs, each resulting chunk inherits the page
        # metadata from the parent Document, so we always know which page a
        # chunk came from even after splitting.
        raw_docs = [
            Document(page_content=p["text"], metadata={"page": p["page"]})
            for p in pages
            if p["text"].strip()  # skip blank pages
        ]

        chunks = self.splitter.split_documents(raw_docs)

        # Assign a sequential chunk_id so the LLM's citations map back to
        # real chunk indices we can return to the frontend.
        for i, chunk in enumerate(chunks):
            chunk.metadata["chunk_id"] = i

        # Store chunks into a per-document Chroma collection in batches.
        # Batching reduces request bursts when a large PDF produces many chunks.
        self._ingest_in_batches(chunks, doc_id)

        return len(chunks)

    def _ingest_in_batches(self, chunks: List[Document], doc_id: str) -> None:
        """
        Add chunks to Chroma in small batches with sleep between each batch
        and retry on 429 RESOURCE_EXHAUSTED.

        Why batching: Gemini's free tier has a per-minute request cap on
        embed_content. A 50-page PDF can easily produce 200+ chunks. Sending
        them all at once fires hundreds of embed calls simultaneously and
        immediately exhausts the quota. Batching + sleeping spreads the load.
        """
        # Create the collection once (empty); we'll add documents in batches.
        vectordb = Chroma(
            collection_name=doc_id,
            embedding_function=self.embeddings,
            persist_directory=CHROMA_PERSIST_DIR,
        )

        total = len(chunks)
        for batch_start in range(0, total, EMBED_BATCH_SIZE):
            batch = chunks[batch_start : batch_start + EMBED_BATCH_SIZE]
            batch_num = batch_start // EMBED_BATCH_SIZE + 1
            total_batches = (total + EMBED_BATCH_SIZE - 1) // EMBED_BATCH_SIZE

            # Retry loop for 429 rate-limit responses
            for attempt in range(1, MAX_RETRY_ATTEMPTS + 1):
                try:
                    vectordb.add_documents(batch)
                    print(
                        f"[ingest] batch {batch_num}/{total_batches} "
                        f"({len(batch)} chunks) — OK"
                    )
                    break  # success, move to next batch
                except Exception as exc:
                    err = str(exc)
                    if "429" in err or "RESOURCE_EXHAUSTED" in err:
                        wait = attempt * 10  # 10s, 20s, 30s
                        print(
                            f"[ingest] 429 on batch {batch_num}, "
                            f"attempt {attempt}/{MAX_RETRY_ATTEMPTS} — "
                            f"waiting {wait}s"
                        )
                        time.sleep(wait)
                        if attempt == MAX_RETRY_ATTEMPTS:
                            raise  # give up after max retries
                    else:
                        raise  # non-rate-limit error — fail immediately

            # Sleep between batches (skip after the last one)
            if batch_start + EMBED_BATCH_SIZE < total:
                time.sleep(BATCH_SLEEP_SECONDS)

    def query(self, question: str, doc_id: str) -> Tuple[str, List[Dict]]:
        """
        Retrieve the top-k most relevant chunks and generate a grounded answer.

        Flow: embed query → Chroma similarity search → format context →
              prompt → gemini-2.0-flash → parse string output

        Returns:
            answer:  LLM-generated string, with chunk citations
            sources: list of {"chunk_id": int, "page": int/str}
        """
        # Load the persisted collection that was created during ingest
        vectordb = Chroma(
            collection_name=doc_id,
            embedding_function=self.embeddings,
            persist_directory=CHROMA_PERSIST_DIR,
        )

        # Similarity search: embed the question, find top-k closest chunks
        retriever = vectordb.as_retriever(search_kwargs={"k": RETRIEVER_K})
        relevant_docs = retriever.invoke(question)

        if not relevant_docs:
            return "I couldn't find relevant information in the document.", []

        # Format retrieved chunks into a numbered context block.
        # Numbering lets the LLM say "Based on Chunk 3..." and we can
        # map that back to the real chunk_id in metadata.
        context_parts = []
        for doc in relevant_docs:
            chunk_id = doc.metadata.get("chunk_id", "?")
            page = doc.metadata.get("page", "?")
            context_parts.append(
                f"[Chunk {chunk_id}, Page {page}]:\n{doc.page_content}"
            )
        context = "\n\n".join(context_parts)

        # LCEL chain: prompt | llm | parse to plain string
        chain = PROMPT_TEMPLATE | self.llm | StrOutputParser()
        answer = chain.invoke({"context": context, "question": question})

        # Collect source metadata to return alongside the answer
        sources = [
            {
                "chunk_id": doc.metadata.get("chunk_id", i),
                "page": doc.metadata.get("page", "?"),
            }
            for i, doc in enumerate(relevant_docs)
        ]

        return answer, sources

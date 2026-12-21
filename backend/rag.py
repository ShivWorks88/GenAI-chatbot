"""Minimal RAG: chunk documents, embed them locally, retrieve by cosine similarity.

Embeddings run on your machine with fastembed (no API key needed). The index is
saved to backend/data/index.json, so documents survive restarts.
"""
import io
import json
import os
import re
import threading
import uuid
from pathlib import Path

import numpy as np

DATA_DIR = Path(__file__).parent / "data"
INDEX_FILE = DATA_DIR / "index.json"

EMBED_MODEL = "BAAI/bge-small-en-v1.5"  # small, fast, English
CHUNK_SIZE = 800     # characters per chunk
CHUNK_OVERLAP = 150  # characters shared between neighbouring chunks
MAX_CHUNKS_PER_DOC = 3000
MIN_SCORE = float(os.getenv("RAG_MIN_SCORE", "0.3"))
ALLOWED = {".txt", ".md", ".csv", ".pdf"}

_lock = threading.Lock()
_model = None
_index = None   # {"docs": [...], "chunks": [...]}
_matrix = None  # numpy array with one row per chunk


# ---------- storage ----------
def _rebuild_matrix():
    global _matrix
    vecs = [c["vec"] for c in _index["chunks"]]
    _matrix = np.array(vecs, dtype=np.float32) if vecs else None


def _load():
    global _index
    if _index is not None:
        return
    _index = {"docs": [], "chunks": []}
    if INDEX_FILE.exists():
        try:
            _index = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    _rebuild_matrix()


def _save():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = INDEX_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(_index), encoding="utf-8")
    tmp.replace(INDEX_FILE)


# ---------- embeddings ----------
def _get_model():
    global _model
    if _model is None:
        # First use downloads the model (~130 MB) once, then it works offline.
        from fastembed import TextEmbedding

        _model = TextEmbedding(EMBED_MODEL)
    return _model


def _normalize(vecs):
    vecs = np.array(list(vecs), dtype=np.float32)
    norms = np.linalg.norm(vecs, axis=1, keepdims=True)
    return vecs / np.clip(norms, 1e-9, None)


def _embed(texts):
    return _normalize(_get_model().embed(texts))


def _embed_query(query):
    model = _get_model()
    fn = getattr(model, "query_embed", model.embed)
    return _normalize(fn([query]))[0]


# ---------- reading + chunking ----------
def extract_text(filename, data):
    if Path(filename).suffix.lower() == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        return "\n\n".join((page.extract_text() or "") for page in reader.pages)
    return data.decode("utf-8", errors="replace")


def chunk_text(text, size=CHUNK_SIZE, overlap=CHUNK_OVERLAP):
    text = re.sub(r"[ \t]+", " ", text).strip()
    chunks, start, n = [], 0, len(text)
    while start < n:
        end = min(start + size, n)
        if end < n:  # try to end on a paragraph, sentence or word boundary
            window = text[start:end]
            cut = max(window.rfind("\n\n"), window.rfind(". "), window.rfind("\n"))
            if cut > size // 2:
                end = start + cut + 1
            else:
                space = window.rfind(" ")
                if space > size // 2:
                    end = start + space
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= n:
            break
        start = max(end - overlap, start + 1)
    return chunks


# ---------- public API ----------
def list_docs():
    with _lock:
        _load()
        return list(_index["docs"])


def has_docs():
    with _lock:
        _load()
        return bool(_index["docs"])


def add_document(filename, data):
    text = extract_text(filename, data)
    chunks = chunk_text(text)
    if not chunks:
        raise ValueError("No readable text found in this file (scanned PDFs are not supported).")
    if len(chunks) > MAX_CHUNKS_PER_DOC:
        raise ValueError("This document is too large to index.")

    vecs = _embed(chunks)
    doc = {"id": uuid.uuid4().hex[:10], "name": filename, "chunks": len(chunks)}

    with _lock:
        _load()
        # Uploading the same file name again replaces the old version.
        old_ids = {d["id"] for d in _index["docs"] if d["name"] == filename}
        _index["docs"] = [d for d in _index["docs"] if d["id"] not in old_ids]
        _index["chunks"] = [c for c in _index["chunks"] if c["doc_id"] not in old_ids]

        _index["docs"].append(doc)
        for text_chunk, vec in zip(chunks, vecs):
            _index["chunks"].append(
                {
                    "doc_id": doc["id"],
                    "name": filename,
                    "text": text_chunk,
                    "vec": [round(float(x), 5) for x in vec],
                }
            )
        _rebuild_matrix()
        _save()
    return doc


def delete_document(doc_id):
    with _lock:
        _load()
        before = len(_index["docs"])
        _index["docs"] = [d for d in _index["docs"] if d["id"] != doc_id]
        _index["chunks"] = [c for c in _index["chunks"] if c["doc_id"] != doc_id]
        removed = len(_index["docs"]) < before
        if removed:
            _rebuild_matrix()
            _save()
        return removed


def search(query, k=4, min_score=MIN_SCORE):
    with _lock:
        _load()
        if _matrix is None:
            return []
        matrix = _matrix
        chunks = list(_index["chunks"])

    scores = matrix @ _embed_query(query)
    top = np.argsort(-scores)[:k]
    return [
        {"name": chunks[i]["name"], "text": chunks[i]["text"], "score": float(scores[i])}
        for i in top
        if scores[i] >= min_score
    ]
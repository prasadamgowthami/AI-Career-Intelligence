import logging
import uuid
from pathlib import Path
from typing import Any

from app.config import get_settings
from app.rag.embeddings import get_embedding_manager
from app.services.llm_service import llm_service
from app.utils.pdf_parser import extract_text_from_pdf

logger = logging.getLogger(__name__)


class RAGPipelineService:
    """Complete RAG pipeline: PDF extraction -> cleaning -> chunking -> embeddings -> ChromaDB -> grounded LLM."""

    COLLECTION_NAME = "career_documents"

    def __init__(self) -> None:
        self.settings = get_settings()
        self.settings.ensure_directories()
        self._client: Any = None
        self._splitter: Any = None

    def _get_splitter(self):
        if self._splitter is None:
            from langchain_text_splitters import RecursiveCharacterTextSplitter

            self._splitter = RecursiveCharacterTextSplitter(
                chunk_size=self.settings.RAG_CHUNK_SIZE,
                chunk_overlap=self.settings.RAG_CHUNK_OVERLAP,
                separators=["\n\n", "\n", ". ", " ", ""],
            )
        return self._splitter

    def _get_collection(self):
        if self._client is None:
            import chromadb
            from chromadb.config import Settings as ChromaSettings

            self._client = chromadb.PersistentClient(
                path=self.settings.CHROMA_PERSIST_DIR,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
        return self._client.get_or_create_collection(
            name=self.COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},
        )

    def ingest_pdf(
        self,
        file_path: str | Path,
        filename: str,
        user_id: int,
    ) -> dict[str, Any]:
        """Extract text from PDF, chunk per page, embed, and persist in ChromaDB."""
        full_text, page_count, pages_data = extract_text_from_pdf(file_path)
        if not full_text or not pages_data:
            raise ValueError("Could not extract readable text from the uploaded PDF.")

        document_id = uuid.uuid4().hex
        chunk_texts: list[str] = []
        chunk_metadatas: list[dict[str, Any]] = []
        chunk_ids: list[str] = []

        chunk_counter = 0
        splitter = self._get_splitter()
        for page_item in pages_data:
            page_num = page_item["page"]
            splits = splitter.split_text(page_item["text"])
            for split_text in splits:
                cleaned = split_text.strip()
                if len(cleaned) < 20:
                    continue
                chunk_texts.append(cleaned)
                chunk_metadatas.append(
                    {
                        "user_id": int(user_id),
                        "document_id": document_id,
                        "filename": filename,
                        "page": int(page_num),
                        "chunk_index": chunk_counter,
                    }
                )
                chunk_ids.append(f"{document_id}_{chunk_counter}")
                chunk_counter += 1

        if not chunk_texts:
            raise ValueError("PDF text was too short to create searchable document chunks.")

        embedder = get_embedding_manager()
        embeddings = embedder.embed_documents(chunk_texts)

        collection = self._get_collection()
        collection.add(
            ids=chunk_ids,
            documents=chunk_texts,
            embeddings=embeddings,
            metadatas=chunk_metadatas,
        )

        logger.info(
            "Ingested PDF '%s' (doc_id=%s, user_id=%s, pages=%d, chunks=%d)",
            filename,
            document_id,
            user_id,
            page_count,
            len(chunk_texts),
        )
        return {
            "document_id": document_id,
            "filename": filename,
            "page_count": page_count,
            "chunk_count": len(chunk_texts),
        }

    def delete_document(self, user_id: int, document_id: str) -> None:
        collection = self._get_collection()
        collection.delete(where={"$and": [{"user_id": int(user_id)}, {"document_id": document_id}]})

    def retrieve_relevant_chunks(
        self,
        user_id: int,
        question: str,
        document_id: str | None = None,
        top_k: int = 4,
    ) -> list[dict[str, Any]]:
        collection = self._get_collection()
        if document_id:
            where_filter: dict[str, Any] = {
                "$and": [{"user_id": int(user_id)}, {"document_id": document_id}]
            }
        else:
            where_filter = {"user_id": int(user_id)}

        existing = collection.get(where=where_filter, include=[])
        total_matching = len(existing.get("ids", []))
        if total_matching == 0:
            return []

        embedder = get_embedding_manager()
        query_embedding = embedder.embed_query(question)

        n_results = min(top_k, total_matching)
        results = collection.query(
            query_embeddings=[query_embedding],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        docs = results.get("documents", [[]])[0]
        metas = results.get("metadatas", [[]])[0]
        distances = results.get("distances", [[]])[0]

        sources: list[dict[str, Any]] = []
        for doc_text, meta, dist in zip(docs, metas, distances):
            similarity = max(0.0, min(1.0, 1.0 - float(dist)))
            sources.append(
                {
                    "document_id": meta.get("document_id", ""),
                    "filename": meta.get("filename", "Unknown PDF"),
                    "page": meta.get("page", "?"),
                    "chunk_index": meta.get("chunk_index", 0),
                    "relevance_score": round(similarity, 4),
                    "excerpt": doc_text,
                }
            )
        return sources

    def answer_question(
        self,
        user_id: int,
        question: str,
        document_id: str | None = None,
        top_k: int = 4,
    ) -> dict[str, Any]:
        chunks = self.retrieve_relevant_chunks(
            user_id=user_id,
            question=question,
            document_id=document_id,
            top_k=top_k,
        )

        if not chunks:
            return {
                "answer": (
                    "No indexed PDF documents were found for this selection. "
                    "Please upload a PDF document first so I can answer based on its contents."
                ),
                "found_in_documents": False,
                "sources": [],
                "model_used": None,
            }

        best_score = max(c["relevance_score"] for c in chunks)
        relevant_chunks = [c for c in chunks if c["relevance_score"] >= 0.15]
        if not relevant_chunks or best_score < 0.18:
            return {
                "answer": (
                    "I could not find relevant information to answer your question in the uploaded PDF document(s). "
                    "Try rephrasing your question or uploading a document that covers this topic."
                ),
                "found_in_documents": False,
                "sources": chunks[:2],
                "model_used": None,
            }

        context_blocks = []
        for idx, chunk in enumerate(relevant_chunks, start=1):
            context_blocks.append(
                f"[Source {idx} | File: {chunk['filename']} | Page: {chunk['page']} | Similarity: {chunk['relevance_score']:.2f}]\n"
                f"{chunk['excerpt']}"
            )
        context_text = "\n\n---\n\n".join(context_blocks)

        system_prompt = (
            "You are a precise Document QA Assistant for the AI Career Intelligence platform.\n"
            "Answer the user's question using ONLY the provided document excerpts.\n"
            "Rules:\n"
            "1. Cite sources inline as [Source 1], [Source 2], etc.\n"
            "2. If the provided excerpts do NOT contain enough information to answer the question, "
            "explicitly state: 'This information is not available in the uploaded document(s).' "
            "and do NOT fabricate facts from outside knowledge.\n"
            "3. Keep the answer clear, structured, and concise."
        )
        user_prompt = (
            f"Document Excerpts:\n{context_text}\n\n"
            f"User Question: {question}"
        )

        answer_text, model_used = llm_service.invoke_text(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.15,
        )

        unavailable_markers = [
            "not available in the uploaded document",
            "does not contain",
            "not mentioned in the provided",
        ]
        found = not any(marker in answer_text.lower() for marker in unavailable_markers)

        formatted_sources = [
            {
                "document_id": c["document_id"],
                "filename": c["filename"],
                "page": c["page"],
                "chunk_index": c["chunk_index"],
                "relevance_score": c["relevance_score"],
                "excerpt": c["excerpt"][:350] + ("..." if len(c["excerpt"]) > 350 else ""),
            }
            for c in relevant_chunks
        ]

        return {
            "answer": answer_text,
            "found_in_documents": found,
            "sources": formatted_sources,
            "model_used": model_used,
        }


rag_service = RAGPipelineService()

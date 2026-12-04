import os
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.entities import ChatHistory, RAGDocument, User
from app.rag.vector_store import rag_service
from app.schemas.schemas import (
    ChatMessageResponse,
    RAGDocumentResponse,
    RAGQueryRequest,
    RAGQueryResponse,
)
from app.services.llm_service import LLMUnavailableError
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/rag", tags=["RAG PDF Chatbot"])


@router.post("/documents/upload", response_model=RAGDocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_rag_document(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF documents are supported for RAG indexing.",
        )

    settings = get_settings()
    settings.ensure_directories()

    content = await file.read()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded PDF is empty.")
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="PDF exceeds 15 MB limit.")

    original_name = Path(file.filename).name
    dest_path = Path(settings.UPLOAD_DIR) / f"rag_{current_user.id}_{uuid.uuid4().hex}_{original_name}"
    dest_path.write_bytes(content)

    try:
        ingest_info = rag_service.ingest_pdf(
            file_path=dest_path,
            filename=original_name,
            user_id=current_user.id,
        )
    except ValueError as exc:
        if dest_path.exists():
            os.remove(dest_path)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        if dest_path.exists():
            os.remove(dest_path)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to index PDF into vector database: {exc}",
        ) from exc

    doc = RAGDocument(
        user_id=current_user.id,
        document_id=ingest_info["document_id"],
        filename=original_name,
        file_path=str(dest_path),
        page_count=ingest_info["page_count"],
        chunk_count=ingest_info["chunk_count"],
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


@router.get("/documents", response_model=list[RAGDocumentResponse])
def list_rag_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(RAGDocument)
        .filter(RAGDocument.user_id == current_user.id)
        .order_by(desc(RAGDocument.created_at))
        .all()
    )


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rag_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = (
        db.query(RAGDocument)
        .filter(RAGDocument.document_id == document_id, RAGDocument.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="RAG document not found.")

    rag_service.delete_document(user_id=current_user.id, document_id=document_id)
    if doc.file_path and os.path.exists(doc.file_path):
        try:
            os.remove(doc.file_path)
        except OSError:
            pass
    db.delete(doc)
    db.commit()


@router.post("/chat", response_model=RAGQueryResponse)
def chat_with_documents(
    payload: RAGQueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc_name = "All Uploaded Documents"
    if payload.document_id:
        doc = (
            db.query(RAGDocument)
            .filter(
                RAGDocument.document_id == payload.document_id,
                RAGDocument.user_id == current_user.id,
            )
            .first()
        )
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected PDF document not found.")
        doc_name = doc.filename

    try:
        result = rag_service.answer_question(
            user_id=current_user.id,
            question=payload.question.strip(),
            document_id=payload.document_id,
            top_k=payload.top_k,
        )
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    user_msg = ChatHistory(
        user_id=current_user.id,
        document_id=payload.document_id,
        document_name=doc_name,
        role="user",
        message=payload.question.strip(),
        sources=[],
        model_used=None,
    )
    assistant_msg = ChatHistory(
        user_id=current_user.id,
        document_id=payload.document_id,
        document_name=doc_name,
        role="assistant",
        message=result["answer"],
        sources=result["sources"],
        model_used=result["model_used"],
    )
    db.add_all([user_msg, assistant_msg])
    db.commit()

    return RAGQueryResponse(**result)


@router.get("/history", response_model=list[ChatMessageResponse])
def get_chat_history(
    document_id: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(ChatHistory).filter(
        ChatHistory.user_id == current_user.id,
        or_(
            ChatHistory.document_id.is_(None),
            ChatHistory.document_id != "__general_assistant__",
        ),
    )
    if document_id:
        query = query.filter(ChatHistory.document_id == document_id)
    return query.order_by(asc(ChatHistory.created_at)).all()


@router.delete("/history", status_code=status.HTTP_204_NO_CONTENT)
def clear_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(ChatHistory).filter(
        ChatHistory.user_id == current_user.id,
        or_(
            ChatHistory.document_id.is_(None),
            ChatHistory.document_id != "__general_assistant__",
        ),
    ).delete(synchronize_session=False)
    db.commit()

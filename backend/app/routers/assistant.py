from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import asc
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import ChatHistory, User
from app.schemas.schemas import ChatMessageResponse
from app.services.llm_service import LLMUnavailableError, llm_service
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/assistant", tags=["AI Assistant"])

GENERAL_CHAT_DOC_ID = "__general_assistant__"


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=3000)


@router.post("/chat")
def chat_with_assistant(
    payload: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    recent_rows = (
        db.query(ChatHistory)
        .filter(
            ChatHistory.user_id == current_user.id,
            ChatHistory.document_id == GENERAL_CHAT_DOC_ID,
        )
        .order_by(asc(ChatHistory.created_at))
        .all()
    )[-8:]

    history_text = "\n".join(
        f"{'User' if r.role == 'user' else 'Assistant'}: {r.message}"
        for r in recent_rows
    )

    system_prompt = (
        "You are CareerIQ Assistant, a friendly, intelligent AI assistant for general conversation, "
        "career advice, interview preparation, and technical learning. "
        "Always understand the user's intent even if their message contains typos, spelling mistakes, "
        "grammar errors, or casual shorthand, and respond naturally and helpfully."
    )
    user_prompt = (
        f"Recent conversation:\n{history_text}\n\nUser: {payload.message.strip()}"
        if history_text
        else payload.message.strip()
    )

    try:
        reply, model_used = llm_service.invoke_text(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.5,
        )
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    user_msg = ChatHistory(
        user_id=current_user.id,
        document_id=GENERAL_CHAT_DOC_ID,
        document_name="AI Assistant",
        role="user",
        message=payload.message.strip(),
        sources=[],
        model_used=None,
    )
    assistant_msg = ChatHistory(
        user_id=current_user.id,
        document_id=GENERAL_CHAT_DOC_ID,
        document_name="AI Assistant",
        role="assistant",
        message=reply,
        sources=[],
        model_used=model_used,
    )
    db.add_all([user_msg, assistant_msg])
    db.commit()

    return {"reply": reply}


@router.get("/history", response_model=list[ChatMessageResponse])
def get_assistant_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(ChatHistory)
        .filter(
            ChatHistory.user_id == current_user.id,
            ChatHistory.document_id == GENERAL_CHAT_DOC_ID,
        )
        .order_by(asc(ChatHistory.created_at))
        .all()
    )


@router.delete("/history", status_code=status.HTTP_204_NO_CONTENT)
def clear_assistant_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(ChatHistory).filter(
        ChatHistory.user_id == current_user.id,
        ChatHistory.document_id == GENERAL_CHAT_DOC_ID,
    ).delete()
    db.commit()

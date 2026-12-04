from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models.entities import Interview, InterviewAnswer, JobDescription, Resume, User
from app.schemas.schemas import (
    InterviewAnswerResponse,
    InterviewAnswerSubmit,
    InterviewResponse,
    InterviewStartRequest,
)
from app.services.career_service import evaluate_interview_answer, generate_interview_questions
from app.services.llm_service import LLMUnavailableError
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/interviews", tags=["AI Mock Interviews"])


@router.post("/start", response_model=InterviewResponse, status_code=status.HTTP_201_CREATED)
def start_interview(
    payload: InterviewStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume_text = None
    if payload.resume_id:
        resume = (
            db.query(Resume)
            .filter(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
            .first()
        )
        if not resume:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
        resume_text = resume.raw_text

    jd_text = None
    if payload.job_description_id:
        job = (
            db.query(JobDescription)
            .filter(JobDescription.id == payload.job_description_id, JobDescription.user_id == current_user.id)
            .first()
        )
        if not job:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job description not found.")
        jd_text = job.raw_text

    try:
        questions_plan, _ = generate_interview_questions(
            target_role=payload.target_role.strip(),
            interview_type=payload.interview_type,
            difficulty=payload.difficulty,
            total_questions=payload.total_questions,
            resume_text=resume_text,
            jd_text=jd_text,
        )
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    interview = Interview(
        user_id=current_user.id,
        resume_id=payload.resume_id,
        job_description_id=payload.job_description_id,
        interview_type=payload.interview_type,
        target_role=payload.target_role.strip(),
        difficulty=payload.difficulty,
        status="active",
        total_questions=len(questions_plan),
        current_question_index=0,
        average_score=None,
        questions_plan=questions_plan,
    )
    db.add(interview)
    db.commit()
    db.refresh(interview)
    return interview


@router.get("", response_model=list[InterviewResponse])
def list_interviews(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Interview)
        .options(joinedload(Interview.answers))
        .filter(Interview.user_id == current_user.id)
        .order_by(desc(Interview.created_at))
        .all()
    )


@router.get("/{interview_id}", response_model=InterviewResponse)
def get_interview(
    interview_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = (
        db.query(Interview)
        .options(joinedload(Interview.answers))
        .filter(Interview.id == interview_id, Interview.user_id == current_user.id)
        .first()
    )
    if not interview:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview session not found.")
    return interview


@router.post("/{interview_id}/answer", response_model=InterviewAnswerResponse)
def submit_interview_answer(
    interview_id: int,
    payload: InterviewAnswerSubmit,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = (
        db.query(Interview)
        .options(joinedload(Interview.answers))
        .filter(Interview.id == interview_id, Interview.user_id == current_user.id)
        .first()
    )
    if not interview:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview session not found.")

    if interview.status == "completed" or interview.current_question_index >= len(interview.questions_plan):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This interview session has already been completed.",
        )

    current_q = interview.questions_plan[interview.current_question_index]
    try:
        evaluation = evaluate_interview_answer(
            target_role=interview.target_role,
            question_text=current_q["question"],
            question_type=current_q.get("type", interview.interview_type),
            expected_focus=current_q.get("expected_focus", ""),
            user_answer=payload.answer.strip(),
        )
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    answer_record = InterviewAnswer(
        interview_id=interview.id,
        user_id=current_user.id,
        question_index=interview.current_question_index,
        question_type=current_q.get("type", interview.interview_type),
        question_text=current_q["question"],
        user_answer=payload.answer.strip(),
        score=evaluation["score"],
        feedback=evaluation["feedback"],
        strengths=evaluation["strengths"],
        improvements=evaluation["improvements"],
        improved_answer=evaluation["improved_answer"],
        model_used=evaluation["model_used"],
    )
    db.add(answer_record)
    db.flush()

    interview.current_question_index += 1
    all_scores = [a.score for a in interview.answers]
    if answer_record.score not in all_scores or len(all_scores) < interview.current_question_index:
        # Ensure newly added answer is included cleanly
        scores = [
            a.score
            for a in db.query(InterviewAnswer).filter(InterviewAnswer.interview_id == interview.id).all()
        ]
    else:
        scores = all_scores

    interview.average_score = round(sum(scores) / len(scores), 1) if scores else None
    if interview.current_question_index >= len(interview.questions_plan):
        interview.status = "completed"
        interview.completed_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(answer_record)
    return answer_record


@router.delete("/{interview_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_interview(
    interview_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = (
        db.query(Interview)
        .filter(Interview.id == interview_id, Interview.user_id == current_user.id)
        .first()
    )
    if not interview:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview session not found.")
    db.delete(interview)
    db.commit()

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import JobDescription, User
from app.schemas.schemas import JobDescriptionCreate, JobDescriptionResponse
from app.services.career_service import analyze_jd_with_llm
from app.services.llm_service import LLMUnavailableError
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/jobs", tags=["Job Descriptions"])


@router.post("/analyze", response_model=JobDescriptionResponse, status_code=status.HTTP_201_CREATED)
def analyze_job_description(
    payload: JobDescriptionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        parsed = analyze_jd_with_llm(payload.title.strip(), payload.company, payload.raw_text.strip())
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    job = JobDescription(
        user_id=current_user.id,
        title=payload.title.strip(),
        company=payload.company.strip() if payload.company else None,
        raw_text=payload.raw_text.strip(),
        required_skills=parsed["required_skills"],
        preferred_skills=parsed["preferred_skills"],
        responsibilities=parsed["responsibilities"],
        qualifications=parsed["qualifications"],
        experience_required=parsed["experience_required"],
        summary=parsed["summary"],
        model_used=parsed["model_used"],
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


@router.get("", response_model=list[JobDescriptionResponse])
def list_jobs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(JobDescription)
        .filter(JobDescription.user_id == current_user.id)
        .order_by(desc(JobDescription.created_at))
        .all()
    )


@router.get("/{job_id}", response_model=JobDescriptionResponse)
def get_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = (
        db.query(JobDescription)
        .filter(JobDescription.id == job_id, JobDescription.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job description not found.")
    return job


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = (
        db.query(JobDescription)
        .filter(JobDescription.id == job_id, JobDescription.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job description not found.")
    db.delete(job)
    db.commit()

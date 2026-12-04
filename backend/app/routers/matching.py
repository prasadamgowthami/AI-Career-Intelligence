from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import JobDescription, Resume, SkillGap, User
from app.schemas.schemas import MatchRequest, SkillGapResponse
from app.services.matching_service import matcher_service
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/matching", tags=["Resume-JD Matching"])


@router.post("/compare", response_model=SkillGapResponse, status_code=status.HTTP_201_CREATED)
def compare_resume_and_jd(
    payload: MatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")

    job = (
        db.query(JobDescription)
        .filter(JobDescription.id == payload.job_description_id, JobDescription.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job description not found.")

    result = matcher_service.match(
        resume_skills=resume.parsed_skills or [],
        resume_text=resume.raw_text,
        resume_experience_years=resume.experience_years or 0.0,
        jd_required_skills=job.required_skills or [],
        jd_preferred_skills=job.preferred_skills or [],
        jd_experience_required=job.experience_required,
        jd_raw_text=job.raw_text,
    )

    skill_gap = SkillGap(
        user_id=current_user.id,
        resume_id=resume.id,
        job_description_id=job.id,
        overall_score=result["overall_score"],
        exact_match_score=result["exact_match_score"],
        semantic_match_score=result["semantic_match_score"],
        experience_match_score=result["experience_match_score"],
        matching_skills=result["matching_skills"],
        missing_skills=result["missing_skills"],
        partial_skills=result["partial_skills"],
        recommendations=result["recommendations"],
        score_breakdown=result["score_breakdown"],
    )
    db.add(skill_gap)
    db.commit()
    db.refresh(skill_gap)
    return skill_gap


@router.get("", response_model=list[SkillGapResponse])
def list_matches(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(SkillGap)
        .filter(SkillGap.user_id == current_user.id)
        .order_by(desc(SkillGap.created_at))
        .all()
    )


@router.get("/{match_id}", response_model=SkillGapResponse)
def get_match(
    match_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    match_obj = (
        db.query(SkillGap)
        .filter(SkillGap.id == match_id, SkillGap.user_id == current_user.id)
        .first()
    )
    if not match_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match record not found.")
    return match_obj

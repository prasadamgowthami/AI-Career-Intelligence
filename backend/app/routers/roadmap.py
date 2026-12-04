from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import Interview, LearningRoadmap, Resume, SkillGap, User
from app.schemas.schemas import (
    LearningRoadmapResponse,
    RoadmapGenerateRequest,
    RoadmapProgressUpdate,
)
from app.services.career_service import generate_learning_roadmap
from app.services.llm_service import LLMUnavailableError
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/roadmap", tags=["Career Roadmap"])


def _calculate_progress(weekly_goals: list[dict], completed_items: list[str]) -> float:
    all_ids = {
        task["id"]
        for week in weekly_goals
        for task in week.get("tasks", [])
        if isinstance(task, dict) and task.get("id")
    }
    if not all_ids:
        return 0.0
    done = len(all_ids & set(completed_items))
    return round((done / len(all_ids)) * 100.0, 1)


@router.post("/generate", response_model=LearningRoadmapResponse, status_code=status.HTTP_201_CREATED)
def create_roadmap(
    payload: RoadmapGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_skills: list[str] = []
    missing_skills: list[str] = []

    if payload.resume_id:
        resume = (
            db.query(Resume)
            .filter(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
            .first()
        )
        if not resume:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
        current_skills = resume.parsed_skills or []
    else:
        latest_resume = (
            db.query(Resume)
            .filter(Resume.user_id == current_user.id)
            .order_by(desc(Resume.created_at))
            .first()
        )
        if latest_resume:
            current_skills = latest_resume.parsed_skills or []

    if payload.skill_gap_id:
        gap = (
            db.query(SkillGap)
            .filter(SkillGap.id == payload.skill_gap_id, SkillGap.user_id == current_user.id)
            .first()
        )
        if not gap:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skill gap report not found.")
        missing_skills = gap.missing_skills or []
        if not current_skills:
            current_skills = gap.matching_skills or []
    else:
        latest_gap = (
            db.query(SkillGap)
            .filter(SkillGap.user_id == current_user.id)
            .order_by(desc(SkillGap.created_at))
            .first()
        )
        if latest_gap:
            missing_skills = latest_gap.missing_skills or []

    completed_interviews = (
        db.query(Interview)
        .filter(Interview.user_id == current_user.id, Interview.status == "completed")
        .all()
    )
    scores = [i.average_score for i in completed_interviews if i.average_score is not None]
    avg_interview_score = round(sum(scores) / len(scores), 1) if scores else None

    try:
        generated = generate_learning_roadmap(
            target_role=payload.target_role.strip(),
            experience_level=payload.experience_level.strip(),
            current_skills=current_skills,
            missing_skills=missing_skills,
            interview_avg_score=avg_interview_score,
            weeks=payload.weeks,
        )
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    roadmap = LearningRoadmap(
        user_id=current_user.id,
        target_role=payload.target_role.strip(),
        experience_level=payload.experience_level.strip(),
        current_skills=current_skills,
        missing_skills=missing_skills,
        weekly_goals=generated["weekly_goals"],
        project_suggestions=generated["project_suggestions"],
        completed_items=[],
        progress_percentage=0.0,
        model_used=generated["model_used"],
    )
    db.add(roadmap)
    db.commit()
    db.refresh(roadmap)
    return roadmap


@router.get("", response_model=list[LearningRoadmapResponse])
def list_roadmaps(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(desc(LearningRoadmap.updated_at))
        .all()
    )


@router.patch("/{roadmap_id}/progress", response_model=LearningRoadmapResponse)
def update_roadmap_progress(
    roadmap_id: int,
    payload: RoadmapProgressUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    roadmap = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.id == roadmap_id, LearningRoadmap.user_id == current_user.id)
        .first()
    )
    if not roadmap:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Roadmap not found.")

    unique_completed = list(dict.fromkeys(payload.completed_items))
    roadmap.completed_items = unique_completed
    roadmap.progress_percentage = _calculate_progress(roadmap.weekly_goals or [], unique_completed)
    db.commit()
    db.refresh(roadmap)
    return roadmap


@router.delete("/{roadmap_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_roadmap(
    roadmap_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    roadmap = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.id == roadmap_id, LearningRoadmap.user_id == current_user.id)
        .first()
    )
    if not roadmap:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Roadmap not found.")
    db.delete(roadmap)
    db.commit()

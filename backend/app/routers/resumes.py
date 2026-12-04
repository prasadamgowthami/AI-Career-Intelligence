import os
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.entities import Resume, ResumeAnalysis, User
from app.schemas.schemas import ResumeAnalysisResponse, ResumeResponse
from app.services.career_service import analyze_resume_with_llm
from app.services.llm_service import LLMUnavailableError
from app.utils.pdf_parser import extract_text_from_pdf
from app.utils.security import get_current_user
from app.utils.skill_taxonomy import estimate_experience_years, extract_skills_from_text

router = APIRouter(prefix="/api/resumes", tags=["Resumes"])


@router.post("/upload", response_model=ResumeResponse, status_code=status.HTTP_201_CREATED)
async def upload_resume(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files are supported for resume upload.",
        )

    settings = get_settings()
    settings.ensure_directories()

    content = await file.read()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="PDF exceeds 10 MB limit.")

    safe_name = f"{current_user.id}_{uuid.uuid4().hex}_{Path(file.filename).name}"
    dest_path = Path(settings.UPLOAD_DIR) / safe_name
    dest_path.write_bytes(content)

    try:
        raw_text, _, _ = extract_text_from_pdf(dest_path)
    except Exception as exc:
        if dest_path.exists():
            os.remove(dest_path)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to parse PDF file: {exc}",
        ) from exc

    if not raw_text or len(raw_text.strip()) < 30:
        if dest_path.exists():
            os.remove(dest_path)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not extract sufficient text from the PDF. Ensure it is not a scanned image-only PDF.",
        )

    parsed_skills = extract_skills_from_text(raw_text)
    exp_years = estimate_experience_years(raw_text)

    resume = Resume(
        user_id=current_user.id,
        filename=Path(file.filename).name,
        file_path=str(dest_path),
        raw_text=raw_text,
        parsed_skills=parsed_skills,
        education=[],
        projects=[],
        experience_years=exp_years,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return resume


@router.get("", response_model=list[ResumeResponse])
def list_resumes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(desc(Resume.created_at))
        .all()
    )


@router.get("/analyses/all", response_model=list[ResumeAnalysisResponse])
def list_all_analyses(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(ResumeAnalysis)
        .filter(ResumeAnalysis.user_id == current_user.id)
        .order_by(desc(ResumeAnalysis.created_at))
        .all()
    )


@router.get("/{resume_id}", response_model=ResumeResponse)
def get_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    return resume


@router.post("/{resume_id}/analyze", response_model=ResumeAnalysisResponse)
def analyze_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")

    try:
        analysis_data = analyze_resume_with_llm(resume.raw_text)
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    # Update parsed metadata on resume record as well
    resume.parsed_skills = analysis_data["extracted_skills"]
    resume.education = analysis_data["education"]
    resume.projects = analysis_data["projects"]

    analysis = ResumeAnalysis(
        user_id=current_user.id,
        resume_id=resume.id,
        summary=analysis_data["summary"],
        strengths=analysis_data["strengths"],
        weaknesses=analysis_data["weaknesses"],
        improvements=analysis_data["improvements"],
        extracted_skills=analysis_data["extracted_skills"],
        education=analysis_data["education"],
        projects=analysis_data["projects"],
        overall_quality_score=analysis_data["overall_quality_score"],
        model_used=analysis_data["model_used"],
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    return analysis


@router.get("/{resume_id}/analyses", response_model=list[ResumeAnalysisResponse])
def get_resume_analyses(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    return (
        db.query(ResumeAnalysis)
        .filter(ResumeAnalysis.resume_id == resume_id, ResumeAnalysis.user_id == current_user.id)
        .order_by(desc(ResumeAnalysis.created_at))
        .all()
    )


@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    if resume.file_path and os.path.exists(resume.file_path):
        try:
            os.remove(resume.file_path)
        except OSError:
            pass
    db.delete(resume)
    db.commit()

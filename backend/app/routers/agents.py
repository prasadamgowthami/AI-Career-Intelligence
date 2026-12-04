from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.agents.career_graph import get_career_workflow
from app.database import get_db
from app.models.entities import AgentReport, JobDescription, Resume, User
from app.schemas.schemas import AgentReportResponse, AgentWorkflowRequest
from app.services.llm_service import LLMUnavailableError
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/agents", tags=["Multi-Agent LangGraph Workflow"])


@router.post("/run", response_model=AgentReportResponse, status_code=status.HTTP_201_CREATED)
def run_multi_agent_workflow(
    payload: AgentWorkflowRequest,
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

    initial_state = {
        "resume_text": resume.raw_text,
        "resume_skills": resume.parsed_skills or [],
        "resume_experience_years": resume.experience_years or 0.0,
        "jd_title": job.title,
        "jd_company": job.company or "",
        "jd_text": job.raw_text,
        "jd_required_skills": job.required_skills or [],
        "jd_preferred_skills": job.preferred_skills or [],
        "jd_experience_required": job.experience_required or "",
        "execution_trace": [],
    }

    try:
        final_state = get_career_workflow().invoke(initial_state)
    except LLMUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Multi-agent workflow failed: {exc}",
        ) from exc

    report = AgentReport(
        user_id=current_user.id,
        resume_id=resume.id,
        job_description_id=job.id,
        resume_agent_output=final_state.get("resume_agent_output", {}),
        jd_agent_output=final_state.get("jd_agent_output", {}),
        skill_gap_agent_output=final_state.get("skill_gap_agent_output", {}),
        interview_agent_output=final_state.get("interview_agent_output", {}),
        career_recommendation_output=final_state.get("career_recommendation_output", {}),
        execution_trace=final_state.get("execution_trace", []),
        model_used=final_state.get("model_used"),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


@router.get("/reports", response_model=list[AgentReportResponse])
def list_agent_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(AgentReport)
        .filter(AgentReport.user_id == current_user.id)
        .order_by(desc(AgentReport.created_at))
        .all()
    )


@router.get("/reports/{report_id}", response_model=AgentReportResponse)
def get_agent_report(
    report_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = (
        db.query(AgentReport)
        .filter(AgentReport.id == report_id, AgentReport.user_id == current_user.id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent report not found.")
    return report

from fastapi import APIRouter, Depends
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import (
    AgentReport,
    Interview,
    JobDescription,
    LearningRoadmap,
    RAGDocument,
    Resume,
    ResumeAnalysis,
    SkillGap,
    User,
)
from app.services.llm_service import llm_service
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/system-status")
def system_status(current_user: User = Depends(get_current_user)):
    return {
        "llm": llm_service.get_status(),
        "user_id": current_user.id,
    }


@router.get("/overview")
def dashboard_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resumes = (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(desc(Resume.created_at))
        .all()
    )
    analyses = (
        db.query(ResumeAnalysis)
        .filter(ResumeAnalysis.user_id == current_user.id)
        .order_by(desc(ResumeAnalysis.created_at))
        .all()
    )
    jobs = (
        db.query(JobDescription)
        .filter(JobDescription.user_id == current_user.id)
        .order_by(desc(JobDescription.created_at))
        .all()
    )
    matches = (
        db.query(SkillGap)
        .filter(SkillGap.user_id == current_user.id)
        .order_by(desc(SkillGap.created_at))
        .all()
    )
    interviews = (
        db.query(Interview)
        .filter(Interview.user_id == current_user.id)
        .order_by(desc(Interview.created_at))
        .all()
    )
    roadmaps = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(desc(LearningRoadmap.updated_at))
        .all()
    )
    rag_docs = (
        db.query(RAGDocument)
        .filter(RAGDocument.user_id == current_user.id)
        .order_by(desc(RAGDocument.created_at))
        .all()
    )
    agent_reports = (
        db.query(AgentReport)
        .filter(AgentReport.user_id == current_user.id)
        .order_by(desc(AgentReport.created_at))
        .all()
    )

    unique_skills: list[str] = []
    for r in resumes:
        for s in r.parsed_skills or []:
            if s not in unique_skills:
                unique_skills.append(s)
    for a in analyses:
        for s in a.extracted_skills or []:
            if s not in unique_skills:
                unique_skills.append(s)

    avg_match_score = (
        round(sum(m.overall_score for m in matches) / len(matches), 1)
        if matches
        else 0.0
    )
    completed_interviews = [i for i in interviews if i.status == "completed"]
    scored_interviews = [i.average_score for i in completed_interviews if i.average_score is not None]
    avg_interview_score = (
        round(sum(scored_interviews) / len(scored_interviews), 1)
        if scored_interviews
        else 0.0
    )

    latest_roadmap = roadmaps[0] if roadmaps else None
    roadmap_progress = round(latest_roadmap.progress_percentage, 1) if latest_roadmap else 0.0

    # Career preparation progress (weighted real milestones)
    milestones = [
        {"key": "resume", "label": "Resume Analyzed", "done": len(analyses) > 0, "weight": 20},
        {"key": "jd", "label": "Target Job Parsed", "done": len(jobs) > 0, "weight": 15},
        {"key": "match", "label": "Resume-JD Matched", "done": len(matches) > 0, "weight": 20},
        {"key": "interview", "label": "Mock Interview Completed", "done": len(completed_interviews) > 0, "weight": 20},
        {"key": "roadmap", "label": "Learning Roadmap Active", "done": len(roadmaps) > 0, "weight": 15},
        {"key": "agents", "label": "Multi-Agent Report Generated", "done": len(agent_reports) > 0, "weight": 10},
    ]
    prep_progress = sum(m["weight"] for m in milestones if m["done"])

    recent_activities: list[dict] = []
    for a in analyses[:4]:
        recent_activities.append(
            {
                "type": "resume_analysis",
                "title": f"Analyzed Resume (#{a.resume_id})",
                "detail": f"Quality Score: {a.overall_quality_score}% • {len(a.extracted_skills or [])} skills",
                "timestamp": a.created_at.isoformat(),
            }
        )
    for m in matches[:4]:
        recent_activities.append(
            {
                "type": "match",
                "title": f"Resume-JD Compatibility Check",
                "detail": f"Match Score: {m.overall_score}% • {len(m.missing_skills or [])} skill gaps",
                "timestamp": m.created_at.isoformat(),
            }
        )
    for iv in interviews[:4]:
        recent_activities.append(
            {
                "type": "interview",
                "title": f"{iv.interview_type.title()} Mock Interview ({iv.target_role})",
                "detail": f"Status: {iv.status.title()}"
                + (f" • Avg {iv.average_score}/10" if iv.average_score is not None else ""),
                "timestamp": iv.created_at.isoformat(),
            }
        )
    for d in rag_docs[:3]:
        recent_activities.append(
            {
                "type": "rag",
                "title": f"Indexed PDF for RAG Chat: {d.filename}",
                "detail": f"{d.page_count} pages • {d.chunk_count} vector chunks",
                "timestamp": d.created_at.isoformat(),
            }
        )
    recent_activities.sort(key=lambda item: item["timestamp"], reverse=True)

    match_trend = [
        {
            "label": f"Match #{idx + 1}",
            "score": round(m.overall_score, 1),
            "exact": round(m.exact_match_score, 1),
            "semantic": round(m.semantic_match_score, 1),
        }
        for idx, m in enumerate(reversed(matches[:8]))
    ]

    return {
        "metrics": {
            "total_resumes_uploaded": len(resumes),
            "total_resumes_analyzed": len(analyses),
            "average_match_score": avg_match_score,
            "skills_identified_count": len(unique_skills),
            "interviews_completed": len(completed_interviews),
            "average_interview_score": avg_interview_score,
            "rag_documents_count": len(rag_docs),
            "roadmap_progress": roadmap_progress,
            "career_prep_progress": prep_progress,
        },
        "skills_identified": unique_skills[:30],
        "milestones": milestones,
        "match_trend": match_trend,
        "recent_activities": recent_activities[:10],
        "llm_status": llm_service.get_status(),
    }

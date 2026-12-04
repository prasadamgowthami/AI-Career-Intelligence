import logging
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, TypedDict

from app.services.llm_service import llm_service
from app.services.matching_service import matcher_service
from app.utils.skill_taxonomy import extract_skills_from_text, normalize_skill_name

logger = logging.getLogger(__name__)


class CareerWorkflowState(TypedDict, total=False):
    resume_text: str
    resume_skills: list[str]
    resume_experience_years: float
    jd_title: str
    jd_company: str
    jd_text: str
    jd_required_skills: list[str]
    jd_preferred_skills: list[str]
    jd_experience_required: str

    resume_agent_output: dict[str, Any]
    jd_agent_output: dict[str, Any]
    skill_gap_agent_output: dict[str, Any]
    interview_agent_output: dict[str, Any]
    career_recommendation_output: dict[str, Any]
    execution_trace: list[dict[str, Any]]
    model_used: str


def _trace_step(
    state: CareerWorkflowState,
    agent_name: str,
    status: str,
    summary: str,
) -> list[dict[str, Any]]:
    trace = list(state.get("execution_trace") or [])
    trace.append(
        {
            "step": len(trace) + 1,
            "agent": agent_name,
            "status": status,
            "summary": summary,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
    return trace


def resume_analyzer_node(state: CareerWorkflowState) -> dict[str, Any]:
    """Agent 1: Resume Analyzer Agent."""
    deterministic = extract_skills_from_text(state["resume_text"])
    system_prompt = (
        "You are Agent 1 (Resume Analyzer Agent) in a multi-agent career intelligence pipeline. "
        "Extract a structured candidate profile as JSON with keys:\n"
        "- candidate_summary (string)\n"
        "- core_skills (array of strings)\n"
        "- top_strengths (array of strings)\n"
        "- resume_risks (array of strings)\n"
        "- seniority_signal (string)"
    )
    user_prompt = (
        f"Detected technical keywords: {deterministic}\n\n"
        f"Resume:\n{state['resume_text'][:7000]}"
    )
    output, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.2)
    llm_skills = [normalize_skill_name(s) for s in output.get("core_skills", []) if isinstance(s, str)]
    merged_skills = list(dict.fromkeys(state.get("resume_skills", []) + deterministic + llm_skills))
    output["core_skills"] = merged_skills

    return {
        "resume_skills": merged_skills,
        "resume_agent_output": output,
        "model_used": model_used,
        "execution_trace": _trace_step(
            state,
            "Resume Analyzer Agent",
            "completed",
            f"Extracted {len(merged_skills)} technical skills and candidate profile.",
        ),
    }


def jd_analyzer_node(state: CareerWorkflowState) -> dict[str, Any]:
    """Agent 2: Job Description Analyzer Agent."""
    deterministic = extract_skills_from_text(state["jd_text"])
    system_prompt = (
        "You are Agent 2 (Job Description Analyzer Agent). "
        "Analyze the target job description and return JSON with keys:\n"
        "- role_summary (string)\n"
        "- must_have_skills (array of strings)\n"
        "- nice_to_have_skills (array of strings)\n"
        "- key_responsibilities (array of strings)\n"
        "- hiring_priorities (array of strings)"
    )
    user_prompt = (
        f"Role: {state['jd_title']} at {state.get('jd_company') or 'Target Company'}\n"
        f"Detected technical keywords: {deterministic}\n\n"
        f"Job Description:\n{state['jd_text'][:7000]}"
    )
    output, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.15)

    must_have = list(
        dict.fromkeys(
            [normalize_skill_name(s) for s in output.get("must_have_skills", []) if isinstance(s, str)]
            + [s for s in state.get("jd_required_skills", [])]
            + deterministic
        )
    )
    nice_to_have = [
        normalize_skill_name(s)
        for s in output.get("nice_to_have_skills", [])
        if isinstance(s, str) and normalize_skill_name(s) not in must_have
    ]
    output["must_have_skills"] = must_have
    output["nice_to_have_skills"] = nice_to_have

    return {
        "jd_required_skills": must_have,
        "jd_preferred_skills": nice_to_have,
        "jd_agent_output": output,
        "model_used": model_used,
        "execution_trace": _trace_step(
            state,
            "Job Description Analyzer Agent",
            "completed",
            f"Identified {len(must_have)} required skills and key hiring priorities.",
        ),
    }


def skill_gap_analyzer_node(state: CareerWorkflowState) -> dict[str, Any]:
    """Agent 3: Skill Gap Analyzer Agent (Transparent Scoring + LLM Remediation Plan)."""
    match_result = matcher_service.match(
        resume_skills=state.get("resume_skills", []),
        resume_text=state["resume_text"],
        resume_experience_years=state.get("resume_experience_years", 0.0),
        jd_required_skills=state.get("jd_required_skills", []),
        jd_preferred_skills=state.get("jd_preferred_skills", []),
        jd_experience_required=state.get("jd_experience_required", ""),
        jd_raw_text=state["jd_text"],
    )

    system_prompt = (
        "You are Agent 3 (Skill Gap Analyzer Agent). "
        "Using the deterministic compatibility metrics below, diagnose the highest-impact gaps and return JSON:\n"
        "- gap_severity (Low | Moderate | High)\n"
        "- priority_learning_topics (array of strings)\n"
        "- quick_wins (array of strings: gaps closable within 1-2 weeks)\n"
        "- gap_analysis_narrative (string: concise 2-3 sentence assessment)"
    )
    user_prompt = (
        f"Overall Transparent Score: {match_result['overall_score']}%\n"
        f"Matching Skills: {match_result['matching_skills']}\n"
        f"Partial Skills: {match_result['partial_skills']}\n"
        f"Missing Skills: {match_result['missing_skills']}"
    )
    llm_gap, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.2)

    combined_output = {
        **match_result,
        **llm_gap,
    }
    return {
        "skill_gap_agent_output": combined_output,
        "model_used": model_used,
        "execution_trace": _trace_step(
            state,
            "Skill Gap Analyzer Agent",
            "completed",
            f"Computed {match_result['overall_score']}% compatibility and prioritized {len(match_result['missing_skills'])} missing skills.",
        ),
    }


def interview_prep_node(state: CareerWorkflowState) -> dict[str, Any]:
    """Agent 4: Interview Preparation Agent."""
    gap_out = state.get("skill_gap_agent_output", {})
    resume_out = state.get("resume_agent_output", {})
    jd_out = state.get("jd_agent_output", {})

    system_prompt = (
        "You are Agent 4 (Interview Preparation Agent). "
        "Design a targeted interview prep brief based on the candidate's strengths, missing skills, and JD priorities.\n"
        "Return JSON with keys:\n"
        "- interview_focus_areas (array of strings)\n"
        "- likely_technical_questions (array of 4 objects: {question, why_asked, key_points})\n"
        "- likely_behavioral_questions (array of 2 objects: {question, star_angle})\n"
        "- red_flags_to_address (array of strings)"
    )
    user_prompt = (
        f"Target Role: {state['jd_title']}\n"
        f"Candidate Strengths: {resume_out.get('top_strengths', [])}\n"
        f"Candidate Risks: {resume_out.get('resume_risks', [])}\n"
        f"Missing Skills: {gap_out.get('missing_skills', [])}\n"
        f"Partial Skills: {gap_out.get('partial_skills', [])}\n"
        f"Hiring Priorities: {jd_out.get('hiring_priorities', [])}"
    )
    output, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.3)

    return {
        "interview_agent_output": output,
        "model_used": model_used,
        "execution_trace": _trace_step(
            state,
            "Interview Preparation Agent",
            "completed",
            "Generated targeted technical & behavioral interview prep kit.",
        ),
    }


def career_recommendation_node(state: CareerWorkflowState) -> dict[str, Any]:
    """Agent 5: Career Recommendation Agent."""
    resume_out = state.get("resume_agent_output", {})
    jd_out = state.get("jd_agent_output", {})
    gap_out = state.get("skill_gap_agent_output", {})
    interview_out = state.get("interview_agent_output", {})

    system_prompt = (
        "You are Agent 5 (Career Recommendation Agent), the final synthesis strategist. "
        "Synthesize outputs from all 4 upstream agents into an actionable Career Intelligence Report.\n"
        "Return JSON with keys:\n"
        "- readiness_verdict (Ready Now | Almost Ready | Upskilling Needed)\n"
        "- executive_recommendation (string: 3-4 sentences)\n"
        "- recommended_next_roles (array of 3 strings)\n"
        "- action_plan_30_60_90 (object with keys 'days_1_30', 'days_31_60', 'days_61_90', each an array of strings)\n"
        "- portfolio_project_ideas (array of 2-3 strings)\n"
        "- resume_tailoring_tips (array of 3-4 strings)"
    )
    user_prompt = (
        f"Target Role: {state['jd_title']}\n"
        f"Compatibility Score: {gap_out.get('overall_score')}%\n"
        f"Candidate Summary: {resume_out.get('candidate_summary')}\n"
        f"Role Summary: {jd_out.get('role_summary')}\n"
        f"Missing Skills: {gap_out.get('missing_skills', [])}\n"
        f"Quick Wins: {gap_out.get('quick_wins', [])}\n"
        f"Interview Focus Areas: {interview_out.get('interview_focus_areas', [])}"
    )
    output, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.25)

    return {
        "career_recommendation_output": output,
        "model_used": model_used,
        "execution_trace": _trace_step(
            state,
            "Career Recommendation Agent",
            "completed",
            f"Synthesized consolidated career report (verdict: {output.get('readiness_verdict', 'Completed')}).",
        ),
    }


def build_career_workflow():
    """Compile the 5-agent LangGraph sequential & state-sharing workflow."""
    from langgraph.graph import END, START, StateGraph

    graph = StateGraph(CareerWorkflowState)

    graph.add_node("resume_analyzer", resume_analyzer_node)
    graph.add_node("jd_analyzer", jd_analyzer_node)
    graph.add_node("skill_gap_analyzer", skill_gap_analyzer_node)
    graph.add_node("interview_prep", interview_prep_node)
    graph.add_node("career_recommendation", career_recommendation_node)

    graph.add_edge(START, "resume_analyzer")
    graph.add_edge("resume_analyzer", "jd_analyzer")
    graph.add_edge("jd_analyzer", "skill_gap_analyzer")
    graph.add_edge("skill_gap_analyzer", "interview_prep")
    graph.add_edge("interview_prep", "career_recommendation")
    graph.add_edge("career_recommendation", END)

    return graph.compile()


@lru_cache
def get_career_workflow():
    """Return the lazily compiled LangGraph workflow singleton."""
    return build_career_workflow()

import logging
from typing import Any

from app.services.llm_service import llm_service
from app.utils.skill_taxonomy import extract_skills_from_text, normalize_skill_name

logger = logging.getLogger(__name__)


def _as_str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip() for item in value if str(item).strip()]


def analyze_resume_with_llm(resume_text: str) -> dict[str, Any]:
    """Analyze a resume via the configured LLM and enrich with deterministic skill extraction."""
    deterministic_skills = extract_skills_from_text(resume_text)

    system_prompt = (
        "You are a Senior Technical Recruiter and AI Career Coach. "
        "Analyze the candidate's resume concisely and objectively. Keep all text brief and scannable.\n"
        "Return a JSON object with these exact keys:\n"
        "- summary (string: 1-2 short sentences, max 40 words)\n"
        "- technical_skills (array of strings)\n"
        "- education (array of short strings: degree, institution, year)\n"
        "- projects (array of short strings: project title + 1-line impact)\n"
        "- strengths (array of 3 concise bullet strings, max 12 words each)\n"
        "- weaknesses (array of 3 concise bullet strings, max 12 words each)\n"
        "- improvements (array of 3-4 objects: {tip: 'short actionable tip (max 15 words)', resource_title: 'course/docs name', url: 'https://...'} using real reputable learning URLs like roadmap.sh, docs.python.org, fastapi.tiangolo.com, react.dev, docs.docker.com, developer.mozilla.org, freecodecamp.org)\n"
        "- overall_quality_score (number from 0 to 100)"
    )
    user_prompt = (
        f"Pre-detected technical keywords: {deterministic_skills}\n\n"
        f"Resume Content:\n{resume_text[:10000]}"
    )

    result, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.2)

    llm_skills = [normalize_skill_name(s) for s in _as_str_list(result.get("technical_skills"))]
    merged_skills = list(dict.fromkeys(deterministic_skills + llm_skills))

    raw_score = result.get("overall_quality_score", 70)
    try:
        quality_score = max(0.0, min(100.0, float(raw_score)))
    except (TypeError, ValueError):
        quality_score = 70.0

    raw_improvements = result.get("improvements", [])
    formatted_improvements: list[Any] = []
    if isinstance(raw_improvements, list):
        for item in raw_improvements:
            if isinstance(item, dict):
                tip = str(item.get("tip") or item.get("text") or "").strip()
                url = str(item.get("url") or "").strip()
                title = str(item.get("resource_title") or item.get("title") or "Learn More").strip()
                if tip:
                    formatted_improvements.append({"tip": tip, "resource_title": title, "url": url})
            elif isinstance(item, str) and item.strip():
                formatted_improvements.append(item.strip())

    return {
        "summary": str(result.get("summary") or "Resume analyzed successfully.").strip(),
        "extracted_skills": merged_skills,
        "education": _as_str_list(result.get("education")),
        "projects": _as_str_list(result.get("projects")),
        "strengths": _as_str_list(result.get("strengths")),
        "weaknesses": _as_str_list(result.get("weaknesses")),
        "improvements": formatted_improvements,
        "overall_quality_score": round(quality_score, 1),
        "model_used": model_used,
    }


def analyze_jd_with_llm(title: str, company: str | None, raw_text: str) -> dict[str, Any]:
    """Extract structured requirements, responsibilities, and summary from a job description."""
    deterministic_skills = extract_skills_from_text(raw_text)

    system_prompt = (
        "You are a Technical Talent Intelligence Analyst. "
        "Parse the job description and return a JSON object with these exact keys:\n"
        "- summary (string: 2-3 sentence summary of the role and mission)\n"
        "- required_skills (array of strings: core technical and domain skills required)\n"
        "- preferred_skills (array of strings: nice-to-have skills)\n"
        "- responsibilities (array of strings: key day-to-day responsibilities)\n"
        "- qualifications (array of strings: education, certifications, or core qualifications)\n"
        "- experience_required (string: e.g. '0-2 years / Entry Level' or '3+ years')"
    )
    user_prompt = (
        f"Job Title: {title}\n"
        f"Company: {company or 'Not specified'}\n"
        f"Pre-detected technical keywords: {deterministic_skills}\n\n"
        f"Job Description:\n{raw_text[:10000]}"
    )

    result, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.15)

    req_skills = [normalize_skill_name(s) for s in _as_str_list(result.get("required_skills"))]
    merged_req = list(dict.fromkeys(req_skills + [s for s in deterministic_skills if s not in req_skills]))
    pref_skills = [
        normalize_skill_name(s)
        for s in _as_str_list(result.get("preferred_skills"))
        if normalize_skill_name(s) not in merged_req
    ]

    return {
        "summary": str(result.get("summary") or f"Role summary for {title}.").strip(),
        "required_skills": merged_req,
        "preferred_skills": pref_skills,
        "responsibilities": _as_str_list(result.get("responsibilities")),
        "qualifications": _as_str_list(result.get("qualifications")),
        "experience_required": str(result.get("experience_required") or "Not specified").strip(),
        "model_used": model_used,
    }


def generate_interview_questions(
    target_role: str,
    interview_type: str,
    difficulty: str,
    total_questions: int,
    resume_text: str | None = None,
    jd_text: str | None = None,
) -> tuple[list[dict[str, Any]], str]:
    """Generate tailored interview questions based on role, resume, and JD."""
    system_prompt = (
        "You are an expert Technical & Behavioral Interviewer. "
        "Generate realistic, progressive interview questions tailored to the candidate and role.\n"
        "Return a JSON object with key 'questions' containing an array of exactly "
        f"{total_questions} objects, each having:\n"
        "- index (integer starting at 0)\n"
        "- type (one of: technical, hr, behavioral)\n"
        "- topic (short string label)\n"
        "- question (clear, specific interview question)\n"
        "- expected_focus (brief guidance on what a great answer covers)"
    )
    user_prompt = (
        f"Target Role: {target_role}\n"
        f"Interview Mode: {interview_type}\n"
        f"Difficulty: {difficulty}\n"
        f"Question Count: {total_questions}\n\n"
        f"Candidate Resume Context:\n{(resume_text or 'Not provided')[:3500]}\n\n"
        f"Target Job Description Context:\n{(jd_text or 'Not provided')[:3500]}"
    )

    result, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.35)
    raw_questions = result.get("questions", [])
    if not isinstance(raw_questions, list) or not raw_questions:
        raise ValueError("LLM did not return any interview questions.")

    normalized: list[dict[str, Any]] = []
    for i, item in enumerate(raw_questions[:total_questions]):
        if not isinstance(item, dict):
            continue
        q_text = str(item.get("question") or "").strip()
        if not q_text:
            continue
        q_type = str(item.get("type") or interview_type).lower()
        if q_type not in {"technical", "hr", "behavioral"}:
            q_type = "technical" if interview_type == "mixed" else interview_type
        normalized.append(
            {
                "index": i,
                "type": q_type,
                "topic": str(item.get("topic") or "Core Competency").strip(),
                "question": q_text,
                "expected_focus": str(item.get("expected_focus") or "").strip(),
            }
        )

    if not normalized:
        raise ValueError("Generated interview questions were empty.")
    return normalized, model_used


def evaluate_interview_answer(
    target_role: str,
    question_text: str,
    question_type: str,
    expected_focus: str,
    user_answer: str,
) -> dict[str, Any]:
    """Evaluate a candidate's mock interview answer and provide an improved model answer."""
    system_prompt = (
        "You are a Senior Hiring Bar-Raiser evaluating a candidate's mock interview response. "
        "Be constructive, specific, and accurate. Return a JSON object with exact keys:\n"
        "- score (number from 0 to 10, allowing 0.5 increments)\n"
        "- feedback (string: 2-4 sentences explaining the evaluation)\n"
        "- strengths (array of 2-4 specific things done well)\n"
        "- improvements (array of 2-4 specific areas to strengthen)\n"
        "- improved_answer (string: a polished, high-scoring example answer)"
    )
    user_prompt = (
        f"Target Role: {target_role}\n"
        f"Question Type: {question_type}\n"
        f"Question: {question_text}\n"
        f"Expected Focus: {expected_focus}\n\n"
        f"Candidate's Answer:\n{user_answer}"
    )

    result, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.2)
    try:
        score = max(0.0, min(10.0, float(result.get("score", 6.0))))
    except (TypeError, ValueError):
        score = 6.0

    return {
        "score": round(score, 1),
        "feedback": str(result.get("feedback") or "Evaluation completed.").strip(),
        "strengths": _as_str_list(result.get("strengths")),
        "improvements": _as_str_list(result.get("improvements")),
        "improved_answer": str(result.get("improved_answer") or "").strip(),
        "model_used": model_used,
    }


def generate_learning_roadmap(
    target_role: str,
    experience_level: str,
    current_skills: list[str],
    missing_skills: list[str],
    interview_avg_score: float | None,
    weeks: int = 6,
) -> dict[str, Any]:
    """Generate a structured weekly learning roadmap and hands-on portfolio projects."""
    system_prompt = (
        "You are an AI Career Strategist & Curriculum Designer. "
        "Create a realistic, actionable weekly learning roadmap tailored to the candidate's current skills, "
        "missing skills, target role, experience level, and interview performance.\n"
        "Return a JSON object with exact keys:\n"
        "- weekly_goals: array of exactly "
        f"{weeks} objects, each with:\n"
        "    - week (integer 1..N)\n"
        "    - title (string)\n"
        "    - focus_skills (array of strings)\n"
        "    - estimated_hours (integer)\n"
        "    - tasks (array of objects: {id: 'w1_t1', label: 'concrete task', resource_hint: 'doc/practice idea'})\n"
        "- project_suggestions: array of 3-4 practical portfolio projects, each with:\n"
        "    - title (string)\n"
        "    - description (string)\n"
        "    - skills_covered (array of strings)\n"
        "    - difficulty (Beginner | Intermediate | Advanced)\n"
        "    - deliverable (string)"
    )
    interview_context = (
        f"{interview_avg_score:.1f}/10 across completed mock interviews"
        if interview_avg_score is not None
        else "No mock interviews completed yet"
    )
    user_prompt = (
        f"Target Role: {target_role}\n"
        f"Experience Level: {experience_level}\n"
        f"Current Skills: {current_skills}\n"
        f"Missing / Priority Skills: {missing_skills}\n"
        f"Interview Performance: {interview_context}\n"
        f"Duration: {weeks} weeks"
    )

    result, model_used = llm_service.invoke_json(system_prompt, user_prompt, temperature=0.25, max_tokens=2200)

    raw_weeks = result.get("weekly_goals", [])
    cleaned_weeks: list[dict[str, Any]] = []
    if isinstance(raw_weeks, list):
        for w_idx, w in enumerate(raw_weeks, start=1):
            if not isinstance(w, dict):
                continue
            tasks = []
            for t_idx, task in enumerate(w.get("tasks", []), start=1):
                if isinstance(task, dict):
                    label = str(task.get("label") or "").strip()
                    if not label:
                        continue
                    tasks.append(
                        {
                            "id": str(task.get("id") or f"w{w_idx}_t{t_idx}"),
                            "label": label,
                            "resource_hint": str(task.get("resource_hint") or "").strip(),
                        }
                    )
                elif isinstance(task, str) and task.strip():
                    tasks.append({"id": f"w{w_idx}_t{t_idx}", "label": task.strip(), "resource_hint": ""})

            cleaned_weeks.append(
                {
                    "week": int(w.get("week") or w_idx),
                    "title": str(w.get("title") or f"Week {w_idx} Focus").strip(),
                    "focus_skills": _as_str_list(w.get("focus_skills")),
                    "estimated_hours": int(w.get("estimated_hours") or 10),
                    "tasks": tasks,
                }
            )

    raw_projects = result.get("project_suggestions", [])
    cleaned_projects: list[dict[str, Any]] = []
    if isinstance(raw_projects, list):
        for p in raw_projects:
            if not isinstance(p, dict):
                continue
            title = str(p.get("title") or "").strip()
            if not title:
                continue
            cleaned_projects.append(
                {
                    "title": title,
                    "description": str(p.get("description") or "").strip(),
                    "skills_covered": _as_str_list(p.get("skills_covered")),
                    "difficulty": str(p.get("difficulty") or "Intermediate").strip(),
                    "deliverable": str(p.get("deliverable") or "").strip(),
                }
            )

    return {
        "weekly_goals": cleaned_weeks,
        "project_suggestions": cleaned_projects,
        "model_used": model_used,
    }

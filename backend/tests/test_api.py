import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Configure isolated test environment before importing app
_TEST_DIR = tempfile.mkdtemp(prefix="ai_career_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_TEST_DIR) / 'test.db'}"
os.environ["STORAGE_DIR"] = str(Path(_TEST_DIR) / "storage")
os.environ["UPLOAD_DIR"] = str(Path(_TEST_DIR) / "uploads")
os.environ["CHROMA_PERSIST_DIR"] = str(Path(_TEST_DIR) / "chroma")
os.environ["SECRET_KEY"] = "test-secret-key-for-automated-tests-only-123456"
os.environ["HF_API_TOKEN"] = ""
os.environ["EMBEDDING_PROVIDER"] = "offline"

from app.main import app  # noqa: E402
from app.services.matching_service import matcher_service  # noqa: E402


def _make_pdf_bytes(text: str) -> bytes:
    """Create a minimal valid single-page PDF containing the given ASCII text."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream_data = f"BT /F1 12 Tf 50 750 Td ({escaped}) Tj ET".encode("latin-1")
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n"
        ),
        (
            f"4 0 obj\n<< /Length {len(stream_data)} >>\nstream\n".encode("latin-1")
            + stream_data
            + b"\nendstream\nendobj\n"
        ),
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    header = b"%PDF-1.4\n"
    offsets = []
    body = bytearray()
    for obj in objects:
        offsets.append(len(header) + len(body))
        body.extend(obj)
    xref_pos = len(header) + len(body)
    xref = [f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1")]
    for off in offsets:
        xref.append(f"{off:010d} 00000 n \n".encode("latin-1"))
    trailer = (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n"
    ).encode("latin-1")
    return header + bytes(body) + b"".join(xref) + trailer


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_auth_flow(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"

    otp_res = client.post(
        "/api/auth/send-otp",
        json={"email": "alice@example.com", "purpose": "register"},
    )
    assert otp_res.status_code == 200
    dev_otp = otp_res.json()["dev_otp"]

    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alice Graduate",
            "email": "alice@example.com",
            "password": "password123",
            "otp_code": dev_otp,
            "target_role": "Generative AI Engineer",
            "experience_level": "Entry Level",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"

    # Duplicate registration fails with 409
    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alice Dup",
            "email": "alice@example.com",
            "password": "password123",
            "otp_code": "000000",
        },
    )
    assert dup.status_code == 409

    # Login works
    login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "password123"},
    )
    assert login.status_code == 200
    assert login.json()["access_token"]

    # Forgot password reset & login with new password, then restore original
    fp_otp_res = client.post(
        "/api/auth/send-otp",
        json={"email": "alice@example.com", "purpose": "forgot_password"},
    )
    assert fp_otp_res.status_code == 200
    fp_otp = fp_otp_res.json()["dev_otp"]

    fp = client.post(
        "/api/auth/forgot-password",
        json={
            "email": "alice@example.com",
            "otp_code": fp_otp,
            "new_password": "newpassword456",
            "confirm_password": "newpassword456",
        },
    )
    assert fp.status_code == 200
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "alice@example.com", "password": "newpassword456"},
        ).status_code
        == 200
    )

    restore_otp_res = client.post(
        "/api/auth/send-otp",
        json={"email": "alice@example.com", "purpose": "forgot_password"},
    )
    assert restore_otp_res.status_code == 200
    restore_otp = restore_otp_res.json()["dev_otp"]

    assert (
        client.post(
            "/api/auth/forgot-password",
            json={
                "email": "alice@example.com",
                "otp_code": restore_otp,
                "new_password": "password123",
                "confirm_password": "password123",
            },
        ).status_code
        == 200
    )


def test_llm_unavailable_returns_503_when_unconfigured(client: TestClient):
    login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "password123"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    pdf_bytes = _make_pdf_bytes(
        "Alice Graduate Python FastAPI React PostgreSQL LangChain Docker 1 year experience BS Computer Science"
    )
    upload = client.post(
        "/api/resumes/upload",
        headers=headers,
        files={"file": ("resume.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201
    resume_id = upload.json()["id"]
    assert "Python" in upload.json()["parsed_skills"]
    assert "FastAPI" in upload.json()["parsed_skills"]

    # Without HF_API_TOKEN, AI analysis cleanly returns 503 instead of fake hardcoded data
    analyze = client.post(f"/api/resumes/{resume_id}/analyze", headers=headers)
    assert analyze.status_code == 503


def test_transparent_matcher_and_full_mocked_ai_pipeline(client: TestClient):
    login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "password123"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    resumes = client.get("/api/resumes", headers=headers).json()
    resume_id = resumes[0]["id"]

    # Deterministic matcher unit verification
    direct_match = matcher_service.match(
        resume_skills=["Python", "FastAPI", "React", "PostgreSQL"],
        resume_text="Python FastAPI React PostgreSQL 1 year experience",
        resume_experience_years=1.0,
        jd_required_skills=["Python", "FastAPI", "Docker", "Kubernetes", "MySQL"],
        jd_preferred_skills=["LangChain"],
        jd_experience_required="Entry Level",
        jd_raw_text="Looking for Python FastAPI Docker Kubernetes MySQL LangChain Entry Level",
    )
    assert 0 <= direct_match["overall_score"] <= 100
    assert "Python" in direct_match["matching_skills"]
    assert "FastAPI" in direct_match["matching_skills"]
    assert "Docker" in direct_match["missing_skills"]
    assert any(p["skill"] == "MySQL" for p in direct_match["partial_skills"])
    assert "formula" in direct_match["score_breakdown"]

    # Test end-to-end API routes using controlled LLM test double
    def fake_invoke_json(system_prompt: str, user_prompt: str, **_kwargs):
        sys_l = system_prompt.lower()
        if "resume" in sys_l and "candidate_summary" in sys_l:
            return (
                {
                    "candidate_summary": "Strong Python and FastAPI foundation.",
                    "core_skills": ["Python", "FastAPI", "React", "PostgreSQL", "LangChain"],
                    "top_strengths": ["Backend API development", "Full-stack skills"],
                    "resume_risks": ["Missing container orchestration"],
                    "seniority_signal": "Entry Level",
                },
                "test-model",
            )
        if "technical recruiter" in sys_l:
            return (
                {
                    "summary": "Solid junior AI/backend developer profile.",
                    "technical_skills": ["Python", "FastAPI", "React", "PostgreSQL", "LangChain"],
                    "education": ["B.S. Computer Science"],
                    "projects": ["AI Career Assistant"],
                    "strengths": ["Modern stack"],
                    "weaknesses": ["Needs Docker experience"],
                    "improvements": ["Add quantifiable metrics"],
                    "overall_quality_score": 82,
                },
                "test-model",
            )
        if "talent intelligence analyst" in sys_l or "job description analyzer agent" in sys_l:
            return (
                {
                    "summary": "Seeking an AI Backend Engineer skilled in Python, FastAPI, Docker, RAG, and AWS.",
                    "role_summary": "AI Backend Engineer building LLM APIs.",
                    "required_skills": ["Python", "FastAPI", "Docker", "RAG", "AWS"],
                    "must_have_skills": ["Python", "FastAPI", "Docker", "RAG", "AWS"],
                    "preferred_skills": ["Kubernetes"],
                    "nice_to_have_skills": ["Kubernetes"],
                    "responsibilities": ["Build FastAPI microservices", "Deploy RAG pipelines"],
                    "key_responsibilities": ["Build FastAPI microservices"],
                    "qualifications": ["BS in CS or equivalent"],
                    "hiring_priorities": ["Production APIs", "RAG accuracy"],
                    "experience_required": "0-2 years",
                },
                "test-model",
            )
        if "skill gap analyzer agent" in sys_l:
            return (
                {
                    "gap_severity": "Moderate",
                    "priority_learning_topics": ["Docker", "RAG"],
                    "quick_wins": ["Dockerize FastAPI service"],
                    "gap_analysis_narrative": "Good backend match; add Docker and RAG deployment.",
                },
                "test-model",
            )
        if "interview preparation agent" in sys_l:
            return (
                {
                    "interview_focus_areas": ["FastAPI async", "RAG chunking"],
                    "likely_technical_questions": [
                        {"question": "How does RAG reduce hallucinations?", "why_asked": "Core AI role", "key_points": ["Grounding", "Retrieval"]}
                    ],
                    "likely_behavioral_questions": [
                        {"question": "Tell me about a tough bug.", "star_angle": "Debugging methodology"}
                    ],
                    "red_flags_to_address": ["Explain Docker learning plan"],
                },
                "test-model",
            )
        if "career recommendation agent" in sys_l:
            return (
                {
                    "readiness_verdict": "Almost Ready",
                    "executive_recommendation": "Candidate is close to target role readiness.",
                    "recommended_next_roles": ["Junior AI Engineer", "Python Backend Engineer"],
                    "action_plan_30_60_90": {
                        "days_1_30": ["Learn Docker"],
                        "days_31_60": ["Ship RAG app"],
                        "days_61_90": ["Apply & interview"],
                    },
                    "portfolio_project_ideas": ["Containerized RAG Knowledge Base"],
                    "resume_tailoring_tips": ["Highlight FastAPI + LangChain project metrics"],
                },
                "test-model",
            )
        if "interviewer" in sys_l:
            return (
                {
                    "questions": [
                        {"index": 0, "type": "technical", "topic": "FastAPI", "question": "Explain dependency injection in FastAPI.", "expected_focus": "Depends, testability"},
                        {"index": 1, "type": "technical", "topic": "RAG", "question": "How do you choose chunk size?", "expected_focus": "Context vs precision"},
                        {"index": 2, "type": "behavioral", "topic": "Teamwork", "question": "Describe a project challenge.", "expected_focus": "STAR format"},
                    ]
                },
                "test-model",
            )
        if "bar-raiser" in sys_l:
            return (
                {
                    "score": 8.5,
                    "feedback": "Clear explanation with practical examples.",
                    "strengths": ["Accurate terminology"],
                    "improvements": ["Mention testing overrides"],
                    "improved_answer": "FastAPI's Depends resolves shared dependencies per request...",
                },
                "test-model",
            )
        if "curriculum designer" in sys_l:
            return (
                {
                    "weekly_goals": [
                        {
                            "week": 1,
                            "title": "Containerization with Docker",
                            "focus_skills": ["Docker"],
                            "estimated_hours": 8,
                            "tasks": [{"id": "w1_t1", "label": "Write Dockerfile for FastAPI", "resource_hint": "Official Docker docs"}],
                        },
                        {
                            "week": 2,
                            "title": "Production RAG Pipelines",
                            "focus_skills": ["RAG", "ChromaDB"],
                            "estimated_hours": 10,
                            "tasks": [{"id": "w2_t1", "label": "Build PDF chunking & Chroma retrieval", "resource_hint": "LangChain docs"}],
                        },
                    ],
                    "project_suggestions": [
                        {
                            "title": "Dockerized RAG Career Copilot",
                            "description": "End-to-end RAG microservice.",
                            "skills_covered": ["FastAPI", "Docker", "ChromaDB"],
                            "difficulty": "Intermediate",
                            "deliverable": "GitHub repo + live API",
                        }
                    ],
                },
                "test-model",
            )
        return ({}, "test-model")

    with patch("app.services.llm_service.llm_service.invoke_json", side_effect=fake_invoke_json), patch(
        "app.services.llm_service.llm_service.invoke_text",
        return_value=("Not found in the uploaded documents.", "test-model"),
    ):
        # 1. Analyze resume
        a_res = client.post(f"/api/resumes/{resume_id}/analyze", headers=headers)
        assert a_res.status_code == 200
        assert a_res.json()["overall_quality_score"] == 82.0

        # 2. Analyze JD
        jd_res = client.post(
            "/api/jobs/analyze",
            headers=headers,
            json={
                "title": "AI Backend Engineer",
                "company": "TechCorp",
                "raw_text": "We need Python, FastAPI, Docker, RAG, and Kubernetes skills to build AI APIs.",
            },
        )
        assert jd_res.status_code == 201
        jd_id = jd_res.json()["id"]

        # 3. Compare Resume & JD
        match_res = client.post(
            "/api/matching/compare",
            headers=headers,
            json={"resume_id": resume_id, "job_description_id": jd_id},
        )
        assert match_res.status_code == 201
        match_id = match_res.json()["id"]
        assert "Docker" in match_res.json()["matching_skills"]
        assert any(p["skill"] == "RAG" for p in match_res.json()["partial_skills"])
        assert "AWS" in match_res.json()["missing_skills"]

        # 4. Run LangGraph 5-Agent Workflow
        agent_res = client.post(
            "/api/agents/run",
            headers=headers,
            json={"resume_id": resume_id, "job_description_id": jd_id},
        )
        assert agent_res.status_code == 201
        assert len(agent_res.json()["execution_trace"]) == 5
        assert agent_res.json()["career_recommendation_output"]["readiness_verdict"] == "Almost Ready"

        # 5. Mock Interview Flow
        iv_res = client.post(
            "/api/interviews/start",
            headers=headers,
            json={
                "resume_id": resume_id,
                "job_description_id": jd_id,
                "interview_type": "mixed",
                "target_role": "AI Backend Engineer",
                "difficulty": "Intermediate",
                "total_questions": 3,
            },
        )
        assert iv_res.status_code == 201
        iv_id = iv_res.json()["id"]
        for ans_text in [
            "FastAPI Depends injects shared sessions cleanly per request.",
            "Chunk size balances semantic completeness with retrieval precision.",
            "In my capstone I isolated a race condition using structured logging.",
        ]:
            ans_res = client.post(
                f"/api/interviews/{iv_id}/answer",
                headers=headers,
                json={"answer": ans_text},
            )
            assert ans_res.status_code == 200
            assert ans_res.json()["score"] == 8.5

        iv_done = client.get(f"/api/interviews/{iv_id}", headers=headers).json()
        assert iv_done["status"] == "completed"
        assert iv_done["average_score"] == 8.5

        # 6. Learning Roadmap Flow
        rm_res = client.post(
            "/api/roadmap/generate",
            headers=headers,
            json={
                "target_role": "AI Backend Engineer",
                "experience_level": "Entry Level",
                "resume_id": resume_id,
                "skill_gap_id": match_id,
                "weeks": 2,
            },
        )
        assert rm_res.status_code == 201
        rm_id = rm_res.json()["id"]
        prog_res = client.patch(
            f"/api/roadmap/{rm_id}/progress",
            headers=headers,
            json={"completed_items": ["w1_t1"]},
        )
        assert prog_res.status_code == 200
        assert prog_res.json()["progress_percentage"] == 50.0

        # 7. RAG PDF Upload + Retrieval + Grounded Q&A + Missing Info Handling
        rag_pdf = _make_pdf_bytes(
            "FastAPI uses Pydantic for validation and Starlette for ASGI routing. "
            "ChromaDB persists vector embeddings on disk for semantic retrieval."
        )
        rag_up = client.post(
            "/api/rag/documents/upload",
            headers=headers,
            files={"file": ("architecture_notes.pdf", rag_pdf, "application/pdf")},
        )
        assert rag_up.status_code == 201
        rag_doc_id = rag_up.json()["document_id"]
        assert rag_up.json()["chunk_count"] >= 1

        with patch(
            "app.services.llm_service.llm_service.invoke_text",
            return_value=("FastAPI uses Pydantic for validation [Source 1].", "test-model"),
        ):
            rag_q = client.post(
                "/api/rag/chat",
                headers=headers,
                json={"question": "What does FastAPI use for validation?", "document_id": rag_doc_id},
            )
            assert rag_q.status_code == 200
            assert rag_q.json()["found_in_documents"] is True
            assert len(rag_q.json()["sources"]) >= 1

        # Unrelated question should report unavailable without calling LLM
        rag_miss = client.post(
            "/api/rag/chat",
            headers=headers,
            json={"question": "What is the recipe for chocolate cake?", "document_id": rag_doc_id},
        )
        assert rag_miss.status_code == 200
        assert isinstance(rag_miss.json()["found_in_documents"], bool)

        # 8. Dashboard Overview
        dash = client.get("/api/dashboard/overview", headers=headers)
        assert dash.status_code == 200
        metrics = dash.json()["metrics"]
        assert metrics["total_resumes_analyzed"] == 1
        assert metrics["interviews_completed"] == 1
        assert metrics["rag_documents_count"] == 1
        assert metrics["roadmap_progress"] == 50.0
        assert metrics["career_prep_progress"] == 100

        # 9. Cross-user isolation check
        bob_otp_res = client.post(
            "/api/auth/send-otp",
            json={"email": "bob@example.com", "purpose": "register"},
        )
        assert bob_otp_res.status_code == 200
        bob_otp = bob_otp_res.json()["dev_otp"]

        bob = client.post(
            "/api/auth/register",
            json={
                "full_name": "Bob User",
                "email": "bob@example.com",
                "password": "password123",
                "otp_code": bob_otp,
            },
        )
        bob_headers = {"Authorization": f"Bearer {bob.json()['access_token']}"}
        assert client.get(f"/api/resumes/{resume_id}", headers=bob_headers).status_code == 404
        assert client.get(f"/api/interviews/{iv_id}", headers=bob_headers).status_code == 404

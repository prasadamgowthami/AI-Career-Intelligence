from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# -------------------- Auth --------------------
class SendOTPRequest(BaseModel):
    email: EmailStr
    purpose: Literal["register", "forgot_password"]


class UserRegister(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    otp_code: str = Field(min_length=6, max_length=6)
    target_role: str | None = Field(default="AI / Software Engineer", max_length=150)
    experience_level: str = Field(default="Entry Level", max_length=50)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr
    otp_code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=6, max_length=128)
    confirm_password: str = Field(min_length=6, max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    target_role: str | None
    experience_level: str
    created_at: datetime


class UserProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    target_role: str | None = Field(default=None, max_length=150)
    experience_level: str | None = Field(default=None, max_length=50)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# -------------------- Resume & Analysis --------------------
class ResumeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    parsed_skills: list[str]
    education: list[str]
    projects: list[str]
    experience_years: float
    raw_text: str
    created_at: datetime


class ResumeAnalysisResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    resume_id: int
    summary: str
    strengths: list[str]
    weaknesses: list[str]
    improvements: list[Any]
    extracted_skills: list[str]
    education: list[str]
    projects: list[str]
    overall_quality_score: float
    model_used: str | None
    created_at: datetime


# -------------------- Job Description --------------------
class JobDescriptionCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    company: str | None = Field(default=None, max_length=150)
    raw_text: str = Field(min_length=30)


class JobDescriptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    company: str | None
    raw_text: str
    required_skills: list[str]
    preferred_skills: list[str]
    responsibilities: list[str]
    qualifications: list[str]
    experience_required: str | None
    summary: str | None
    model_used: str | None
    created_at: datetime


# -------------------- Matching & Skill Gap --------------------
class MatchRequest(BaseModel):
    resume_id: int
    job_description_id: int


class SkillMatchItem(BaseModel):
    skill: str
    status: str  # "matched", "partial", "missing"
    similarity: float
    matched_with: str | None = None
    reason: str | None = None


class SkillGapResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    resume_id: int
    job_description_id: int
    overall_score: float
    exact_match_score: float
    semantic_match_score: float
    experience_match_score: float
    matching_skills: list[str]
    missing_skills: list[str]
    partial_skills: list[dict[str, Any]]
    recommendations: list[str]
    score_breakdown: dict[str, Any]
    created_at: datetime


# -------------------- RAG PDF Chatbot --------------------
class RAGDocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    document_id: str
    filename: str
    page_count: int
    chunk_count: int
    created_at: datetime


class RAGQueryRequest(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    document_id: str | None = None
    top_k: int = Field(default=4, ge=1, le=10)


class RAGSource(BaseModel):
    document_id: str
    filename: str
    page: int | str
    chunk_index: int
    relevance_score: float
    excerpt: str


class RAGQueryResponse(BaseModel):
    answer: str
    found_in_documents: bool
    sources: list[RAGSource]
    model_used: str | None


class ChatMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    document_id: str | None
    document_name: str | None
    role: str
    message: str
    sources: list[dict[str, Any]]
    model_used: str | None
    created_at: datetime


# -------------------- Mock Interviews --------------------
class InterviewStartRequest(BaseModel):
    resume_id: int | None = None
    job_description_id: int | None = None
    interview_type: str = Field(default="technical", pattern="^(technical|hr|behavioral|mixed)$")
    target_role: str = Field(min_length=2, max_length=150)
    difficulty: str = Field(default="Intermediate", pattern="^(Beginner|Intermediate|Advanced)$")
    total_questions: int = Field(default=5, ge=3, le=10)


class InterviewAnswerSubmit(BaseModel):
    answer: str = Field(min_length=5, max_length=5000)


class InterviewAnswerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question_index: int
    question_type: str
    question_text: str
    user_answer: str
    score: float
    feedback: str
    strengths: list[str]
    improvements: list[str]
    improved_answer: str
    model_used: str | None
    created_at: datetime


class InterviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    resume_id: int | None
    job_description_id: int | None
    interview_type: str
    target_role: str
    difficulty: str
    status: str
    total_questions: int
    current_question_index: int
    average_score: float | None
    questions_plan: list[dict[str, Any]]
    created_at: datetime
    completed_at: datetime | None
    answers: list[InterviewAnswerResponse] = []


# -------------------- Learning Roadmap --------------------
class RoadmapGenerateRequest(BaseModel):
    target_role: str = Field(min_length=2, max_length=150)
    experience_level: str = Field(default="Entry Level", max_length=50)
    resume_id: int | None = None
    skill_gap_id: int | None = None
    weeks: int = Field(default=6, ge=2, le=16)


class RoadmapProgressUpdate(BaseModel):
    completed_items: list[str]


class LearningRoadmapResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    target_role: str
    experience_level: str
    current_skills: list[str]
    missing_skills: list[str]
    weekly_goals: list[dict[str, Any]]
    project_suggestions: list[dict[str, Any]]
    completed_items: list[str]
    progress_percentage: float
    model_used: str | None
    created_at: datetime
    updated_at: datetime


# -------------------- LangGraph Multi-Agent Workflow --------------------
class AgentWorkflowRequest(BaseModel):
    resume_id: int
    job_description_id: int


class AgentReportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    resume_id: int
    job_description_id: int
    resume_agent_output: dict[str, Any]
    jd_agent_output: dict[str, Any]
    skill_gap_agent_output: dict[str, Any]
    interview_agent_output: dict[str, Any]
    career_recommendation_output: dict[str, Any]
    execution_trace: list[dict[str, Any]]
    model_used: str | None
    created_at: datetime

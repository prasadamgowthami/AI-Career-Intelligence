# AI Career Intelligence Assistant

A full-stack, production-structured Generative AI career preparation platform built with **React.js (Vite + Bootstrap 5 + Recharts)**, **FastAPI**, **PostgreSQL**, **LangChain**, **LangGraph**, **Hugging Face**, **Sentence Transformers**, and **ChromaDB**.

---

## Key Features

- **JWT Authentication & User Isolation**: Secure registration, login (`bcrypt` password hashing + `PyJWT` bearer tokens), and user-scoped data access across every resource.
- **Executive Dashboard**: Real-time metrics (resumes analyzed, average match score, skills identified, completed interviews), compatibility trend charts (Recharts), career preparation milestones, and recent activity feed.
- **AI Resume Analyzer**: Upload PDF resumes, extract text (`pypdf`), detect technical skills deterministically + via LLM, extract education & projects, and generate an AI-powered resume quality report.
- **Job Description Analyzer**: Paste any target job description to extract required/preferred skills, responsibilities, qualifications, experience expectations, and role summary.
- **Transparent Resume–JD Matcher**: Deterministic scoring engine combining **Exact Skill Match (55%) + Semantic/Family Alignment (25%) + Experience Alignment (20%)**—never letting the LLM invent arbitrary scores—with interactive Recharts visualizations.
- **AI Skill Gap & Career Roadmap**: Generates personalized weekly learning goals and hands-on portfolio projects tailored to missing skills, target role, experience level, and mock interview performance, with interactive progress tracking.
- **RAG-Based PDF Chatbot**: Complete end-to-end Retrieval-Augmented Generation pipeline (`PDF extraction -> text cleaning -> RecursiveCharacterTextSplitter -> Sentence Transformers embeddings -> persistent ChromaDB -> grounded LLM answers with page & excerpt citations`). Explicitly informs the user when answers are unavailable in uploaded documents.
- **AI Mock Interview Simulator**: Technical, HR, Behavioral, and Mixed modes tailored to the candidate's resume and target JD, asking one question at a time, scoring answers (`0–10`), providing structured feedback, suggesting improved model answers, and tracking interview history.
- **LangGraph Multi-Agent Workflow**: Coordinates 5 specialized agents (`Resume Analyzer Agent → JD Analyzer Agent → Skill Gap Analyzer Agent → Interview Preparation Agent → Career Recommendation Agent`) with shared state handoff and an execution trace to produce a consolidated 30-60-90 day career strategy report.

---

## System Architecture

```mermaid
flowchart LR
    U[User Browser<br/>React + Vite + Bootstrap 5 + Recharts] -->|Axios + JWT| API[FastAPI REST Backend]

    subgraph Backend Services
        API --> Auth[JWT Auth & Bcrypt]
        API --> Matcher[Transparent Matcher<br/>Exact + Family + Cosine]
        API --> RAG[RAG Pipeline<br/>pypdf + Splitter + SentenceTransformers]
        API --> Graph[LangGraph 5-Agent StateGraph]
        API --> LLM[Configurable LLM Service<br/>Hugging Face / OpenAI-Compat]
    end

    RAG --> Chroma[(ChromaDB Persistent Vector Store)]
    Graph --> LLM
    Graph --> Matcher
    API --> PG[(PostgreSQL / SQLAlchemy ORM)]
```

---

## Repository Structure

```text
AI-Career-Intelligence/
├── backend/
│   ├── app/
│   │   ├── agents/          # LangGraph 5-agent workflow (career_graph.py)
│   │   ├── models/          # SQLAlchemy ORM tables (entities.py)
│   │   ├── rag/             # Embeddings & ChromaDB RAG pipeline
│   │   ├── routers/         # Modular FastAPI routers (auth, resumes, jobs, matching, rag, interviews, roadmap, agents, dashboard)
│   │   ├── schemas/         # Pydantic v2 schemas
│   │   ├── services/        # Configurable LLM client, transparent matcher, career AI services
│   │   ├── utils/           # JWT security, PDF parser, deterministic skill taxonomy, logging
│   │   ├── config.py        # Environment settings
│   │   ├── database.py      # SQLAlchemy engine & session management
│   │   └── main.py          # FastAPI entrypoint
│   ├── tests/
│   │   └── test_api.py      # Automated backend integration tests
│   ├── .env.example
│   ├── pytest.ini
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/      # ProtectedRoute, LoadingSpinner
│   │   ├── context/         # AuthContext, ToastContext
│   │   ├── layouts/         # Responsive Sidebar + Topbar DashboardLayout
│   │   ├── pages/           # Login, Register, Dashboard, ResumeAnalyzer, JobAnalyzer, Matcher, SkillGapRoadmap, RagChat, MockInterview, MultiAgent
│   │   ├── services/        # Axios instance + JWT interceptors
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── render.yaml              # Render Blueprint (API + Static Frontend + PostgreSQL + Persistent Disk)
├── .gitignore
└── README.md
```

---

## Database Schema (PostgreSQL)

Managed via SQLAlchemy ORM (`backend/app/models/entities.py`):

- `users` — Accounts, hashed passwords, target role, experience level
- `resumes` — Uploaded PDF metadata, extracted text, detected skills, education, projects
- `job_descriptions` — Target role, company, required/preferred skills, responsibilities, summary
- `resume_analyses` — AI-generated strengths, weaknesses, improvements, quality score
- `skill_gaps` — Transparent compatibility breakdown, matched/partial/missing skills
- `interviews` — Session config, question plan, active index, completion status, average score
- `interview_answers` — Per-question user responses, AI scores, feedback, improved answers
- `rag_documents` — Indexed PDF metadata and ChromaDB document IDs
- `chat_history` — Persistent RAG user & assistant messages with source citations
- `learning_roadmaps` — Weekly learning goals, project suggestions, task completion progress
- `agent_reports` — Consolidated outputs & execution trace from the 5-agent LangGraph workflow

---

## Local Setup Instructions

### 1. Prerequisites
- Python **3.11+** (verified on Python 3.14)
- Node.js **18+** & npm
- PostgreSQL **14+** (or SQLite for rapid local prototyping)
- A Hugging Face Inference token (`HF_API_TOKEN`) **or** any OpenAI-compatible open-source LLM API key (e.g., Groq, Together, OpenRouter, or local Ollama)

### 2. Backend Setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env`:
```env
SECRET_KEY=<generate-a-long-random-secret>
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/ai_career_intelligence
# Optional quick local DB if PostgreSQL is not running locally:
# DATABASE_URL=sqlite:///./storage/dev.db

LLM_PROVIDER=huggingface
HF_API_TOKEN=hf_your_token_here
HF_MODEL_ID=meta-llama/Llama-3.1-8B-Instruct
```

Start the FastAPI server:
```bash
uvicorn app.main:app --reload --port 8000
```
Interactive OpenAPI/Swagger documentation will be available at `http://localhost:8000/docs`.

### 3. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173` in your browser.

### 4. Running Automated Tests

```bash
cd backend
pytest -v
```

---

## REST API Reference

| Module | Endpoint | Method | Description |
| :--- | :--- | :--- | :--- |
| Health | `/api/health` | `GET` | Service & LLM configuration status |
| Auth | `/api/auth/register` | `POST` | Register user & issue JWT |
| Auth | `/api/auth/login` | `POST` | Authenticate & issue JWT |
| Auth | `/api/auth/me` | `GET` / `PATCH` | Current user profile |
| Dashboard | `/api/dashboard/overview` | `GET` | KPIs, match trends, milestones, activity |
| Resumes | `/api/resumes/upload` | `POST` | Upload & parse PDF resume |
| Resumes | `/api/resumes/{id}/analyze` | `POST` | Generate AI resume report |
| Jobs | `/api/jobs/analyze` | `POST` | Parse & save job description |
| Matching | `/api/matching/compare` | `POST` | Transparent Resume–JD compatibility score |
| RAG | `/api/rag/documents/upload` | `POST` | Chunk, embed & index PDF into ChromaDB |
| RAG | `/api/rag/chat` | `POST` | Grounded Q&A with source citations |
| Interviews | `/api/interviews/start` | `POST` | Start tailored mock interview |
| Interviews | `/api/interviews/{id}/answer` | `POST` | Submit & evaluate single answer |
| Roadmap | `/api/roadmap/generate` | `POST` | Generate weekly roadmap & projects |
| Roadmap | `/api/roadmap/{id}/progress` | `PATCH` | Update completed task checkboxes |
| Multi-Agent | `/api/agents/run` | `POST` | Execute 5-agent LangGraph pipeline |

---

## Deploying to Render

This repository includes a ready-to-use [`render.yaml`](render.yaml) Blueprint:

1. Push the repository to GitHub (ensure `.env` files are never committed).
2. In the **Render Dashboard**, choose **New → Blueprint** and connect your GitHub repository.
3. Render will provision:
   - **PostgreSQL database** (`ai-career-intelligence-db`)
   - **FastAPI Web Service** (`ai-career-intelligence-api`) with a **5 GB Persistent Disk** mounted at `/var/data` for uploaded PDFs and ChromaDB persistence
   - **Static Frontend Site** (`ai-career-intelligence-web`)
4. Configure the remaining secret environment variables in Render:
   - On `ai-career-intelligence-api`: set `HF_API_TOKEN` (or `LLM_PROVIDER=openai_compat` + `OPENAI_API_KEY` + `OPENAI_API_BASE` + `LLM_MODEL`) and `CORS_ORIGINS=https://<your-frontend-service>.onrender.com`
   - On `ai-career-intelligence-web`: set `VITE_API_BASE_URL=https://<your-api-service>.onrender.com/api`
5. Trigger deploy and verify `https://<your-api-service>.onrender.com/api/health`.

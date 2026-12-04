from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import init_db
from app.routers import (
    agents,
    assistant,
    auth,
    dashboard,
    interviews,
    jobs,
    matching,
    rag,
    resumes,
    roadmap,
)
from app.services.llm_service import LLMUnavailableError, llm_service
from app.utils.logging_config import setup_logging

settings = get_settings()
logger = setup_logging(debug=settings.DEBUG)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.ensure_directories()
    init_db()
    logger.info("AI Career Intelligence Assistant backend initialized.")
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "AI-powered Career Intelligence Platform featuring Resume Analysis, JD Parsing, "
        "Transparent Resume-JD Compatibility Scoring, Skill Gap Roadmaps, RAG PDF Chat, "
        "AI Mock Interviews, and LangGraph Multi-Agent Orchestration."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(LLMUnavailableError)
async def llm_unavailable_handler(_request: Request, exc: LLMUnavailableError):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled server exception: %s", exc)
    detail = f"Internal server error: {exc}" if settings.DEBUG else "Internal server error."
    return JSONResponse(status_code=500, content={"detail": detail})


@app.get("/api/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "llm": llm_service.get_status(),
    }


app.include_router(auth.router)
app.include_router(assistant.router)
app.include_router(dashboard.router)
app.include_router(resumes.router)
app.include_router(jobs.router)
app.include_router(matching.router)
app.include_router(rag.router)
app.include_router(interviews.router)
app.include_router(roadmap.router)
app.include_router(agents.router)

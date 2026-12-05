import os
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env file."""

    APP_NAME: str = "AI Career Intelligence Assistant"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "dev-insecure-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Database: defaults to PostgreSQL; normalize Render postgres:// URLs cleanly
    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/ai_career_intelligence"

    # Storage paths
    STORAGE_DIR: str = str(BASE_DIR / "storage")
    UPLOAD_DIR: str = str(BASE_DIR / "storage" / "uploads")
    CHROMA_PERSIST_DIR: str = str(BASE_DIR / "storage" / "chroma_db")

    # LLM configuration (provider-agnostic, configurable via env)
    LLM_PROVIDER: str = "huggingface"  # "huggingface" or "openai_compat"
    HF_API_TOKEN: str = ""
    HF_MODEL_ID: str = "meta-llama/Llama-3.1-8B-Instruct"
    HF_FALLBACK_MODELS: str = "Qwen/Qwen3-14B,meta-llama/Llama-3.2-3B-Instruct,microsoft/phi-4"
    LLM_TEMPERATURE: float = 0.3
    LLM_MAX_TOKENS: int = 4096
    LLM_TIMEOUT_SECONDS: int = 60

    OPENAI_API_BASE: str = "https://api.groq.com/openai/v1"
    OPENAI_API_KEY: str = ""
    LLM_MODEL: str = "llama-3.1-8b-instant"
    LLM_FALLBACK_MODELS: str = "openrouter/free,nvidia/nemotron-3.5-lightning:free"

    # Embeddings configuration
    EMBEDDING_MODEL_NAME: str = "sentence-transformers/all-MiniLM-L6-v2"
    EMBEDDING_PROVIDER: str = "local"  # "local" or "huggingface_api"

    # RAG chunking & retrieval
    RAG_CHUNK_SIZE: int = 800
    RAG_CHUNK_OVERLAP: int = 150
    RAG_TOP_K: int = 4

    # Email / SMTP / Resend configuration for OTP verification
    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = "onboarding@resend.dev"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_USE_TLS: bool = True
    OTP_EXPIRE_MINUTES: int = 10

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def normalized_database_url(self) -> str:
        url = self.DATABASE_URL.strip()
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+psycopg://", 1)
        elif url.startswith("postgresql://") and "+psycopg" not in url and "+psycopg2" not in url:
            url = url.replace("postgresql://", "postgresql+psycopg://", 1)
        elif url.startswith("sqlite:///./"):
            rel_path = url[len("sqlite:///./"):]
            abs_path = (BASE_DIR / rel_path).resolve()
            os.makedirs(abs_path.parent, exist_ok=True)
            url = f"sqlite:///{abs_path.as_posix()}"
        return url

    def _resolve_dir(self, value: str) -> str:
        p = Path(value)
        if not p.is_absolute():
            p = (BASE_DIR / p).resolve()
        return str(p)

    def ensure_directories(self) -> None:
        self.STORAGE_DIR = self._resolve_dir(self.STORAGE_DIR)
        self.UPLOAD_DIR = self._resolve_dir(self.UPLOAD_DIR)
        self.CHROMA_PERSIST_DIR = self._resolve_dir(self.CHROMA_PERSIST_DIR)
        os.makedirs(self.STORAGE_DIR, exist_ok=True)
        os.makedirs(self.UPLOAD_DIR, exist_ok=True)
        os.makedirs(self.CHROMA_PERSIST_DIR, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_directories()
    return settings

import json
import logging
import re
from typing import Any

from app.config import get_settings

logger = logging.getLogger(__name__)


class LLMUnavailableError(Exception):
    """Raised when the configured LLM provider is missing credentials or unreachable."""


class LLMService:
    """Provider-agnostic LangChain LLM client supporting Hugging Face and OpenAI-compatible open-source endpoints."""

    def __init__(self) -> None:
        self.settings = get_settings()

    def get_active_model_label(self) -> str:
        provider = self.settings.LLM_PROVIDER.lower()
        if provider == "openai_compat":
            return f"openai_compat:{self.settings.LLM_MODEL}"
        return f"huggingface:{self.settings.HF_MODEL_ID}"

    def is_configured(self) -> bool:
        provider = self.settings.LLM_PROVIDER.lower()
        if provider == "openai_compat":
            return bool(self.settings.OPENAI_API_KEY.strip() or "localhost" in self.settings.OPENAI_API_BASE)
        return bool(
            self.settings.HF_API_TOKEN.strip()
            and self.settings.HF_API_TOKEN.strip() != "your_huggingface_api_token_here"
        )

    def get_status(self) -> dict[str, Any]:
        return {
            "provider": self.settings.LLM_PROVIDER,
            "model": (
                self.settings.LLM_MODEL
                if self.settings.LLM_PROVIDER.lower() == "openai_compat"
                else self.settings.HF_MODEL_ID
            ),
            "configured": self.is_configured(),
            "embedding_model": self.settings.EMBEDDING_MODEL_NAME,
            "embedding_provider": self.settings.EMBEDDING_PROVIDER,
        }

    def _build_chat_model(
        self,
        temperature: float | None = None,
        max_tokens: int | None = None,
        hf_model_override: str | None = None,
        compat_model_override: str | None = None,
    ):
        provider = self.settings.LLM_PROVIDER.lower()
        temp = self.settings.LLM_TEMPERATURE if temperature is None else temperature
        tokens = self.settings.LLM_MAX_TOKENS if max_tokens is None else max_tokens

        if provider == "openai_compat":
            from langchain_openai import ChatOpenAI

            api_key = self.settings.OPENAI_API_KEY.strip()
            if not api_key and "localhost" not in self.settings.OPENAI_API_BASE:
                raise LLMUnavailableError(
                    "OPENAI_API_KEY is not configured in backend/.env for LLM_PROVIDER=openai_compat."
                )
            model_name = compat_model_override or self.settings.LLM_MODEL
            kwargs: dict[str, Any] = {
                "model": model_name,
                "openai_api_key": api_key or "local-ollama",
                "openai_api_base": self.settings.OPENAI_API_BASE,
                "temperature": temp,
                "max_tokens": tokens,
                "timeout": self.settings.LLM_TIMEOUT_SECONDS,
            }
            if "openrouter.ai" in self.settings.OPENAI_API_BASE.lower():
                # Disable hidden reasoning tokens on OpenRouter so models return full content fast
                kwargs["extra_body"] = {"reasoning": {"enabled": False}}
            return ChatOpenAI(**kwargs)

        if provider == "huggingface":
            from langchain_huggingface import ChatHuggingFace, HuggingFaceEndpoint

            token = self.settings.HF_API_TOKEN.strip()
            if not token or token == "your_huggingface_api_token_here":
                raise LLMUnavailableError(
                    "HF_API_TOKEN is not configured. Set a valid Hugging Face Inference token in backend/.env "
                    "or switch LLM_PROVIDER=openai_compat with a compatible open-source LLM endpoint."
                )
            repo_id = hf_model_override or self.settings.HF_MODEL_ID
            llm = HuggingFaceEndpoint(
                repo_id=repo_id,
                task="conversational",
                max_new_tokens=tokens,
                temperature=max(temp, 0.01),
                timeout=self.settings.LLM_TIMEOUT_SECONDS,
                huggingfacehub_api_token=token,
            )
            return ChatHuggingFace(llm=llm)

        raise LLMUnavailableError(
            f"Unsupported LLM_PROVIDER '{self.settings.LLM_PROVIDER}'. Use 'huggingface' or 'openai_compat'."
        )

    def _hf_candidate_models(self) -> list[str]:
        candidates = [self.settings.HF_MODEL_ID.strip()]
        for m in self.settings.HF_FALLBACK_MODELS.split(","):
            cleaned = m.strip()
            if cleaned and cleaned not in candidates:
                candidates.append(cleaned)
        return [c for c in candidates if c]

    def _compat_candidate_models(self) -> list[str]:
        candidates = [self.settings.LLM_MODEL.strip()]
        if "openrouter.ai" in self.settings.OPENAI_API_BASE.lower():
            for m in self.settings.LLM_FALLBACK_MODELS.split(","):
                cleaned = m.strip()
                if cleaned and cleaned not in candidates:
                    candidates.append(cleaned)
        return [c for c in candidates if c]

    def invoke_text(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> tuple[str, str]:
        """Call the configured LLM and return (response_text, model_label)."""
        from langchain_core.messages import HumanMessage, SystemMessage

        messages = [
            SystemMessage(content=system_prompt),
            HumanMessage(content=user_prompt),
        ]

        if self.settings.LLM_PROVIDER.lower() != "huggingface":
            last_exc: Exception | None = None
            for candidate_model in self._compat_candidate_models():
                chat_model = self._build_chat_model(
                    temperature=temperature,
                    max_tokens=max_tokens,
                    compat_model_override=candidate_model,
                )
                try:
                    response = chat_model.invoke(messages)
                    content = response.content if isinstance(response.content, str) else str(response.content)
                    content = content.strip()
                    if not content:
                        logger.warning(
                            "OpenAI-compat model '%s' returned empty content; trying fallback.",
                            candidate_model,
                        )
                        last_exc = LLMUnavailableError(f"Empty response from {candidate_model}.")
                        continue
                    return content, f"openai_compat:{candidate_model}"
                except LLMUnavailableError:
                    raise
                except Exception as exc:
                    last_exc = exc
                    err_lower = str(exc).lower()
                    if any(marker in err_lower for marker in ("401", "invalid api key", "incorrect api key", "unauthorized")):
                        logger.exception("LLM authentication failed: %s", exc)
                        raise LLMUnavailableError(
                            f"LLM authentication error (openai_compat:{candidate_model}): {exc}"
                        ) from exc
                    logger.warning(
                        "OpenAI-compat model '%s' failed (%s); trying next fallback.",
                        candidate_model,
                        str(exc)[:180],
                    )
                    continue

            raise LLMUnavailableError(
                f"LLM service error (openai_compat:{self.settings.LLM_MODEL}): {last_exc}"
            )

        last_exc: Exception | None = None
        for candidate_model in self._hf_candidate_models():
            chat_model = self._build_chat_model(
                temperature=temperature,
                max_tokens=max_tokens,
                hf_model_override=candidate_model,
            )
            try:
                response = chat_model.invoke(messages)
                content = response.content if isinstance(response.content, str) else str(response.content)
                content = content.strip()
                if not content:
                    raise LLMUnavailableError("LLM returned an empty response.")
                return content, f"huggingface:{candidate_model}"
            except LLMUnavailableError:
                raise
            except Exception as exc:
                err_str = str(exc)
                last_exc = exc
                err_lower = err_str.lower()
                if any(
                    marker in err_lower
                    for marker in (
                        "model_not_supported",
                        "not supported by any provider",
                        "gated",
                        "not found",
                    )
                ):
                    logger.warning(
                        "Hugging Face model '%s' unavailable for enabled providers (%s); trying next fallback.",
                        candidate_model,
                        err_str[:160],
                    )
                    continue
                if "402" in err_lower or "payment required" in err_lower or "pre-paid credits" in err_lower:
                    raise LLMUnavailableError(
                        "Hugging Face Inference Providers returned 402 Payment Required (free monthly HF credits exhausted). "
                        "Either add HF credits/PRO, or switch LLM_PROVIDER=openai_compat in backend/.env using a free-tier "
                        "Groq API key (https://console.groq.com), OpenRouter free model, or local Ollama (http://localhost:11434/v1)."
                    ) from exc
                logger.exception("LLM invocation failed on %s: %s", candidate_model, exc)
                raise LLMUnavailableError(
                    f"LLM service error (huggingface:{candidate_model}): {exc}"
                ) from exc

        raise LLMUnavailableError(
            f"No configured Hugging Face model is supported by your enabled inference providers "
            f"(tried: {', '.join(self._hf_candidate_models())}). Last error: {last_exc}. "
            "Check https://huggingface.co/settings/inference-providers or switch LLM_PROVIDER=openai_compat."
        )

    @staticmethod
    def _extract_json_block(raw_text: str) -> dict[str, Any]:
        cleaned = raw_text.strip()
        fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
        if fence_match:
            cleaned = fence_match.group(1).strip()

        try:
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

        brace_match = re.search(r"\{[\s\S]*\}", cleaned)
        if brace_match:
            parsed = json.loads(brace_match.group(0))
            if isinstance(parsed, dict):
                return parsed

        raise ValueError("Response did not contain a valid JSON object.")

    def invoke_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None = 0.2,
        max_tokens: int | None = None,
    ) -> tuple[dict[str, Any], str]:
        """Invoke the LLM and parse a strict JSON object response, retrying once on formatting issues."""
        strict_system = (
            f"{system_prompt}\n\n"
            "CRITICAL: Respond ONLY with a valid JSON object. Do not include markdown prose outside JSON."
        )
        raw, model_label = self.invoke_text(
            strict_system,
            user_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        try:
            return self._extract_json_block(raw), model_label
        except Exception as first_err:
            logger.warning("First JSON parse attempt failed (%s); retrying with repair prompt.", first_err)
            repair_prompt = (
                "Convert the following content into a single valid JSON object matching the requested schema. "
                "Output ONLY valid JSON:\n\n"
                f"{raw}"
            )
            repaired_raw, model_label = self.invoke_text(
                "You are a strict JSON formatter. Output only valid JSON.",
                repair_prompt,
                temperature=0.05,
                max_tokens=max_tokens,
            )
            try:
                return self._extract_json_block(repaired_raw), model_label
            except Exception as second_err:
                raise LLMUnavailableError(
                    f"LLM failed to produce valid JSON output: {second_err}"
                ) from second_err


llm_service = LLMService()

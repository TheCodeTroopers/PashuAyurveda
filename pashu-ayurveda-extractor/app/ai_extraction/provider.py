from typing import Any, Callable, Protocol
import httpx

from app.ai_extraction.prompt import SYSTEM_PROMPT, build_user_prompt
from app.ai_extraction.schemas import AIExtractionRequest
from app.config import Settings


class AIExtractionError(Exception):
    def __init__(
        self,
        message: str,
        *,
        code: str = "AI_EXTRACTION_ERROR",
        stage: str = "extracting",
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.stage = stage
        self.retryable = retryable


class AIProviderNotConfiguredError(AIExtractionError):
    """Raised explicitly when no LLM provider/credentials are configured."""

    def __init__(self, message: str) -> None:
        super().__init__(
            message,
            code="AI_PROVIDER_NOT_CONFIGURED",
            stage="extracting",
            retryable=False,
        )


class TransientAIProviderError(AIExtractionError):
    """Retryable HTTP/timeout/rate-limit error from LLM provider."""

    def __init__(self, message: str, *, code: str = "AI_PROVIDER_TRANSIENT") -> None:
        super().__init__(
            message,
            code=code,
            stage="extracting",
            retryable=True,
        )


class MalformedModelOutputError(AIExtractionError):
    """Raised when model output is not valid JSON or violates the strict schema."""

    def __init__(self, message: str, *, code: str = "MALFORMED_MODEL_OUTPUT") -> None:
        super().__init__(
            message,
            code=code,
            stage="validating",
            retryable=False,
        )


class LLMProvider(Protocol):
    provider_name: str
    model_name: str

    def extract_batch_raw(
        self, request: AIExtractionRequest
    ) -> tuple[str, dict[str, Any]]: ...


class MockLLMProvider:
    """Deterministic mock provider for automated tests (never used implicitly in prod)."""

    provider_name = "mock"

    def __init__(
        self,
        *,
        model_name: str = "mock-stage5a-v1",
        handler: Callable[[AIExtractionRequest], str] | None = None,
    ) -> None:
        self.model_name = model_name
        self._handler = handler
        self.calls: list[AIExtractionRequest] = []

    def extract_batch_raw(
        self, request: AIExtractionRequest
    ) -> tuple[str, dict[str, Any]]:
        self.calls.append(request)
        if self._handler is not None:
            raw_text = self._handler(request)
            return raw_text, {"mock": True, "batch_index": request.batch_index}
        return '{"proposals": []}', {"mock": True, "batch_index": request.batch_index}


class OpenAICompatibleProvider:
    """Vendor-neutral OpenAI-compatible Chat Completions JSON extractor."""

    provider_name = "openai_compatible"

    def __init__(
        self,
        *,
        api_key: str,
        model_name: str,
        base_url: str = "https://api.openai.com/v1",
        temperature: float = 0.0,
        timeout_seconds: int = 60,
    ) -> None:
        self._api_key = api_key
        self.model_name = model_name
        self._base_url = base_url.rstrip("/")
        self._temperature = temperature
        self._timeout = timeout_seconds

    def extract_batch_raw(
        self, request: AIExtractionRequest
    ) -> tuple[str, dict[str, Any]]:
        url = f"{self._base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model_name,
            "temperature": self._temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": build_user_prompt(request)},
            ],
        }

        try:
            with httpx.Client(timeout=self._timeout) as client:
                resp = client.post(url, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            raise TransientAIProviderError(
                f"LLM provider network/timeout error: {exc}",
                code="AI_PROVIDER_TIMEOUT",
            ) from exc

        if resp.status_code in {408, 429, 500, 502, 503, 504}:
            raise TransientAIProviderError(
                f"LLM provider temporary HTTP {resp.status_code} response.",
                code=f"AI_HTTP_{resp.status_code}",
            )
        if resp.status_code in {401, 403}:
            raise AIExtractionError(
                "LLM provider rejected credentials.",
                code="AI_PROVIDER_AUTH_ERROR",
                stage="extracting",
                retryable=False,
            )
        if resp.status_code >= 400:
            raise AIExtractionError(
                f"LLM provider HTTP {resp.status_code} error.",
                code=f"AI_HTTP_{resp.status_code}",
                stage="extracting",
                retryable=False,
            )

        data = resp.json()
        try:
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise MalformedModelOutputError(
                "OpenAI-compatible response missing choices[0].message.content."
            ) from exc

        if not isinstance(content, str):
            raise MalformedModelOutputError("Model response content must be a JSON string.")
        return content, dict(data.get("usage") or {})


class GeminiProvider:
    """Google Gemini REST API JSON extractor using x-goog-api-key header."""

    provider_name = "gemini"

    def __init__(
        self,
        *,
        api_key: str,
        model_name: str,
        temperature: float = 0.0,
        timeout_seconds: int = 60,
    ) -> None:
        self._api_key = api_key
        self.model_name = model_name
        self._temperature = temperature
        self._timeout = timeout_seconds

    def extract_batch_raw(
        self, request: AIExtractionRequest
    ) -> tuple[str, dict[str, Any]]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model_name}:generateContent"
        headers = {
            "x-goog-api-key": self._api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": [
                {"role": "user", "parts": [{"text": build_user_prompt(request)}]}
            ],
            "generationConfig": {
                "temperature": self._temperature,
                "responseMimeType": "application/json",
            },
        }

        try:
            with httpx.Client(timeout=self._timeout) as client:
                resp = client.post(url, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            raise TransientAIProviderError(
                f"Gemini API network/timeout error: {exc}",
                code="AI_PROVIDER_TIMEOUT",
            ) from exc

        if resp.status_code in {408, 429, 500, 502, 503, 504}:
            raise TransientAIProviderError(
                f"Gemini API temporary HTTP {resp.status_code} response.",
                code=f"AI_HTTP_{resp.status_code}",
            )
        if resp.status_code in {401, 403}:
            raise AIExtractionError(
                "Gemini API rejected credentials.",
                code="AI_PROVIDER_AUTH_ERROR",
                stage="extracting",
                retryable=False,
            )
        if resp.status_code >= 400:
            raise AIExtractionError(
                f"Gemini API HTTP {resp.status_code} error.",
                code=f"AI_HTTP_{resp.status_code}",
                stage="extracting",
                retryable=False,
            )

        data = resp.json()
        try:
            content = data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError) as exc:
            raise MalformedModelOutputError(
                "Gemini response missing candidates[0].content.parts[0].text."
            ) from exc

        if not isinstance(content, str):
            raise MalformedModelOutputError("Gemini response part text must be a string.")
        return content, dict(data.get("usageMetadata") or {})


def build_llm_provider(settings: Settings) -> LLMProvider:
    """Resolve explicit LLM provider config; never falls back silently to a vendor or mock."""
    provider = settings.AI_EXTRACTOR_PROVIDER.strip().lower()
    if not provider or provider == "unconfigured":
        raise AIProviderNotConfiguredError(
            "AI_EXTRACTOR_PROVIDER is unconfigured. Configure AI_EXTRACTOR_PROVIDER ('openai_compatible' or 'gemini'), AI_MODEL, and AI_API_KEY in the extractor service environment."
        )

    if provider == "mock":
        return MockLLMProvider(model_name=settings.AI_MODEL.strip() or "mock-stage5a-v1")

    if provider == "openai_compatible":
        if not settings.is_ai_provider_configured():
            raise AIProviderNotConfiguredError(
                "openai_compatible provider requires valid AI_API_KEY and AI_MODEL."
            )
        return OpenAICompatibleProvider(
            api_key=settings.resolved_ai_api_key(),
            model_name=settings.AI_MODEL.strip(),
            base_url=settings.AI_BASE_URL.strip() or "https://api.openai.com/v1",
            temperature=settings.AI_TEMPERATURE,
            timeout_seconds=settings.AI_REQUEST_TIMEOUT_SECONDS,
        )

    if provider == "gemini":
        if not settings.is_ai_provider_configured():
            raise AIProviderNotConfiguredError(
                "gemini provider requires valid AI_API_KEY (or GEMINI_API_KEY) and AI_MODEL."
            )
        return GeminiProvider(
            api_key=settings.resolved_ai_api_key(),
            model_name=settings.AI_MODEL.strip(),
            temperature=settings.AI_TEMPERATURE,
            timeout_seconds=settings.AI_REQUEST_TIMEOUT_SECONDS,
        )

    raise AIProviderNotConfiguredError(
        f"Unsupported AI_EXTRACTOR_PROVIDER '{settings.AI_EXTRACTOR_PROVIDER}'. Supported: openai_compatible, gemini, mock."
    )

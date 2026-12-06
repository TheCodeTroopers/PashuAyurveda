import logging
import re
import threading
import time
from typing import Any, Callable, Protocol
import httpx

from app.ai_extraction.prompt import SYSTEM_PROMPT, build_user_prompt
from app.ai_extraction.schemas import AIExtractionRequest
from app.config import Settings

logger = logging.getLogger("pashu_extractor.ai_provider")

TRANSIENT_HTTP_STATUS_CODES = {408, 429, 500, 502, 503, 504}


class _RequestPacer:
    """Thread-safe minimum-interval pacer so free-tier LLM endpoints aren't burst-throttled."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._next_allowed_at = 0.0

    def wait_for_slot(
        self,
        min_interval_seconds: float,
        *,
        sleep_fn: Callable[[float], None] = time.sleep,
        monotonic_fn: Callable[[], float] = time.monotonic,
    ) -> None:
        if min_interval_seconds <= 0:
            return
        with self._lock:
            now = monotonic_fn()
            wait_seconds = self._next_allowed_at - now
            if wait_seconds > 0:
                sleep_fn(wait_seconds)
                now = monotonic_fn()
            self._next_allowed_at = now + min_interval_seconds


_SHARED_LLM_PACER = _RequestPacer()


def _parse_retry_after_seconds(resp: httpx.Response, default_delay: float) -> float:
    raw = (resp.headers.get("Retry-After") or "").strip()
    if raw:
        try:
            parsed = float(raw)
            if parsed > 0:
                return min(parsed + 1.0, 65.0)
        except ValueError:
            pass

    try:
        body_text = resp.text or ""
        m = re.search(r'"retryDelay"\s*:\s*"([0-9]+(?:\.[0-9]+)?)s"', body_text)
        if m:
            return min(float(m.group(1)) + 1.0, 65.0)
        m2 = re.search(r'Please retry in ([0-9]+(?:\.[0-9]+)?)s', body_text)
        if m2:
            return min(float(m2.group(1)) + 1.0, 65.0)
    except Exception:
        pass

    return min(default_delay, 65.0)


def _extract_provider_error_summary(resp: httpx.Response) -> str:
    try:
        payload = resp.json()
        err = payload.get("error") if isinstance(payload, dict) else None
        if isinstance(err, dict) and isinstance(err.get("message"), str):
            return err["message"].strip()[:220]
    except Exception:
        pass
    return ""


def post_json_with_pacing_and_backoff(
    *,
    provider_label: str,
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
    timeout_seconds: int,
    min_interval_seconds: float = 6.5,
    max_retries: int = 4,
    base_backoff_seconds: float = 15.0,
    pacer: _RequestPacer | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
    post_fn: Callable[..., httpx.Response] | None = None,
) -> dict[str, Any]:
    """Post JSON to an LLM endpoint with minimum-interval pacing and 429/5xx backoff."""
    active_pacer = pacer or _SHARED_LLM_PACER

    for attempt in range(max_retries + 1):
        active_pacer.wait_for_slot(min_interval_seconds, sleep_fn=sleep_fn)
        try:
            if post_fn is not None:
                resp = post_fn(url, headers=headers, json=payload, timeout=timeout_seconds)
            else:
                with httpx.Client(timeout=timeout_seconds) as client:
                    resp = client.post(url, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            if attempt < max_retries:
                delay = min(base_backoff_seconds * (2**attempt), 60.0)
                logger.warning(
                    "%s network/timeout error (%s); retrying in %.1fs (attempt %d/%d)",
                    provider_label,
                    exc,
                    delay,
                    attempt + 1,
                    max_retries,
                )
                sleep_fn(delay)
                continue
            raise TransientAIProviderError(
                f"{provider_label} network/timeout error: {exc}",
                code="AI_PROVIDER_TIMEOUT",
            ) from exc

        if resp.status_code in TRANSIENT_HTTP_STATUS_CODES:
            err_summary = _extract_provider_error_summary(resp)
            if attempt < max_retries:
                default_delay = base_backoff_seconds * (2**attempt)
                delay = _parse_retry_after_seconds(resp, default_delay)
                logger.warning(
                    "%s temporary HTTP %d (%s); backing off %.1fs (attempt %d/%d)",
                    provider_label,
                    resp.status_code,
                    err_summary or "no detail",
                    delay,
                    attempt + 1,
                    max_retries,
                )
                sleep_fn(delay)
                continue
            detail_suffix = f" ({err_summary})" if err_summary else ""
            raise TransientAIProviderError(
                f"{provider_label} temporary HTTP {resp.status_code} response{detail_suffix}.",
                code=f"AI_HTTP_{resp.status_code}",
            )

        if resp.status_code in {401, 403}:
            raise AIExtractionError(
                f"{provider_label} rejected credentials.",
                code="AI_PROVIDER_AUTH_ERROR",
                stage="extracting",
                retryable=False,
            )

        if resp.status_code >= 400:
            raise AIExtractionError(
                f"{provider_label} HTTP {resp.status_code} error.",
                code=f"AI_HTTP_{resp.status_code}",
                stage="extracting",
                retryable=False,
            )

        return resp.json()

    raise TransientAIProviderError(
        f"{provider_label} exhausted temporary retries.",
        code="AI_PROVIDER_RETRY_EXHAUSTED",
    )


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
        min_interval_seconds: float = 6.5,
        max_retries: int = 4,
    ) -> None:
        self._api_key = api_key
        self.model_name = model_name
        self._base_url = base_url.rstrip("/")
        self._temperature = temperature
        self._timeout = timeout_seconds
        self._min_interval_seconds = min_interval_seconds
        self._max_retries = max_retries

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

        data = post_json_with_pacing_and_backoff(
            provider_label="LLM provider",
            url=url,
            headers=headers,
            payload=payload,
            timeout_seconds=self._timeout,
            min_interval_seconds=self._min_interval_seconds,
            max_retries=self._max_retries,
        )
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
        min_interval_seconds: float = 6.5,
        max_retries: int = 4,
    ) -> None:
        self._api_key = api_key
        self.model_name = model_name
        self._temperature = temperature
        self._timeout = timeout_seconds
        self._min_interval_seconds = min_interval_seconds
        self._max_retries = max_retries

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

        data = post_json_with_pacing_and_backoff(
            provider_label="Gemini API",
            url=url,
            headers=headers,
            payload=payload,
            timeout_seconds=self._timeout,
            min_interval_seconds=self._min_interval_seconds,
            max_retries=self._max_retries,
        )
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
            min_interval_seconds=settings.AI_MIN_REQUEST_INTERVAL_SECONDS,
            max_retries=settings.AI_RATE_LIMIT_MAX_RETRIES,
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
            min_interval_seconds=settings.AI_MIN_REQUEST_INTERVAL_SECONDS,
            max_retries=settings.AI_RATE_LIMIT_MAX_RETRIES,
        )

    raise AIProviderNotConfiguredError(
        f"Unsupported AI_EXTRACTOR_PROVIDER '{settings.AI_EXTRACTOR_PROVIDER}'. Supported: openai_compatible, gemini, mock."
    )

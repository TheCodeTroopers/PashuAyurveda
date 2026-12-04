from supabase import Client, create_client
from app.config import Settings


def create_supabase_service_client(settings: Settings) -> Client:
    if not settings.is_supabase_configured():
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured."
        )
    return create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)

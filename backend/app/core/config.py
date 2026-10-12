from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Only meant for local development. Settings refuse to load with it anywhere else.
DEV_SECRET_KEY = "dev-only-secret-key-change-me-0123456789abcdef"
DEVELOPMENT_ENVIRONMENT = "development"


class InsecureSettingsError(RuntimeError):
    """Raised when a non development environment runs with development defaults.

    Deliberately not a pydantic validation error: those echo the input values,
    which would print (part of) a real SECRET_KEY into the startup logs.
    """


class Settings(BaseSettings):
    """Application settings loaded from environment variables.

    Values can also come from ``backend/.env`` (see ``backend/.env.example``) when
    the API runs outside Docker, since the file is resolved from the working
    directory.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "MediTrace API"
    api_v1_prefix: str = "/api/v1"

    # Anything other than "development" turns on ``check_environment_safety``.
    environment: str = DEVELOPMENT_ENVIRONMENT

    database_url: str = Field(
        default="postgresql+asyncpg://postgres:postgrespassword@localhost:5432/meditrace_db"
    )

    secret_key: str = Field(default=DEV_SECRET_KEY, min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    # Expired refresh tokens are kept this many days before being purged, so a
    # late replay of a rotated token is still recognised as reuse for a while.
    refresh_token_retention_days: int = Field(default=7, ge=0)
    # Audit events (logins and changes to the account) are deleted after this many
    # days. Keep it in line with what the privacy notice tells the user.
    audit_retention_days: int = Field(default=365, ge=1)

    refresh_cookie_name: str = "meditrace_refresh"
    refresh_cookie_secure: bool = False
    refresh_cookie_samesite: Literal["lax", "strict", "none"] = "strict"

    cors_origins: list[str] = Field(default=["http://localhost:5173"])

    # In-memory rate limiting of the auth endpoints (see app/core/rate_limit.py).
    rate_limit_enabled: bool = True
    login_rate_limit: int = Field(default=5, ge=1)
    login_rate_window_seconds: int = Field(default=60, ge=1)
    register_rate_limit: int = Field(default=5, ge=1)
    register_rate_window_seconds: int = Field(default=600, ge=1)
    refresh_rate_limit: int = Field(default=30, ge=1)
    refresh_rate_window_seconds: int = Field(default=60, ge=1)

    @property
    def is_development(self) -> bool:
        return self.environment.strip().lower() == DEVELOPMENT_ENVIRONMENT

    @property
    def refresh_cookie_path(self) -> str:
        """Narrow the refresh cookie to the auth routes, wherever the API is mounted."""
        return f"{self.api_v1_prefix.rstrip('/')}/auth"

    def check_environment_safety(self) -> None:
        """Refuse to start outside development with the development shortcuts on.

        The development key is public (it is in the repository) and a refresh
        cookie without ``Secure`` travels over plain http, so either one in a
        deployed environment exposes every session. The message names the
        variables, never their values.

        Raises:
            InsecureSettingsError: listing every problem found.
        """
        if self.is_development:
            return

        problems: list[str] = []
        if self.secret_key == DEV_SECRET_KEY:
            problems.append("SECRET_KEY still has the development default")
        if not self.refresh_cookie_secure:
            problems.append("REFRESH_COOKIE_SECURE must be true")
        if problems:
            raise InsecureSettingsError(
                f"Refusing to start with ENVIRONMENT={self.environment!r}: "
                + "; ".join(problems)
                + "."
            )


@lru_cache
def get_settings() -> Settings:
    """Load the settings once and refuse insecure ones.

    Every module reads the settings through here at import time, so the API does
    not start at all with an insecure configuration.
    """
    settings = Settings()
    settings.check_environment_safety()
    return settings

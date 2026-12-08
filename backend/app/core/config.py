from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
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

    @field_validator("database_url")
    @classmethod
    def use_the_asyncpg_driver(cls, value: str) -> str:
        """Accept the plain URL that hosted databases hand out (Render, Heroku, …).

        Those come as ``postgres://`` or ``postgresql://``, which SQLAlchemy opens
        with psycopg2. The app only ships asyncpg, so the driver is added here; a
        URL that already names a driver is left as it is.
        """
        for scheme in ("postgres://", "postgresql://"):
            if value.startswith(scheme):
                return "postgresql+asyncpg://" + value.removeprefix(scheme)
        return value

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
    # All the logins of one address, whatever the account: trying one password
    # against many accounts. High enough for a shared network.
    login_ip_rate_limit: int = Field(default=30, ge=1)
    login_ip_rate_window_seconds: int = Field(default=60, ge=1)
    register_rate_limit: int = Field(default=5, ge=1)
    register_rate_window_seconds: int = Field(default=600, ge=1)
    refresh_rate_limit: int = Field(default=30, ge=1)
    refresh_rate_window_seconds: int = Field(default=60, ge=1)
    # Photo reading is CPU-bound: a per-user cap keeps one account from hogging OCR.
    ocr_rate_limit: int = Field(default=10, ge=1)
    ocr_rate_window_seconds: int = Field(default=60, ge=1)

    # Where the person opens the app: links in the reminders point here.
    frontend_url: str = "http://localhost:5173"

    # Dose reminders (HU11). The scheduler checks for due doses every
    # ``reminder_check_seconds``; a dose more than ``reminder_grace_minutes`` late
    # (the server was down) is not reminded any more, so a restart does not send
    # a burst of stale reminders.
    reminders_enabled: bool = True
    reminder_check_seconds: int = Field(default=30, ge=5)
    reminder_grace_minutes: int = Field(default=30, ge=1)
    reminder_test_rate_limit: int = Field(default=3, ge=1)
    reminder_test_rate_window_seconds: int = Field(default=600, ge=1)
    # The link that confirms the mailbox of the email reminders goes to an address
    # the person types, so each account can ask for at most this many per window.
    reminder_email_confirmation_rate_limit: int = Field(default=3, ge=1)
    reminder_email_confirmation_rate_window_seconds: int = Field(default=3600, ge=1)

    # Caregiver invitations (HU21) send an email to an address the person types,
    # so each account can send at most this many per window.
    caregiver_invite_rate_limit: int = Field(default=10, ge=1)
    caregiver_invite_rate_window_seconds: int = Field(default=3600, ge=1)
    # Alerts to the caregiver (HU24): a dose still unregistered
    # ``caregiver_alert_after_minutes`` after it was due. One more than
    # ``caregiver_alert_grace_minutes`` late (the server was down, or the patient
    # shared the alerts just now) is not alerted any more: it would be old news.
    caregiver_alert_after_minutes: int = Field(default=60, ge=1)
    caregiver_alert_grace_minutes: int = Field(default=120, ge=1)

    # Web Push (VAPID). Without both keys the browser notifications are reported
    # as unavailable. Generate them with ``python scripts/generate_vapid_keys.py``.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    # Contact of the sender for the push services: a mailto: or https: URL.
    vapid_subject: str = "mailto:recordatorios@meditrace.example"

    # Outgoing email (SMTP). Without ``smtp_host`` the email reminders are reported
    # as unavailable. ``smtp_security``: ``starttls`` (port 587), ``ssl`` (port
    # 465) or ``none`` (a local test server only).
    smtp_host: str = ""
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_security: Literal["starttls", "ssl", "none"] = "starttls"
    smtp_timeout_seconds: int = Field(default=20, ge=1)
    mail_from: str = ""

    @property
    def push_configured(self) -> bool:
        return bool(self.vapid_public_key and self.vapid_private_key)

    @property
    def email_configured(self) -> bool:
        return bool(self.smtp_host and (self.mail_from or self.smtp_username))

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
        # Reminder emails carry the name of a medication: never in clear text.
        if self.smtp_host and self.smtp_security == "none":
            problems.append("SMTP_SECURITY must be starttls or ssl")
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

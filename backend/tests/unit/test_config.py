import pytest

from app.core.config import DEV_SECRET_KEY, InsecureSettingsError, Settings, get_settings

STRONG_KEY = "synthetic-production-key-0123456789abcdef-0123456789"


def _settings(**values: object) -> Settings:
    # ``_env_file=None`` keeps a local backend/.env out of the test.
    return Settings(_env_file=None, **values)


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests build Settings from explicit values: variables of the machine or of
    the container (a SECRET_KEY of your own, ENVIRONMENT…) must not leak in."""
    for name in Settings.model_fields:
        monkeypatch.delenv(name.upper(), raising=False)


def test_development_is_the_default_and_accepts_the_dev_shortcuts() -> None:
    settings = _settings()

    settings.check_environment_safety()
    assert settings.environment == "development"
    assert settings.secret_key == DEV_SECRET_KEY
    assert settings.refresh_cookie_secure is False


@pytest.mark.parametrize("environment", ["production", "staging", "test"])
def test_refuses_the_development_key_outside_development(environment: str) -> None:
    settings = _settings(environment=environment, refresh_cookie_secure=True)

    with pytest.raises(InsecureSettingsError, match="SECRET_KEY"):
        settings.check_environment_safety()


def test_refuses_an_insecure_refresh_cookie_outside_development() -> None:
    settings = _settings(
        environment="production", secret_key=STRONG_KEY, refresh_cookie_secure=False
    )

    with pytest.raises(InsecureSettingsError, match="REFRESH_COOKIE_SECURE") as error:
        settings.check_environment_safety()

    # The message names the variable, never the secret itself.
    assert STRONG_KEY not in str(error.value)
    assert STRONG_KEY[-8:] not in str(error.value)


def test_reports_every_problem_at_once() -> None:
    with pytest.raises(InsecureSettingsError) as error:
        _settings(environment="production").check_environment_safety()

    assert "SECRET_KEY" in str(error.value)
    assert "REFRESH_COOKIE_SECURE" in str(error.value)


def test_accepts_a_hardened_production_configuration() -> None:
    settings = _settings(
        environment="production", secret_key=STRONG_KEY, refresh_cookie_secure=True
    )

    settings.check_environment_safety()
    assert settings.is_development is False


def test_refuses_reminder_emails_in_clear_text_outside_development() -> None:
    settings = _settings(
        environment="production",
        secret_key=STRONG_KEY,
        refresh_cookie_secure=True,
        smtp_host="smtp.example.com",
        smtp_security="none",
    )

    with pytest.raises(InsecureSettingsError, match="SMTP_SECURITY"):
        settings.check_environment_safety()


def test_reminder_channels_need_their_settings() -> None:
    assert _settings().push_configured is False
    assert _settings().email_configured is False
    assert _settings(vapid_public_key="pub", vapid_private_key="priv").push_configured is True
    assert _settings(smtp_host="smtp.example.com", mail_from="a@example.com").email_configured


def test_environment_name_is_compared_without_case_or_spaces() -> None:
    assert _settings(environment=" Development ").is_development is True


def test_the_app_settings_refuse_to_load_with_insecure_environment_variables(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """get_settings() is what every module calls at import, so startup stops here."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("SECRET_KEY", STRONG_KEY)
    monkeypatch.setenv("REFRESH_COOKIE_SECURE", "false")

    with pytest.raises(InsecureSettingsError):
        get_settings.__wrapped__()


@pytest.mark.parametrize(
    ("prefix", "expected"),
    [("/api/v1", "/api/v1/auth"), ("/api/v2/", "/api/v2/auth"), ("", "/auth")],
)
def test_refresh_cookie_path_follows_the_api_prefix(prefix: str, expected: str) -> None:
    assert _settings(api_v1_prefix=prefix).refresh_cookie_path == expected


@pytest.mark.parametrize(
    "url",
    [
        "postgres://user:secret@dpg-example-a/meditrace",
        "postgresql://user:secret@dpg-example-a/meditrace",
    ],
)
def test_plain_database_urls_get_the_asyncpg_driver(url: str) -> None:
    """Render hands out the URL without a driver; the app only has asyncpg."""
    assert (
        _settings(database_url=url).database_url
        == "postgresql+asyncpg://user:secret@dpg-example-a/meditrace"
    )


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+asyncpg://postgres:postgrespassword@db:5432/meditrace_db",
        "postgresql+asyncpg://user:secret@host.example.com/meditrace?ssl=require",
        "sqlite+aiosqlite:///:memory:",
    ],
)
def test_database_urls_that_name_a_driver_are_kept(url: str) -> None:
    assert _settings(database_url=url).database_url == url

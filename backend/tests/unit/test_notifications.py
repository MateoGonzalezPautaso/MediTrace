"""Delivery channels of the reminders (HU11), without reaching the network."""

import json
import smtplib
import uuid
from collections.abc import Iterator
from decimal import Decimal
from types import SimpleNamespace
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from pywebpush import WebPushException

from app.core.config import Settings, get_settings
from app.services import notifications
from app.services.caregiver_alert_service import DueAlert, build_alert_message
from app.services.notifications import PushOutcome, PushTarget
from app.services.reminder_service import (
    DueDose,
    build_dose_message,
    build_test_message,
    format_quantity,
)
from tests.integration.test_dose_api import FROZEN_NOW

ZONE = ZoneInfo("America/Argentina/Buenos_Aires")
TARGET = PushTarget(
    id=1, endpoint="https://fcm.googleapis.com/fcm/send/synthetic", p256dh="key", auth="auth"
)


def due(name: str = "Medicamento Demo", quantity: str = "0.500", dose_id: int = 7) -> DueDose:
    return DueDose(
        dose_id=dose_id,
        user_id=None,  # type: ignore[arg-type]  not read by the message
        scheduled_at=FROZEN_NOW,
        remind_at=FROZEN_NOW,
        medication_name=name,
        presentation="Comprimidos 500 mg",
        quantity=Decimal(quantity),
    )


@pytest.fixture
def smtp_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[Settings]:
    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_username", "usuario@example.com")
    monkeypatch.setattr(settings, "smtp_password", "synthetic-password")
    monkeypatch.setattr(settings, "smtp_security", "starttls")
    monkeypatch.setattr(settings, "mail_from", "recordatorios@example.com")
    monkeypatch.setattr(settings, "frontend_url", "https://app.example.com/")
    yield settings


class FakeSMTP:
    """Records the conversation instead of opening a connection."""

    instances: list["FakeSMTP"] = []

    def __init__(self, host: str, port: int, timeout: float, **_: Any) -> None:
        self.host, self.port = host, port
        self.calls: list[str] = []
        self.sent: list[Any] = []
        FakeSMTP.instances.append(self)

    def __enter__(self) -> "FakeSMTP":
        return self

    def __exit__(self, *_: object) -> None:
        self.calls.append("quit")

    def starttls(self, **_: Any) -> None:
        self.calls.append("starttls")

    def login(self, user: str, _password: str) -> None:
        self.calls.append(f"login:{user}")

    def send_message(self, message: Any) -> None:
        self.calls.append("send")
        self.sent.append(message)


def test_quantity_is_shown_like_the_agenda() -> None:
    assert format_quantity(Decimal("1.000")) == "1"
    assert format_quantity(Decimal("0.500")) == "0,5"
    assert format_quantity(Decimal("2.250")) == "2,25"
    assert format_quantity(Decimal("10.000")) == "10"


def test_dose_message_names_medication_quantity_and_links_to_the_dose() -> None:
    message = build_dose_message([due()], ZONE)

    assert message.title == "Es hora de tu toma de las 21:30"
    assert "Medicamento Demo · Comprimidos 500 mg. Cantidad: 0,5." in message.email_paragraphs
    assert message.path == "/agenda?fecha=2026-10-12&toma=7"
    assert message.tag == "meditrace-toma-7"


def test_the_notification_names_no_medication() -> None:
    """It shows on the lock screen: anyone nearby could read it."""
    for doses in ([due()], [due(), due(name="Otro Medicamento")]):
        message = build_dose_message(doses, ZONE)
        shown = f"{message.title} {message.body}"
        assert "Medicamento" not in shown
        assert "Cantidad" not in shown
        assert "Comprimidos" not in shown


def test_test_message_has_no_dose_data() -> None:
    message = build_test_message()

    assert message.path == "/agenda"
    assert "Cantidad" not in message.body


def test_email_has_text_and_html_with_an_absolute_link(smtp_settings: Settings) -> None:
    email = notifications.build_email(
        "persona@example.com", build_dose_message([due(name="Medicamento <b>")], ZONE)
    )

    assert email["To"] == "persona@example.com"
    assert email["Subject"] == "Recordatorio de tu toma de las 21:30"
    assert "recordatorios@example.com" in email["From"]
    text = email.get_body(("plain",)).get_content()
    html = email.get_body(("html",)).get_content()
    link = "https://app.example.com/agenda?fecha=2026-10-12&toma=7"
    assert link in text
    assert link.replace("&", "&amp;") in html
    # Names are escaped in the HTML part.
    assert "Medicamento &lt;b&gt;" in html and "Medicamento <b>" not in html


async def test_sends_the_email_over_starttls_with_login(
    smtp_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    FakeSMTP.instances = []
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    sent = await notifications.send_email("persona@example.com", build_test_message())

    assert sent is True
    (server,) = FakeSMTP.instances
    assert (server.host, server.port) == ("smtp.example.com", 587)
    assert server.calls == ["starttls", "login:usuario@example.com", "send", "quit"]


async def test_a_mail_server_error_is_reported_not_raised(
    smtp_settings: Settings, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    class Refusing(FakeSMTP):
        def send_message(self, message: Any) -> None:
            raise smtplib.SMTPRecipientsRefused({"persona@example.com": (550, b"no")})

    monkeypatch.setattr(smtplib, "SMTP", Refusing)

    sent = await notifications.send_email("persona@example.com", build_test_message())

    assert sent is False
    # The log says what failed, never to whom.
    assert "persona@example.com" not in caplog.text


@pytest.mark.parametrize(
    ("status", "outcome"),
    [(410, PushOutcome.GONE), (404, PushOutcome.GONE), (500, PushOutcome.FAILED)],
)
async def test_push_service_answers_are_classified(
    monkeypatch: pytest.MonkeyPatch, status: int, outcome: PushOutcome
) -> None:
    def rejecting(**_: Any) -> None:
        raise WebPushException("rejected", response=SimpleNamespace(status_code=status))

    monkeypatch.setattr(notifications, "webpush", rejecting)

    assert await notifications.send_push(TARGET, build_test_message()) == outcome


async def test_push_payload_carries_title_body_and_path(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    def accepting(**kwargs: Any) -> None:
        captured.update(kwargs)

    monkeypatch.setattr(notifications, "webpush", accepting)

    outcome = await notifications.send_push(TARGET, build_dose_message([due()], ZONE))

    assert outcome == PushOutcome.DELIVERED
    payload = json.loads(captured["data"])
    assert payload == {
        "title": "Es hora de tu toma de las 21:30",
        "body": "Abrí tu agenda para ver qué te toca y registrar la toma.",
        "url": "/agenda?fecha=2026-10-12&toma=7",
        "tag": "meditrace-toma-7",
    }
    assert captured["subscription_info"]["endpoint"] == TARGET.endpoint


def test_caregiver_alert_without_a_recent_connection_says_so() -> None:
    alert = DueAlert(
        link_id=3,
        patient_id=uuid.uuid4(),
        caregiver_id=uuid.uuid4(),
        patient_name="Paciente\nDemo",
        patient_timezone="America/Argentina/Buenos_Aires",
        dose_id=7,
        scheduled_at=FROZEN_NOW,
        due_at=FROZEN_NOW,
        medication_name="Medicamento Demo",
        presentation="Comprimidos 500 mg",
        quantity=Decimal("1.000"),
    )

    message = build_alert_message([alert], None)

    # A name is one line: it goes in the email subject.
    assert message.email_subject == "Una toma de Paciente Demo sigue sin registrar"
    assert "No tenemos registro de que el MediTrace de Paciente Demo" in " ".join(
        message.email_paragraphs
    )
    assert message.path == "/personas-que-cuido/3"

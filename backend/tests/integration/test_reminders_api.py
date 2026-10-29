"""Dose reminders (HU11): settings, browser subscriptions and the scheduled run."""

import asyncio
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.models.audit import AuditEvent
from app.models.dose import Dose
from app.models.reminder import DoseReminder, PushSubscription
from app.services import notifications, reminder_service
from app.services.notifications import PushOutcome, PushTarget, ReminderMessage
from tests.integration.test_dose_api import (  # noqa: F401  set_now is a fixture
    FROZEN_NOW,
    TODAY,
    SetNow,
    add_treatment,
    register,
    set_now,
)

pytestmark = pytest.mark.usefixtures("set_now")

SETTINGS_URL = "/api/v1/reminders/settings"
SUBSCRIPTIONS_URL = "/api/v1/reminders/push-subscriptions"
TEST_URL = "/api/v1/reminders/test"
NEXT_URL = "/api/v1/reminders/next"
CONFIRM_URL = "/api/v1/reminders/email/confirm"
RESEND_URL = "/api/v1/reminders/email/confirmation"

# 21:30 in Buenos Aires: the frozen "now" of the dose tests.
NOW_LOCAL = "21:30"


# A Chrome subscription: the API only accepts the push services of the browsers.
BROWSER_ENDPOINT = "https://fcm.googleapis.com/fcm/send/synthetic-browser-1"
FIREFOX_ENDPOINT = "https://updates.push.services.mozilla.com/wpush/v2/synthetic-browser-2"


def subscription(endpoint: str = BROWSER_ENDPOINT) -> dict[str, Any]:
    return {
        "endpoint": endpoint,
        "keys": {"p256dh": "synthetic-p256dh-key", "auth": "synthetic-auth"},
    }


class Outbox:
    """Captures what the channels would send, instead of reaching the network."""

    def __init__(self) -> None:
        self.pushes: list[tuple[str, ReminderMessage]] = []
        self.emails: list[tuple[str, ReminderMessage]] = []
        self.push_outcome = PushOutcome.DELIVERED
        self.email_ok = True

    async def send_push(self, target: PushTarget, message: ReminderMessage) -> PushOutcome:
        self.pushes.append((target.endpoint, message))
        return self.push_outcome

    async def send_email(self, recipient: str, message: ReminderMessage) -> bool:
        self.emails.append((recipient, message))
        return self.email_ok


@pytest.fixture(autouse=True)
def no_channels(monkeypatch: pytest.MonkeyPatch) -> None:
    """Start from a server without channels, whatever a local backend/.env says."""
    settings = get_settings()
    for name in ("vapid_public_key", "vapid_private_key", "smtp_host", "smtp_username",
                 "mail_from"):
        monkeypatch.setattr(settings, name, "")


@pytest.fixture
def channels(monkeypatch: pytest.MonkeyPatch, no_channels: None) -> Iterator[Settings]:
    """A server with Web Push and SMTP configured (synthetic values)."""
    settings = get_settings()
    monkeypatch.setattr(settings, "vapid_public_key", "synthetic-public-key")
    monkeypatch.setattr(settings, "vapid_private_key", "synthetic-private-key")
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "mail_from", "recordatorios@example.com")
    yield settings


REAL_SEND_PUSH = notifications.send_push
# What the channels sent in the running test (see ``sent``).
_SENT = Outbox()


@pytest.fixture(autouse=True)
def sent(monkeypatch: pytest.MonkeyPatch) -> Outbox:
    """Nothing reaches the network: every push and email lands here."""
    global _SENT
    _SENT = Outbox()
    monkeypatch.setattr(notifications, "send_push", _SENT.send_push)
    monkeypatch.setattr(notifications, "send_email", _SENT.send_email)
    return _SENT


@pytest.fixture
def outbox(
    monkeypatch: pytest.MonkeyPatch, set_now: SetNow, sent: Outbox  # noqa: F811
) -> Outbox:
    monkeypatch.setattr(reminder_service, "utc_now", lambda: FROZEN_NOW)
    return sent


def email_text(message: ReminderMessage) -> str:
    """What the reminder email says about the doses."""
    return " ".join(message.email_paragraphs)


def confirmation_token(box: Outbox, email: str) -> str:
    """The code of the last confirmation link sent to ``email``."""
    paths = [
        message.path
        for recipient, message in box.emails
        if recipient == email and message.path.startswith(reminder_service.CONFIRM_EMAIL_PATH)
    ]
    assert paths, f"no confirmation link was sent to {email}"
    return paths[-1].split("token=", 1)[1]


async def subscribe(client: AsyncClient, headers: dict[str, str], **kwargs: Any) -> None:
    response = await client.post(SUBSCRIPTIONS_URL, headers=headers, json=subscription(**kwargs))
    assert response.status_code == 201


async def enable_email(
    client: AsyncClient, headers: dict[str, str], email: str = "avisos.sinteticos@example.com"
) -> None:
    """Turn the email reminders on and open the confirmation link, like the person."""
    response = await client.put(
        SETTINGS_URL, headers=headers, json={"email_enabled": True, "email": email}
    )
    assert response.status_code == 200
    token = confirmation_token(_SENT, email)
    confirmed = await client.post(CONFIRM_URL, json={"token": token})
    assert confirmed.status_code == 200
    # Only the reminders are left for the test to look at.
    _SENT.emails = [
        (recipient, message)
        for recipient, message in _SENT.emails
        if not message.path.startswith(reminder_service.CONFIRM_EMAIL_PATH)
    ]


async def dose_due_now(
    client: AsyncClient, headers: dict[str, str], name: str = "Medicamento Demo"
) -> int:
    return await add_treatment(client, headers, name=name, frequency_hours=24, times=[NOW_LOCAL])


async def dispatch(db_session: AsyncSession, now: datetime = FROZEN_NOW) -> int:
    return await reminder_service.dispatch_due_reminders(db_session, now)


# Settings ------------------------------------------------------------------


async def test_settings_start_with_email_off_and_the_account_email(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.get(SETTINGS_URL, headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["email_enabled"] is False
    assert body["email"] == "synthetic.owner@example.com"
    assert body["push_subscriptions"] == 0
    assert body["channels"] == {
        "push_available": False,
        "push_public_key": None,
        "email_available": False,
    }


@pytest.mark.usefixtures("channels")
async def test_settings_report_the_configured_channels(client: AsyncClient) -> None:
    headers = await register(client)

    body = (await client.get(SETTINGS_URL, headers=headers)).json()

    assert body["channels"] == {
        "push_available": True,
        "push_public_key": "synthetic-public-key",
        "email_available": True,
    }


async def test_settings_require_a_session(client: AsyncClient) -> None:
    assert (await client.get(SETTINGS_URL)).status_code == 401
    assert (await client.get(NEXT_URL)).status_code == 401


@pytest.mark.usefixtures("channels")
async def test_saves_the_email_reminder_and_audits_it_without_the_address(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)

    response = await client.put(
        SETTINGS_URL,
        headers=headers,
        json={"email_enabled": True, "email": "otro.correo@example.com"},
    )

    assert response.status_code == 200
    assert (response.json()["email_enabled"], response.json()["email"]) == (
        True,
        "otro.correo@example.com",
    )
    stored = (await client.get(SETTINGS_URL, headers=headers)).json()
    assert stored["email"] == "otro.correo@example.com"
    event = await db_session.scalar(
        select(AuditEvent).where(AuditEvent.action == "reminder_settings_updated")
    )
    assert event is not None
    assert "otro.correo" not in str(vars(event))


@pytest.mark.usefixtures("channels")
async def test_turning_the_email_off_keeps_the_address(client: AsyncClient) -> None:
    headers = await register(client)
    await enable_email(client, headers, "guardado@example.com")

    response = await client.put(SETTINGS_URL, headers=headers, json={"email_enabled": False})

    assert response.json()["email_enabled"] is False
    assert response.json()["email"] == "guardado@example.com"


@pytest.mark.usefixtures("channels")
async def test_the_email_is_required_to_turn_it_on(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.put(SETTINGS_URL, headers=headers, json={"email_enabled": True})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "email"]


@pytest.mark.usefixtures("channels")
async def test_an_invalid_email_is_rejected_without_echoing_it(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.put(
        SETTINGS_URL, headers=headers, json={"email_enabled": True, "email": "no-es-un-correo"}
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "email"]
    assert "no-es-un-correo" not in response.text


async def test_the_email_cannot_be_turned_on_without_smtp(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.put(
        SETTINGS_URL, headers=headers, json={"email_enabled": True, "email": "a@example.com"}
    )

    assert response.status_code == 409


# Confirming the mailbox --------------------------------------------------------


async def turn_email_on(
    client: AsyncClient, headers: dict[str, str], email: str = "nuevo.correo@example.com"
) -> dict[str, Any]:
    response = await client.put(
        SETTINGS_URL, headers=headers, json={"email_enabled": True, "email": email}
    )
    assert response.status_code == 200
    return response.json()


@pytest.mark.usefixtures("channels")
async def test_a_new_mailbox_gets_a_confirmation_link_without_health_data(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    await dose_due_now(client, headers, name="Sertralina Sintetica")

    body = await turn_email_on(client, headers)

    assert (body["email_enabled"], body["email_verified"]) == (True, False)
    [(recipient, message)] = outbox.emails
    assert recipient == "nuevo.correo@example.com"
    assert message.path.startswith("/confirmar-correo?token=")
    text = " ".join((message.title, message.body, *message.email_paragraphs))
    assert "Sertralina" not in text


@pytest.mark.usefixtures("channels")
async def test_no_reminder_goes_to_a_mailbox_until_it_is_confirmed(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    """A typo must never send someone's medication to a stranger."""
    headers = await register(client)
    await turn_email_on(client, headers, "typo@example.com")
    await dose_due_now(client, headers)

    await dispatch(db_session)

    assert [recipient for recipient, _message in outbox.emails] == ["typo@example.com"]
    assert outbox.emails[0][1].path.startswith("/confirmar-correo")
    assert (await client.get(NEXT_URL, headers=headers)).json()["email_enabled"] is False


@pytest.mark.usefixtures("channels")
async def test_the_link_confirms_the_mailbox_without_a_session_and_only_once(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await turn_email_on(client, headers)
    token = confirmation_token(outbox, "nuevo.correo@example.com")

    confirmed = await client.post(CONFIRM_URL, json={"token": token})
    again = await client.post(CONFIRM_URL, json={"token": token})

    assert confirmed.status_code == 200
    assert confirmed.json() == {"email": "nuevo.correo@example.com"}
    assert again.status_code == 400
    assert (await client.get(SETTINGS_URL, headers=headers)).json()["email_verified"] is True
    actions = list(await db_session.scalars(select(AuditEvent.action)))
    assert "reminder_email_confirmed" in actions


@pytest.mark.usefixtures("channels")
async def test_an_unknown_or_expired_link_is_refused(
    client: AsyncClient, outbox: Outbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)
    await turn_email_on(client, headers)
    token = confirmation_token(outbox, "nuevo.correo@example.com")

    unknown = await client.post(CONFIRM_URL, json={"token": "codigo-inventado"})
    monkeypatch.setattr(reminder_service, "utc_now", lambda: FROZEN_NOW + timedelta(hours=25))
    expired = await client.post(CONFIRM_URL, json={"token": token})

    assert (unknown.status_code, expired.status_code) == (400, 400)
    assert expired.json()["detail"] == reminder_service.INVALID_EMAIL_TOKEN_DETAIL
    assert (await client.get(SETTINGS_URL, headers=headers)).json()["email_verified"] is False


@pytest.mark.usefixtures("channels")
async def test_changing_the_mailbox_asks_to_confirm_the_new_one(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    await enable_email(client, headers, "primero@example.com")

    body = await turn_email_on(client, headers, "segundo@example.com")

    assert body["email_verified"] is False
    assert [recipient for recipient, _message in outbox.emails] == ["segundo@example.com"]


@pytest.mark.usefixtures("channels")
async def test_an_older_link_stops_working_when_the_mailbox_changes(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    await turn_email_on(client, headers, "primero@example.com")
    first = confirmation_token(outbox, "primero@example.com")
    await turn_email_on(client, headers, "segundo@example.com")

    response = await client.post(CONFIRM_URL, json={"token": first})

    assert response.status_code == 400


@pytest.mark.usefixtures("channels")
async def test_turning_the_email_on_again_does_not_resend_a_valid_link(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    await turn_email_on(client, headers)
    await client.put(SETTINGS_URL, headers=headers, json={"email_enabled": False})

    await turn_email_on(client, headers)

    assert len(outbox.emails) == 1


@pytest.mark.usefixtures("channels")
async def test_the_link_can_be_sent_again_a_few_times(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    await turn_email_on(client, headers)

    answers = [(await client.post(RESEND_URL, headers=headers)).status_code for _ in range(3)]

    # Saving the address sent the first of the three allowed per hour.
    assert answers == [200, 200, 429]
    assert len(outbox.emails) == 3
    # Only the newest link works.
    newest = confirmation_token(outbox, "nuevo.correo@example.com")
    assert (await client.post(CONFIRM_URL, json={"token": newest})).status_code == 200


@pytest.mark.usefixtures("channels")
async def test_there_is_nothing_to_resend_when_confirmed_or_off(client: AsyncClient) -> None:
    headers = await register(client)

    nothing = await client.post(RESEND_URL, headers=headers)
    await enable_email(client, headers)
    confirmed = await client.post(RESEND_URL, headers=headers)

    assert (nothing.status_code, confirmed.status_code) == (409, 409)


@pytest.mark.usefixtures("channels")
async def test_switching_between_addresses_cannot_flood_mailboxes(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    answers = []
    for n in range(5):
        response = await client.put(
            SETTINGS_URL,
            headers=headers,
            json={"email_enabled": True, "email": f"destino.{n}@example.com"},
        )
        answers.append(response.status_code)

    assert answers == [200, 200, 200, 429, 429]
    assert len(outbox.emails) == 3


# Browser subscriptions -------------------------------------------------------


@pytest.mark.usefixtures("channels")
async def test_subscribes_and_unsubscribes_a_browser(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)

    response = await client.post(SUBSCRIPTIONS_URL, headers=headers, json=subscription())

    assert response.status_code == 201
    assert response.json()["push_subscriptions"] == 1
    # Subscribing the same browser again does not duplicate it.
    await subscribe(client, headers)
    assert (await client.get(SETTINGS_URL, headers=headers)).json()["push_subscriptions"] == 1

    removed = await client.request(
        "DELETE", SUBSCRIPTIONS_URL, headers=headers, json={"endpoint": subscription()["endpoint"]}
    )

    assert removed.status_code == 204
    assert (await client.get(SETTINGS_URL, headers=headers)).json()["push_subscriptions"] == 0
    actions = set(await db_session.scalars(select(AuditEvent.action)))
    assert {"push_subscription_added", "push_subscription_removed"} <= actions


@pytest.mark.usefixtures("channels")
async def test_a_browser_belongs_to_the_last_account_that_subscribed_it(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    first = await register(client)
    second = await register(client, email="second.owner@example.com")
    await subscribe(client, first)

    await subscribe(client, second)

    assert (await client.get(SETTINGS_URL, headers=first)).json()["push_subscriptions"] == 0
    assert (await client.get(SETTINGS_URL, headers=second)).json()["push_subscriptions"] == 1


@pytest.mark.usefixtures("channels")
async def test_cannot_unsubscribe_the_browser_of_another_account(client: AsyncClient) -> None:
    owner = await register(client)
    other = await register(client, email="other.owner@example.com")
    await subscribe(client, owner)

    await client.request(
        "DELETE", SUBSCRIPTIONS_URL, headers=other, json={"endpoint": subscription()["endpoint"]}
    )

    assert (await client.get(SETTINGS_URL, headers=owner)).json()["push_subscriptions"] == 1


@pytest.mark.usefixtures("channels")
async def test_a_subscription_must_be_https(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.post(
        SUBSCRIPTIONS_URL, headers=headers, json=subscription("http://push.example.com/x")
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "endpoint"]


@pytest.mark.usefixtures("channels")
@pytest.mark.parametrize(
    "endpoint",
    [
        "https://127.0.0.1:9443/internal",
        "https://push.example.com/x",
        "https://fcm.googleapis.com.attacker.example/x",
        "https://evilfcm.googleapis.com.example/x",
        "https://fcm.googleapis.com:8443/fcm/send/x",
        "https://someone@fcm.googleapis.com/fcm/send/x",
        "https://[::1]/x",
    ],
)
async def test_only_the_push_services_of_the_browsers_are_accepted(
    client: AsyncClient, endpoint: str
) -> None:
    """The server POSTs to the endpoint: a free URL could point it anywhere."""
    headers = await register(client)

    response = await client.post(SUBSCRIPTIONS_URL, headers=headers, json=subscription(endpoint))

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "endpoint"]
    assert endpoint not in response.text


@pytest.mark.usefixtures("channels")
@pytest.mark.parametrize(
    "endpoint",
    [
        BROWSER_ENDPOINT,
        FIREFOX_ENDPOINT,
        "https://web.push.apple.com/QGuQyavXutnMH",
        "https://wns2-par02p.notify.windows.com/w/?token=synthetic",
        "https://android.googleapis.com/gcm/send/synthetic",
    ],
)
async def test_the_push_services_of_chrome_firefox_safari_and_edge_are_accepted(
    client: AsyncClient, endpoint: str
) -> None:
    headers = await register(client)

    response = await client.post(SUBSCRIPTIONS_URL, headers=headers, json=subscription(endpoint))

    assert response.status_code == 201


@pytest.mark.usefixtures("channels")
async def test_an_account_keeps_only_its_newest_browsers(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    limit = reminder_service.MAX_PUSH_SUBSCRIPTIONS
    endpoints = [f"https://fcm.googleapis.com/fcm/send/browser-{n}" for n in range(limit + 2)]
    for endpoint in endpoints:
        await subscribe(client, headers, endpoint=endpoint)

    body = (await client.get(SETTINGS_URL, headers=headers)).json()
    kept = set(await db_session.scalars(select(PushSubscription.endpoint)))

    assert body["push_subscriptions"] == limit
    assert kept == set(endpoints[2:])


@pytest.mark.usefixtures("channels")
async def test_subscribing_the_same_browser_again_does_not_drop_another(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    limit = reminder_service.MAX_PUSH_SUBSCRIPTIONS
    endpoints = [f"https://fcm.googleapis.com/fcm/send/browser-{n}" for n in range(limit)]
    for endpoint in endpoints:
        await subscribe(client, headers, endpoint=endpoint)

    await subscribe(client, headers, endpoint=endpoints[0])

    assert set(await db_session.scalars(select(PushSubscription.endpoint))) == set(endpoints)


async def test_cannot_subscribe_without_web_push_keys(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.post(SUBSCRIPTIONS_URL, headers=headers, json=subscription())

    assert response.status_code == 409


# The scheduled run -----------------------------------------------------------


@pytest.mark.usefixtures("channels")
async def test_sends_a_push_with_medication_quantity_and_a_link_to_the_dose(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers, name="Medicamento Recordado")

    reminded = await dispatch(db_session)

    assert reminded == 1
    assert len(outbox.pushes) == 1
    endpoint, message = outbox.pushes[0]
    assert endpoint == subscription()["endpoint"]
    assert message.title == "Es hora de tu toma de las 21:30"
    assert "Medicamento Recordado · Comprimidos" in email_text(message)
    assert "Cantidad: 1" in email_text(message)
    dose = await db_session.scalar(select(Dose).where(Dose.scheduled_at == FROZEN_NOW))
    assert dose is not None
    assert message.path == f"/agenda?fecha={TODAY.isoformat()}&toma={dose.id}"
    assert outbox.emails == []


@pytest.mark.usefixtures("channels")
async def test_the_reminder_does_not_register_the_dose(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)

    await dispatch(db_session)

    dose = await db_session.scalar(select(Dose).where(Dose.scheduled_at == FROZEN_NOW))
    assert dose is not None
    await db_session.refresh(dose)
    assert (dose.status, dose.registered_at) == ("not_registered", None)


@pytest.mark.usefixtures("channels")
async def test_each_dose_is_reminded_once(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)

    await dispatch(db_session)
    again = await dispatch(db_session, FROZEN_NOW + timedelta(minutes=1))

    assert again == 0
    assert len(outbox.pushes) == 1
    claim = await db_session.scalar(select(DoseReminder))
    assert claim is not None
    assert (claim.push_delivered, claim.email_delivered) == (1, False)


@pytest.mark.usefixtures("channels")
async def test_doses_due_together_go_in_one_reminder(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers, name="Medicamento Uno")
    await dose_due_now(client, headers, name="Medicamento Dos")

    reminded = await dispatch(db_session)

    assert reminded == 2
    assert len(outbox.pushes) == 1
    message = outbox.pushes[0][1]
    assert message.title == "Es hora de tus tomas de las 21:30"
    assert "Medicamento Uno" in email_text(message) and "Medicamento Dos" in email_text(message)


@pytest.mark.usefixtures("channels")
async def test_sends_the_email_to_the_chosen_address(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await enable_email(client, headers, "elegido@example.com")
    await dose_due_now(client, headers, name="Medicamento Por Correo")

    await dispatch(db_session)

    assert outbox.pushes == []
    assert len(outbox.emails) == 1
    recipient, message = outbox.emails[0]
    assert recipient == "elegido@example.com"
    assert message.email_subject == "Recordatorio de tu toma de las 21:30"
    assert any("Medicamento Por Correo" in line for line in message.email_paragraphs)
    assert any("no registra la toma" in line for line in message.email_paragraphs)


@pytest.mark.usefixtures("channels")
async def test_doses_not_due_yet_or_too_late_are_not_reminded(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await add_treatment(client, headers, name="Medicamento Futuro", frequency_hours=24,
                        times=["21:31"])
    # 20:30 is an hour ago: past the grace period, so a restart does not send it late.
    await add_treatment(client, headers, name="Medicamento Atrasado", frequency_hours=24,
                        times=["20:30"])

    assert await dispatch(db_session) == 0
    assert outbox.pushes == []


@pytest.mark.usefixtures("channels")
async def test_a_dose_already_registered_is_not_reminded(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)
    dose = await db_session.scalar(select(Dose).where(Dose.scheduled_at == FROZEN_NOW))
    assert dose is not None
    taken = await client.post(f"/api/v1/doses/{dose.id}/taken", headers=headers)
    assert taken.status_code == 200

    assert await dispatch(db_session) == 0


async def dose_id_at(db_session: AsyncSession, scheduled_at: datetime) -> int:
    dose = await db_session.scalar(select(Dose).where(Dose.scheduled_at == scheduled_at))
    assert dose is not None
    return dose.id


async def postpone(
    client: AsyncClient, headers: dict[str, str], dose_id: int, minutes: int
) -> None:
    response = await client.post(
        f"/api/v1/doses/{dose_id}/postpone", headers=headers, json={"minutes": minutes}
    )
    assert response.status_code == 200


@pytest.mark.usefixtures("channels")
async def test_a_skipped_dose_is_not_reminded(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)
    dose_id = await dose_id_at(db_session, FROZEN_NOW)
    skipped = await client.post(
        f"/api/v1/doses/{dose_id}/skipped", headers=headers, json={"reason": None, "note": None}
    )
    assert skipped.status_code == 200

    assert await dispatch(db_session) == 0


@pytest.mark.usefixtures("channels")
async def test_a_postponed_dose_is_reminded_again_at_the_new_time(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await enable_email(client, headers)
    await dose_due_now(client, headers, name="Medicamento Pospuesto")
    dose_id = await dose_id_at(db_session, FROZEN_NOW)
    await dispatch(db_session)
    await postpone(client, headers, dose_id, minutes=15)

    assert await dispatch(db_session, FROZEN_NOW + timedelta(minutes=14)) == 0
    assert await dispatch(db_session, FROZEN_NOW + timedelta(minutes=15)) == 1
    assert await dispatch(db_session, FROZEN_NOW + timedelta(minutes=16)) == 0

    assert len(outbox.pushes) == 2
    message = outbox.pushes[1][1]
    assert message.title == "Te recordamos tu toma pospuesta de las 21:30"
    assert "Medicamento Pospuesto" in email_text(message)
    assert "Pospusiste la toma de las 21:30." in email_text(message)
    # The link opens the day of the dose, not the day of the reminder.
    assert message.path == f"/agenda?fecha={TODAY.isoformat()}&toma={dose_id}"
    assert outbox.emails[1][1].email_subject == "Recordatorio de tu toma pospuesta de las 21:30"
    dose = await db_session.get(Dose, dose_id)
    assert dose is not None
    await db_session.refresh(dose)
    assert dose.status == "postponed"
    claims = await db_session.scalar(select(func.count()).select_from(DoseReminder))
    assert claims == 2


@pytest.mark.usefixtures("channels")
async def test_a_postponed_dose_keeps_its_medication_when_the_treatment_changes(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox, set_now: SetNow  # noqa: F811
) -> None:
    """HU09 fixes the old medication on a dose already due: its reminder shows that one too."""
    headers = await register(client)
    await subscribe(client, headers)
    treatment_id = await dose_due_now(client, headers, name="Medicamento Indicado")
    dose_id = await dose_id_at(db_session, FROZEN_NOW)
    await postpone(client, headers, dose_id, minutes=15)
    medication = await client.post(
        "/api/v1/medications", headers=headers,
        json={"name": "Medicamento Nuevo", "presentation": "Gotas"},
    )
    assert medication.status_code == 201
    set_now(FROZEN_NOW + timedelta(minutes=5))
    response = await client.patch(
        f"/api/v1/treatments/{treatment_id}", headers=headers,
        json={"medication_id": medication.json()["id"], "quantity": "2"},
    )
    assert response.status_code == 200

    upcoming = (await client.get(NEXT_URL, headers=headers)).json()
    assert await dispatch(db_session, FROZEN_NOW + timedelta(minutes=15)) == 1

    assert upcoming["dose"]["id"] == dose_id
    assert upcoming["dose"]["medication_name"] == "Medicamento Indicado"
    assert upcoming["dose"]["quantity"] == "1.000"
    message = outbox.pushes[0][1]
    assert "Medicamento Indicado · Comprimidos" in email_text(message)
    assert "Cantidad: 1" in email_text(message)
    assert "Medicamento Nuevo" not in email_text(message)


@pytest.mark.usefixtures("channels")
async def test_a_dose_postponed_before_its_time_is_reminded_only_at_the_new_time(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await add_treatment(client, headers, frequency_hours=24, times=["21:40"])
    dose_id = await dose_id_at(db_session, FROZEN_NOW + timedelta(minutes=10))
    # Postponing counts from the time of the dose: 21:40 + 10 minutes.
    await postpone(client, headers, dose_id, minutes=10)

    assert await dispatch(db_session, FROZEN_NOW + timedelta(minutes=10)) == 0
    assert await dispatch(db_session, FROZEN_NOW + timedelta(minutes=20)) == 1
    assert outbox.pushes[0][1].title == "Te recordamos tu toma pospuesta de las 21:40"


@pytest.mark.usefixtures("channels")
async def test_a_postponed_dose_goes_with_the_doses_due_at_that_time(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers, name="Medicamento Pospuesto")
    await add_treatment(client, headers, name="Medicamento Puntual", frequency_hours=24,
                        times=["21:45"])
    dose_id = await dose_id_at(db_session, FROZEN_NOW)
    await postpone(client, headers, dose_id, minutes=15)

    assert await dispatch(db_session, FROZEN_NOW + timedelta(minutes=15)) == 2

    assert len(outbox.pushes) == 1
    message = outbox.pushes[0][1]
    assert message.title == "Es hora de tus tomas"
    assert "Medicamento Puntual" in email_text(message)
    assert "Medicamento Pospuesto" in email_text(message)
    assert "Pospusiste la toma de las 21:30." in email_text(message)


@pytest.mark.usefixtures("channels")
async def test_no_reminders_without_a_standing_consent(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)
    assert (await client.post("/api/v1/consent/revoke", headers=headers)).status_code == 200

    await dispatch(db_session)

    assert outbox.pushes == []


@pytest.mark.usefixtures("channels")
async def test_a_dose_without_consent_is_set_aside_and_not_read_again(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Otherwise those doses would come back on every run, filling the batch."""
    monkeypatch.setattr(reminder_service, "DISPATCH_BATCH", 1)
    revoked = await register(client, email="revoked.owner@example.com")
    await subscribe(client, revoked, endpoint=FIREFOX_ENDPOINT)
    await dose_due_now(client, revoked, name="Aaa Primero")
    assert (await client.post("/api/v1/consent/revoke", headers=revoked)).status_code == 200
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers, name="Zzz Segundo")

    await dispatch(db_session)
    await dispatch(db_session, FROZEN_NOW + timedelta(seconds=30))

    assert [endpoint for endpoint, _message in outbox.pushes] == [BROWSER_ENDPOINT]


@pytest.mark.usefixtures("channels")
async def test_accounts_without_channels_do_not_hold_up_the_others(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Every channel is opt-in, so most accounts have none: they never fill the batch."""
    monkeypatch.setattr(reminder_service, "DISPATCH_BATCH", 2)
    for n in range(3):
        quiet = await register(client, email=f"quiet.{n}@example.com")
        await dose_due_now(client, quiet, name=f"Aaa {n}")
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers, name="Zzz Ultimo")

    await dispatch(db_session)

    assert [endpoint for endpoint, _message in outbox.pushes] == [BROWSER_ENDPOINT]


@pytest.mark.usefixtures("channels")
async def test_a_slow_push_service_does_not_delay_the_other_accounts(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sends go out at the same time, so one account's slow browsers hold up nobody."""
    slow = await register(client, email="slow.owner@example.com")
    for n in range(reminder_service.MAX_PUSH_SUBSCRIPTIONS):
        await subscribe(client, slow, endpoint=f"https://fcm.googleapis.com/fcm/send/slow-{n}")
    await dose_due_now(client, slow, name="Aaa Lento")
    headers = await register(client)
    await subscribe(client, headers, endpoint=FIREFOX_ENDPOINT)
    await dose_due_now(client, headers, name="Zzz Rapido")
    started = asyncio.get_running_loop().time()
    reached: dict[str, float] = {}

    async def send_push(target: PushTarget, message: ReminderMessage) -> PushOutcome:
        if "/slow-" in target.endpoint:
            await asyncio.sleep(0.5)
        reached[target.endpoint] = asyncio.get_running_loop().time() - started
        return PushOutcome.DELIVERED

    monkeypatch.setattr(notifications, "send_push", send_push)

    assert await dispatch(db_session) == 2

    assert reached[FIREFOX_ENDPOINT] < 0.4
    assert max(reached.values()) < 1.5
    delivered = list(await db_session.scalars(select(DoseReminder.push_delivered)))
    assert sorted(delivered) == [1, reminder_service.MAX_PUSH_SUBSCRIPTIONS]


@pytest.mark.usefixtures("channels")
async def test_a_saved_browser_outside_the_push_services_is_forgotten_unsent(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A row saved before the API checked the host is never contacted."""
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)
    row = await db_session.scalar(select(PushSubscription))
    assert row is not None
    row.endpoint = "https://127.0.0.1:9443/internal"
    await db_session.commit()

    def never(*_args: Any, **_kwargs: Any) -> None:
        raise AssertionError("the internal host must not be contacted")

    monkeypatch.setattr(notifications, "webpush", never)
    monkeypatch.setattr(notifications, "send_push", REAL_SEND_PUSH)
    monkeypatch.setattr(reminder_service, "utc_now", lambda: FROZEN_NOW)

    await dispatch(db_session)

    assert await db_session.scalar(select(func.count()).select_from(PushSubscription)) == 0


@pytest.mark.usefixtures("channels")
async def test_accounts_without_channels_get_nothing(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await dose_due_now(client, headers)

    await dispatch(db_session)

    assert (outbox.pushes, outbox.emails) == ([], [])
    # Unclaimed: if the person turns a channel on within the grace period, it still goes out.
    assert await db_session.scalar(select(func.count()).select_from(DoseReminder)) == 0


@pytest.mark.usefixtures("channels")
async def test_reminders_go_only_to_the_owner_of_the_dose(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    owner = await register(client)
    other = await register(client, email="other.owner@example.com")
    await subscribe(client, other, endpoint=FIREFOX_ENDPOINT)
    await dose_due_now(client, owner)

    await dispatch(db_session)

    assert outbox.pushes == []


@pytest.mark.usefixtures("channels")
async def test_a_browser_the_push_service_no_longer_knows_is_forgotten(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)
    outbox.push_outcome = PushOutcome.GONE

    await dispatch(db_session)

    assert await db_session.scalar(select(func.count()).select_from(PushSubscription)) == 0


@pytest.mark.usefixtures("channels")
async def test_a_failing_channel_does_not_stop_the_other(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await enable_email(client, headers)
    await dose_due_now(client, headers)
    outbox.push_outcome = PushOutcome.FAILED

    await dispatch(db_session)

    assert len(outbox.emails) == 1
    claim = await db_session.scalar(select(DoseReminder))
    assert claim is not None
    assert (claim.push_delivered, claim.email_delivered) == (0, True)


# Next reminder and test reminder ---------------------------------------------


@pytest.mark.usefixtures("channels")
async def test_next_reminder_is_the_next_dose_not_registered(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await add_treatment(client, headers, name="Medicamento Nocturno", frequency_hours=24,
                        times=["23:00"])

    response = await client.get(NEXT_URL, headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["date"] == TODAY.isoformat()
    assert body["dose"]["local_time"] == "23:00"
    assert body["dose"]["medication_name"] == "Medicamento Nocturno"
    assert body["dose"]["quantity"] == "1.000"
    assert (body["dose"]["remind_time"], body["dose"]["postponed"]) == ("23:00", False)
    assert (body["push_subscriptions"], body["email_enabled"]) == (1, False)


@pytest.mark.usefixtures("channels")
async def test_next_reminder_shows_when_a_postponed_dose_is_reminded(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Medicamento Pospuesto", frequency_hours=24,
                        times=["21:40"])
    await add_treatment(client, headers, name="Medicamento Nocturno", frequency_hours=24,
                        times=["23:00"])
    dose_id = await dose_id_at(db_session, FROZEN_NOW + timedelta(minutes=10))
    await postpone(client, headers, dose_id, minutes=5)

    body = (await client.get(NEXT_URL, headers=headers)).json()

    assert body["date"] == TODAY.isoformat()
    assert body["dose"]["medication_name"] == "Medicamento Pospuesto"
    assert (body["dose"]["local_time"], body["dose"]["remind_time"]) == ("21:40", "21:45")
    assert body["dose"]["postponed"] is True


async def test_next_reminder_is_empty_without_doses(client: AsyncClient) -> None:
    headers = await register(client)

    body = (await client.get(NEXT_URL, headers=headers)).json()

    assert body["dose"] is None and body["date"] is None


async def test_a_test_reminder_needs_a_channel(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.post(TEST_URL, headers=headers)

    assert response.status_code == 409


@pytest.mark.usefixtures("channels")
async def test_sends_a_test_reminder_without_dose_data(
    client: AsyncClient, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await enable_email(client, headers, "prueba@example.com")
    await add_treatment(client, headers, name="Medicamento Secreto", times=["08:00"],
                        frequency_hours=24)

    response = await client.post(TEST_URL, headers=headers)

    assert response.status_code == 200
    assert response.json() == {"push_delivered": 1, "email_delivered": True}
    assert outbox.emails[0][0] == "prueba@example.com"
    assert "Medicamento Secreto" not in str(outbox.pushes) + str(outbox.emails)


@pytest.mark.usefixtures("channels")
async def test_test_reminders_are_rate_limited(client: AsyncClient, outbox: Outbox) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    for _ in range(get_settings().reminder_test_rate_limit):
        assert (await client.post(TEST_URL, headers=headers)).status_code == 200

    response = await client.post(TEST_URL, headers=headers)

    assert response.status_code == 429


@pytest.mark.usefixtures("channels")
async def test_keeps_generating_doses_for_accounts_with_reminders(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await dose_due_now(client, headers)
    later = FROZEN_NOW + timedelta(days=30)

    checked = await reminder_service.extend_reminded_accounts(db_session, later)

    assert checked == 1
    last = await db_session.scalar(select(func.max(Dose.scheduled_at)))
    assert last is not None
    assert last.replace(tzinfo=timezone.utc) >= later

"""Alerts to the caregiver about unregistered doses (HU24)."""

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.models.caregiver import CaregiverAlert
from app.models.dose import Dose
from app.services import caregiver_alert_service, caregiver_service, reminder_service
from tests.integration.test_caregiver_permissions_api import (
    NOTHING,
    linked,
    overview,
    permissions_url,
)
from tests.integration.test_caregiver_revocation_api import revoke_url
from tests.integration.test_caregivers_api import CAREGIVER_EMAIL, INVITE_URL
from tests.integration.test_dose_api import (  # noqa: F401  set_now is a fixture
    FROZEN_NOW,
    add_treatment,
    set_now,
)
from tests.integration.test_dose_postpone_api import postpone
from tests.integration.test_dose_registration_api import dose_at, taken_url
from tests.integration.test_reminders_api import (  # noqa: F401  fixtures
    Outbox,
    channels,
    email_text,
    enable_email,
    no_channels,
    sent,
    subscribe,
)

pytestmark = pytest.mark.usefixtures("set_now", "channels")

ALERTS = {**NOTHING, "dose_alerts": True}
CAREGIVER_MAILBOX = "avisos.cuidador@example.com"
# The 16:00 dose of 12/10 in Buenos Aires (19:00 UTC), and one minute after the
# hour it has to stay unregistered for the caregiver to get an alert.
DOSE_AT = datetime(2026, 10, 12, 19, 0, tzinfo=timezone.utc)
ALERT_NOW = DOSE_AT + timedelta(minutes=61)


@pytest.fixture(autouse=True)
def frozen_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """21:30 of 12/10 in Buenos Aires for what the caregiver reads."""
    monkeypatch.setattr(caregiver_service, "utc_now", lambda: FROZEN_NOW)


async def link(
    client: AsyncClient,
    sent: Outbox,  # noqa: F811
    permissions: dict[str, bool] = ALERTS,
) -> tuple[dict[str, str], dict[str, str], int]:
    """``linked``, without the invitation email in the outbox."""
    result = await linked(client, permissions)
    sent.emails.clear()
    return result


async def with_channels(client: AsyncClient, caregiver: dict[str, str]) -> None:
    """The caregiver allowed notifications on a browser and confirmed a mailbox."""
    await subscribe(client, caregiver)
    await enable_email(client, caregiver, CAREGIVER_MAILBOX)


async def dispatch(db_session: AsyncSession, now: datetime = ALERT_NOW) -> int:
    return await caregiver_alert_service.dispatch_caregiver_alerts(db_session, now)


async def alerts_sent(db_session: AsyncSession) -> int:
    return await db_session.scalar(select(func.count()).select_from(CaregiverAlert)) or 0


async def test_revocation_stops_new_alerts_and_hides_the_previous_ones(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    owner, caregiver, link_id = await link(client, sent)
    await with_channels(client, caregiver)
    assert await dispatch(db_session) == 1
    assert (await overview(client, caregiver, link_id))["dose_alerts"]
    await client.post(revoke_url(link_id), headers=owner)
    assert await dispatch(db_session, ALERT_NOW + timedelta(hours=5)) == 0
    assert len(sent.pushes) == 1 and len(sent.emails) == 1
    assert (
        await client.get(f"/api/v1/caregivers/cared-people/{link_id}", headers=caregiver)
    ).status_code == 404
    # The historical record remains, but is no longer accessible to the caregiver.
    assert await alerts_sent(db_session) == 1


@pytest.mark.parametrize("reinvite", [False, True])
async def test_a_selected_batch_is_discarded_if_its_grant_was_revoked(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    reinvite: bool,
) -> None:
    owner, caregiver, link_id = await link(client, sent)
    await with_channels(client, caregiver)
    original = caregiver_alert_service._due_alerts

    async def selected_before_revocation(
        db: AsyncSession, now: datetime,
    ) -> list[caregiver_alert_service.DueAlert]:
        selected = await original(db, now)
        assert selected
        assert (await client.post(revoke_url(link_id), headers=owner)).status_code == 200
        if reinvite:
            assert (
                await client.post(
                    INVITE_URL,
                    headers=owner,
                    json={
                        "email": CAREGIVER_EMAIL,
                        "permissions": ALERTS,
                    },
                )
            ).status_code == 201
            assert (
                await client.post(f"{INVITE_URL}/{link_id}/accept", headers=caregiver)
            ).status_code == 200
        sent.emails.clear()
        return selected

    monkeypatch.setattr(caregiver_alert_service, "_due_alerts", selected_before_revocation)
    assert await dispatch(db_session) == 0
    assert sent.pushes == [] and sent.emails == []
    assert await alerts_sent(db_session) == 0


async def test_a_new_invitation_does_not_expose_old_alerts_or_send_catch_up_alerts(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    owner, caregiver, link_id = await link(client, sent)
    assert await dispatch(db_session) == 1
    await client.post(revoke_url(link_id), headers=owner)
    await client.post(
        INVITE_URL, headers=owner, json={"email": CAREGIVER_EMAIL, "permissions": ALERTS}
    )
    await client.post(f"{INVITE_URL}/{link_id}/accept", headers=caregiver)
    assert (await overview(client, caregiver, link_id))["dose_alerts"] == []
    assert await dispatch(db_session) == 0
    assert await alerts_sent(db_session) == 1


async def test_no_alert_unless_the_person_shares_them(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    everything_else = {**NOTHING, "upcoming_doses": True, "skipped_doses": True}
    _headers, caregiver, _link_id = await link(client, sent, everything_else)
    await with_channels(client, caregiver)

    assert await dispatch(db_session) == 0
    assert (sent.pushes, sent.emails) == ([], [])
    assert await alerts_sent(db_session) == 0


async def test_alerts_the_caregiver_once_about_a_dose_still_unregistered(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    _headers, caregiver, link_id = await link(client, sent)
    await with_channels(client, caregiver)

    assert await dispatch(db_session) == 1

    ((endpoint, push),) = sent.pushes
    ((mailbox, email),) = sent.emails
    assert endpoint.startswith("https://fcm.googleapis.com/")
    assert mailbox == CAREGIVER_MAILBOX
    # It identifies the dose and leads to what the person shares.
    assert push.title == "Paciente Demo: una toma sigue sin registrar"
    assert "16:00" in push.body
    assert push.path == f"/personas-que-cuido/{link_id}"
    text = email_text(email)
    assert "Enalapril" in text and "12/10 a las 16:00" in text
    assert "Última sincronización del MediTrace de Paciente Demo" in text
    # The lock screen never names the medication.
    assert "Enalapril" not in push.title + push.body
    # Unregistered is not skipped.
    assert "no significa que Paciente Demo no la haya tomado" in text
    for message in (push.title, push.body, email.email_subject, text):
        assert "omiti" not in message.lower()

    # Only once.
    assert await dispatch(db_session, ALERT_NOW + timedelta(minutes=5)) == 0
    assert len(sent.pushes) == 1


async def test_no_alert_before_the_period_or_long_after_it(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    _headers, caregiver, _link_id = await link(client, sent)
    await with_channels(client, caregiver)

    assert await dispatch(db_session, DOSE_AT + timedelta(minutes=59)) == 0
    # A dose already old when the alerts were turned on (or the server was down).
    assert await dispatch(db_session, DOSE_AT + timedelta(hours=4)) == 0


async def test_no_alert_about_a_dose_already_registered(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    headers, caregiver, _link_id = await link(client, sent)
    await with_channels(client, caregiver)
    dose = await dose_at(client, headers, "16:00")
    assert (await client.post(taken_url(dose["id"]), headers=headers)).status_code == 200

    assert await dispatch(db_session) == 0
    assert sent.pushes == []


async def test_the_alert_shows_the_status_once_the_person_registers_the_dose(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    headers, caregiver, link_id = await link(client, sent)
    await dispatch(db_session)

    before = (await overview(client, caregiver, link_id))["dose_alerts"]
    dose = await dose_at(client, headers, "16:00")
    assert (await client.post(taken_url(dose["id"]), headers=headers)).status_code == 200
    after = (await overview(client, caregiver, link_id))["dose_alerts"]

    assert len(before) == 1
    assert before[0]["medication_name"] == "Enalapril"
    assert (before[0]["local_date"], before[0]["local_time"]) == ("2026-10-12", "16:00")
    assert (before[0]["status"], before[0]["registered_at"]) == ("not_registered", None)
    assert before[0]["last_sync_at"] is not None
    assert after[0]["status"] == "taken"
    assert after[0]["status_label"] == "Realizada"
    assert after[0]["registered_at"] is not None


async def test_the_alert_is_kept_without_channels_and_sent_nowhere(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    _headers, caregiver, link_id = await link(client, sent)

    assert await dispatch(db_session) == 1

    assert (sent.pushes, sent.emails) == ([], [])
    assert len((await overview(client, caregiver, link_id))["dose_alerts"]) == 1


async def test_a_postponed_dose_is_alerted_after_its_new_time(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    headers, caregiver, link_id = await link(client, sent)
    await with_channels(client, caregiver)
    dose = await dose_at(client, headers, "16:00")
    # Postponed at 21:30 until 21:45.
    assert (await postpone(client, headers, dose["id"], minutes=15)).status_code == 200
    new_time = FROZEN_NOW + timedelta(minutes=15)

    assert await dispatch(db_session, FROZEN_NOW) == 0
    assert await dispatch(db_session, new_time + timedelta(minutes=61)) == 1

    ((_mailbox, email),) = sent.emails
    assert "La había pospuesto para las 12/10 a las 21:45" in email_text(email)
    alert = (await overview(client, caregiver, link_id))["dose_alerts"][0]
    assert (alert["local_time"], alert["postponed_to"]) == ("16:00", "21:45")


async def test_no_alert_while_the_person_has_no_standing_consent(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    headers, caregiver, _link_id = await link(client, sent)
    await with_channels(client, caregiver)
    await client.post("/api/v1/consent/revoke", headers=headers)

    assert await dispatch(db_session) == 0
    assert sent.pushes == []
    assert await alerts_sent(db_session) == 0


async def test_stops_when_the_person_stops_sharing_the_alerts(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    headers, caregiver, link_id = await link(client, sent)
    await with_channels(client, caregiver)
    await dispatch(db_session)

    response = await client.put(permissions_url(link_id), headers=headers, json=NOTHING)
    assert response.status_code == 200
    # The 00:00 dose of 13/10, an hour later: no longer alerted.
    assert await dispatch(db_session, ALERT_NOW + timedelta(hours=5)) == 0
    assert len(sent.pushes) == 1
    # Nor shown.
    assert (await overview(client, caregiver, link_id))["dose_alerts"] is None


async def test_each_alert_is_in_the_activity_of_the_person(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    _headers, _caregiver, link_id = await link(client, sent)

    await dispatch(db_session)

    events = list(
        await db_session.scalars(
            select(AuditEvent).where(AuditEvent.action == "caregiver_alert_sent")
        )
    )
    assert [(event.resource_type, event.resource_id) for event in events] == [
        ("caregiver_link", str(link_id))
    ]


async def test_doses_of_the_same_time_go_in_one_alert(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    headers, caregiver, _link_id = await link(client, sent)
    await add_treatment(client, headers, name="Metformina", times=["08:00", "16:00", "00:00"])
    await with_channels(client, caregiver)

    assert await dispatch(db_session) == 2

    ((_endpoint, push),) = sent.pushes
    ((_mailbox, email),) = sent.emails
    assert push.title == "Paciente Demo: hay tomas sin registrar"
    assert "Enalapril" in email_text(email) and "Metformina" in email_text(email)


async def test_the_doses_of_a_person_who_shares_alerts_keep_being_generated(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    headers, _caregiver, _link_id = await link(client, sent)
    later = FROZEN_NOW + timedelta(days=20)

    checked = await reminder_service.extend_reminded_accounts(db_session, later)

    assert checked == 1
    newest = await db_session.scalar(select(func.max(Dose.scheduled_at)))
    assert newest is not None and newest.replace(tzinfo=timezone.utc) > later
    assert headers  # The person never opened the agenda again.

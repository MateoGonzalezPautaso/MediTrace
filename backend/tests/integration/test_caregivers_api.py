"""Caregiver invitations (HU21): invite, cancel, accept and decline."""

from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.privacy import POLICY_VERSION
from app.models.audit import AuditEvent
from app.models.caregiver import CaregiverLink
from app.services import notifications
from app.services.caregiver_service import build_invitation_message, invitation_path
from app.services.notifications import ReminderMessage

CAREGIVERS_URL = "/api/v1/caregivers"
INVITE_URL = "/api/v1/caregivers/invitations"
CARED_URL = "/api/v1/caregivers/cared-people"

PATIENT_EMAIL = "paciente.demo@example.com"
CAREGIVER_EMAIL = "cuidador.demo@example.com"


async def register(
    client: AsyncClient, email: str, full_name: str = "Persona Sintética"
) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": full_name,
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']['access_token']}"}


async def patient(client: AsyncClient) -> dict[str, str]:
    return await register(client, PATIENT_EMAIL, "Paciente Demo")


async def invite(client: AsyncClient, headers: dict[str, str], email: str = CAREGIVER_EMAIL) -> Any:
    return await client.post(INVITE_URL, headers=headers, json={"email": email})


def code_of(invitation: dict[str, Any]) -> str:
    """The code in the link of an invitation just sent."""
    return parse_qs(urlsplit(invitation["invitation_link"]).fragment)["codigo"][0]


async def accept(client: AsyncClient, headers: dict[str, str], invitation: dict[str, Any]) -> Any:
    """Accept ``invitation`` (the body of the invite response) with the code of its link."""
    return await client.post(
        f"{INVITE_URL}/{invitation['id']}/accept",
        headers=headers,
        json={"code": code_of(invitation)},
    )


async def actions(db_session: AsyncSession) -> list[tuple[str, str | None]]:
    events = await db_session.scalars(select(AuditEvent).order_by(AuditEvent.created_at))
    return [
        (event.action, event.resource_type)
        for event in events
        if event.action.startswith("caregiver")
    ]


class Outbox:
    def __init__(self) -> None:
        self.emails: list[tuple[str, ReminderMessage]] = []
        self.ok = True

    async def send_email(self, recipient: str, message: ReminderMessage) -> bool:
        self.emails.append((recipient, message))
        return self.ok


@pytest.fixture(autouse=True)
def no_email(monkeypatch: pytest.MonkeyPatch) -> None:
    """Start from a server without SMTP, whatever a local backend/.env says."""
    settings = get_settings()
    for name in ("smtp_host", "smtp_username", "mail_from"):
        monkeypatch.setattr(settings, name, "")


@pytest.fixture
def outbox(monkeypatch: pytest.MonkeyPatch, no_email: None) -> Outbox:
    """A server with SMTP configured (synthetic values) that captures the emails."""
    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "mail_from", "invitaciones@example.com")
    box = Outbox()
    monkeypatch.setattr(notifications, "send_email", box.send_email)
    return box


async def test_inviting_creates_a_pending_invitation(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await patient(client)

    response = await invite(client, headers, "  Cuidador.Demo@Example.com ")

    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "pending"
    assert body["email"] == CAREGIVER_EMAIL
    assert body["full_name"] is None
    assert body["responded_at"] is None
    # No SMTP: the invitation exists anyway, and the response says the email did not go out.
    assert body["email_sent"] is False

    listed = (await client.get(CAREGIVERS_URL, headers=headers)).json()
    assert [(item["id"], item["status"], item["email"]) for item in listed] == [
        (body["id"], "pending", CAREGIVER_EMAIL)
    ]
    assert await actions(db_session) == [("caregiver_invited", "caregiver_link")]


async def test_the_invitation_email_names_who_invites(client: AsyncClient, outbox: Outbox) -> None:
    headers = await patient(client)

    response = await invite(client, headers)

    assert response.json()["email_sent"] is True
    [(recipient, message)] = outbox.emails
    assert recipient == CAREGIVER_EMAIL
    assert message.email_subject == "Te invitaron a ser cuidador en MediTrace"
    assert "«Paciente Demo»" in message.email_paragraphs[0]
    assert PATIENT_EMAIL in message.email_paragraphs[0]
    # The link carries the invitation, its code and the account it is for, after "#".
    invitation = response.json()
    assert message.path == (
        f"/invitacion-cuidador#invitacion={invitation['id']}&codigo={code_of(invitation)}"
        f"&correo={CAREGIVER_EMAIL}"
    )
    assert invitation["invitation_link"] == f"http://localhost:5173{message.path}"


async def test_the_answer_does_not_tell_whether_the_email_has_an_account(
    client: AsyncClient, outbox: Outbox
) -> None:
    await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)

    with_account = (await invite(client, headers, CAREGIVER_EMAIL)).json()
    without_account = (await invite(client, headers, "sin.cuenta@example.com")).json()

    ignored = {"id", "email", "invited_at", "invitation_link"}
    assert {k: v for k, v in with_account.items() if k not in ignored} == {
        k: v for k, v in without_account.items() if k not in ignored
    }
    assert [recipient for recipient, _ in outbox.emails] == [
        CAREGIVER_EMAIL,
        "sin.cuenta@example.com",
    ]


async def test_a_failed_email_keeps_the_invitation(client: AsyncClient, outbox: Outbox) -> None:
    outbox.ok = False
    headers = await patient(client)

    response = await invite(client, headers)

    assert response.status_code == 201
    assert response.json()["email_sent"] is False
    assert len((await client.get(CAREGIVERS_URL, headers=headers)).json()) == 1


async def test_the_name_chosen_by_who_invites_stays_out_of_the_subject() -> None:
    """Audit 09/11: the subject carried the account name, any text up to 120
    characters, to any address, from the team's mailbox."""

    class Inviter:
        full_name = "Banco Ejemplo: tu cuenta se bloqueó, llamá al 0800\r\nBcc: otra@example.com"
        email = PATIENT_EMAIL

    path = invitation_path(1, "codigo", CAREGIVER_EMAIL)
    message = build_invitation_message(Inviter(), CAREGIVER_EMAIL, path)  # type: ignore[arg-type]

    for seen_first in (message.email_subject, message.title, message.body):
        assert "Banco" not in seen_first and "\n" not in seen_first and "\r" not in seen_first
    assert "«Banco Ejemplo: tu cuenta se bloqueó, llamá al 0800 Bcc: otra@example.com»" in (
        message.email_paragraphs[0]
    )


async def test_inviting_the_own_email_is_rejected(client: AsyncClient) -> None:
    headers = await patient(client)

    response = await invite(client, headers, PATIENT_EMAIL.upper())

    assert response.status_code == 422
    [issue] = response.json()["detail"]
    assert issue["loc"] == ["body", "email"]
    assert "propio correo" in issue["msg"]


async def test_an_invalid_email_is_rejected(client: AsyncClient) -> None:
    headers = await patient(client)

    response = await invite(client, headers, "no-es-un-correo")

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "email"]


async def test_the_same_email_cannot_be_invited_twice(client: AsyncClient) -> None:
    headers = await patient(client)
    await invite(client, headers)

    response = await invite(client, headers, CAREGIVER_EMAIL.upper())

    assert response.status_code == 409
    assert "pendiente" in response.json()["detail"]


async def test_two_patients_can_invite_the_same_person(client: AsyncClient) -> None:
    first = await patient(client)
    second = await register(client, "otra.paciente@example.com", "Otra Paciente")

    assert (await invite(client, first)).status_code == 201
    assert (await invite(client, second)).status_code == 201


async def test_the_invited_account_sees_who_invites(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL, "Cuidador Demo")
    stranger = await register(client, "otra.cuenta@example.com")
    headers = await patient(client)
    invitation_id = (await invite(client, headers)).json()["id"]

    received = (await client.get(CARED_URL, headers=caregiver)).json()

    assert received == [
        {
            "id": invitation_id,
            "status": "pending",
            "full_name": "Paciente Demo",
            "email": PATIENT_EMAIL,
            "invited_at": received[0]["invited_at"],
            "responded_at": None,
            # Nothing is shared until the patient chooses it (HU22).
            "permissions": {
                "active_treatments": False,
                "upcoming_doses": False,
                "skipped_doses": False,
                "stock": False,
                "dose_alerts": False,
            },
        }
    ]
    assert (await client.get(CARED_URL, headers=stranger)).json() == []
    # The patient does not see their own invitation as one to answer.
    assert (await client.get(CARED_URL, headers=headers)).json() == []


async def test_an_account_created_after_the_invitation_sees_it(client: AsyncClient) -> None:
    headers = await patient(client)
    await invite(client, headers, "nueva.cuenta@example.com")

    # The person follows the email and signs up with that address (any case).
    caregiver = await register(client, "Nueva.Cuenta@example.com", "Cuenta Nueva")

    [received] = (await client.get(CARED_URL, headers=caregiver)).json()
    assert received["status"] == "pending"
    assert received["full_name"] == "Paciente Demo"


async def test_accepting_links_the_caregiver_to_who_invited(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL, "Cuidador Demo")
    headers = await patient(client)
    invitation = (await invite(client, headers)).json()

    response = await accept(client, caregiver, invitation)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "accepted"
    assert body["full_name"] == "Paciente Demo"
    assert body["responded_at"] is not None

    [mine] = (await client.get(CAREGIVERS_URL, headers=headers)).json()
    assert (mine["status"], mine["full_name"], mine["email"]) == (
        "accepted",
        "Cuidador Demo",
        CAREGIVER_EMAIL,
    )
    [cared] = (await client.get(CARED_URL, headers=caregiver)).json()
    assert cared["status"] == "accepted"

    link = await db_session.scalar(select(CaregiverLink))
    assert link is not None
    await db_session.refresh(link)
    caregiver_profile = (await client.get("/api/v1/auth/me", headers=caregiver)).json()
    patient_profile = (await client.get("/api/v1/auth/me", headers=headers)).json()
    assert str(link.caregiver_id) == caregiver_profile["id"]
    assert str(link.patient_id) == patient_profile["id"]

    # Each account sees its side in its own activity.
    events = list(await db_session.scalars(select(AuditEvent)))
    by_action = {event.action: str(event.user_id) for event in events}
    assert by_action["caregiver_invitation_accepted"] == caregiver_profile["id"]
    assert by_action["caregiver_added"] == patient_profile["id"]


async def test_only_the_invited_email_can_accept(client: AsyncClient) -> None:
    stranger = await register(client, "otra.cuenta@example.com")
    headers = await patient(client)
    invitation = (await invite(client, headers)).json()
    invitation_id = invitation["id"]

    for account in (stranger, headers):
        response = await accept(client, account, invitation)
        assert response.status_code == 404
        response = await client.post(f"{INVITE_URL}/{invitation_id}/decline", headers=account)
        assert response.status_code == 404


async def test_an_account_with_the_invited_email_needs_the_code_of_the_link(
    client: AsyncClient,
) -> None:
    """Account emails are not verified: whoever signs up first with the invited email
    must not get the patient's data without the link the invitation sent."""
    headers = await patient(client)
    everything = dict.fromkeys(
        ("active_treatments", "upcoming_doses", "skipped_doses", "stock"), True
    )
    invitation = (
        await client.post(
            INVITE_URL, headers=headers, json={"email": CAREGIVER_EMAIL, "permissions": everything}
        )
    ).json()
    signed_up_first = await register(client, CAREGIVER_EMAIL, "Otra persona")
    url = f"{INVITE_URL}/{invitation['id']}/accept"

    for body in ({"code": "adivinado"}, {"code": code_of(invitation)[:-1]}):
        response = await client.post(url, headers=signed_up_first, json=body)
        assert response.status_code == 403
        assert response.json()["code"] == "invitation_code_invalid"
    assert (await client.post(url, headers=signed_up_first)).status_code == 422

    [still_pending] = (await client.get(CAREGIVERS_URL, headers=headers)).json()
    assert still_pending["status"] == "pending"
    cared = await client.get(f"{CARED_URL}/{invitation['id']}", headers=signed_up_first)
    assert cared.status_code == 404


async def test_the_code_is_stored_hashed_and_used_once(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation = (await invite(client, headers)).json()
    link = await db_session.scalar(select(CaregiverLink))
    assert link is not None
    assert link.invitation_code_hash is not None
    assert code_of(invitation) not in link.invitation_code_hash

    assert (await accept(client, caregiver, invitation)).status_code == 200

    await db_session.refresh(link)
    assert link.invitation_code_hash is None


async def test_inviting_again_sends_a_new_code(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    first = (await invite(client, headers)).json()
    await client.post(f"{INVITE_URL}/{first['id']}/decline", headers=caregiver)

    second = (await invite(client, headers)).json()

    assert second["id"] == first["id"]
    assert code_of(second) != code_of(first)
    old = await accept(client, caregiver, first)
    assert old.status_code == 403
    assert (await accept(client, caregiver, second)).status_code == 200


async def test_an_answered_invitation_cannot_be_answered_again(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation = (await invite(client, headers)).json()
    invitation_id = invitation["id"]
    await accept(client, caregiver, invitation)

    again = await accept(client, caregiver, invitation)
    decline = await client.post(f"{INVITE_URL}/{invitation_id}/decline", headers=caregiver)

    assert again.status_code == 409
    assert decline.status_code == 409


async def test_an_accepted_caregiver_cannot_be_invited_again(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    await accept(client, caregiver, (await invite(client, headers)).json())

    response = await invite(client, headers)

    assert response.status_code == 409
    assert "ya aceptó" in response.json()["detail"]


async def test_declining_lets_the_patient_invite_again(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation_id = (await invite(client, headers)).json()["id"]

    response = await client.post(f"{INVITE_URL}/{invitation_id}/decline", headers=caregiver)

    assert response.status_code == 204
    [mine] = (await client.get(CAREGIVERS_URL, headers=headers)).json()
    assert mine["status"] == "declined"
    assert mine["full_name"] is None
    assert (await client.get(CARED_URL, headers=caregiver)).json() == []

    again = await invite(client, headers)

    assert again.status_code == 201
    assert again.json()["id"] == invitation_id
    assert again.json()["status"] == "pending"
    assert again.json()["responded_at"] is None
    assert len(outbox.emails) == 2
    assert [item["status"] for item in (await client.get(CARED_URL, headers=caregiver)).json()] == [
        "pending"
    ]
    assert await actions(db_session) == [
        ("caregiver_invited", "caregiver_link"),
        ("caregiver_invitation_declined", "caregiver_link"),
        ("caregiver_invited", "caregiver_link"),
    ]


async def test_cancelling_a_pending_invitation_removes_it(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation = (await invite(client, headers)).json()
    invitation_id = invitation["id"]

    response = await client.delete(f"{INVITE_URL}/{invitation_id}", headers=headers)

    assert response.status_code == 204
    assert (await client.get(CAREGIVERS_URL, headers=headers)).json() == []
    assert (await client.get(CARED_URL, headers=caregiver)).json() == []
    late = await accept(client, caregiver, invitation)
    assert late.status_code == 404
    assert ("caregiver_invitation_cancelled", "caregiver_link") in await actions(db_session)
    # The same email can be invited again after cancelling.
    assert (await invite(client, headers)).status_code == 201


async def test_a_declined_invitation_can_be_removed_from_the_list(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation_id = (await invite(client, headers)).json()["id"]
    await client.post(f"{INVITE_URL}/{invitation_id}/decline", headers=caregiver)

    response = await client.delete(f"{INVITE_URL}/{invitation_id}", headers=headers)

    assert response.status_code == 204
    assert (await client.get(CAREGIVERS_URL, headers=headers)).json() == []


async def test_an_accepted_invitation_cannot_be_cancelled(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation = (await invite(client, headers)).json()
    invitation_id = invitation["id"]
    await accept(client, caregiver, invitation)

    response = await client.delete(f"{INVITE_URL}/{invitation_id}", headers=headers)

    assert response.status_code == 409
    listed = (await client.get(CAREGIVERS_URL, headers=headers)).json()
    assert [item["status"] for item in listed] == ["accepted"]


async def test_only_the_patient_can_cancel(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation_id = (await invite(client, headers)).json()["id"]

    response = await client.delete(f"{INVITE_URL}/{invitation_id}", headers=caregiver)

    assert response.status_code == 404
    assert len((await client.get(CAREGIVERS_URL, headers=headers)).json()) == 1


async def test_inviting_and_accepting_need_a_current_consent(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    invitation = (await invite(client, headers, CAREGIVER_EMAIL)).json()
    invitation_id = invitation["id"]
    other_id = (await invite(client, headers, "otra.persona@example.com")).json()["id"]

    await client.post("/api/v1/consent/revoke", headers=headers)
    await client.post("/api/v1/consent/revoke", headers=caregiver)

    refused_invite = await invite(client, headers, "tercera@example.com")
    refused_accept = await accept(client, caregiver, invitation)
    assert refused_invite.status_code == 403
    assert refused_invite.json()["code"] == "consent_required"
    assert refused_accept.status_code == 403
    assert refused_accept.json()["code"] == "consent_required"

    # Stopping to share is always possible, and reading stays open.
    declined = await client.post(f"{INVITE_URL}/{invitation_id}/decline", headers=caregiver)
    assert declined.status_code == 204
    assert (await client.delete(f"{INVITE_URL}/{other_id}", headers=headers)).status_code == 204
    assert (await client.get(CAREGIVERS_URL, headers=headers)).status_code == 200


async def test_invitations_are_rate_limited_per_account(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "caregiver_invite_rate_limit", 2)
    headers = await patient(client)

    assert (await invite(client, headers, "uno@example.com")).status_code == 201
    assert (await invite(client, headers, "dos@example.com")).status_code == 201
    response = await invite(client, headers, "tres@example.com")

    assert response.status_code == 429
    assert response.headers["Retry-After"]


async def test_every_endpoint_needs_a_session(client: AsyncClient) -> None:
    calls = [
        client.get(CAREGIVERS_URL),
        client.get(CARED_URL),
        client.post(INVITE_URL, json={"email": CAREGIVER_EMAIL}),
        client.delete(f"{INVITE_URL}/1"),
        client.post(f"{INVITE_URL}/1/accept"),
        client.post(f"{INVITE_URL}/1/decline"),
    ]
    for call in calls:
        assert (await call).status_code == 401

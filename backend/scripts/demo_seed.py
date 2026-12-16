"""Carga una cuenta de demostración con dos semanas de uso, para probar a mano.

Uso (con docker compose levantado):

    docker compose exec -T backend python /app/scripts/demo_seed.py
    docker compose exec -T backend python /app/scripts/demo_seed.py --reset

Contra el despliegue de Render (ver docs/despliegue.md), con la URL externa de la
base y la de la API:

    docker compose run --rm --no-deps \
        -e DATABASE_URL='postgresql://…?ssl=require' \
        -e DEMO_API_URL=https://meditrace-cetec-api.onrender.com/api/v1 \
        backend python /app/scripts/demo_seed.py --reset

Solo para la base de desarrollo o la del despliegue de demostración. Todo se crea
con la API real (validaciones, auditoría, stock y alertas incluidas) y después se
corren las fechas hacia atrás con SQL, para que parezca que la persona usó
MediTrace desde hace dos semanas:

Sigue el storytelling de la demo: María, de 72 años, y su hija.

* María Fernández, la cuenta principal: cinco medicamentos, cuatro tratamientos
  con horario (uno ya finalizado) y uno según necesidad, tomas realizadas,
  omitidas con motivo, pospuestas y sin registrar, stock bajo y su actividad.
  Hoy registró el losartán de las 08:00 a las 08:10 y la metformina de las 13:00
  quedó sin registrar.
* Cuidadores: Carolina, su hija (aceptó, consulta los datos y recibió las
  alertas de tomas sin registrar, incluida la de hoy), Sofía (aceptó y después
  se le revocó el acceso) y una invitación pendiente a Elena, que no tiene cuenta.
* Tres versiones de resumen y cinco enlaces temporales en distintos estados
  (vencidos con y sin accesos, uno vigente con accesos y uno vigente sin abrir),
  para HU29. Los accesos llevan el nombre que escribió quien abrió el enlace;
  uno queda sin nombre, como los registrados antes de HU29.

Con ``--reset`` borra antes las cuentas de demostración con la eliminación de
HU31 y las vuelve a crear. Los datos son sintéticos; los correos son alias
+paciente1 y +cuidadorN de la casilla de pruebas de recordatorios. Los enlaces
vigentes se imprimen al final: el secreto no se guarda en la base.
"""

import argparse
import asyncio
import os
import random
import sys
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from urllib.parse import parse_qs
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import text

from app.core.database import AsyncSessionLocal
from app.core.privacy import POLICY_VERSION

# La API a la que se le crean los datos: la local, o la del despliegue con DEMO_API_URL.
BASE = os.environ.get("DEMO_API_URL", "http://localhost:8000/api/v1").rstrip("/")
TIMEZONE = "America/Argentina/Buenos_Aires"
ZONE = ZoneInfo(TIMEZONE)
PASSWORD = "Synthetic#2026"
WRONG_PASSWORD = "Equivocada#2026"

PATIENT = {
    "email": "meditrace.recordatorios+paciente1@gmail.com",
    "full_name": "María Fernández",
}
DAUGHTER = {
    "email": "meditrace.recordatorios+cuidador1@gmail.com",
    "full_name": "Carolina Fernández",
}
SOFIA = {"email": "meditrace.recordatorios+cuidador2@gmail.com", "full_name": "Sofía Gómez"}
ELENA_EMAIL = "meditrace.recordatorios+cuidador3@gmail.com"
DEMO_ACCOUNTS = (PATIENT, DAUGHTER, SOFIA)
# Cuentas de versiones anteriores del script: --reset también las borra.
LEGACY_EMAILS = ("lucia.fernandez@example.com", "martin.fernandez@example.com")

DAYS = 14  # How long ago the account was created.

rng = random.Random(29)
now = datetime.now(UTC)
today = now.astimezone(ZONE).date()


def at(days_ago: int, hour: int, minute: int = 0) -> datetime:
    """An instant of a past day, on the account's clock, in UTC."""
    local = datetime.combine(today - timedelta(days=days_ago), time(hour, minute), ZONE)
    return local.astimezone(UTC)


def clamp(instant: datetime) -> datetime:
    """Never in the future: the seed may run early in the day."""
    return min(instant, now - timedelta(minutes=1))


# --- Database helpers -------------------------------------------------------------


async def sql(statement: str, **params: object) -> list:
    async with AsyncSessionLocal() as session:
        result = await session.execute(text(statement), params)
        rows = result.fetchall() if result.returns_rows else []
        await session.commit()
        return rows


async def db_now() -> datetime:
    return (await sql("SELECT clock_timestamp()"))[0][0]


class Backdate:
    """Moves to ``when`` every audit event recorded inside the block."""

    def __init__(self, when: datetime) -> None:
        self.when = when

    async def __aenter__(self) -> None:
        self.since = await db_now()

    async def __aexit__(self, *exc: object) -> None:
        if exc[0] is None:
            await sql(
                "UPDATE audit_events SET created_at = CAST(:when AS timestamptz) "
                "+ (created_at - CAST(:since AS timestamptz)) "
                "WHERE created_at >= CAST(:since AS timestamptz)",
                when=self.when,
                since=self.since,
            )


# --- API client -------------------------------------------------------------------


class Api:
    def __init__(self, client: httpx.AsyncClient, token: str | None = None) -> None:
        self.client = client
        self.token = token

    async def call(self, method: str, path: str, expected: int | tuple = (200, 201), **kw):
        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        response = await self.client.request(method, BASE + path, headers=headers, **kw)
        codes = expected if isinstance(expected, tuple) else (expected,)
        if response.status_code not in codes:
            sys.exit(f"{method} {path} respondió {response.status_code}: {response.text}")
        return response.json() if response.content else None


async def register(client: httpx.AsyncClient, account: dict) -> tuple[Api, dict]:
    body = await Api(client).call(
        "POST",
        "/auth/register",
        json={
            **account,
            "password": PASSWORD,
            "timezone": TIMEZONE,
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )
    return Api(client, body["token"]["access_token"]), body["user"]


async def login(client: httpx.AsyncClient, email: str, password: str = PASSWORD) -> Api | None:
    response = await client.post(BASE + "/auth/login", json={"email": email, "password": password})
    if response.status_code != 200:
        return None
    return Api(client, response.json()["token"]["access_token"])


async def reset(client: httpx.AsyncClient) -> None:
    for email in [account["email"] for account in DEMO_ACCOUNTS] + list(LEGACY_EMAILS):
        api = await login(client, email)
        if api is None:
            continue
        info = await api.call("GET", "/user-data/deletion-info")
        await api.call(
            "POST",
            "/user-data/deletion",
            json={
                "confirmed": True,
                "policy_version": info["policy_version"],
                "password": PASSWORD,
            },
        )
        print(f"Borrada la cuenta {email}")


async def set_created(table: str, row_id: object, when: datetime, column: str = "created_at"):
    await sql(f"UPDATE {table} SET {column} = :when WHERE id = :id", when=when, id=row_id)


# --- Plan -------------------------------------------------------------------------


@dataclass
class Med:
    key: str
    name: str
    presentation: str
    stock: str
    threshold: int | None
    id: int = 0


MEDS = [
    Med("losartan", "Losartán", "Comprimidos 50 mg", "60", 7),
    # Today's 13:00 stays unregistered: 17 leaves it at «te alcanza para 5 tomas».
    Med("metformina", "Metformina", "Comprimidos 850 mg", "17", 7),
    Med("atorvastatina", "Atorvastatina", "Comprimidos 20 mg", "30", None),
    Med("amoxicilina", "Amoxicilina", "Cápsulas 500 mg", "21", None),
    Med("ibuprofeno", "Ibuprofeno", "Comprimidos 400 mg", "10", None),
]


@dataclass
class Plan:
    med: str
    frequency: int | None
    times: list[str]
    starts_ago: int
    ends_ago: int | None = None  # Finished treatments.
    id: int = 0


PLANS = [
    Plan("losartan", 12, ["08:00", "20:00"], DAYS),
    Plan("metformina", 24, ["13:00"], DAYS),
    Plan("atorvastatina", 24, ["22:00"], DAYS - 3),
    Plan("amoxicilina", 8, ["06:00", "14:00", "22:00"], DAYS, ends_ago=DAYS - 6),
    Plan("ibuprofeno", None, [], DAYS),
]

# Exceptions to «taken», by (medication, days ago, "HH:MM").
SKIPPED = {
    ("losartan", 10, "20:00"): ("forgot", None),
    ("amoxicilina", 11, "14:00"): ("unwanted_effect", None),
    ("metformina", 5, "13:00"): ("not_available", None),
    ("atorvastatina", 3, "22:00"): ("other", "Estaba de viaje y no la llevé."),
    ("losartan", 2, "08:00"): ("professional_advice", None),
}
NOT_REGISTERED = {
    ("atorvastatina", 7, "22:00"),
    ("metformina", 4, "13:00"),
    ("losartan", 4, "20:00"),
    # The storytelling: one afternoon a dose stays unregistered and her daughter is told.
    ("metformina", 0, "13:00"),
    ("losartan", 0, "20:00"),
    ("atorvastatina", 0, "22:00"),
}
POSTPONED = {("losartan", 1, "20:00")}
# Registered the next morning instead of right away.
LATE = {("metformina", 8, "13:00"), ("losartan", 6, "20:00")}
# Registered at an exact minute: «08:10, registrado por María».
EXACT = {("losartan", 0, "08:00"): 10}
AS_NEEDED = [(12, 16, 30, "1"), (8, 21, 10, "1"), (3, 9, 40, "0.5")]


async def seed(client: httpx.AsyncClient) -> None:
    patient, patient_user = await register(client, PATIENT)
    created = at(DAYS, 10, 15)
    await set_created("users", patient_user["id"], created)
    await sql("UPDATE users SET updated_at = :w WHERE id = :id", w=created, id=patient_user["id"])
    await sql(
        "UPDATE consent_records SET created_at = :w WHERE user_id = :id",
        w=created,
        id=patient_user["id"],
    )
    await sql(
        "UPDATE audit_events SET created_at = :w WHERE user_id = :id",
        w=created,
        id=patient_user["id"],
    )

    # Medications and treatments, loaded the first day.
    meds = {med.key: med for med in MEDS}
    for index, med in enumerate(MEDS):
        when = created + timedelta(minutes=4 + index * 3)
        async with Backdate(when):
            body = await patient.call(
                "POST",
                "/medications",
                json={
                    "name": med.name,
                    "presentation": med.presentation,
                    "stock_quantity": med.stock,
                    "low_stock_threshold": med.threshold,
                },
            )
        med.id = body["id"]
        await set_created("medications", med.id, when)
        await set_created("medications", med.id, when, "stock_updated_at")

    for index, plan in enumerate(PLANS):
        start = today - timedelta(days=plan.starts_ago)
        when = at(plan.starts_ago, 10, 40 + index * 4)
        payload = {
            "medication_id": meds[plan.med].id,
            "quantity": "1",
            "start_date": start.isoformat(),
            "is_continuous": plan.ends_ago is None,
        }
        if plan.ends_ago is not None:
            # A finished treatment no longer takes times: it ends today while the
            # schedule is saved, and the real end goes in afterwards.
            payload["end_date"] = today.isoformat()
        if plan.frequency is None:
            payload["schedule_type"] = "as_needed"
        else:
            payload["frequency_hours"] = plan.frequency
        async with Backdate(when):
            plan.id = (await patient.call("POST", "/treatments", json=payload))["id"]
            if plan.times:
                await patient.call(
                    "PUT", f"/treatments/{plan.id}/schedule", json={"times": plan.times}
                )
        await set_created("treatments", plan.id, when)
        if plan.ends_ago is not None:
            end = today - timedelta(days=plan.ends_ago)
            await sql("UPDATE treatments SET end_date = :d WHERE id = :id", d=end, id=plan.id)
            await sql(
                "DELETE FROM doses WHERE treatment_id = :id AND scheduled_at >= :limit",
                id=plan.id,
                limit=datetime.combine(end + timedelta(days=1), time(0), ZONE),
            )
        if plan.times:
            # Generate from the first day, as if the schedule existed back then.
            await sql(
                "UPDATE treatments SET doses_generated_until = :w WHERE id = :id",
                w=datetime.combine(start, time(0), ZONE),
                id=plan.id,
            )

    # Reading the history generates the days in between; today comes from the agenda.
    yesterday = today - timedelta(days=1)
    doses = []
    offset = 0
    while True:
        page = await patient.call(
            "GET",
            "/doses/history",
            params={
                "start_date": (today - timedelta(days=DAYS)).isoformat(),
                "end_date": yesterday.isoformat(),
                "limit": 200,
                "offset": offset,
            },
        )
        doses += page["doses"]
        if not page["has_more"]:
            break
        offset += 200
    doses += (await patient.call("GET", "/doses", params={"date": today.isoformat()}))["doses"]
    med_of_treatment = {plan.id: plan.med for plan in PLANS}
    setup_done = at(DAYS, 11, 5)

    # Logins on a few days, and a wrong password once.
    for days_ago, hour, minute, password in (
        (9, 8, 2, PASSWORD),
        (6, 19, 58, WRONG_PASSWORD),
        (6, 19, 59, PASSWORD),
        (1, 7, 55, PASSWORD),
    ):
        async with Backdate(at(days_ago, hour, minute)):
            await login(client, PATIENT["email"], password)

    for dose in sorted(doses, key=lambda d: d["scheduled_at"] or d["occurred_at"]):
        if dose["scheduled_at"] is None:
            continue
        scheduled = datetime.fromisoformat(dose["scheduled_at"])
        if scheduled > now:
            continue
        local = scheduled.astimezone(ZONE)
        days_ago = (today - local.date()).days
        key = (med_of_treatment[dose["treatment_id"]], days_ago, f"{local:%H:%M}")
        if key in NOT_REGISTERED:
            continue
        path = f"/doses/{dose['id']}"
        if key in POSTPONED:
            registered = scheduled + timedelta(minutes=6)
            async with Backdate(registered):
                await patient.call("POST", path + "/postpone", json={"minutes": 30})
            await sql(
                "UPDATE doses SET registered_at = :r, postponed_until = :p WHERE id = :id",
                r=registered,
                p=scheduled + timedelta(minutes=36),
                id=dose["id"],
            )
            continue
        if key in SKIPPED:
            reason, note = SKIPPED[key]
            registered = clamp(scheduled + timedelta(minutes=rng.randint(20, 90)))
            async with Backdate(registered):
                payload = {"reason": reason, **({"note": note} if note else {})}
                await patient.call("POST", path + "/skipped", json=payload)
        else:
            if key in LATE:
                registered = datetime.combine(local.date() + timedelta(days=1), time(8, 20), ZONE)
            elif key in EXACT:
                registered = scheduled + timedelta(minutes=EXACT[key])
            else:
                registered = scheduled + timedelta(minutes=rng.randint(-15, 40))
            # The doses of the first morning were registered once she set everything up.
            registered = clamp(max(registered, setup_done))
            async with Backdate(registered):
                await patient.call("POST", path + "/taken")
        await sql("UPDATE doses SET registered_at = :r WHERE id = :id", r=registered, id=dose["id"])

    as_needed = next(plan for plan in PLANS if plan.frequency is None)
    for days_ago, hour, minute, quantity in AS_NEEDED:
        occurred = at(days_ago, hour, minute)
        async with Backdate(occurred + timedelta(minutes=4)):
            body = await patient.call(
                "POST",
                "/doses/as-needed",
                json={
                    "treatment_id": as_needed.id,
                    "quantity": quantity,
                    "occurred_at": occurred.isoformat(),
                    "client_request_id": str(uuid.uuid4()),
                },
            )
        await sql(
            "UPDATE doses SET registered_at = :r, created_at = :r WHERE id = :id",
            r=occurred + timedelta(minutes=4),
            id=body["id"],
        )

    # Doses created «when the day came»; stock and alerts at the last registration.
    await sql(
        "UPDATE doses SET created_at = "
        "GREATEST(CAST(:c AS timestamptz), scheduled_at - interval '14 days') "
        "WHERE user_id = :u AND scheduled_at IS NOT NULL",
        c=created,
        u=patient_user["id"],
    )
    await sql(
        "UPDATE medications m SET stock_updated_at = sub.last FROM ("
        "  SELECT t.medication_id, max(d.registered_at) AS last FROM doses d"
        "  JOIN treatments t ON t.id = d.treatment_id"
        "  WHERE d.status = 'taken' AND d.user_id = :u GROUP BY t.medication_id"
        ") sub WHERE m.id = sub.medication_id",
        u=patient_user["id"],
    )
    await sql(
        "UPDATE stock_alerts s SET created_at = m.stock_updated_at, "
        "sent_at = CASE WHEN s.sent_at IS NULL THEN NULL ELSE m.stock_updated_at END "
        "FROM medications m WHERE m.id = s.medication_id AND s.user_id = :u",
        u=patient_user["id"],
    )

    await seed_caregivers(client, patient, meds, doses, med_of_treatment)
    await seed_summaries(client, patient)


async def invite(patient: Api, email: str, permissions: dict, when: datetime) -> tuple[int, str]:
    async with Backdate(when):
        body = await patient.call(
            "POST", "/caregivers/invitations", json={"email": email, "permissions": permissions}
        )
    await sql("UPDATE caregiver_links SET invited_at = :w WHERE id = :id", w=when, id=body["id"])
    fragment = parse_qs(body["invitation_link"].split("#", 1)[1])
    return body["id"], fragment["codigo"][0]


async def accept(caregiver: Api, link_id: int, code: str, when: datetime) -> None:
    async with Backdate(when):
        await caregiver.call(
            "POST", f"/caregivers/invitations/{link_id}/accept", json={"code": code}
        )
    await sql("UPDATE caregiver_links SET responded_at = :w WHERE id = :id", w=when, id=link_id)


async def seed_caregivers(
    client: httpx.AsyncClient, patient: Api, meds: dict, doses: list, med_of_treatment: dict
) -> None:
    daughter, daughter_user = await register(client, DAUGHTER)
    sofia, sofia_user = await register(client, SOFIA)
    for user, when in ((daughter_user, at(12, 20, 40)), (sofia_user, at(6, 11, 50))):
        await set_created("users", user["id"], when)
        await sql("UPDATE users SET updated_at = :w WHERE id = :id", w=when, id=user["id"])
        for table in ("consent_records", "audit_events"):
            await sql(
                f"UPDATE {table} SET created_at = :w WHERE user_id = :id", w=when, id=user["id"]
            )

    daughter_link, code = await invite(
        patient,
        DAUGHTER["email"],
        {
            "active_treatments": True,
            "upcoming_doses": True,
            "skipped_doses": True,
            "stock": False,
            "dose_alerts": True,
        },
        at(12, 19, 5),
    )
    accepted = at(12, 21, 32)
    await accept(daughter, daughter_link, code, accepted)
    # Carolina checks how her mother is doing from time to time.
    for days_ago, hour, minute in ((11, 9, 15), (9, 18, 3), (5, 13, 45), (2, 21, 10), (0, 9, 30)):
        async with Backdate(clamp(at(days_ago, hour, minute))):
            await daughter.call("GET", f"/caregivers/cared-people/{daughter_link}")
    await seed_dose_alerts(daughter_link, accepted, doses, med_of_treatment)
    # Later she also shares the stock with him.
    async with Backdate(at(5, 14, 2)):
        await patient.call(
            "PUT",
            f"/caregivers/{daughter_link}/permissions",
            json={
                "active_treatments": True,
                "upcoming_doses": True,
                "skipped_doses": True,
                "stock": True,
                "dose_alerts": True,
            },
        )

    sofia_link, code = await invite(
        patient,
        SOFIA["email"],
        {
            "active_treatments": True,
            "upcoming_doses": False,
            "skipped_doses": False,
            "stock": True,
            "dose_alerts": False,
        },
        at(6, 10, 0),
    )
    await accept(sofia, sofia_link, code, at(6, 12, 15))
    async with Backdate(at(6, 12, 20)):
        await sofia.call("GET", f"/caregivers/cared-people/{sofia_link}")
    revoked = at(4, 18, 40)
    async with Backdate(revoked):
        await patient.call("POST", f"/caregivers/{sofia_link}/revoke")
    await sql("UPDATE caregiver_links SET revoked_at = :w WHERE id = :id", w=revoked, id=sofia_link)

    await invite(
        patient,
        ELENA_EMAIL,
        {
            "active_treatments": False,
            "upcoming_doses": True,
            "skipped_doses": False,
            "stock": False,
            "dose_alerts": False,
        },
        at(1, 17, 0),
    )


async def seed_dose_alerts(
    link_id: int, accepted: datetime, doses: list, med_of_treatment: dict
) -> None:
    """The alerts the daughter got for the doses that stayed unregistered (HU24).

    The scheduler sends them an hour after the dose, but only within a short grace
    period, so the past ones are written here as if they had gone out on time.
    Today's 13:00 is the storytelling's «Falta un registro»; if the seed runs before
    14:00, the scheduler sends that one itself when it is due.
    """
    after = timedelta(minutes=60)
    for dose in doses:
        if dose["scheduled_at"] is None:
            continue
        scheduled = datetime.fromisoformat(dose["scheduled_at"])
        local = scheduled.astimezone(ZONE)
        days_ago = (today - local.date()).days
        key = (med_of_treatment[dose["treatment_id"]], days_ago, f"{local:%H:%M}")
        if key not in NOT_REGISTERED or scheduled < accepted or scheduled + after > now:
            continue
        await sql(
            # Her last registration before the dose stands for her app's last sync.
            "INSERT INTO caregiver_alerts "
            "(link_id, generation, dose_id, due_at, sent_at, last_sync_at) "
            "SELECT l.id, l.generation, :dose, :due, :sent, ("
            "  SELECT max(d.registered_at) FROM doses d"
            "  WHERE d.user_id = l.patient_id AND d.registered_at <= :due"
            ") FROM caregiver_links l WHERE l.id = :link",
            dose=dose["id"],
            due=scheduled,
            sent=scheduled + after,
            link=link_id,
        )


@dataclass
class Link:
    summary: str
    created: datetime
    hours: int
    # When, and the name typed (HU29). None stands for an access recorded before
    # names were asked: it is opened with a name and the name removed afterwards.
    accesses: list[tuple[datetime, str | None]]
    label: str


async def seed_summaries(client: httpx.AsyncClient, patient: Api) -> None:
    # Old versions leave out the sections that would show later data.
    versions = {
        "v1": (at(9, 11, 0), ["personal_data", "current_medications"]),
        "v2": (at(2, 18, 0), ["personal_data", "active_treatments", "recent_treatments"]),
        "v3": (
            clamp(now - timedelta(minutes=25)),
            [
                "personal_data",
                "current_medications",
                "active_treatments",
                "recent_treatments",
                "dose_history",
            ],
        ),
    }
    summaries = {}
    for name, (when, categories) in versions.items():
        async with Backdate(when):
            body = await patient.call(
                "POST",
                "/summaries",
                json={"categories": dict.fromkeys(categories, True)},
            )
        summaries[name] = body["id"]
        await sql(
            "UPDATE generated_summaries SET generated_at = :w, "
            "content = jsonb_set(content::jsonb, '{today}', to_jsonb(CAST(:d AS text)))::json "
            "WHERE id = :id",
            w=when,
            d=when.astimezone(ZONE).date().isoformat(),
            id=body["id"],
        )

    links = [
        Link(
            "v1",
            at(9, 11, 2),
            72,
            [
                (at(9, 15, 20), "Dra. Marta Sosa"),
                (at(8, 9, 10), "Dra. Marta Sosa"),
                (at(7, 20, 45), "Carolina Fernández"),
            ],
            "v1, 72 h, vencido, con 3 accesos",
        ),
        Link("v1", at(8, 12, 0), 24, [], "v1, 24 h, vencido, nunca se abrió"),
        Link("v2", at(2, 18, 5), 48, [(at(2, 18, 30), None)], "v2, 48 h, vencido, sin nombre"),
        Link(
            "v2",
            at(1, 9, 0),
            72,
            [
                (at(1, 10, 45), "Pablo Iturra"),
                (at(1, 16, 2), "Dr. Pablo Iturra"),
                (clamp(at(0, 8, 30)), "Dra. Marta Sosa"),
            ],
            "v2, 72 h, vigente, con 3 accesos",
        ),
        Link("v3", clamp(now - timedelta(minutes=20)), 24, [], "v3, 24 h, vigente, sin abrir"),
    ]
    open_links = []
    for link in links:
        async with Backdate(link.created):
            body = await patient.call(
                "POST",
                f"/summaries/{summaries[link.summary]}/share-links",
                json={"expires_in_hours": link.hours},
            )
        token = body["url"].split("#", 1)[1]
        for _, viewer in link.accesses:
            await Api(client).call(
                "POST",
                "/shared-summaries/open",
                json={"token": token, "viewer_name": viewer or "Acceso anterior"},
            )
        await sql(
            "UPDATE summary_share_links SET created_at = :c, expires_at = :e WHERE id = :id",
            c=link.created,
            e=link.created + timedelta(hours=link.hours),
            id=body["id"],
        )
        accesses = await sql(
            "SELECT id FROM summary_share_accesses WHERE link_id = :id ORDER BY accessed_at",
            id=body["id"],
        )
        for (access_id,), (when, viewer) in zip(accesses, link.accesses, strict=True):
            await sql(
                "UPDATE summary_share_accesses SET accessed_at = :w, viewer_name = :n "
                "WHERE id = :id",
                w=when,
                n=viewer,
                id=access_id,
            )
        if link.created + timedelta(hours=link.hours) > now:
            open_links.append((link.label, body["url"]))

    print("\nEnlaces vigentes (el secreto solo se ve acá):")
    for label, url in open_links:
        print(f"  {label}: {url}")


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--reset", action="store_true", help="Borrar y recrear las cuentas demo")
    args = parser.parse_args()
    async with httpx.AsyncClient(timeout=30) as client:
        if args.reset:
            await reset(client)
        elif await login(client, PATIENT["email"]):
            sys.exit("La cuenta demo ya existe. Usá --reset para recrearla.")
        await seed(client)
    print(f"\nListo. Cuenta principal: {PATIENT['email']} (contraseña: {PASSWORD}).")
    print(f"Su hija: {DAUGHTER['email']}. Cuidadora revocada: {SOFIA['email']}.")
    print("Todas con la misma contraseña.")


if __name__ == "__main__":
    asyncio.run(main())

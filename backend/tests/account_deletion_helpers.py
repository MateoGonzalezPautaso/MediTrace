"""Synthetic graph and direct SQL counts used by HU31 API and database audits."""

import uuid
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.all_models import metadata
from app.models.audit import AuditAction, AuditEvent, AuditOutcome
from app.models.caregiver import CaregiverAlert, CaregiverLink
from app.models.catalog import CatalogImport
from app.models.consent_record import ConsentRecord
from app.models.dose import Dose
from app.models.medication import Medication
from app.models.refresh_token import RefreshToken
from app.models.reminder import DoseReminder, PushSubscription, ReminderPreference
from app.models.stock_alert import StockAlert
from app.models.treatment import Treatment
from app.models.treatment_schedule import TreatmentSchedule
from app.schemas.catalog import CatalogSnapshotRead
from tests.catalog_helpers import add_catalog_item

NOW = datetime(2026, 11, 6, 12, tzinfo=timezone.utc)


async def seed_graph(
    db: AsyncSession,
    owner: uuid.UUID,
    peer: uuid.UUID,
    third: uuid.UUID,
    email: str,
) -> dict[str, list[int]]:
    item = await add_catalog_item(db, "Producto sintético HU31")
    batch = await db.get(CatalogImport, item.import_batch_id)
    assert batch is not None
    snapshot = CatalogSnapshotRead(
        source_code=item.source_code,
        laboratory=item.laboratory,
        pharmaceutical_form=item.pharmaceutical_form,
        presentation=item.presentation,
        composition=item.composition,
        composition_is_truncated=item.composition_is_truncated,
        barcode=item.barcode,
        source_url=batch.source_url,
        extracted_on=batch.extracted_on,
        import_batch_id=batch.id,
    ).model_dump(mode="json")
    meds = []
    for account, deleted in ((owner, False), (owner, True), (peer, False)):
        medication = Medication(
            user_id=account,
            name=f"Producto sintético {len(meds)}",
            presentation="Envase de prueba",
            deleted_at=NOW if deleted else None,
            stock_quantity=Decimal("12"),
            stock_updated_at=NOW,
            low_stock_threshold=2,
            catalog_medication_id=item.id,
            catalog_snapshot=snapshot if not deleted else None,
        )
        # One live catalog selection per account.
        if len(meds) == 1:
            medication.catalog_medication_id = None
        db.add(medication)
        await db.flush()
        meds.append(medication)
    treatments, doses, schedules = [], [], []
    for index, medication in enumerate(meds):
        treatment = Treatment(
            user_id=medication.user_id,
            medication_id=medication.id,
            quantity=Decimal("1"),
            frequency_hours=24,
            start_date=NOW.date() - timedelta(days=3),
            end_date=None,
            is_continuous=True,
            schedule_type="fixed",
        )
        db.add(treatment)
        await db.flush()
        schedule = TreatmentSchedule(treatment_id=treatment.id, time_of_day=time(9))
        dose = Dose(
            user_id=medication.user_id,
            treatment_id=treatment.id,
            scheduled_at=NOW - timedelta(hours=index),
            status="skipped",
            registered_at=NOW,
            skip_reason="other",
            skip_note="Nota sintética de prueba",
            medication_id=medication.id,
            quantity=Decimal("1"),
            stock_deducted_quantity=Decimal("0"),
        )
        db.add_all([dose, schedule])
        await db.flush()
        db.add_all(
            [
                DoseReminder(dose_id=dose.id, remind_at=NOW, sent_at=NOW),
                StockAlert(
                    user_id=medication.user_id,
                    medication_id=medication.id,
                    remaining_doses=1,
                    threshold_doses=2,
                ),
            ]
        )
        treatments.append(treatment)
        doses.append(dose)
        schedules.append(schedule)
    manual_treatment = Treatment(
        user_id=owner,
        medication_id=meds[0].id,
        quantity=Decimal("0.5"),
        frequency_hours=None,
        start_date=NOW.date(),
        end_date=None,
        is_continuous=True,
        schedule_type="as_needed",
    )
    db.add(manual_treatment)
    await db.flush()
    manual = Dose(
        user_id=owner,
        treatment_id=manual_treatment.id,
        scheduled_at=None,
        occurred_at=NOW,
        client_request_id=uuid.uuid4(),
        status="taken",
        registered_at=NOW,
        medication_id=meds[0].id,
        quantity=Decimal("0.5"),
        stock_deducted_quantity=Decimal("0.5"),
    )
    db.add(manual)
    links = [
        CaregiverLink(
            patient_id=owner,
            caregiver_id=peer,
            invited_email="peer@example.com",
            status="accepted",
            invited_at=NOW,
            responded_at=NOW,
            share_dose_alerts=True,
        ),
        CaregiverLink(
            patient_id=peer,
            caregiver_id=owner,
            invited_email=email,
            status="accepted",
            invited_at=NOW,
            responded_at=NOW,
        ),
        CaregiverLink(
            patient_id=third,
            caregiver_id=None,
            invited_email=email,
            status="pending",
            invited_at=NOW,
        ),
        CaregiverLink(
            patient_id=peer,
            caregiver_id=third,
            invited_email="third@example.com",
            status="accepted",
            invited_at=NOW,
            responded_at=NOW,
        ),
    ]
    db.add_all(links)
    await db.flush()
    db.add_all(
        [
            CaregiverAlert(link_id=links[0].id, dose_id=doses[0].id, due_at=NOW, sent_at=NOW),
            CaregiverAlert(link_id=links[1].id, dose_id=doses[2].id, due_at=NOW, sent_at=NOW),
            CaregiverAlert(link_id=links[3].id, dose_id=doses[2].id, due_at=NOW, sent_at=NOW),
        ]
    )
    for account in (owner, peer):
        db.add_all(
            [
                ReminderPreference(
                    user_id=account,
                    email_enabled=True,
                    email=f"reminder-{account}@example.com",
                    verified_email=f"reminder-{account}@example.com",
                    email_token_hash=str(account).replace("-", "") * 2,
                    email_token_expires_at=NOW + timedelta(days=1),
                ),
                PushSubscription(
                    user_id=account,
                    endpoint=f"https://example.com/push/{account}",
                    p256dh="synthetic-push-key",
                    auth="synthetic-auth",
                ),
            ]
        )
    for account, link_id in (
        (owner, links[0].id),
        (peer, links[0].id),
        (peer, links[1].id),
        (third, links[2].id),
        (owner, 999999),
        (third, 999999),
        (peer, links[3].id),
    ):
        db.add(
            AuditEvent(
                user_id=account,
                action=AuditAction.CAREGIVER_ADDED,
                outcome=AuditOutcome.SUCCESS,
                resource_type="caregiver_link",
                resource_id=str(link_id),
                created_at=NOW,
            )
        )
    # Also remove an already detached reference to personal data.
    db.add(
        AuditEvent(
            user_id=None,
            action=AuditAction.DOSE_SKIPPED,
            outcome=AuditOutcome.SUCCESS,
            resource_type="dose",
            resource_id=str(doses[0].id),
            created_at=NOW,
        )
    )
    await db.commit()
    return {
        "medications": [m.id for m in meds[:2]],
        "treatments": [t.id for t in treatments[:2]] + [manual_treatment.id],
        "doses": [d.id for d in doses[:2]] + [manual.id],
        "treatment_schedules": [s.id for s in schedules[:2]],
        "caregiver_links": [link.id for link in links[:3]],
        "catalog_medications": [item.id],
        "peer_medications": [meds[2].id],
        "peer_doses": [doses[2].id],
        "peer_links": [links[3].id],
    }


async def table_counts(db: AsyncSession) -> dict[str, int]:
    """Independent SELECT COUNT(*) over every application table; no content is exposed."""
    return {
        table.name: int(await db.scalar(select(func.count()).select_from(table)) or 0)
        for table in metadata.sorted_tables
    }


async def assert_erased(
    db: AsyncSession,
    owner: uuid.UUID,
    email: str,
    graph: dict[str, list[int]],
) -> None:
    for model in (
        Medication,
        Treatment,
        Dose,
        ConsentRecord,
        RefreshToken,
        ReminderPreference,
        PushSubscription,
        StockAlert,
        AuditEvent,
    ):
        assert (
            await db.scalar(select(func.count()).select_from(model).where(model.user_id == owner))
            == 0
        )
    for name in ("medications", "treatments", "doses", "treatment_schedules", "caregiver_links"):
        table = metadata.tables[name]
        assert (
            await db.scalar(
                select(func.count()).select_from(table).where(table.c.id.in_(graph[name]))
            )
            == 0
        )
    assert (
        await db.scalar(
            select(func.count())
            .select_from(CaregiverLink)
            .where(
                CaregiverLink.invited_email == email,
            )
        )
        == 0
    )
    assert (
        await db.scalar(
            select(func.count())
            .select_from(AuditEvent)
            .where(
                AuditEvent.resource_type == "caregiver_link",
                AuditEvent.resource_id.in_([str(i) for i in graph["caregiver_links"]] + ["999999"]),
            )
        )
        == 0
    )
    assert (
        await db.scalar(
            select(func.count())
            .select_from(AuditEvent)
            .where(
                AuditEvent.resource_type == "dose",
                AuditEvent.resource_id.in_([str(i) for i in graph["doses"]]),
            )
        )
        == 0
    )
    for name, ids in (
        ("medications", "peer_medications"),
        ("doses", "peer_doses"),
        ("caregiver_links", "peer_links"),
        ("catalog_medications", "catalog_medications"),
    ):
        table = metadata.tables[name]
        assert await db.scalar(
            select(func.count())
            .select_from(table)
            .where(
                table.c.id.in_(graph[ids]),
            )
        ) == len(graph[ids])

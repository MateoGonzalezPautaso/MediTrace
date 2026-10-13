from datetime import date, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.models.treatment import Treatment
from app.schemas.treatment import TreatmentCreate, TreatmentDetailRead

VALID_TREATMENT = {
    "medication_id": 1,
    "quantity": "0.5",
    "frequency_hours": 8,
    "start_date": "2026-10-07",
    "end_date": "2026-10-21",
    "is_continuous": False,
}


@pytest.mark.parametrize(
    "changes",
    [
        {"medication_id": 0},
        {"medication_id": True},
        {"quantity": "0"},
        {"quantity": "-1"},
        {"quantity": "NaN"},
        {"quantity": "Infinity"},
        {"quantity": "0.0001"},
        {"quantity": "1000000000"},
        {"frequency_hours": 0},
        {"frequency_hours": 1.5},
        {"frequency_hours": True},
        {"frequency_hours": 2147483648},
        {"start_date": "2026-02-30"},
        {"end_date": "2026-10-06"},
        {"end_date": None},
        {"is_continuous": True},
        {"is_continuous": "false"},
        {"user_id": "another-account"},
    ],
)
def test_rejects_invalid_treatment(changes: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        TreatmentCreate.model_validate({**VALID_TREATMENT, **changes})


@pytest.mark.parametrize(
    "field", ["medication_id", "quantity", "frequency_hours", "start_date", "is_continuous"]
)
def test_requires_mandatory_fields(field: str) -> None:
    with pytest.raises(ValidationError):
        TreatmentCreate.model_validate({k: v for k, v in VALID_TREATMENT.items() if k != field})


def test_accepts_continuous_treatment_without_end_date() -> None:
    data = {**VALID_TREATMENT, "is_continuous": True}
    del data["end_date"]
    assert TreatmentCreate.model_validate(data).end_date is None


def test_accepts_single_day_treatment() -> None:
    data = TreatmentCreate.model_validate({**VALID_TREATMENT, "end_date": "2026-10-07"})
    assert data.start_date == data.end_date


TODAY = date(2026, 10, 13)


@pytest.mark.parametrize(
    ("is_continuous", "end_date", "expected"),
    [
        (True, None, True),
        (False, TODAY + timedelta(days=1), True),
        (False, TODAY, True),                      # el último día todavía cuenta como activo
        (False, TODAY - timedelta(days=1), False),
    ],
)
def test_treatment_is_active_rule(
    is_continuous: bool, end_date: date | None, expected: bool
) -> None:
    treatment = Treatment(is_continuous=is_continuous, end_date=end_date)
    assert treatment.is_active_on(TODAY) is expected


def _detail(is_active: bool) -> TreatmentDetailRead:
    return TreatmentDetailRead.model_validate(
        SimpleNamespace(
            id=1,
            medication=SimpleNamespace(
                id=1, name="Medicamento Demo", presentation="Comprimidos", created_at=datetime.now()
            ),
            quantity=Decimal("1"),
            frequency_hours=8,
            start_date=TODAY,
            end_date=None,
            is_continuous=True,
            is_active=is_active,
            created_at=datetime.now(),
        )
    )


@pytest.mark.parametrize(
    ("is_active", "status", "label"),
    [(True, "active", "Activo"), (False, "finished", "Finalizado")],
)
def test_detail_exposes_status_and_text_label(is_active: bool, status: str, label: str) -> None:
    dumped = _detail(is_active).model_dump(mode="json")
    assert dumped["status"] == status
    assert dumped["status_label"] == label

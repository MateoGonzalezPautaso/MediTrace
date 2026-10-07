import pytest
from pydantic import ValidationError

from app.schemas.treatment import TreatmentCreate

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

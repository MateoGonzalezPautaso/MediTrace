import pytest
from pydantic import ValidationError

from app.schemas.medication import MedicationCreate, MedicationUpdate


def test_create_valid_and_strips_whitespace() -> None:
    m = MedicationCreate(name="  Medicamento Demo  ", presentation=" Comprimidos 500 mg ")
    assert m.name == "Medicamento Demo"
    assert m.presentation == "Comprimidos 500 mg"


@pytest.mark.parametrize("payload", [
    {"name": "", "presentation": "Jarabe 120 ml"},
    {"name": "   ", "presentation": "Jarabe 120 ml"},
    {"name": "Medicamento Demo", "presentation": ""},
    {"presentation": "Jarabe 120 ml"},
    {"name": "Medicamento Demo"},
])
def test_create_requires_name_and_presentation(payload: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        MedicationCreate(**payload)


def test_update_partial_is_valid() -> None:
    u = MedicationUpdate(name="Otro Nombre")
    assert u.model_dump(exclude_unset=True) == {"name": "Otro Nombre"}


def test_update_empty_fails() -> None:
    with pytest.raises(ValidationError):
        MedicationUpdate()


def test_update_null_field_fails() -> None:
    with pytest.raises(ValidationError):
        MedicationUpdate(name=None)

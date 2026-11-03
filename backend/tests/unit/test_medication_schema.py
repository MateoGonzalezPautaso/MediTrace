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


# --- HU18: stock ---


@pytest.mark.parametrize("quantity", ["0", "0.000", "12", "12.5", "12.345"])
def test_create_accepts_a_non_negative_stock_with_up_to_three_decimals(quantity: str) -> None:
    m = MedicationCreate(
        name="Medicamento Demo", presentation="Comprimidos 500 mg", stock_quantity=quantity
    )
    assert m.stock_quantity is not None
    assert m.stock_quantity >= 0


def test_create_without_stock_leaves_it_uninformed() -> None:
    m = MedicationCreate(name="Medicamento Demo", presentation="Comprimidos 500 mg")
    assert m.stock_quantity is None


@pytest.mark.parametrize(
    ("quantity", "error_type"),
    [
        ("-1", "greater_than_equal"),
        ("1.2345", "decimal_max_places"),
        ("1234567890.123", "decimal_max_digits"),
        ("no-es-un-numero", "decimal_parsing"),
    ],
)
def test_create_rejects_an_invalid_stock(quantity: str, error_type: str) -> None:
    with pytest.raises(ValidationError) as error:
        MedicationCreate(
            name="Medicamento Demo",
            presentation="Comprimidos 500 mg",
            stock_quantity=quantity,
        )
    assert error.value.errors()[0]["loc"] == ("stock_quantity",)
    assert error.value.errors()[0]["type"] == error_type


def test_update_accepts_a_stock_and_distinguishes_null_from_omitted() -> None:
    changed = MedicationUpdate(stock_quantity="3.5")
    cleared = MedicationUpdate(stock_quantity=None)

    assert changed.model_dump(exclude_unset=True) == {
        "stock_quantity": changed.stock_quantity
    }
    assert cleared.model_fields_set == {"stock_quantity"}
    assert cleared.model_dump(exclude_unset=True) == {"stock_quantity": None}



# --- HU20: low-stock threshold (remaining doses) ---


@pytest.mark.parametrize("threshold", [1, 5, 365])
def test_create_accepts_a_threshold_from_1_to_365(threshold: int) -> None:
    m = MedicationCreate(
        name="Medicamento Demo", presentation="Comprimidos 500 mg", low_stock_threshold=threshold
    )
    assert m.low_stock_threshold == threshold


@pytest.mark.parametrize("threshold", [0, -1, 366, 2.5, "5", True])
def test_create_rejects_a_threshold_that_is_not_a_whole_number_of_doses_in_range(
    threshold: object,
) -> None:
    with pytest.raises(ValidationError):
        MedicationCreate(
            name="Medicamento Demo", presentation="Comprimidos 500 mg",
            low_stock_threshold=threshold,
        )


def test_threshold_is_optional_and_defaults_to_no_alert() -> None:
    m = MedicationCreate(name="Medicamento Demo", presentation="Comprimidos 500 mg")
    assert m.low_stock_threshold is None


def test_update_with_only_the_threshold_is_valid_and_null_clears_it() -> None:
    assert MedicationUpdate(low_stock_threshold=3).model_dump(exclude_unset=True) == {
        "low_stock_threshold": 3
    }
    assert MedicationUpdate(low_stock_threshold=None).model_dump(exclude_unset=True) == {
        "low_stock_threshold": None
    }

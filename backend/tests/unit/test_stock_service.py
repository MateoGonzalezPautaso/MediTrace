"""Pure rules of the low-stock alerts (HU20): doses left and the alert message."""

from decimal import Decimal

import pytest

from app.services.stock_service import (
    STOCK_PATH,
    PendingAlert,
    StockStatus,
    build_alert_message,
    doses_remaining,
)


def make_alert(remaining: int = 3, threshold: int = 5) -> PendingAlert:
    return PendingAlert(
        id=1,
        user_id="00000000-0000-0000-0000-000000000001",  # type: ignore[arg-type]
        medication_id=7,
        medication_name="Ibuprofeno Demo",
        presentation="Comprimidos 400 mg",
        remaining_doses=remaining,
        threshold_doses=threshold,
    )


@pytest.mark.parametrize(
    ("stock", "dose", "expected"),
    [
        ("10", "1", 10),
        ("10", "2", 5),
        ("11", "2", 5),  # rounded down: the sixth dose is not complete
        ("1.5", "2", 0),
        ("0", "1", 0),
        ("7.5", "0.5", 15),
    ],
)
def test_doses_remaining_counts_whole_doses(stock: str, dose: str, expected: int) -> None:
    assert doses_remaining(Decimal(stock), Decimal(dose)) == expected


@pytest.mark.parametrize(
    ("remaining", "threshold", "is_low"),
    [(6, 5, False), (5, 5, True), (4, 5, True), (0, 1, True)],
)
def test_the_threshold_is_reached_when_the_doses_are_equal_or_fewer(
    remaining: int, threshold: int, is_low: bool
) -> None:
    assert StockStatus(remaining_doses=remaining, threshold_doses=threshold).is_low is is_low


def test_the_email_names_the_medication_and_the_doses_left() -> None:
    message = build_alert_message(make_alert(remaining=3, threshold=5))

    text = " ".join(message.email_paragraphs)
    assert "Ibuprofeno Demo" in text
    assert "Comprimidos 400 mg" in text
    assert "3 tomas" in text
    assert "5 tomas" in text


@pytest.mark.parametrize(
    ("remaining", "phrase"),
    [(0, "ninguna toma"), (1, "1 toma"), (2, "2 tomas")],
)
def test_the_email_wording_follows_the_number_of_doses(remaining: int, phrase: str) -> None:
    message = build_alert_message(make_alert(remaining=remaining))

    assert phrase in message.email_paragraphs[0]


def test_the_notification_does_not_name_the_medication() -> None:
    """It shows on the lock screen, so it carries no health data."""
    message = build_alert_message(make_alert())

    assert "Ibuprofeno" not in message.title
    assert "Ibuprofeno" not in message.body
    assert message.path == STOCK_PATH


def test_each_medication_has_its_own_notification_tag() -> None:
    first = build_alert_message(make_alert())
    other = PendingAlert(**{**make_alert().__dict__, "medication_id": 8})

    assert first.tag != build_alert_message(other).tag


def test_the_alert_says_it_buys_nothing() -> None:
    message = build_alert_message(make_alert())

    assert "no compra nada" in " ".join(message.email_paragraphs)


def test_the_alert_takes_the_person_to_stock_and_restock() -> None:
    """«Stock y reposición» lists the alerts and the quantity of each medication."""
    message = build_alert_message(make_alert())

    assert message.path == "/stock"
    assert message.email_link_text == "Ver stock y reposición"

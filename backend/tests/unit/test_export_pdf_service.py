
import sys
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.services.export_pdf_service import (
    build_export_html,
    render_export_pdf,
)


@pytest.fixture
def export_data():
    now = datetime.now(timezone.utc)

    account = SimpleNamespace(
        email="usuario@ejemplo.com",
        full_name="Usuario de Prueba",
        timezone="America/Argentina/Buenos_Aires",
        avatar_color="violet",
        created_at=now - timedelta(days=100),
    )

    consent = SimpleNamespace(
        created_at=now - timedelta(days=90),
        event="granted",
        policy_version="1.0",
        reason=None,
    )

    medication = SimpleNamespace(
        id=1,
        name="Ibuprofeno",
        presentation="400 mg",
        stock_quantity=Decimal("20"),
        low_stock_threshold=5,
        deleted_at=None,
    )

    treatment = SimpleNamespace(
        id=1,
        medication_id=1,
        quantity=Decimal("1"),
        frequency_hours=8,
        times=[time(8, 30), time(16, 30)],
        start_date=date.today(),
        end_date=None,
        is_continuous=True,
    )

    dose = SimpleNamespace(
        id=1,
        medication_id=1,
        quantity=Decimal("1"),
        status="taken",
        scheduled_at=now - timedelta(hours=2),
        occurred_at=now - timedelta(hours=2),
        registered_at=now - timedelta(hours=1),
        postponed_until=None,
        skip_reason=None,
        skip_note=None,
    )

    stock_alert = SimpleNamespace(
        medication_id=1,
        remaining_doses=3,
        threshold_doses=5,
        created_at=now - timedelta(days=1),
        resolved_at=None,
    )

    reminders = SimpleNamespace(
        email_enabled=True,
        email="recordatorios@ejemplo.com",
        email_verified=True,
        updated_at=now,
    )

    caregiver = SimpleNamespace(
        invited_email="cuidador@ejemplo.com",
        status="pending",
        invited_at=now,
        responded_at=None,
        share_active_treatments=True,
        share_upcoming_doses=True,
        share_skipped_doses=False,
        share_stock=True,
        share_dose_alerts=False,
    )

    activity = SimpleNamespace(
        created_at=now,
        action_label="Inicio de sesión",
        outcome="success",
    )

    return SimpleNamespace(
        format_version="1.0",
        generated_at=now,
        account=account,
        consent_history=[consent],
        medications=[medication],
        treatments=[treatment],
        doses=[dose],
        stock_alerts=[stock_alert],
        reminder_settings=reminders,
        push_subscriptions=[SimpleNamespace(created_at=now)],
        caregiver_invitations=[caregiver],
        activity_log=[activity],
    )


def test_build_export_html_contains_account_information(export_data):
    html = build_export_html(export_data)

    assert "Mis datos de MediTrace" in html
    assert "usuario@ejemplo.com" in html
    assert "Usuario de Prueba" in html
    assert "America/Argentina/Buenos_Aires" in html


def test_build_export_html_contains_all_sections(export_data):
    html = build_export_html(export_data)

    expected_sections = [
        "Datos de tu cuenta",
        "Tus decisiones de consentimiento",
        "Tus medicamentos",
        "Tus tratamientos",
        "Registro de tus tomas",
        "Alertas de stock bajo",
        "Recordatorios",
        "Cuidadores que invitaste",
        "Actividad de tu cuenta",
    ]

    for section in expected_sections:
        assert section in html


def test_build_export_html_contains_medication_information(export_data):
    html = build_export_html(export_data)

    assert "Ibuprofeno" in html
    assert "400 mg" in html
    assert "20" in html
    assert "Con 5 tomas o menos" in html


def test_build_export_html_contains_treatment_information(export_data):
    html = build_export_html(export_data)

    assert "Cada 8 horas" in html
    assert "08:30" in html
    assert "16:30" in html
    assert "Continuo" in html


def test_build_export_html_contains_dose_history(export_data):
    html = build_export_html(export_data)

    assert "Realizada" in html
    assert "Registrada el" in html


def test_build_export_html_contains_stock_alerts(export_data):
    html = build_export_html(export_data)

    assert "3" in html
    assert "5 tomas" in html
    assert "Sigue abierta" in html


def test_build_export_html_contains_reminder_settings(export_data):
    html = build_export_html(export_data)

    assert "Activados" in html
    assert "recordatorios@ejemplo.com" in html
    assert "Correo confirmado" in html
    assert "Sí" in html
    assert "Navegadores con notificaciones" in html


def test_build_export_html_contains_caregiver_invitation(export_data):
    html = build_export_html(export_data)

    assert "cuidador@ejemplo.com" in html
    assert "Invitación pendiente" in html
    assert "tratamientos activos" in html
    assert "próximas tomas" in html
    assert "stock" in html


def test_build_export_html_contains_activity_log(export_data):
    html = build_export_html(export_data)

    assert "Inicio de sesión" in html
    assert "Correcto" in html


def test_build_export_html_does_not_include_password_or_push_credentials(
    export_data,
):
    html = build_export_html(export_data)

    assert "contraseña" in html.lower()
    assert "No está cifrado" in html

    # El documento no debe incluir credenciales de notificaciones.
    assert "push_subscriptions" not in html
    assert "p256dh" not in html
    assert "auth_key" not in html


def test_build_export_html_escapes_untrusted_content(export_data):
    export_data.account.full_name = "<script>alert('xss')</script>"
    export_data.doses[0].skip_note = "<script>alert('dose')</script>"

    html = build_export_html(export_data)

    assert "<script>" not in html
    assert "&lt;script&gt;" in html
    assert "&lt;/script&gt;" in html


def test_build_export_html_handles_empty_collections(export_data):
    export_data.consent_history = []
    export_data.medications = []
    export_data.treatments = []
    export_data.doses = []
    export_data.stock_alerts = []
    export_data.push_subscriptions = []
    export_data.caregiver_invitations = []
    export_data.activity_log = []
    export_data.reminder_settings = None

    html = build_export_html(export_data)

    assert "No hay registros." in html
    assert "Sin configurar" in html
    assert "Navegadores con notificaciones" in html


def test_build_export_html_handles_missing_reminder_settings(export_data):
    export_data.reminder_settings = None

    html = build_export_html(export_data)

    assert "Sin configurar" in html
    assert "Navegadores con notificaciones" in html


def test_build_export_html_does_not_list_future_unregistered_doses(
    export_data,
):
    future_dose = SimpleNamespace(
        id=2,
        medication_id=1,
        quantity=Decimal("1"),
        status="not_registered",
        scheduled_at=export_data.generated_at + timedelta(days=1),
        occurred_at=None,
        registered_at=None,
        postponed_until=None,
        skip_reason=None,
        skip_note=None,
    )

    export_data.doses.append(future_dose)

    html = build_export_html(export_data)

    assert "Hay 1 toma programada para más adelante" in html


def test_build_export_html_mentions_multiple_future_doses(export_data):
    for _ in range(2):
        export_data.doses.append(
            SimpleNamespace(
                id=2,
                medication_id=1,
                quantity=Decimal("1"),
                status="not_registered",
                scheduled_at=export_data.generated_at + timedelta(days=1),
                occurred_at=None,
                registered_at=None,
                postponed_until=None,
                skip_reason=None,
                skip_note=None,
            )
        )

    html = build_export_html(export_data)

    assert "Hay 2 tomas programadas para más adelante" in html


def test_build_export_html_has_spanish_language(export_data):
    html = build_export_html(export_data)

    assert '<html lang="es">' in html
    assert '<meta charset="utf-8">' in html


def test_build_export_html_refuses_external_resources(export_data):
    html = build_export_html(export_data)

    assert "http://" not in html
    assert "https://" not in html


def test_render_export_pdf_uses_weasyprint(monkeypatch, export_data):
    captured = {}

    class FakeHTML:
        def __init__(self, *, string, url_fetcher):
            captured["html"] = string
            captured["url_fetcher"] = url_fetcher

        def write_pdf(self, *, pdf_variant):
            captured["pdf_variant"] = pdf_variant
            return b"%PDF-1.7 test"

    monkeypatch.setitem(
        sys.modules,
        "weasyprint",
        SimpleNamespace(HTML=FakeHTML),
    )

    pdf = render_export_pdf(export_data)

    assert pdf.startswith(b"%PDF")
    assert captured["pdf_variant"] == "pdf/ua-1"
    assert "Mis datos de MediTrace" in captured["html"]


def test_render_export_pdf_refuses_external_resources(
    monkeypatch,
    export_data,
):
    captured = {}

    class FakeHTML:
        def __init__(self, *, string, url_fetcher):
            captured["url_fetcher"] = url_fetcher

        def write_pdf(self, *, pdf_variant):
            return b"%PDF-1.7 test"

    monkeypatch.setitem(
        sys.modules,
        "weasyprint",
        SimpleNamespace(HTML=FakeHTML),
    )

    render_export_pdf(export_data)

    with pytest.raises(ValueError):
        captured["url_fetcher"]("https://example.com/image.png")

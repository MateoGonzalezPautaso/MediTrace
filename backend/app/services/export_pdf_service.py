"""Copia de los datos de la cuenta como PDF accesible.

Se arma como HTML semántico y WeasyPrint lo convierte a PDF etiquetado: los títulos
son encabezados, las tablas tienen celdas de encabezado, el idioma es español y todo
el contenido es texto real (nada de imágenes). Todo lo que viene de la base se escapa
antes de entrar al HTML, y el conversor tiene prohibido descargar recursos externos.
"""

from __future__ import annotations

import html
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from app.core.timezone import account_zone, as_utc

if TYPE_CHECKING:
    from zoneinfo import ZoneInfo

    from app.schemas.user_data import UserDataExport

EMPTY = "Sin dato"

DOSE_STATUS = {
    "taken": "Realizada",
    "skipped": "Omitida",
    "postponed": "Pospuesta",
    "not_registered": "No registrada",
}
SKIP_REASONS = {
    "forgot": "Me la olvidé",
    "not_available": "No la tenía",
    "unwanted_effect": "Efecto no deseado",
    "professional_advice": "Indicación profesional",
    "other": "Otro",
}
CONSENT_EVENTS = {"granted": "Consentimiento otorgado", "revoked": "Consentimiento revocado"}
LINK_STATUS = {
    "pending": "Invitación pendiente",
    "accepted": "Aceptada",
    "declined": "Rechazada",
    "revoked": "Acceso revocado",
}
OUTCOMES = {"success": "Correcto", "failure": "Fallido"}
SHARED_CATEGORIES = (
    ("share_active_treatments", "tratamientos activos"),
    ("share_upcoming_doses", "próximas tomas"),
    ("share_skipped_doses", "tomas omitidas"),
    ("share_stock", "stock"),
    ("share_dose_alerts", "alertas de tomas sin registrar"),
)

STYLE = """
@page { size: A4; margin: 18mm 16mm 20mm;
  @bottom-center { content: "Página " counter(page) " de " counter(pages); font-size: 10pt; } }
body { font-family: "DejaVu Sans", "Liberation Sans", Arial, sans-serif; font-size: 11.5pt;
  line-height: 1.45; color: #000; background: #fff; }
h1 { font-size: 22pt; margin: 0 0 8pt; }
h2 { font-size: 15pt; margin: 20pt 0 6pt; break-after: avoid; }
p { margin: 6pt 0; }
table { width: 100%; border-collapse: collapse; margin-top: 6pt; }
th, td { border: 1px solid #000; padding: 4pt 6pt; text-align: left; vertical-align: top;
  overflow-wrap: anywhere; }
th { background: #e6e6e6; }
tr { break-inside: avoid; }
"""

# Names of app.models.user.AVATAR_COLORS, as «Mi perfil» shows them.
AVATAR_COLOR_LABELS = {
    "teal": "Turquesa",
    "blue": "Azul",
    "green": "Verde",
    "amber": "Ámbar",
    "rose": "Rosa",
    "violet": "Violeta",
}


def _esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def _num(value: Decimal) -> str:
    return format(value.normalize(), "f").replace(".", ",")


def _dt(value: datetime | None, zone: ZoneInfo) -> str:
    if value is None:
        return EMPTY
    return f"{as_utc(value).astimezone(zone):%d/%m/%Y %H:%M}"


def _table(headers: list[str], rows: list[list[str]]) -> str:
    if not rows:
        return "<p>No hay registros.</p>"
    head = "".join(f'<th scope="col">{_esc(h)}</th>' for h in headers)
    body = "".join(
        "<tr>" + "".join(f"<td>{_esc(cell)}</td>" for cell in row) + "</tr>" for row in rows
    )
    return f"<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"


def _pairs_table(pairs: list[tuple[str, str]]) -> str:
    body = "".join(
        f'<tr><th scope="row">{_esc(label)}</th><td>{_esc(value)}</td></tr>'
        for label, value in pairs
    )
    return f"<table><tbody>{body}</tbody></table>"


def _section(title: str, content: str) -> str:
    return f"<section><h2>{_esc(title)}</h2>{content}</section>"


def build_export_html(export: UserDataExport) -> str:
    zone = account_zone(export.account.timezone)
    medication_names = {item.id: item.name for item in export.medications}

    def medication(medication_id: int) -> str:
        return medication_names.get(medication_id, EMPTY)

    avatar_color = AVATAR_COLOR_LABELS.get(
        export.account.avatar_color or "", "Turquesa (el de siempre)"
    )
    account = _pairs_table([
        ("Correo electrónico", export.account.email),
        ("Nombre y apellido", export.account.full_name),
        ("Zona horaria", export.account.timezone),
        ("Color de las iniciales", avatar_color),
        ("Cuenta creada el", _dt(export.account.created_at, zone)),
    ])

    consents = _table(
        ["Fecha", "Acción", "Versión de las condiciones", "Motivo"],
        [[
            _dt(row.created_at, zone),
            CONSENT_EVENTS.get(row.event, row.event),
            row.policy_version,
            row.reason or "Sin motivo",
        ] for row in export.consent_history],
    )

    medications = _table(
        ["Nombre", "Presentación", "Stock", "Aviso de stock bajo", "Estado"],
        [[
            row.name,
            row.presentation,
            "No informado" if row.stock_quantity is None else _num(row.stock_quantity),
            "Sin aviso" if row.low_stock_threshold is None
            else f"Con {row.low_stock_threshold} tomas o menos",
            "Activo" if row.deleted_at is None
            else f"Eliminado el {_dt(row.deleted_at, zone)}",
        ] for row in export.medications],
    )

    treatments = _table(
        ["Medicamento", "Cantidad por toma", "Frecuencia", "Horarios", "Desde", "Hasta"],
        [[
            medication(row.medication_id),
            _num(row.quantity),
            "Según necesidad" if row.frequency_hours is None
            else f"Cada {row.frequency_hours} horas",
            ", ".join(f"{at:%H:%M}" for at in row.times) or "Sin horarios",
            f"{row.start_date:%d/%m/%Y}",
            "Continuo" if row.is_continuous or row.end_date is None
            else f"{row.end_date:%d/%m/%Y}",
        ] for row in export.treatments],
    )

    # Las tomas futuras sin registrar son agenda generada, no historial: se cuentan,
    # pero no se listan una por una.
    shown, upcoming = [], 0
    for dose in export.doses:
        is_future_pending = (
            dose.status == "not_registered"
            and dose.scheduled_at is not None
            and as_utc(dose.scheduled_at) > export.generated_at
        )
        if is_future_pending:
            upcoming += 1
        else:
            shown.append(dose)
    if upcoming == 1:
        doses_note = "<p>Hay 1 toma programada para más adelante que no se lista acá.</p>"
    elif upcoming > 1:
        doses_note = (
            f"<p>Hay {upcoming} tomas programadas para más adelante que no se listan acá.</p>"
        )
    else:
        doses_note = ""
    doses = _table(
        ["Fecha y hora", "Medicamento", "Cantidad", "Estado", "Registrada el", "Detalle"],
        [[
            _dt(row.scheduled_at or row.occurred_at, zone),
            medication(row.medication_id),
            _num(row.quantity),
            DOSE_STATUS.get(row.status, row.status),
            _dt(row.registered_at, zone),
            " ".join(part for part in (
                "Toma según necesidad." if row.scheduled_at is None else "",
                f"Pospuesta hasta {_dt(row.postponed_until, zone)}."
                if row.postponed_until else "",
                f"Motivo: {SKIP_REASONS.get(row.skip_reason, row.skip_reason)}."
                if row.skip_reason else "",
                f"Nota: {row.skip_note}" if row.skip_note else "",
            ) if part) or "Sin detalle",
        ] for row in shown],
    )

    alerts = _table(
        ["Medicamento", "Tomas que cubría el stock", "Aviso configurado",
         "Creada el", "Resuelta el"],
        [[
            medication(row.medication_id),
            str(row.remaining_doses),
            f"{row.threshold_doses} tomas",
            _dt(row.created_at, zone),
            "Sigue abierta" if row.resolved_at is None else _dt(row.resolved_at, zone),
        ] for row in export.stock_alerts],
    )

    reminders = export.reminder_settings
    reminder_pairs = [
        ("Recordatorios por correo",
         "Sin configurar" if reminders is None
         else "Activados" if reminders.email_enabled else "Desactivados"),
    ]
    if reminders is not None:
        reminder_pairs += [
            ("Correo para los recordatorios", reminders.email or "Sin correo"),
            ("Correo confirmado", "Sí" if reminders.email_verified else "No"),
            ("Última modificación", _dt(reminders.updated_at, zone)),
        ]
    reminder_pairs.append(
        ("Navegadores con notificaciones", str(len(export.push_subscriptions)))
    )
    reminders_html = _pairs_table(reminder_pairs)

    caregivers = _table(
        ["Correo invitado", "Estado", "Invitación enviada el", "Respondida el",
         "Lo que compartís"],
        [[
            row.invited_email,
            LINK_STATUS.get(row.status, row.status),
            _dt(row.invited_at, zone),
            _dt(row.responded_at, zone),
            ", ".join(label for field, label in SHARED_CATEGORIES if getattr(row, field))
            or "Nada",
        ] for row in export.caregiver_invitations],
    )

    activity = _table(
        ["Fecha y hora", "Acción", "Resultado"],
        [[
            _dt(row.created_at, zone),
            row.action_label,
            OUTCOMES.get(row.outcome, row.outcome),
        ] for row in export.activity_log],
    )

    generated = _dt(export.generated_at, zone)
    sections = "".join([
        _section("Datos de tu cuenta", account),
        _section("Tus decisiones de consentimiento", consents),
        _section("Tus medicamentos", medications),
        _section("Tus tratamientos", treatments),
        _section("Registro de tus tomas", doses_note + doses),
        _section("Alertas de stock bajo", alerts),
        _section("Recordatorios", reminders_html),
        _section("Cuidadores que invitaste", caregivers),
        _section("Actividad de tu cuenta", activity),
    ])
    return (
        '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">'
        "<title>Mis datos de MediTrace</title>"
        f"<style>{STYLE}</style></head><body>"
        "<h1>Mis datos de MediTrace</h1>"
        f"<p>Copia generada el {_esc(generated)}. Las fechas y horas están en tu zona "
        f"horaria ({_esc(export.account.timezone)}).</p>"
        "<p>Este documento no incluye tu contraseña ni datos de otras personas. "
        "No está cifrado: guardalo en un lugar seguro.</p>"
        f"{sections}"
        "<p>MediTrace organiza lo que vos cargás. No realiza diagnósticos ni ajusta dosis. "
        "Consultá a tu profesional de salud.</p>"
        "</body></html>"
    )


def _refuse_fetch(url: str, *args: object, **kwargs: object) -> None:
    raise ValueError("El documento no puede cargar recursos externos.")


def render_export_pdf(export: UserDataExport) -> bytes:
    """Convierte la copia en un PDF etiquetado. Es CPU puro: correrlo en un hilo."""
    from weasyprint import HTML  # import tardío: es pesado y necesita librerías del sistema

    return HTML(string=build_export_html(export), url_fetcher=_refuse_fetch).write_pdf(
        pdf_variant="pdf/ua-1"
    )

"""Versioned content of the privacy conditions and the informed consent.

The text lives in code on purpose: it is the single source of truth for what the
product promises, and every acceptance is stored together with the version string
declared here. Publishing a new revision means bumping ``POLICY_VERSION`` and the
frontend then forces the user to read and accept it again.

``PRIVACY_CONTACT_EMAIL`` is the team mailbox (confirmed by the team on 28/10/2026);
HU31 implements irreversible physical account deletion. The copy
describes product behaviour only, it is not legal advice.
"""

from dataclasses import dataclass
from datetime import date

# 1.1: names the reason of an omission (HU14), the reminders and the services that
# deliver them (HU11), and the email of a caregiver invited before having an
# account (HU21). Every account accepts it again on its next visit.
# 1.2: HU31 physically deletes the account, consent ledger and identifiable audit traces.
POLICY_VERSION = "1.2"
POLICY_EFFECTIVE_FROM = date(2026, 11, 6)

# The team mailbox, the same one that sends the reminder emails.
PRIVACY_CONTACT_EMAIL = "meditrace.recordatorios@gmail.com"

# HU31: deletion includes identifiable audit traces and consent records.
ACCOUNT_DELETION_AVAILABLE = True


@dataclass(frozen=True)
class DataCategory:
    """A group of personal data the app processes, and why."""

    category: str
    purpose: str
    required: bool


@dataclass(frozen=True)
class ConsentOption:
    """Something the user can still do after withdrawing consent."""

    code: str
    label: str
    description: str
    available: bool


NOTICE_SUMMARY = (
    "MediTrace trata datos personales y datos de salud para que puedas seguir tu "
    "tratamiento farmacológico. Antes de crear tu cuenta necesitás saber qué datos "
    "tratamos y con qué finalidad, y aceptar estas condiciones de forma explícita."
)

DATA_CATEGORIES: tuple[DataCategory, ...] = (
    DataCategory(
        category="Datos de la cuenta",
        purpose=(
            "Correo electrónico, nombre completo y contraseña, que guardamos cifrada "
            "para crear tu cuenta y permitirte iniciar sesión."
        ),
        required=True,
    ),
    DataCategory(
        category="Datos de salud",
        purpose=(
            "Los medicamentos, las dosis y los horarios que registrás, para que la "
            "aplicación te ayude a llevar el seguimiento de tu tratamiento."
        ),
        required=True,
    ),
    DataCategory(
        category="Datos de seguimiento del tratamiento",
        purpose=(
            "El registro de tomas, omisiones y posposiciones, con el motivo de una "
            "omisión si decidís indicarlo, para que vos y los cuidadores que vos "
            "vincules puedan ver la evolución."
        ),
        required=True,
    ),
    DataCategory(
        category="Cuidadores autorizados",
        purpose=(
            "Las cuentas que vos mismo vincules, para que puedan consultar la "
            "información de tu tratamiento. Vos decidís a quién vinculás. Para "
            "invitar a alguien guardamos el correo que escribís, aunque esa persona "
            "todavía no tenga cuenta, y le mandamos la invitación; si la cancelás, "
            "lo borramos."
        ),
        required=False,
    ),
    DataCategory(
        category="Recordatorios",
        purpose=(
            "Si los activás, el correo donde querés recibirlos y los datos de cada "
            "navegador donde permitís notificaciones, para avisarte cuando corresponde "
            "una toma. La notificación pasa por el servicio de tu navegador (Google, "
            "Mozilla, Apple o Microsoft) y solo dice la hora de la toma. El correo pasa "
            "por nuestro proveedor de correo e incluye el nombre del medicamento y la "
            "cantidad."
        ),
        required=False,
    ),
    DataCategory(
        category="Datos de acceso y auditoría",
        purpose=(
            "La fecha y hora de cada inicio de sesión y de las acciones relevantes "
            "sobre tus datos, para detectar accesos ajenos a tu cuenta. Al eliminar tu cuenta "
            "también borramos los rastros identificables de auditoría."
        ),
        required=True,
    ),
)

REVOCATION_MESSAGE = "Revocamos el consentimiento que habías otorgado."

REVOCATION_CONSEQUENCES: tuple[str, ...] = (
    "MediTrace deja de usar tus datos para las finalidades descritas en estas condiciones.",
    (
        "Tu cuenta sigue activa: podés volver a iniciar sesión y consultar la "
        "información que ya habías registrado."
    ),
    (
        "Lo que registraste antes de la revocación se conserva. La Ley 25.326 "
        "establece que retirar el consentimiento no implica renunciar a la "
        "obligación de guardar los datos que ya fueron recogidos."
    ),
    (
        "Esta revocación no elimina tu cuenta por sí sola. Si querés que "
        "borremos tus datos, pedilo por separado."
    ),
)

AVAILABLE_OPTIONS: tuple[ConsentOption, ...] = (
    ConsentOption(
        code="contact_privacy_team",
        label="Escribir al equipo de privacidad",
        description=(
            f"Escribí a {PRIVACY_CONTACT_EMAIL} para resolver cualquier duda sobre "
            "tus datos o sobre esta revocación."
        ),
        available=True,
    ),
    ConsentOption(
        code="delete_account",
        label="Solicitar la eliminación de la cuenta",
        description=(
            "Eliminá definitivamente tu cuenta y los datos asociados, incluidos los "
            "consentimientos y rastros identificables de auditoría. La revocación no la ejecuta."
        ),
        available=ACCOUNT_DELETION_AVAILABLE,
    ),
)

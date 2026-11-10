"""What a summary would include (HU25) and a generated summary (HU26).

The person picks the categories and can leave out medications. Nothing is
included unless it is chosen. The preview does not generate or share a summary;
HU26 stores the resolved content as an immutable version.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, PositiveInt, StrictBool, field_validator

# Enough for any real catalog; the list only names what to leave out.
MAX_EXCLUDED_MEDICATIONS = 200


class SummaryCategory(StrEnum):
    """The categories of information a summary can include."""

    PERSONAL_DATA = "personal_data"
    CURRENT_MEDICATIONS = "current_medications"
    ACTIVE_TREATMENTS = "active_treatments"
    RECENT_TREATMENTS = "recent_treatments"
    DOSE_HISTORY = "dose_history"


class SummaryCategories(BaseModel):
    """Which categories go in the summary. Everything starts unselected."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "personal_data": True,
                "current_medications": False,
                "active_treatments": True,
                "recent_treatments": False,
                "dose_history": True,
            }
        },
    )

    personal_data: StrictBool = Field(
        default=False,
        title="Tu nombre",
        description="El nombre de tu cuenta, para que se sepa de quién es el resumen.",
    )
    current_medications: StrictBool = Field(
        default=False,
        title="Medicamentos actuales",
        description="Nombre y presentación de los medicamentos que tenés cargados.",
    )
    active_treatments: StrictBool = Field(
        default=False,
        title="Tratamientos activos",
        description="Medicamento, cantidad, frecuencia, horarios y fechas de cada uno.",
    )
    recent_treatments: StrictBool = Field(
        default=False,
        title="Tratamientos finalizados recientes",
        description="Los que terminaron en los últimos 90 días.",
    )
    dose_history: StrictBool = Field(
        default=False,
        title="Registro de tomas",
        description=(
            "Cuántas tomas de cada medicamento quedaron realizadas, omitidas, pospuestas "
            "o sin registrar en los últimos 30 días cerrados. Sin motivos de omisión."
        ),
    )

    def chosen(self) -> list[SummaryCategory]:
        return [category for category in SummaryCategory if getattr(self, category.value)]


class SummarySelection(BaseModel):
    """What the person chose to include in a summary."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "categories": {"active_treatments": True, "dose_history": True},
                "excluded_medication_ids": [12],
            }
        },
    )

    categories: SummaryCategories = Field(
        default_factory=SummaryCategories,
        description="Las categorías que no se envían quedan afuera.",
    )
    excluded_medication_ids: list[PositiveInt] = Field(
        default_factory=list,
        max_length=MAX_EXCLUDED_MEDICATIONS,
        description=(
            "Medicamentos que no se incluyen. Quitar uno quita también sus tratamientos "
            "y su registro de tomas. Los ids que no son de tu cuenta se ignoran."
        ),
    )

    @field_validator("excluded_medication_ids")
    @classmethod
    def unique_ids(cls, value: list[int]) -> list[int]:
        return sorted(set(value))


class SummaryPerson(BaseModel):
    full_name: str


class SummaryMedication(BaseModel):
    """A medication as the summary names it: no ids of the person's rows."""

    name: str
    presentation: str


class SummaryMedicationChoice(BaseModel):
    """A medication the chosen categories mention, and whether it stays in."""

    id: int
    name: str
    presentation: str
    included: bool = Field(description="`false` si lo quitaste del resumen.")


class SummaryTreatment(BaseModel):
    medication_name: str
    presentation: str
    quantity: Decimal
    schedule_type: Literal["fixed", "as_needed"]
    frequency_hours: int | None
    times: list[str] = Field(description="Horarios en HH:MM, en la zona horaria de la cuenta.")
    start_date: date
    end_date: date | None
    is_continuous: bool


class SummaryDoseCounts(BaseModel):
    """What was registered about one medication's doses. Counts only, no reading of them."""

    medication_name: str
    presentation: str
    taken: int = Field(ge=0)
    skipped: int = Field(ge=0)
    postponed: int = Field(ge=0)
    not_registered: int = Field(ge=0)


class SummaryDoseHistory(BaseModel):
    start_date: date = Field(description="Primer día del período, en la zona de la cuenta.")
    end_date: date = Field(description="Último día del período: ayer, en la zona de la cuenta.")
    generation_limited_by_consent: bool = Field(
        description="Si falta consentimiento vigente, solo se cuentan las tomas guardadas."
    )
    medications: list[SummaryDoseCounts] = Field(description="Por medicamento, por nombre.")


class SummarySnapshot(BaseModel):
    """The content of a generated summary, independent of its metadata.

    It is the same shape as the preview's sections and keeps their order, so the
    client can render a generated version the same way it renders the preview.
    """

    today: date = Field(description="Día en que se generó, en la zona de la cuenta.")
    timezone: str = Field(description="Zona horaria de la cuenta, para leer días y horarios.")
    personal_data: SummaryPerson | None = None
    current_medications: list[SummaryMedication] | None = None
    active_treatments: list[SummaryTreatment] | None = None
    recent_treatments: list[SummaryTreatment] | None = Field(
        default=None, description="Finalizados en los últimos 90 días, el más reciente primero."
    )
    dose_history: SummaryDoseHistory | None = None
    truncated_sections: list[SummaryCategory] = Field(default_factory=list)


class GeneratedSummaryRead(SummarySnapshot):
    """An immutable version generated by the account (HU26).

    ``version`` counts from 1 per account; ``id`` is the stable identifier and
    ``generated_at`` the instant in UTC. The content never changes after creation,
    even if the medications or treatments change later.
    """

    id: uuid.UUID
    version: int = Field(ge=1, description="Número de versión de la cuenta, desde 1.")
    format_version: int = Field(ge=1, description="Versión del formato guardado.")
    generated_at: datetime = Field(description="Momento de la generación, en UTC.")
    selection: SummarySelection = Field(description="La selección usada para esta versión.")


class GeneratedSummaryListItem(BaseModel):
    """A generated version as it appears in the account's list."""

    id: uuid.UUID
    version: int = Field(ge=1)
    generated_at: datetime = Field(description="Momento de la generación, en UTC.")
    categories: list[SummaryCategory] = Field(
        description="Las categorías que forman parte de esta versión, en el orden del resumen."
    )


class SummaryPreview(BaseModel):
    """Exactly what a summary with this selection would include, as it is now.

    A section is ``null`` when its category is not chosen: the server does not
    even read it. Nothing is generated, stored or shared.
    """

    today: date = Field(description="Hoy en la zona horaria de la cuenta.")
    timezone: str = Field(description="Zona horaria de la cuenta, para leer días y horarios.")
    selection: SummarySelection = Field(
        description="La selección recibida, con los ids quitados sin repetir y ordenados."
    )
    medications: list[SummaryMedicationChoice] = Field(
        description=(
            "Los medicamentos que nombran las categorías elegidas, incluidos o no, por "
            "nombre. Vacía si ninguna categoría elegida nombra medicamentos."
        )
    )
    personal_data: SummaryPerson | None = None
    current_medications: list[SummaryMedication] | None = None
    active_treatments: list[SummaryTreatment] | None = None
    recent_treatments: list[SummaryTreatment] | None = Field(
        default=None, description="Finalizados en los últimos 90 días, el más reciente primero."
    )
    dose_history: SummaryDoseHistory | None = None
    truncated_sections: list[SummaryCategory] = Field(
        default_factory=list,
        description=(
            "Secciones que tenían más de 100 filas: muestran solo las primeras 100. Los "
            "medicamentos quitados no cuentan para ese límite."
        ),
    )
    is_empty: bool = Field(
        description="Con esta selección el resumen no incluiría ninguna información."
    )

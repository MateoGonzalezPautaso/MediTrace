# 0001. Tratamientos «según necesidad» (HU17)

- **Estado:** adoptada para la implementación local de HU17, autorizada el 21/10/2026; pendiente de revisión del equipo.
- **Fecha:** 2026-10-12.
- **Historias relacionadas:** HU17 (esta), HU05 (cargar tratamiento), HU06 (horarios), HU08 (generar tomas), HU10 (agenda), HU12 (registrar toma) y HU15 (historial).

## Problema

HU17 pide configurar un tratamiento sin horarios fijos cuando la indicación es «según necesidad» y registrar a mano cada toma, con medicamento, cantidad y fecha y hora. Esa toma no aparece como pendiente y queda en el historial.

Hoy el modelo no lo permite. Todo tratamiento tiene `frequency_hours` obligatorio:

- **Base de datos:** la columna es `NOT NULL` y el check `ck_treatment_frequency_range` exige un valor entre 1 y 720 (`backend/app/models/treatment.py`).
- **API:** `TreatmentCreate` lo pide como entero estricto (`backend/app/schemas/treatment.py`).
- **Formulario:** el campo de frecuencia es obligatorio.

Un ibuprofeno «si hay dolor» no tiene frecuencia ni horarios, así que hoy no se puede cargar sin inventar una frecuencia. Una frecuencia inventada después generaría tomas pendientes falsas en la agenda.

## Decisión propuesta

1. **Tipo de esquema en el tratamiento.** Agregar a `treatments` la columna `schedule_type`, con dos valores:
   - `fixed`: horarios fijos, el comportamiento actual. Es el valor por defecto, así que los tratamientos existentes no cambian.
   - `as_needed`: según necesidad.
2. **Frecuencia solo para los fijos.** `frequency_hours` pasa a admitir `NULL`, y un check nuevo exige:
   - con `fixed`, un valor entre 1 y 720, como hoy;
   - con `as_needed`, `NULL`.
3. **Sin horarios ni tomas automáticas.** Un tratamiento `as_needed` no acepta horarios: la API de HU06 responde un error si se intentan cargar. HU08 lo saltea al generar tomas, y por lo tanto nunca aparece como pendiente en la agenda (HU10).
4. **Registro manual.** Un endpoint para registrar una toma de un tratamiento `as_needed` con cantidad y fecha y hora. La toma se guarda en la misma tabla de tomas que crea HU08, marcada como no programada (por ejemplo, `scheduled_at` en `NULL`), para que el historial de HU15 la muestre junto a las demás sin una consulta aparte.
5. **Formulario.** En la carga del tratamiento, una opción «Según necesidad» que oculta la frecuencia y el paso de horarios.

### Lo que la app no hace

MediTrace organiza lo que indicó un profesional y no da consejos clínicos. Por eso, en un tratamiento «según necesidad», la app **no** sugiere cuándo tomar, no avisa si «ya es momento» y no juzga si se tomó mucho o poco. Si el equipo quiere guardar un intervalo mínimo indicado por el profesional (por ejemplo, «no antes de 8 horas»), se agrega como texto informativo en una decisión aparte, sin que la app bloquee ni recomiende nada a partir de él.

## Alternativas descartadas

- **Usar una frecuencia muy alta (por ejemplo, 720 horas) como marcador.** Genera tomas pendientes falsas y confunde cualquier cálculo de adherencia o stock.
- **Un tipo de entidad separado para los «según necesidad».** Duplica medicamento, cantidad, fechas y permisos de cuidadores, que son iguales a los de un tratamiento común.
- **Agregar la columna ahora, antes de HU17.** Con Alembic, sumarla después es una migración chica. Es mejor que entre con la historia y sus tests.

## Impacto

### Implementación local del 21/10/2026

Se eligió `scheduled_at = NULL` para las tomas manuales y un campo separado
`occurred_at` para la hora declarada. `registered_at` conserva su significado de
hora del registro. La cantidad y el medicamento se fijan en cada toma, y un UUID
de operación permite reintentar sin duplicarla. Las tomas manuales se muestran en
agenda e historial por su hora declarada, se cuentan por separado y no se envían
al scheduler. El tipo de tratamiento se define al crear y se conserva al editar;
la conversión entre tipos queda fuera de esta historia. Contratos en `docs/api.md`.

- **Migración de Alembic:** agrega `schedule_type` con valor por defecto `fixed`, vuelve opcional `frequency_hours` y reemplaza el check de frecuencia. Si la toma manual se marca con `scheduled_at` en `NULL`, también vuelve opcional esa columna de `doses`, que hoy es obligatoria (`backend/app/models/dose.py`). El downgrade solo es seguro si no quedan tratamientos `as_needed`.
- **Backend:** esquemas de tratamiento, validación de horarios (HU06), generación de tomas (HU08), recordatorios (HU11) y posponer (HU13), que hoy suponen que toda toma tiene `scheduled_at`, y el endpoint de registro manual.
- **Frontend:** formulario y detalle del tratamiento, agenda e historial.
- **Tests:** crear un `as_needed` sin frecuencia, rechazar uno `fixed` sin frecuencia, rechazar horarios en un `as_needed`, que HU08 no le genere tomas y que la toma manual aparezca en el historial.
- **Orden de trabajo:** HU17 usa la tabla de tomas de HU08, que ya está en `main`.

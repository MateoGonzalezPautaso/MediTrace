# Modelo de datos de MediTrace

Tablas reales definidas en `backend/app/models/` al 16/11/2026. El esquema lo crean las migraciones de Alembic (`backend/alembic/versions/`: base `0001_baseline.py`, `0002_audit_events.py`, `0003_doses.py`, `0004_dose_registration.py`, `0005_dose_postponed_until.py`, `0006_dose_skip_reason.py`, `0007_reminders.py`, `0008_dose_fixed_medication.py`, `0009_as_needed_treatments_and_manual_doses.py`, `0010_shared_medication_catalog.py`, `0011_caregiver_links.py`, `0012_reminder_email_verification.py`, `0013_dose_indexes.py`, `0014_caregiver_permissions.py`, `0015_medication_stock.py`, `0016_low_stock_alerts.py`, `0017_caregiver_alerts.py`, `0018_dose_stock_deduction.py`, `0019_caregiver_access_revocation.py`, `0020_caregiver_invitation_code.py`, `0021_dose_treatment_same_user.py`, `0022_generated_summaries.py`, `0023_summary_share_links_and_access_records.py`, `0024_summary_share_access_viewer_name.py`, `0025_summary_share_link_revoked_at.py` y `0026_user_avatar_color.py`), que el backend aplica al arrancar (`alembic upgrade head`). Un cambio en estos modelos va acompañado de su migración en el mismo PR (ver [`backend/AGENTS.md`](../backend/AGENTS.md#base-de-datos)).

## Nombres de restricciones e índices

`backend/app/db/base.py` define una convención de nombres. Así, Alembic crea, compara y borra cada restricción con el mismo nombre en todas las bases. Un nombre explícito en el modelo tiene prioridad.

| Tipo | Patrón | Ejemplo |
|---|---|---|
| Clave primaria | `pk_<tabla>` | `pk_users` |
| Clave foránea | `fk_<tabla>_<columnas>_<tabla referida>` | `fk_treatment_schedules_treatment_id_treatments` |
| Único | `uq_<tabla>_<columnas>` | `uq_push_subscriptions_endpoint` (otros tienen nombre explícito, como `uq_medications_id_user`) |
| Índice | `ix_<tabla>_<columna>` | `ix_users_email` (único) |
| Check | Sin patrón: se nombra siempre en el modelo | `ck_treatment_quantity_positive` |

## Diagrama

```mermaid
erDiagram
    users ||--o{ consent_records : "decide"
    users ||--o{ refresh_tokens : "tiene"
    users ||--o{ medications : "carga"
    catalog_imports ||--o{ catalog_medications : "observa"
    catalog_medications |o--o{ medications : "se copia en"
    users ||--o{ treatments : "sigue"
    medications ||--o{ treatments : "se indica en"
    treatments ||--o{ treatment_schedules : "tiene"
    treatments ||--o{ doses : "genera"
    users ||--o{ doses : "tiene"
    medications |o--o{ doses : "queda fijado en"
    consent_records |o--o| consent_records : "revoca"
    users |o--o{ audit_events : "genera"
    users ||--o| reminder_preferences : "elige"
    users ||--o{ push_subscriptions : "activa en"
    doses ||--o{ dose_reminders : "se recuerda"
    users ||--o{ caregiver_links : "invita"
    users |o--o{ caregiver_links : "cuida"
    caregiver_links ||--o{ caregiver_alerts : "alerta"
    doses ||--o{ caregiver_alerts : "sin registrar"
    medications ||--o{ stock_alerts : "avisa stock bajo"
    users ||--o{ generated_summaries : "genera"

    users {
        uuid id PK
        string email UK "255, en minúsculas"
        string full_name "120"
        string hashed_password "bcrypt"
        bool is_active
        timestamptz created_at
        timestamptz updated_at
        string timezone "64, zona IANA"
        string avatar_color "16, nullable"
    }
    consent_records {
        uuid id PK
        uuid user_id FK
        string event "granted | revoked"
        string policy_version "32"
        string reason "255, opcional"
        uuid revoked_record_id FK "opcional"
        timestamptz created_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        string token_hash UK "SHA-256"
        uuid family_id
        timestamptz expires_at
        timestamptz revoked_at "opcional"
        string revoked_reason "rotated | reuse_detected | logout"
        timestamptz created_at
    }
    medications {
        int id PK
        uuid user_id FK
        string name "150"
        string presentation "4000; manual hasta 100"
        int catalog_medication_id FK "opcional"
        json catalog_snapshot "opcional, datos al seleccionar"
        numeric stock_quantity "12,3, opcional"
        timestamptz stock_updated_at "opcional, UTC"
        int low_stock_threshold "opcional, tomas restantes 1-365"
        timestamptz created_at
        timestamptz deleted_at "opcional, borrado lógico"
    }
    treatments {
        int id PK
        uuid user_id FK
        int medication_id FK
        numeric quantity "12,3"
        int frequency_hours
        date start_date
        date end_date "opcional"
        bool is_continuous
        timestamptz created_at
        timestamptz doses_generated_until "opcional"
    }
    treatment_schedules {
        int id PK
        int treatment_id FK
        time time_of_day "sin zona horaria"
    }
    doses {
        int id PK
        uuid user_id FK
        int treatment_id FK
        timestamptz scheduled_at "UTC"
        string status "not_registered | taken | postponed | skipped"
        timestamptz created_at
        timestamptz registered_at "opcional"
        string skip_reason "opcional, solo si status = skipped"
        string skip_note "opcional, solo con skip_reason = other"
        timestamptz postponed_until "solo si status = postponed"
        int medication_id FK "opcional, fijado al editar el tratamiento"
        numeric quantity "opcional, junto con medication_id"
    }
    audit_events {
        uuid id PK
        uuid user_id FK "opcional, SET NULL"
        string action "48"
        string outcome "success | failure"
        string reason "48, opcional"
        string resource_type "32, opcional"
        string resource_id "64, opcional"
        timestamptz created_at
    }
    reminder_preferences {
        uuid user_id PK, FK
        bool email_enabled
        string email "255, opcional"
        string verified_email "255, opcional"
        string email_token_hash "64, UK, opcional"
        timestamptz email_token_expires_at "opcional"
        timestamptz updated_at
    }
    push_subscriptions {
        int id PK
        uuid user_id FK
        text endpoint UK
        string p256dh "255"
        string auth "255"
        timestamptz created_at
    }
    dose_reminders {
        int id PK
        int dose_id FK
        timestamptz remind_at
        timestamptz sent_at
        int push_delivered
        bool email_delivered
    }
    caregiver_links {
        int id PK
        uuid patient_id FK
        string invited_email "255"
        uuid caregiver_id FK "opcional, al aceptar"
        string status "pending | accepted | declined | revoked"
        datetime revoked_at
        int generation
        timestamptz invited_at
        timestamptz responded_at "opcional"
        bool share_active_treatments
        bool share_upcoming_doses
        bool share_skipped_doses
        bool share_stock
        bool share_dose_alerts
    }
    caregiver_alerts {
        int id PK
        int link_id FK
        int dose_id FK
        timestamptz due_at
        timestamptz sent_at
        timestamptz last_sync_at "opcional"
        int push_delivered
        bool email_delivered
    }
    stock_alerts {
        int id PK
        uuid user_id FK
        int medication_id FK
        int remaining_doses
        int threshold_doses
        timestamptz created_at
        timestamptz resolved_at "opcional"
        timestamptz sent_at "opcional"
        int push_delivered
        bool email_delivered
    }
    generated_summaries {
        uuid id PK
        uuid user_id FK
        int version UK "correlativa por cuenta"
        int format_version
        timestamptz generated_at
        json selection
        json content
    }
```

## Tablas

### `users`

Cuenta de la persona usuaria. `email` es único y se guarda en minúsculas. La contraseña se guarda como hash bcrypt (`hashed_password`); nunca se devuelve. `is_active = false` impide iniciar sesión y usar tokens. `timezone` es la zona IANA en la que la persona lee sus horarios, tomada del navegador al registrarse (`America/Argentina/Buenos_Aires` por defecto y para las cuentas anteriores a la migración `0003`). Con ella se calculan las tomas y la fecha de «hoy» de la cuenta (`app/core/timezone.py`): el servidor corre en UTC. `avatar_color` (migración `0026`) es el color de las iniciales elegido en «Mi perfil»: `NULL` es el color de siempre y `ck_users_avatar_color` solo acepta los nombres de la paleta (`teal`, `blue`, `green`, `amber`, `rose`, `violet`). No se guardan fotos. Borrar un usuario borra en cascada sus consentimientos, refresh tokens, medicamentos, tratamientos, tomas, ajustes de recordatorios y suscripciones de notificaciones. El servicio de HU31 borra primero los eventos de auditoría propios y las referencias identificables cruzadas; no usa `SET NULL` como anonimización.

### `consent_records` (solo agregado)

Registro de decisiones de consentimiento informado. **Nunca se actualiza ni se borra una fila:** aceptar agrega `granted`, revocar agrega `revoked` con `revoked_record_id` apuntando a la aceptación que deja sin efecto. El estado actual es la última fila. `created_at` y `policy_version` los fija el servidor (el cliente no puede antedatar una aceptación). FK a `users` con `ON DELETE CASCADE`; índice por `user_id`.

### `refresh_tokens`

Un refresh token emitido, guardado solo como hash SHA-256 (`token_hash`, único). Los tokens de un mismo login comparten `family_id`; cada rotación revoca el anterior con `revoked_reason = rotated`. Si vuelve un token revocado se revoca la familia (`reuse_detected`); el logout la revoca con `logout`. Cambiar la contraseña revoca las de las otras sesiones con `password_changed`, y «Cerrar las otras sesiones» con `other_sessions_closed`. Índice compuesto `(user_id, family_id)`. Los vencidos hace más de `REFRESH_TOKEN_RETENTION_DAYS` se purgan en el login de esa cuenta.

### `medications`

Catálogo personal de medicamentos.

- `UNIQUE (id, user_id)` (`uq_medications_id_user`): destino de la FK compuesta de `treatments`.
- Índice único parcial `uq_medications_user_name_presentation_live` sobre `(user_id, lower(name), lower(presentation))` **solo para filas con `deleted_at IS NULL AND catalog_medication_id IS NULL`**: no puede haber dos medicamentos vivos iguales en una cuenta, sin distinguir mayúsculas, pero se puede volver a cargar uno eliminado.
- **Borrado lógico:** si un medicamento borrado está en tratamientos finalizados, se marca `deleted_at` y deja de aparecer en el catálogo, pero el historial de tratamientos lo sigue mostrando. Si ningún tratamiento lo usa, se borra la fila. Si lo usa un tratamiento activo, el borrado se rechaza (409).
- **Stock (HU18):** `stock_quantity` (`numeric(12,3)`) es la cantidad de unidades que la persona indicó que tiene y `stock_updated_at` es cuándo la indicó o modificó, en UTC. `ck_medications_stock_non_negative` exige `stock_quantity >= 0` cuando está informado; `ck_medications_stock_updated_at` exige que la cantidad y el instante estén ambos presentes o ambos en `NULL`. `NULL` no es `0`: significa «sin informar», mientras que `0` significa que no queda ninguna unidad. El stock se descuenta recién en HU19.

### `catalog_imports` y `catalog_medications`

Catálogo global sin `user_id`, migración `0010`. `catalog_imports` registra una
huella única del archivo/procedencia/modo, SHA-256 del archivo, URL fuente, fecha
de extracción opcional, fecha de importación y cantidad de presentaciones.
`catalog_medications` guarda un id interno, huella única de los siete campos
identificatorios, código de origen, laboratorio, nombre, forma farmacéutica,
envase, composición, indicador de composición truncada y código de barras
opcional de texto. Agrega texto normalizado de búsqueda, `is_listed` y FK al lote
que lo observó por última vez. `is_listed` solo indica presencia en el catálogo,
sin juicio sobre disponibilidad comercial. El importador conserva los registros
anteriores y aplica cambios en una transacción.

`medications.catalog_medication_id` referencia la versión compartida con
`ON DELETE RESTRICT`. `catalog_snapshot` copia sus datos y procedencia al elegir.
Ambos quedan nulos en medicamentos manuales. `presentation` se amplía a 4000
para incluir forma, composición y envase completos en selecciones importadas.
El índice único parcial `uq_medications_user_catalog_live` permite una selección
viva por `(user_id, catalog_medication_id)`, además del índice previo limitado a
manuales. La FK compuesta de tratamientos y tomas se conserva. El catálogo no
actualiza copias personales ni vínculos de registros existentes.

### `treatments`

Tratamiento indicado por un profesional para un medicamento.

- **FK compuesta** `fk_treatments_medication_same_user`: `(medication_id, user_id)` → `medications (id, user_id)` con `ON DELETE RESTRICT`. La base rechaza un tratamiento que apunte al medicamento de otra cuenta, y no se puede borrar físicamente un medicamento con tratamientos.
- `UNIQUE (id, user_id)` (`uq_treatments_id_user`): destino de la FK compuesta de `doses`.
- `ck_treatment_quantity_positive`: `quantity > 0`.
- `ck_treatment_frequency_range`: `0 < frequency_hours <= 720`.
- `ck_treatment_duration`: continuo sin `end_date`, o no continuo con `end_date >= start_date`.
- Un tratamiento está **activo** si es continuo o si `end_date >= hoy`, con «hoy» en la zona de la cuenta (`Treatment.is_active_on` y `active_treatment_clause` en SQL).
- `doses_generated_until`: hasta qué instante (exclusivo) están guardadas sus tomas. Vacío hasta que se cargan los horarios.

### `treatment_schedules`

Horarios del día de un tratamiento, en hora local de la persona y sin zona horaria. `UNIQUE (treatment_id, time_of_day)`; FK a `treatments` con `ON DELETE CASCADE`. Se reemplazan completos con `PUT /treatments/{id}/schedule`.

### `doses`

Tomas generadas a partir de la frecuencia, los horarios y el período de un tratamiento (HU08, `app/services/dose_service.py` y `app/tasks/dose_calculator.py`).

- **FK compuesta** `fk_doses_treatment_same_user`: `(treatment_id, user_id)` → `treatments (id, user_id)` con `ON DELETE CASCADE` (migración `0021_dose_treatment_same_user.py`). `user_id` repite la cuenta del tratamiento para el índice de la agenda, y la base rechaza una toma guardada con otra cuenta. La migración se detiene, sin cambiar datos, si encuentra una toma así.
- `scheduled_at` es un instante exacto en UTC, calculado con la zona de la cuenta. Así los recordatorios (HU11) pueden salir con la página cerrada.
- **Cómo se lee la frecuencia:** si divide 24 h, una toma por horario todos los días. Si es un número entero de días (24, 48, 72 h), una toma cada esa cantidad de días desde la fecha de inicio, a la misma hora local aunque cambie el horario de verano. Si no (cada 5 o 36 h), la primera es el día de inicio al horario cargado y las siguientes suman la frecuencia.
- **Ventana:** al guardar los horarios se generan hoy y 14 días más; al consultar la agenda se extiende hasta ese día (máximo 90 días adelante), desde donde había quedado. No se generan tomas de días anteriores a la carga de los horarios.
- **Cambio de horarios** (o de frecuencia o período, HU09): se borran y regeneran solo las tomas futuras en `not_registered` o `postponed` (la hora pospuesta ya no corresponde al horario nuevo). Antes, los días que nadie consultó desde la última ventana se completan con la configuración anterior.
- `ck_dose_status`: los cuatro estados. Toda toma empieza en `not_registered` y solo la persona la cambia (HU12–HU14); el sistema nunca la marca como omitida.
- `registered_at`: cuándo la persona registró lo que pasó, con la hora del servidor (HU12, migración `0004_dose_registration.py`). `ck_dose_registered_at` exige que esté vacío mientras la toma es `not_registered` y cargado en cualquier otro estado.
- `postponed_until`: cuándo volver a recordar una toma pospuesta (HU13, migración `0005_dose_postponed_until.py`). `ck_dose_postponed_until` exige que esté cargado solo mientras la toma es `postponed`; registrarla como realizada u omitida lo borra.
- `skip_reason` y `skip_note`: el motivo opcional de una omisión que elige la persona (HU14, migración `0006_dose_skip_reason.py`). `ck_dose_skip_reason` admite los cinco motivos y solo en una toma `skipped`; `ck_dose_skip_note` admite el texto libre (hasta 200 caracteres) solo con el motivo `other`. El sistema no infiere ni interpreta el motivo.
- `medication_id` y `quantity`: el medicamento y la cantidad que tenía la toma, fijados cuando el tratamiento los cambia (HU09, migración `0008_dose_fixed_medication.py`). Se fijan en las tomas ya vencidas y en las registradas como realizadas u omitidas, así el historial no cambia con la edición. Mientras están vacíos, la toma muestra los del tratamiento. `ck_dose_fixed_medication` exige los dos o ninguno, `ck_dose_quantity_positive` exige una cantidad mayor a 0, y `fk_doses_medication_same_user` exige un medicamento de la misma cuenta. Un medicamento que nombra el historial de una toma solo se borra lógicamente.
- `UNIQUE (treatment_id, scheduled_at)` evita duplicados al generar dos veces la misma ventana. Índice `(user_id, scheduled_at)` para la agenda de un día. Migración `0013_dose_indexes.py`: `ix_doses_pending_remind_at`, parcial sobre `coalesce(postponed_until, scheduled_at)` para las tomas `not_registered` y `postponed`, que es lo que busca el despachador de recordatorios cada 30 segundos; y `ix_doses_medication_user` sobre `(medication_id, user_id)` donde hay medicamento fijado, para la FK compuesta y el borrado de medicamentos. La misma migración quita `ix_refresh_tokens_user_id` y `ix_treatment_schedules_treatment_id`, que repetían el comienzo de otro índice.
- FK a `users` y a `treatments` con `ON DELETE CASCADE`. Si el medicamento se elimina del catálogo, sus tomas siguen en el historial (borrado lógico).

### `reminder_preferences`

Cómo quiere cada cuenta sus recordatorios por correo (HU11). Una fila por cuenta (`user_id` es la PK), creada al guardar los ajustes; sin fila, el correo está apagado.

- `email_enabled` (por defecto `false`) y `email` (255, opcional): el correo de los recordatorios, que puede ser distinto del de la cuenta. Está apagado por defecto porque el correo lleva el nombre del medicamento fuera de la app.
- `verified_email` (255, opcional): la dirección que la persona confirmó con el enlace (migración `0012_reminder_email_verification.py`). Los recordatorios solo salen si coincide con `email`; cambiar el correo pide confirmarlo de nuevo. `email_token_hash` (SHA-256 del enlace pendiente, único) y `email_token_expires_at` (24 horas) guardan el enlace de confirmación; se vacían al confirmar.
- FK a `users` con `ON DELETE CASCADE`.

### `push_subscriptions`

Navegadores donde la persona activó las notificaciones (Web Push, HU11).

- `endpoint` (texto, `UNIQUE`): dirección del navegador en su servicio de notificaciones. Si otra cuenta suscribe el mismo navegador, la fila pasa a esa cuenta.
- `p256dh` y `auth`: claves del navegador para cifrar el contenido; solo ese navegador puede leerlo.
- Se borra cuando la persona la desactiva o cuando el servicio de notificaciones responde que ya no existe (404 o 410).
- FK a `users` con `ON DELETE CASCADE`; índice por `user_id`.

### `dose_reminders`

Recordatorio enviado de una toma (HU11). Una toma se recuerda a su horario y, si la persona la pospone (HU13), a cada hora nueva: `remind_at` es el instante recordado. `UNIQUE (dose_id, remind_at)` es el reclamo: el proceso que inserta la fila manda el aviso, así un mismo recordatorio nunca sale dos veces aunque corran dos schedulers.

- `sent_at`, `push_delivered` (navegadores que aceptaron el aviso) y `email_delivered`.
- FK a `doses` con `ON DELETE CASCADE`. No cambia la toma: sigue `not_registered` (o `postponed`) hasta que la persona registra qué pasó.

### `caregiver_links`

Invitación a ser cuidador y, cuando se acepta, el vínculo (HU21). Migración `0011_caregiver_links.py`.

- `patient_id` es la cuenta que invita; `invited_email`, el correo que escribió, en minúsculas. `UNIQUE (patient_id, invited_email)`: volver a invitar a quien rechazó reusa la fila.
- `caregiver_id` se completa al aceptar, con la cuenta que tiene ese correo; se conserva al revocar (HU23). Checks: tiene valor para `accepted` o `revoked`, `responded_at` exactamente cuando ya no está `pending`, y nunca es la misma cuenta que invita.
- Una invitación cancelada se borra: todavía no se había compartido nada.
- Índices por `invited_email` (invitaciones que recibe una cuenta) y por `caregiver_id`. Las dos FK a `users` son `ON DELETE CASCADE`.
- Guarda el correo de una persona que quizás todavía no tiene cuenta, mientras la invitación exista.
- `share_active_treatments`, `share_upcoming_doses`, `share_skipped_doses` y `share_stock` (HU22, migración `0014_caregiver_permissions.py`): qué categorías ve el cuidador. `NOT NULL DEFAULT false`, también para los vínculos que ya existían: no se comparte nada hasta que la persona lo elige. Se leen en cada consulta del cuidador.
- `share_dose_alerts` (HU24, migración `0017_caregiver_alerts.py`): el cuidador recibe alertas de tomas sin registrar. También `NOT NULL DEFAULT false`.

- HU23 (migración `0019_caregiver_access_revocation.py`): `revoked_at` existe exclusivamente en `revoked`, con las cinco categorías en `false`. `generation` es positivo y empieza en 1; cada nueva invitación incrementa su valor. Una revocación conserva la fila y registra `caregiver_access_revoked` en la misma transacción.

### `caregiver_alerts`

Cada alerta enviada a un cuidador por una toma que siguió sin registrar (HU24). Migración `0017_caregiver_alerts.py`.

- `UNIQUE (link_id, generation, dose_id, due_at)` es el reclamo, como en `dose_reminders`: quien inserta la fila manda la alerta, así sale una sola vez aunque corran dos procesos. `due_at` es el horario de la toma o la hora a la que se pospuso: volver a posponerla permite otra alerta.
- `generation` (HU23) identifica la etapa que originó el aviso: no se muestran alertas de etapas anteriores al volver a aceptar. El dispatcher bloquea el vínculo durante el envío para coordinar con una revocación.
- `last_sync_at`: la última vez que el MediTrace de la persona se conectó antes de la alerta (su refresh token más nuevo), tal como era entonces. Vacío si no había ninguno.
- `sent_at`, `push_delivered` y `email_delivered`, como en `dose_reminders`. La fila se guarda aunque el cuidador no tenga canales: igual ve la alerta en «Lo que te comparte».
- Índice por `dose_id`. FK a `caregiver_links` y a `doses` con `ON DELETE CASCADE`. No cambia la toma: el estado que ve el cuidador es el actual.

### `stock_alerts`

Cada aviso de stock bajo de un medicamento (HU20). Migración `0016_low_stock_alerts.py`, que también agrega `medications.low_stock_threshold`.

- `medications.low_stock_threshold` es el umbral en tomas restantes: entero de 1 a 365 (el esquema valida el máximo; `ck_medications_low_stock_threshold_positive` exige `>= 1`) o `NULL`, sin aviso.
- `remaining_doses` son las tomas que cubre el stock (stock dividido por la cantidad de una toma, redondeado hacia abajo; con varios tratamientos activos, la cantidad más grande) en el último chequeo, y `threshold_doses` el umbral vigente cuando se abrió. Los checks exigen `remaining_doses >= 0` y `threshold_doses >= 1`.
- El índice único parcial `uq_stock_alerts_open_per_medication` sobre `medication_id` con `resolved_at IS NULL` deja una sola alerta abierta por medicamento, aunque dos chequeos corran a la vez. `resolved_at` se completa cuando el stock vuelve a superar el umbral, se quita el umbral o ningún tratamiento activo usa el medicamento; una nueva bajada abre otra fila.
- `sent_at`, `push_delivered` y `email_delivered`, como en `dose_reminders`: la alerta se reclama antes de mandarla y sale una sola vez.
- FK compuesta `(medication_id, user_id)` a `medications` con `ON DELETE CASCADE`, así el medicamento es de la misma cuenta; índice por `user_id`. La alerta solo informa: no compra nada ni cambia el stock.

### `generated_summaries`

Cada versión inmutable de un resumen que genera la persona (HU26). Migración `0022_generated_summaries.py`.

- `id` es el identificador estable (UUID) y `version` cuenta desde 1 por cuenta; `UNIQUE (user_id, version)` (`uq_generated_summaries_user_version`) impide repetir una versión aunque dos pedidos lleguen a la vez. La generación bloquea la fila de la cuenta antes de calcular la siguiente.
- `selection` es la `SummarySelection` normalizada (categorías y medicamentos quitados, sin repetir y ordenados) y `content` es el snapshot ya resuelto y ordenado con las secciones que se muestran. Ninguno de los dos se actualiza: una generación nueva agrega otra fila.
- `format_version` identifica la forma de `content` (`SUMMARY_FORMAT_VERSION`, hoy 1) para poder leer una versión vieja con sus reglas. `generated_at` es el instante de la generación en UTC, puesto por la aplicación.
- Contiene solo lo que la persona eligió. No guarda datos de salud fuera de esa selección, no completa tomas faltantes y no modifica tratamientos, medicamentos ni historial.
- FK a `users` con `ON DELETE CASCADE`; además HU31 borra explícitamente estas filas y sus referencias de auditoría. Se conservan hasta que la persona elimina su cuenta: no vencen solas (el vencimiento es de los enlaces de HU27).
- La generación deja un evento `summary_generated` con `resource_type: "summary"` y el `id`; no registra el contenido.

### `audit_events` (solo agregado)

Registro de los inicios de sesión y de las acciones relevantes sobre cada cuenta: lo que promete la categoría «Datos de acceso y auditoría» del aviso de privacidad. La persona lo consulta con `GET /auth/me/activity`.

- **Qué se registra:**
  - creación de la cuenta;
  - inicio de sesión, correcto o fallido, y cierre de sesión;
  - reuso de un refresh token;
  - aceptación y revocación del consentimiento;
  - alta, edición y baja de medicamentos, y cambio de su stock;
  - alta y edición de tratamientos y cambio de horarios;
  - registro de tomas (realizada, pospuesta u omitida);
  - cambios de los ajustes de recordatorios y activación o desactivación de las notificaciones en un navegador;
  - invitaciones a cuidadores: enviada, cancelada, aceptada o rechazada; cambio de lo que ve un cuidador, cada consulta de un cuidador a la información compartida y cada alerta a un cuidador por una toma sin registrar;
  - generación de una versión de resumen (HU26).

  Los valores de `action` están en `AuditAction` (`app/models/audit.py`).
- **Qué no se guarda nunca:** contenido (nombres de medicamentos, correos, el motivo libre de una revocación), contraseñas, tokens ni direcciones IP. Solo códigos (`action`, `outcome`, `reason`) y el id del recurso afectado (`resource_type`, `resource_id`).
- **Solo se agrega:** la app nunca edita eventos. HU31 borra los eventos propios y referencias identificables cruzadas; las demás filas solo se borran por antigüedad. Los eventos de más de `AUDIT_RETENTION_DAYS` (365 por defecto) se borran en cada login, para todas las cuentas (índice por `created_at`).
- **Sin cuenta:** `user_id` queda vacío en un login fallido con un correo no registrado (no se guarda el correo). El FK `ON DELETE SET NULL` sigue existiendo para mantenimiento directo, pero HU31 borra previamente los rastros identificables; no lo considera anonimización.
- Índice compuesto `(user_id, created_at)` para la actividad de una cuenta.
- El evento se escribe en la misma transacción que el cambio: si el cambio se revierte, el evento también.

## Planificado

El stock no tiene una tabla propia: son columnas de `medications` (HU18 y el umbral de HU20). El descuento de HU19 está en `doses.stock_deducted_quantity` y las alertas de HU20 en `stock_alerts`.

## HU17 Tratamientos según necesidad

Migración `0009_as_needed_treatments_and_manual_doses.py`, generada desde Alembic
y revisada: agrega `treatments.schedule_type`, con valor inicial `fixed` para los
datos existentes. El check de frecuencia exige 1–720 horas para `fixed` y `NULL`
para `as_needed`. Estos últimos no usan `treatment_schedules` ni generan tomas.

`doses.scheduled_at` pasa a ser nullable. `occurred_at` guarda la hora declarada de
una toma según necesidad; `registered_at` sigue guardando la hora del registro.
El check `ck_dose_origin` exige exactamente una hora de origen: programada o
manual. La manual exige estado `taken`, medicamento y cantidad propios, además de
un `client_request_id`. El índice único `(user_id, client_request_id)` evita
duplicados al reintentar una operación. Las tomas programadas conservan estos dos
campos nuevos en `NULL`, sin alterar su comportamiento ni su historial.

La auditoría `dose_as_needed` se registra en la misma transacción, solo con ids.
El downgrade a 0008 se rechaza si existen tratamientos o tomas según necesidad;
no descarta registros para volver al esquema anterior.

## HU18 Stock de medicamentos

Migración `0015_medication_stock.py`: agrega `medications.stock_quantity` y
`medications.stock_updated_at`, ambas nullables, con sus dos checks.

La cantidad usa la misma precisión que la cantidad de un tratamiento
(`numeric(12,3)`) para que HU19 pueda descontar una toma fraccionaria sin
redondear. Se puede indicar en el alta del medicamento o modificar después con
`PATCH /medications/{id}`; `null` vuelve a «sin informar» y `0` significa que no
queda ninguna unidad. Cambiar solo el stock no se bloquea por un tratamiento
activo, porque no altera el nombre ni la presentación del medicamento. La API
devuelve el valor vigente y su última actualización; no se guarda un historial de
ajustes, y cada cambio manual deja un evento `medication_stock_updated` con el id
del medicamento, nunca la cantidad.

HU18 introdujo el valor manual. Desde HU19, una toma realizada descuenta stock;
una omitida o pospuesta no descuenta. Cada cambio de stock recalcula las alertas de reposición de HU20 (`stock_alerts`).

Migración `0018_dose_stock_deduction.py`: agrega al final de `doses` la columna
`stock_deducted_quantity`, `numeric(12,3)` no nula con default cero. Guarda las
unidades realmente descontadas; con stock insuficiente puede ser menor que la
cantidad tomada. `ck_dose_stock_deducted` exige un valor no negativo y, si es
positivo, estado realizado, medicamento y cantidad fijados, y descuento no mayor
que la cantidad de la toma. Las filas anteriores quedan en cero sin modificar
stock. Una corrección a omitida devuelve ese descuento y lo limpia. No se
descarta esta columna en downgrade mientras haya descuentos positivos.
Reglas de corrección manual y transacciones: [HU19](hu19-stock-automatico.md).

El downgrade a 0009 se rechaza si algún medicamento tiene stock informado; no
descarta valores para volver al esquema anterior.


## Enlaces temporales y accesos (HU27)

Migración `0023_summary_share_links_and_access_records.py`: agrega
`summary_share_links` y `summary_share_accesses`. El enlace pertenece a una versión
inmutable mediante `summary_id` (FK CASCADE); guarda un UUID público de gestión,
`token_hash` único de 64 caracteres, `created_at` y `expires_at`, ambas con zona.
El check exige vencimiento posterior a la creación. La API exige 1–72 horas.

Cada lectura autorizada inserta un acceso con UUID, `link_id` (FK CASCADE) y
`accessed_at`; sin IP, identidad, destinatario ni secreto. No se guardan tokens en
claro ni destinatarios del email. Borrar la cuenta borra versiones, enlaces y
accesos, además de la auditoría identificable. Guía: [HU27](hu27-enlace-temporal.md).

Migración `0024_summary_share_access_viewer_name.py` (HU29): agrega
`summary_share_accesses.viewer_name` (`varchar(80)`, nulable), el nombre que
escribe quien abre el enlace. Es nulo solo en los accesos anteriores a HU29; el
check `ck_summary_share_access_viewer_name` rechaza un nombre vacío y la API
exige de 2 a 80 caracteres normalizados. La persona dueña lo consulta, pero ningún
endpoint lo modifica ni lo borra. Guía: [HU29](hu29-consultar-accesos.md).

Migración `0025_summary_share_link_revoked_at.py` (HU28): agrega
`summary_share_links.revoked_at` (`timestamptz`, nulable), cuándo la persona
revocó el enlace; es nulo mientras nunca se revocó. El check
`ck_summary_share_revoked_after_creation` exige que no sea anterior a
`created_at`. Revocar no borra el enlace ni sus accesos: un enlace con
`revoked_at` deja de abrir y se lista como revocado. El downgrade quita la
columna, así que los enlaces revocados vuelven a abrir hasta su vencimiento.
Guía: [HU28](hu28-revocar-resumen.md).

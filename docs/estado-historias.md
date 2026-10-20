# Estado de las historias de usuario

**Actualizado: 15/10/2026.** La fuente de verdad del estado es el backlog del equipo; esta tabla es un reflejo para quien lee el repositorio, con la evidencia en el código. Si no coinciden, manda el backlog y hay que corregir este archivo.

## Épicas

| Épica | Historias |
|---|---|
| Acceso y gestión de tratamientos | HU01–HU09 |
| Agenda y seguimiento de tomas | HU10–HU17 |
| Stock y reposición | HU18–HU20 |
| Cuidadores | HU21–HU24 |
| Resúmenes | HU25–HU29 |
| Privacidad y datos | HU30–HU31 |

## Sprints

| Sprint | Fechas | Estado |
|---|---|---|
| Sprint 1 | 24/09 – 08/10 | Cerrado |
| Sprint 2 | 08/10 – 22/10 | En curso |
| Sprint 3 | — | Planificado |
| Sprint 4 | — | Planificado |

## Historias

Rutas relativas a `backend/` (B) y `frontend/` (F).

| HU | Nombre | Épica | Sprint | Estado | Evidencia |
|---|---|---|---|---|---|
| HU01 | Registrar cuenta | Acceso y gestión de tratamientos | 1 | Finalizada | B: `app/api/v1/endpoints/auth.py` (`POST /auth/register`), `app/services/auth_service.py`, `app/schemas/user.py`. Tests: `tests/integration/test_auth_api.py`, `tests/integration/test_validation_errors.py`, `tests/unit/test_auth_service.py`. F: `src/features/auth/RegisterPage.tsx`, `src/hooks/useRegisterForm.ts`. Tests: `tests/RegisterPage.test.tsx`, `tests/validateRegisterForm.test.ts`, `tests/RegistrationRoute.test.tsx`. |
| HU02 | Iniciar sesión | Acceso y gestión de tratamientos | 1 | Finalizada | B: `auth.py` (`login`, `refresh`, `logout`, `me`), `app/services/auth_service.py`, `app/core/security.py`, `app/core/rate_limit.py`. Tests: `tests/integration/test_auth_api.py`, `tests/integration/test_auth_session_api.py`, `tests/integration/test_rate_limit_api.py`, `tests/unit/test_security.py`, `tests/unit/test_rate_limit.py`, `tests/unit/test_expiration_cleaner.py`. F: `src/features/auth/LoginPage.tsx`, `src/context/sessionController.ts`, `src/services/api.ts`. Tests: `tests/LoginPage.test.tsx`, `tests/sessionController.test.ts`, `tests/authProvider.test.tsx`, `tests/apiInterceptors.test.ts`, `tests/authService.test.ts`, `tests/AuthNavigation.test.tsx`, `tests/validateLoginForm.test.ts`. |
| HU03 | Registrar consentimiento | Acceso y gestión de tratamientos | 1 | Finalizada | B: `app/api/v1/endpoints/consent.py`, `app/services/consent_service.py`, `app/core/privacy.py`, `app/api/deps.py` (`ConsentedUser`). Tests: `tests/integration/test_consent_api.py`, `tests/integration/test_consent_enforcement_api.py`, `tests/unit/test_consent_service.py`. F: `src/features/privacy/PrivacyPage.tsx`, `src/features/privacy/PrivacyNotice.tsx`, `src/components/ui/ConsentCheckbox.tsx`. Tests: `tests/PrivacyPage.test.tsx`, `tests/consentService.test.ts`. |
| HU04 | Registrar medicamento | Acceso y gestión de tratamientos | 1 | Finalizada | B: `app/api/v1/endpoints/medications.py`, `app/services/medication_service.py`. Tests: `tests/integration/test_medication_api.py`, `tests/unit/test_medication_schema.py`. F: `src/features/medications/`, `src/hooks/useMedications.ts`, `src/hooks/useMedicationForm.ts`. Tests: `tests/MedicationsPage.test.tsx`. |
| HU05 | Crear tratamiento | Acceso y gestión de tratamientos | 1 | Finalizada | B: `app/api/v1/endpoints/treatments.py` (`POST`), `app/services/treatment_service.py`. Tests: `tests/integration/test_treatment_api.py`, `tests/unit/test_treatment_schema.py`. F: `src/features/treatments/TreatmentPage.tsx`, `TreatmentForm.tsx`, `src/hooks/useTreatmentForm.ts`. Tests: `tests/TreatmentPage.test.tsx`, `tests/TreatmentForm.test.tsx`, `tests/validateTreatmentForm.test.ts`. |
| HU06 | Configurar horarios | Acceso y gestión de tratamientos | 1 | Finalizada | B: `app/api/v1/endpoints/schedules.py`, `app/services/schedule_service.py`, `app/schemas/schedule.py`. Tests: `tests/integration/test_schedule_api.py`, `tests/unit/test_schedule_schema.py`. F: `src/features/treatments/SchedulePage.tsx`, `ScheduleForm.tsx`, `src/hooks/useScheduleForm.ts`. Tests: `tests/SchedulePage.test.tsx`, `tests/ScheduleForm.test.tsx`, `tests/validateScheduleForm.test.ts`. |
| HU07 | Visualizar tratamiento vigente | Acceso y gestión de tratamientos | 1 | Finalizada | B: `treatments.py` (`GET` lista con filtro de estado y detalle). Tests: `tests/integration/test_treatment_api.py`. F: `src/features/treatments/TreatmentListPage.tsx`, `TreatmentDetailPage.tsx`, `TreatmentCard.tsx`, `TreatmentStatusBadge.tsx`. Tests: `tests/TreatmentListPage.test.tsx`, `tests/accessibility.test.tsx`. |
| HU08 | Generar automáticamente las tomas | Acceso y gestión de tratamientos | 2 (arrastrada del 1) | En revisión | B: `app/models/dose.py`, `app/tasks/dose_calculator.py`, `app/services/dose_service.py`, `app/api/v1/endpoints/doses.py` (`GET /doses`), zona horaria de la cuenta en `app/core/timezone.py` y `users.timezone`, migración `0003_doses.py`. Tests: `tests/integration/test_dose_api.py`, `tests/unit/test_dose_calculator.py`, `tests/unit/test_timezone.py`. F: el registro manda la zona del navegador; la vista Día de `/agenda` muestra las tomas (`features/agenda/AgendaDoseList.tsx`, `hooks/useDayDoses.ts`, `services/doseService.ts`). Tests: `tests/AgendaPage.test.tsx`. |
| HU09 | Modificar tratamiento | Acceso y gestión de tratamientos | 2 (arrastrada del 1) | En revisión | B: `app/api/v1/endpoints/treatments.py` (`PATCH /treatments/{id}`), `app/services/treatment_service.py` (`update_treatment`, regenera las tomas futuras sin tocar las registradas), `app/schemas/treatment.py` (`TreatmentUpdate`), `app/schemas/schedule.py` (validación de horarios compartida), `AuditAction.TREATMENT_UPDATED`. Tests: `tests/integration/test_treatment_update_api.py`, `tests/integration/test_consent_enforcement_api.py`. F: `src/features/treatments/TreatmentEditPage.tsx`, `TreatmentEditForm.tsx`, `TreatmentFields.tsx`, `src/hooks/useTreatmentEditForm.ts`; botón «Editar tratamiento» (solo activos) en `TreatmentDetailPage.tsx` y `TreatmentDetailPanel.tsx`; ruta en `App.tsx`. Tests: `tests/TreatmentEditPage.test.tsx`. |
| HU10 | Consultar agenda diaria | Agenda y seguimiento de tomas | 2 | En progreso (UI) | F: `/agenda`, `src/features/agenda/AgendaPage.tsx`, `AgendaWeek.tsx`, `AgendaShell.tsx`: vistas Día/Semana, selección de fecha, navegación entre semanas, apertura/foco del día, preferencia visual y responsive. Conserva aviso de trabajo en progreso. B: desde HU08, `GET /doses` devuelve las tomas del día y la vista Día las muestra con su estado y el recuento. Falta mostrar las tomas en la vista Semana. |
| HU11 | Recibir recordatorio | Agenda y seguimiento de tomas | 2 | En revisión | B: `app/models/reminder.py` (migración `0007_reminders.py`), `app/services/reminder_service.py`, `app/services/notifications.py` (Web Push con VAPID y correo por SMTP), `app/tasks/scheduler.py` (APScheduler en el ciclo de vida de `app/main.py`), `app/api/v1/endpoints/reminders.py`, `scripts/generate_vapid_keys.py`. Tests: `tests/integration/test_reminders_api.py`, `tests/unit/test_notifications.py`, `tests/unit/test_config.py`. F: `public/sw.js`, `features/privacy/ReminderSettings.tsx` (notificaciones, correo y prueba en `/privacidad`), `features/agenda/AgendaNextReminder.tsx` (Próximo recordatorio en Día y Semana), enlace `/agenda?fecha=…&toma=…` que abre y enfoca la toma (`AgendaPage.tsx`, `AgendaDoseList.tsx`), `hooks/useReminderSettings.ts`, `hooks/useNextReminder.ts`, `services/reminderService.ts`, `utils/pushNotifications.ts`. Tests: `tests/ReminderSettings.test.tsx`, `tests/AgendaPage.test.tsx`, `tests/pushNotifications.test.ts`. Requiere configurar `VAPID_*` y `SMTP_*` en cada entorno. |
| HU12 | Registrar toma realizada | Agenda y seguimiento de tomas | 2 | En revisión | B: `POST /doses/{id}/taken` en `app/api/v1/endpoints/doses.py`, `register_taken` en `app/services/dose_service.py`, `doses.registered_at` (migración `0004_dose_registration.py`), auditoría `dose_taken`. Tests: `tests/integration/test_dose_registration_api.py`. F: botón «Registrar realizada» en cada toma de hoy o de días anteriores de la vista Día (`features/agenda/AgendaDoseList.tsx`). Tests: `tests/AgendaPage.test.tsx`. El historial (HU15) va a mostrar estos registros. |
| HU13 | Posponer toma | Agenda y seguimiento de tomas | 2 | Por hacer | — |
| HU14 | Registrar toma omitida | Agenda y seguimiento de tomas | 2 | En revisión | B: `POST /doses/{id}/skipped` en `app/api/v1/endpoints/doses.py`, `register_skipped` en `app/services/dose_service.py`, `doses.skip_reason` y `skip_note` (migración `0006_dose_skip_reason.py`), auditoría `dose_skipped` sin el motivo. Tests: `tests/integration/test_dose_skip_api.py`. F: «Registrar omitida» con motivo opcional en la vista Día (`features/agenda/DoseSkipForm.tsx`, `AgendaDoseList.tsx`). Tests: `tests/AgendaPage.test.tsx`. El historial (HU15) va a mostrar el motivo. |
| HU15 | Consultar historial de tomas | Agenda y seguimiento de tomas | 2 | Por hacer | — |
| HU16 | Consultar resumen de seguimiento | Agenda y seguimiento de tomas | 2 | Por hacer | Placeholder: `app/services/summary_service.py`. |
| HU17 | Gestionar tomas según necesidad | Agenda y seguimiento de tomas | 2 | Por hacer | Requiere cambio de modelo: hoy `frequency_hours` es obligatorio en todo tratamiento (`app/models/treatment.py`). Propuesta en [`decisiones/0001-hu17-segun-necesidad.md`](decisiones/0001-hu17-segun-necesidad.md). |
| HU18 | Registrar stock | Stock y reposición | 3 | Planificada | Placeholders: `app/services/stock_service.py`, F `src/features/stock/`. |
| HU19 | Actualizar stock automáticamente | Stock y reposición | 3 | Planificada | — |
| HU20 | Recibir alerta de reposición | Stock y reposición | 3 | Planificada | — |
| HU21 | Invitar cuidador | Cuidadores | 3 | Planificada | Placeholders: `app/models/caregiver.py`, `app/api/v1/endpoints/caregivers.py`, F `src/features/caregivers/`. |
| HU22 | Configurar permisos del cuidador | Cuidadores | 3 | Planificada | — |
| HU23 | Revocar permisos del cuidador | Cuidadores | 3 | Planificada | — |
| HU24 | Recibir alerta como cuidador | Cuidadores | 3 | Planificada | — |
| HU25 | Seleccionar información a compartir | Resúmenes | 4 | Planificada | Placeholders: `app/models/summary.py`, `app/api/v1/endpoints/summaries.py`, F `src/features/summary/`. |
| HU26 | Generar resumen | Resúmenes | 4 | Planificada | — |
| HU27 | Compartir resumen mediante enlace temporal | Resúmenes | 4 | Planificada | — |
| HU28 | Revocar resumen compartido | Resúmenes | 4 | Planificada | — |
| HU29 | Consultar accesos al resumen | Resúmenes | 4 | Planificada | — |
| HU30 | Exportar mis datos | Privacidad y datos | 4 | Planificada | Placeholder: `app/api/v1/endpoints/user_data.py`. |
| HU31 | Eliminar mis datos | Privacidad y datos | 4 | Planificada | Placeholder: `app/api/v1/endpoints/user_data.py`. `app/core/privacy.py` marca la eliminación como no disponible. Tiene que borrar de verdad todos los datos, incluidos los que hoy se conservan por borrado lógico: ver las notas de Sprint 4. |

## Notas de Sprint 1

Brechas conocidas de historias finalizadas:

- **HU06:** el criterio «los horarios se usan para generar las tomas» quedó cubierto con HU08. Desde HU08, las frecuencias que no se repiten a la misma hora todos los días (cada 5 o 48 h) piden un solo horario, el de la primera toma.
- **Definition of Done:** el ítem «desplegada en el entorno de prueba y demostrable al PO» está pendiente para todas las historias, porque todavía no hay entorno de prueba.

## Notas de Sprint 2

- **Registro de auditoría (trabajo técnico, sin HU):** el aviso de privacidad declara como obligatorio el registro de «cada inicio de sesión y de las acciones relevantes sobre tus datos». Ya está implementado: tabla `audit_events` y `GET /auth/me/activity`. Falta la pantalla «Actividad de tu cuenta» en el frontend, que se acuerda con el equipo antes de implementarla.
- **HU17 (requiere cambio de modelo):** un tratamiento «según necesidad» no tiene frecuencia fija, pero hoy `frequency_hours` es obligatorio en el modelo y en la API. La propuesta está en [`decisiones/0001-hu17-segun-necesidad.md`](decisiones/0001-hu17-segun-necesidad.md): un campo `schedule_type` (`fixed` o `as_needed`), sin horarios ni tomas automáticas para los `as_needed` y con registro manual de tomas. El equipo tiene que confirmarla antes de implementar la historia, y conviene hacerla después de HU08.

## Notas de Sprint 4

- **HU31 (borrado real):** desde HU04, eliminar un medicamento que aparece en tratamientos finalizados no borra la fila: la marca con `deleted_at` para que el historial lo siga mostrando. Eso está bien mientras la cuenta existe, pero cuando la persona pide eliminar sus datos, HU31 tiene que borrar o anonimizar **todo** lo de su cuenta: medicamentos, incluidos los marcados con `deleted_at`, tratamientos, horarios, tomas, historial, consentimientos y sesiones. No alcanza con ocultarlos. Es el derecho de supresión de la Ley 25.326 (art. 16). Los tests de HU31 tienen que verificar que no quede ninguna fila asociada a la cuenta. Los eventos de auditoría ya quedan sin vínculo con la persona al borrar la cuenta (`user_id` pasa a `NULL`) y se purgan a los `AUDIT_RETENTION_DAYS`.

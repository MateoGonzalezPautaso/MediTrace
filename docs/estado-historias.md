# Estado de las historias de usuario

**Actualizado: 21/10/2026.** La fuente de verdad del estado es el backlog del equipo; esta tabla es un reflejo para quien lee el repositorio, con la evidencia en el código. Si no coinciden, manda el backlog y hay que corregir este archivo.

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

| Sprint | Fechas | Historias | Estado |
|---|---|---|---|
| Sprint 1 | 24/09 – 08/10 | HU01–HU07 | Cerrado |
| Sprint 2 | 08/10 – 22/10 | HU08–HU17 | En curso |
| Sprint 3 | — | — | Planificado |
| Sprint 4 | — | — | Planificado |

HU18–HU31 todavía no tienen sprint asignado.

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
| HU08 | Generar automáticamente las tomas | Acceso y gestión de tratamientos | 2 (arrastrada del 1) | Finalizada | B: `app/models/dose.py`, `app/tasks/dose_calculator.py`, `app/services/dose_service.py`, `app/api/v1/endpoints/doses.py` (`GET /doses`), zona horaria de la cuenta en `app/core/timezone.py` y `users.timezone`, migración `0003_doses.py`. Tests: `tests/integration/test_dose_api.py`, `tests/unit/test_dose_calculator.py`, `tests/unit/test_timezone.py`. F: el registro manda la zona del navegador; la vista Día de `/agenda` muestra las tomas (`features/agenda/AgendaDoseList.tsx`, `hooks/useDayDoses.ts`, `services/doseService.ts`). Tests: `tests/AgendaPage.test.tsx`. |
| HU09 | Modificar tratamiento | Acceso y gestión de tratamientos | 2 (arrastrada del 1) | Finalizada | B: `app/api/v1/endpoints/treatments.py` (`PATCH /treatments/{id}`), `app/services/treatment_service.py` (`update_treatment`, regenera las tomas futuras sin tocar las registradas), `app/schemas/treatment.py` (`TreatmentUpdate`), `app/schemas/schedule.py` (validación de horarios compartida), `AuditAction.TREATMENT_UPDATED`. Las tomas pasadas conservan el medicamento y la cantidad que tenían (`fix_history` en `app/services/dose_service.py`, migración `0008_dose_fixed_medication.py`), y la edición bloquea el tratamiento ante acciones simultáneas. Tests: `tests/integration/test_treatment_update_api.py`, `tests/integration/test_consent_enforcement_api.py`, `tests/integration/test_dose_concurrency.py` (solo con PostgreSQL). F: `src/features/treatments/TreatmentEditPage.tsx`, `TreatmentEditForm.tsx`, `TreatmentFields.tsx`, `src/hooks/useTreatmentEditForm.ts`; botón «Editar tratamiento» (solo activos) en `TreatmentDetailPage.tsx` y `TreatmentDetailPanel.tsx`; ruta en `App.tsx`. Tests: `tests/TreatmentEditPage.test.tsx`. |
| HU10 | Consultar agenda diaria | Agenda y seguimiento de tomas | 2 | Finalizada | B: `GET /doses?date=` en `app/api/v1/endpoints/doses.py`, `list_day_doses` en `app/services/dose_service.py`. Tests: `tests/integration/test_dose_api.py`. F: ruta `/agenda` en `src/App.tsx`, `src/features/agenda/AgendaPage.tsx`, `AgendaShell.tsx`, `AgendaWeek.tsx`, `AgendaPeriodPicker.tsx`, `AgendaCalendarDialog.tsx`, `AgendaDosesSection.tsx`, `AgendaDaySummary.tsx`, `AgendaWeekSupport.tsx`, `useAgendaView.ts`, `src/hooks/useDayDoses.ts`, `src/services/doseService.ts`: vistas Día y Semana con las tomas de cada día y su estado, selección de fecha, navegación entre semanas, apertura y foco del día, preferencia de vista y responsive. La vista Día conserva un aviso de trabajo en progreso porque el stock todavía no está. Tests: `tests/AgendaPage.test.tsx`, `tests/AgendaWeek.test.tsx`, `tests/AgendaPeriodPicker.test.tsx`. |
| HU11 | Recibir recordatorio | Agenda y seguimiento de tomas | 2 | Finalizada | B: `app/models/reminder.py` (migración `0007_reminders.py`), `app/services/reminder_service.py`, `app/services/notifications.py` (Web Push con VAPID y correo por SMTP), `app/tasks/scheduler.py` (APScheduler en el ciclo de vida de `app/main.py`), `app/api/v1/endpoints/reminders.py`, `scripts/generate_vapid_keys.py`. Tests: `tests/integration/test_reminders_api.py`, `tests/unit/test_notifications.py`, `tests/unit/test_config.py`. F: `public/sw.js`, `features/privacy/ReminderSettings.tsx` (notificaciones, correo y prueba en `/privacidad`), `features/agenda/AgendaNextReminder.tsx` (Próximo recordatorio en Día y Semana), enlace `/agenda?fecha=…&toma=…` que abre y enfoca la toma (`AgendaPage.tsx`, `AgendaDoseList.tsx`), `hooks/useReminderSettings.ts`, `hooks/useNextReminder.ts`, `services/reminderService.ts`, `utils/pushNotifications.ts`. Tests: `tests/ReminderSettings.test.tsx`, `tests/AgendaPage.test.tsx`, `tests/pushNotifications.test.ts`. Requiere configurar `VAPID_*` y `SMTP_*` en cada entorno. |
| HU12 | Registrar toma realizada | Agenda y seguimiento de tomas | 2 | Finalizada | B: `POST /doses/{id}/taken` en `app/api/v1/endpoints/doses.py`, `register_taken` en `app/services/dose_service.py`, `doses.registered_at` (migración `0004_dose_registration.py`), auditoría `dose_taken`. Tests: `tests/integration/test_dose_registration_api.py`. F: botón «Registrar realizada» en cada toma de hoy o de días anteriores, en la vista Día y en la lista del día debajo de la Semana (`features/agenda/AgendaDoseList.tsx`, `AgendaDosesSection.tsx`). Tests: `tests/AgendaPage.test.tsx`, `tests/AgendaDoseList.test.tsx`. El historial (HU15) va a mostrar estos registros. |
| HU13 | Posponer toma | Agenda y seguimiento de tomas | 2 | Finalizada | B: `POST /doses/{id}/postpone` en `app/api/v1/endpoints/doses.py`, `postpone_dose` en `app/services/dose_service.py`, `DosePostpone` en `app/schemas/dose.py`, `doses.postponed_until` (migración `0005_dose_postponed_until.py`), auditoría `dose_postponed`; el recordatorio sale a la nueva hora (`app/services/reminder_service.py`). Tests: `tests/integration/test_dose_postpone_api.py`, `tests/unit/test_dose_postpone_schema.py`, `tests/integration/test_reminders_api.py`. F: «Posponer» en cada toma sin registrar o pospuesta, en Día y en la lista del día debajo de la Semana (`features/agenda/PostponeForm.tsx`, `AgendaDoseList.tsx`, `services/doseService.ts`). Tests: `tests/PostponeForm.test.tsx`, `tests/AgendaDoseList.test.tsx`, `tests/AgendaPage.test.tsx`. |
| HU14 | Registrar toma omitida | Agenda y seguimiento de tomas | 2 | Finalizada | B: `POST /doses/{id}/skipped` en `app/api/v1/endpoints/doses.py`, `register_skipped` en `app/services/dose_service.py`, `doses.skip_reason` y `skip_note` (migración `0006_dose_skip_reason.py`), auditoría `dose_skipped` sin el motivo. Tests: `tests/integration/test_dose_skip_api.py`. F: «Registrar omitida» con motivo opcional en la vista Día y en la lista del día debajo de la Semana (`features/agenda/DoseSkipForm.tsx`, `AgendaDoseList.tsx`). Tests: `tests/AgendaPage.test.tsx`, `tests/AgendaDoseList.test.tsx`. El historial (HU15) va a mostrar el motivo. |
| HU15 | Consultar historial de tomas | Agenda y seguimiento de tomas | 2 | En curso | B: `GET /doses/history` en `app/api/v1/endpoints/doses.py`, consulta por período en `app/services/dose_service.py` y `HistoryDosesRead` en `app/schemas/dose.py`: fechas de la cuenta, paginación y lectura sin consentimiento vigente, sin generar nuevas tomas en ese caso. Tests: `tests/integration/test_dose_history_api.py`. F pendiente: solo el texto «Historial · en progreso» en `src/features/agenda/AgendaPage.tsx` y `AgendaWeekSupport.tsx`, y «Historial» como sección pendiente en `AgendaShell.tsx`. Plan: [`plans/hu15-dose-history.md`](plans/hu15-dose-history.md). |
| HU16 | Consultar resumen de seguimiento | Agenda y seguimiento de tomas | 2 | En curso | Todavía sin código en `main`. Placeholder: `app/services/summary_service.py`. |
| HU17 | Gestionar tomas según necesidad | Agenda y seguimiento de tomas | 2 | Por hacer | Requiere cambio de modelo: hoy `frequency_hours` es obligatorio en todo tratamiento (`app/models/treatment.py`). Propuesta en [`decisiones/0001-hu17-segun-necesidad.md`](decisiones/0001-hu17-segun-necesidad.md). Todavía sin código en `main`; F: «Registrar toma según necesidad» deshabilitado en `src/features/agenda/AgendaPage.tsx` y `AgendaWeekSupport.tsx`. |
| HU18 | Registrar stock | Stock y reposición | — | Por hacer | Placeholders: `app/services/stock_service.py`, F `src/features/stock/`. |
| HU19 | Actualizar stock automáticamente | Stock y reposición | — | Por hacer | — |
| HU20 | Recibir alerta de reposición | Stock y reposición | — | Por hacer | — |
| HU21 | Invitar cuidador | Cuidadores | — | Por hacer | Placeholders: `app/models/caregiver.py`, `app/api/v1/endpoints/caregivers.py`, F `src/features/caregivers/`. |
| HU22 | Configurar permisos del cuidador | Cuidadores | — | Por hacer | — |
| HU23 | Revocar permisos del cuidador | Cuidadores | — | Por hacer | — |
| HU24 | Recibir alerta como cuidador | Cuidadores | — | Por hacer | — |
| HU25 | Seleccionar información a compartir | Resúmenes | — | Por hacer | Placeholders: `app/models/summary.py`, `app/api/v1/endpoints/summaries.py`, F `src/features/summary/`. |
| HU26 | Generar resumen | Resúmenes | — | Por hacer | — |
| HU27 | Compartir resumen mediante enlace temporal | Resúmenes | — | Por hacer | — |
| HU28 | Revocar resumen compartido | Resúmenes | — | Por hacer | — |
| HU29 | Consultar accesos al resumen | Resúmenes | — | Por hacer | — |
| HU30 | Exportar mis datos | Privacidad y datos | — | Por hacer | Placeholder: `app/api/v1/endpoints/user_data.py`. |
| HU31 | Eliminar mis datos | Privacidad y datos | — | Por hacer | Placeholder: `app/api/v1/endpoints/user_data.py`. `app/core/privacy.py` marca la eliminación como no disponible. Tiene que borrar de verdad todos los datos, incluidos los que hoy se conservan por borrado lógico: ver las notas de historias sin sprint. |

## Notas de Sprint 1

Brechas conocidas de historias finalizadas:

- **HU06:** el criterio «los horarios se usan para generar las tomas» quedó cubierto con HU08. Desde HU08, las frecuencias que no se repiten a la misma hora todos los días (cada 5 o 48 h) piden un solo horario, el de la primera toma.
- **Definition of Done:** el ítem «desplegada en el entorno de prueba y demostrable al PO» está pendiente para todas las historias, porque todavía no hay entorno de prueba.

## Notas de Sprint 2

- **Definition of Done:** como en Sprint 1, el ítem «desplegada en el entorno de prueba y demostrable al PO» sigue pendiente para HU08–HU14 aunque estén finalizadas en el backlog: todavía no hay entorno de prueba ni despliegue.
- **Registro de auditoría (trabajo técnico, sin HU):** el aviso de privacidad declara como obligatorio el registro de «cada inicio de sesión y de las acciones relevantes sobre tus datos». Ya está implementado: tabla `audit_events` y `GET /auth/me/activity`. Falta la pantalla «Actividad de tu cuenta» en el frontend, que se acuerda con el equipo antes de implementarla.
- **HU17 (requiere cambio de modelo):** un tratamiento «según necesidad» no tiene frecuencia fija, pero hoy `frequency_hours` es obligatorio en el modelo y en la API. La propuesta está en [`decisiones/0001-hu17-segun-necesidad.md`](decisiones/0001-hu17-segun-necesidad.md): un campo `schedule_type` (`fixed` o `as_needed`), sin horarios ni tomas automáticas para los `as_needed` y con registro manual de tomas. El equipo tiene que confirmarla antes de implementar la historia. HU08 ya está terminada, así que la tabla de tomas que usa la propuesta ya existe.

## Notas de historias sin sprint

- **HU31 (borrado real):** desde HU04, eliminar un medicamento que aparece en tratamientos finalizados no borra la fila: la marca con `deleted_at` para que el historial lo siga mostrando. Eso está bien mientras la cuenta existe, pero cuando la persona pide eliminar sus datos, HU31 tiene que borrar o anonimizar **todo** lo de su cuenta: medicamentos, incluidos los marcados con `deleted_at`, tratamientos, horarios, tomas, historial, recordatorios (preferencias con el correo de aviso, suscripciones push y envíos), consentimientos y sesiones. No alcanza con ocultarlos. Es el derecho de supresión de la Ley 25.326 (art. 16). Los tests de HU31 tienen que verificar que no quede ninguna fila asociada a la cuenta. Los eventos de auditoría ya quedan sin vínculo con la persona al borrar la cuenta (`user_id` pasa a `NULL`) y se purgan a los `AUDIT_RETENTION_DAYS`.

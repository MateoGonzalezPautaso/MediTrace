# Agenda diaria — trabajo en progreso

La ruta protegida `/agenda` implementa la composición de `docs/wireframes/Agenda diaria · escritorio.png`. La selección de fecha, las flechas y volver a hoy funcionan localmente. No se consulta ni se persiste una agenda mientras falte la integración. La sesión, el retorno después del login, los enlaces a pantallas existentes y el cierre de sesión usan los mecanismos reales del frontend.

## Integraciones pendientes

| Función | Evidencia actual | Comportamiento visible |
| --- | --- | --- |
| Consultar las tomas del día y su recuento | `backend/app/api/v1/endpoints/doses.py`, `backend/app/services/dose_service.py` y `backend/app/models/dose.py` son placeholders; `backend/app/api/v1/api.py` no monta rutas de tomas. | Aviso «Trabajo en progreso», explicación de datos no disponibles y recuentos «— / No disponible», sin confundirlo con una agenda vacía. |
| Registrar realizada, posponer, omitir e historial | HU12–HU15 sin endpoints ni servicio de registro. | Acciones deshabilitadas y explicación visible; historial sin enlace ficticio. |
| Próximo recordatorio | `backend/app/services/notifications.py` y `backend/app/tasks/scheduler.py` son placeholders. | Panel informativo sin horario ni medicamento inventados. |
| Según necesidad | El modelo actual de tratamiento requiere `frequency_hours`; ver `docs/decisiones/0001-hu17-segun-necesidad.md`. | Registro deshabilitado y aviso de función en progreso. |
| Stock y reposición | `backend/app/services/stock_service.py` es un placeholder. | Sin cantidades ni alertas de faltantes ficticias; gestión deshabilitada. |

Para conectar la agenda hacen falta los contratos y endpoints reales de estas historias. No se generan tomas a partir de horarios en el cliente ni se infieren omisiones. Los ejemplos de persona, medicamentos y estados del wireframe no se incluyen en producción.

Los tests de `frontend/tests/AgendaPage.test.tsx` y `AuthNavigation.test.tsx` verifican la selección de fechas, los límites del calendario, la información de indisponibilidad, la semántica accesible y la protección/retorno/cierre de sesión. Las respuestas sintéticas de autenticación se usan exclusivamente en tests y QA de navegador.

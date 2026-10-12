# Agenda diaria y semanal — trabajo en progreso

La ruta protegida `/agenda` conserva la vista diaria de `docs/wireframes/Agenda diaria · escritorio.png` y ofrece la vista semanal acordada. Día comienza como vista inicial en celular y Semana desde 1024 px (64 rem), cuando no hay una preferencia guardada. La preferencia se guarda exclusivamente como `day` o `week` en `meditrace.agenda.view`; no guarda fechas, datos de salud ni sesión. Si el almacenamiento falla, el selector sigue funcionando durante la visita. Redimensionar no cambia una elección activa.

La selección de fecha se conserva al cambiar entre vistas. La semana va de lunes a domingo, las flechas recorren siete días y «Hoy» permanece disponible. «Hoy» y «Seleccionado» tienen etiquetas diferentes; «Ver día» abre el detalle de la fecha correspondiente y enfoca su encabezado. Se conserva el intervalo técnico 1900–2100 de la primera versión, sin permitir seleccionar los días exteriores de una semana limítrofe.

Semana muestra siete columnas cuando el contenido tiene al menos 864 px (54 rem); con menos espacio, incluido el texto ampliado, usa una lista de días. La estructura de lectura sigue siendo fecha por fecha, con nombres completos para tecnologías de asistencia. Los paneles auxiliares aparecen debajo de la semana. No se implementa arrastrar tomas ni modificar horarios desde el calendario.

No se consulta ni se persiste una agenda mientras falte la integración. La sesión, el retorno después del login, los enlaces a pantallas existentes y el cierre de sesión usan los mecanismos reales del frontend. Cada día semanal muestra «Tomas no disponibles», sin inventar medicamentos, recuentos ni registros. Al conectar las APIs pendientes se deberán mostrar las tomas reales ordenadas por hora y habilitar su detalle/registro conforme a los contratos aprobados.

## Integraciones pendientes

| Función | Evidencia actual | Comportamiento visible |
| --- | --- | --- |
| Consultar las tomas del día y su recuento | `backend/app/api/v1/endpoints/doses.py`, `backend/app/services/dose_service.py` y `backend/app/models/dose.py` son placeholders; `backend/app/api/v1/api.py` no monta rutas de tomas. | Aviso «Trabajo en progreso», explicación de datos no disponibles y recuentos «— / No disponible», sin confundirlo con una agenda vacía. |
| Registrar realizada, posponer, omitir e historial | HU12–HU15 sin endpoints ni servicio de registro. | Acciones deshabilitadas y explicación visible; historial sin enlace ficticio. |
| Próximo recordatorio | `backend/app/services/notifications.py` y `backend/app/tasks/scheduler.py` son placeholders. | Panel informativo sin horario ni medicamento inventados. |
| Según necesidad | El modelo actual de tratamiento requiere `frequency_hours`; ver `docs/decisiones/0001-hu17-segun-necesidad.md`. | Registro deshabilitado y aviso de función en progreso. |
| Stock y reposición | `backend/app/services/stock_service.py` es un placeholder. | Sin cantidades ni alertas de faltantes ficticias; gestión deshabilitada. |

Para conectar la agenda hacen falta los contratos y endpoints reales de estas historias. No se generan tomas a partir de horarios en el cliente ni se infieren omisiones. Los ejemplos de persona, medicamentos y estados del wireframe no se incluyen en producción.

Los tests de `frontend/tests/AgendaPage.test.tsx` y `AuthNavigation.test.tsx` verifican selección de fechas, semanas entre meses/años y año bisiesto, límites del calendario, elección inicial y guardada de vista, almacenamiento bloqueado, apertura/foco del día, indisponibilidad, semántica accesible y protección/retorno/cierre de sesión. Las respuestas sintéticas de autenticación se usan exclusivamente en tests y QA de navegador.

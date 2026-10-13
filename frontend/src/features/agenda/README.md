# Agenda diaria y semanal — trabajo en progreso

La ruta protegida `/agenda` conserva la vista diaria de `docs/wireframes/Agenda diaria · escritorio.png` y ofrece la vista semanal acordada. Día comienza como vista inicial en celular y Semana desde 1024 px (64 rem), cuando no hay una preferencia guardada. La preferencia se guarda exclusivamente como `day` o `week` en `meditrace.agenda.view`; no guarda fechas, datos de salud ni sesión. Si el almacenamiento falla, el selector sigue funcionando durante la visita. Redimensionar no cambia una elección activa.

La selección de fecha se conserva al cambiar entre vistas. La semana va de lunes a domingo, las flechas recorren siete días y «Hoy» permanece disponible. «Hoy» y «Seleccionado» tienen etiquetas diferentes; «Ver día» abre el detalle de la fecha correspondiente y enfoca su encabezado. Se conserva el intervalo técnico 1900–2100 de la primera versión, sin permitir seleccionar los días exteriores de una semana limítrofe.

Semana muestra siete columnas cuando el contenido tiene al menos 864 px (54 rem); con menos espacio, incluido el texto ampliado, usa una lista de días. La estructura de lectura sigue siendo fecha por fecha, con nombres completos para tecnologías de asistencia. Los paneles auxiliares aparecen debajo de la semana. No se implementa arrastrar tomas ni modificar horarios desde el calendario.

Desde HU08, la vista Día consulta `GET /doses?date=` (`services/doseService.ts`, `hooks/useDayDoses.ts`) y muestra las tomas generadas en orden cronológico (`AgendaDoseList.tsx`): horario en la zona de la cuenta, medicamento, presentación, cantidad y estado con ícono y texto. «El día en registros» cuenta las tomas por estado. Distingue un día sin tomas, una fecha posterior a la ventana generada (`available_until`) y un error con «Reintentar». Si la zona de la cuenta no es la del dispositivo, lo aclara. Cada día de la vista Semana invita a abrirlo para ver sus tomas. Desde HU12, cada toma de hoy o de un día anterior que no está «Realizada» tiene «Registrar realizada» (`POST /doses/{id}/taken`). Al registrarla, la toma cambia de estado sin recargar el día, muestra la hora del registro, se anuncia el resultado y el foco pasa al nombre de la toma. Un error se muestra junto a la toma. Desde HU14 también tiene «Registrar omitida», que abre en la misma toma un formulario con el motivo opcional: «Prefiero no indicarlo» (elegido de entrada), las opciones preestablecidas y «Otro» con texto obligatorio de hasta 200 caracteres. «Cancelar» o Escape lo cierran sin registrar y devuelven el foco al botón. Una toma omitida muestra su motivo y puede corregirse a realizada, y al revés. Las tomas de un día posterior no se pueden registrar todavía. La sesión, el retorno después del login, los enlaces a pantallas existentes y el cierre de sesión usan los mecanismos reales del frontend.

## Integraciones pendientes

| Función | Evidencia actual | Comportamiento visible |
| --- | --- | --- |
| Tomas de cada día en la vista Semana | `GET /doses` responde un día por pedido. | «Abrí el día para ver sus tomas.» |
| Posponer e historial | HU13 y HU15 sin endpoints. | Acciones deshabilitadas y explicación visible; historial sin enlace ficticio. |
| Próximo recordatorio | `backend/app/services/notifications.py` y `backend/app/tasks/scheduler.py` son placeholders. | Panel informativo sin horario ni medicamento inventados. |
| Según necesidad | El modelo actual de tratamiento requiere `frequency_hours`; ver `docs/decisiones/0001-hu17-segun-necesidad.md`. | Registro deshabilitado y aviso de función en progreso. |
| Stock y reposición | `backend/app/services/stock_service.py` es un placeholder. | Sin cantidades ni alertas de faltantes ficticias; gestión deshabilitada. |

Para conectar el resto hacen falta los contratos y endpoints reales de estas historias. El cliente no genera tomas a partir de horarios ni infiere omisiones: eso lo resuelve el backend. Los ejemplos de persona, medicamentos y estados del wireframe no se incluyen en producción.

Los tests de `frontend/tests/AgendaPage.test.tsx` y `AuthNavigation.test.tsx` verifican selección de fechas, semanas entre meses/años y año bisiesto, límites del calendario, elección inicial y guardada de vista, almacenamiento bloqueado, apertura/foco del día, indisponibilidad, semántica accesible y protección/retorno/cierre de sesión. Las respuestas sintéticas de autenticación se usan exclusivamente en tests y QA de navegador.

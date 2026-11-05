# HU23 — Revocar permisos del cuidador

La persona usuaria puede quitar el acceso completo de un cuidador aceptado,
incluidas las nuevas alertas de tomas sin registrar. Corresponde a
[SCRUM-24](https://meditrace.atlassian.net/browse/SCRUM-24).

## Uso

1. Entrá con la cuenta que comparte su información y abrí **Mis cuidadores**.
2. En la tarjeta de la persona elegí **Revocar acceso**.
3. Revisá las consecuencias y confirmá con **Sí, revocar acceso**. **No, mantener
   el acceso** o Escape cierran la confirmación sin guardar.
4. La tarjeta conserva el nombre, muestra **Acceso revocado** y la fecha. El aviso
   confirma que esa persona ya no puede consultar información ni recibir nuevas
   alertas sobre tus tomas.
5. Si querés compartir nuevamente, elegí **Volver a invitar**. La invitación
   empieza sin permisos y requiere otra aceptación. Podés elegir las categorías
   mientras está pendiente o después de que la persona acepte.

La operación también está disponible sin consentimiento vigente. No cambia los
tratamientos ni los registros de tomas, ni los vínculos con otros cuidadores.
El cuidador conserva su propia cuenta y los demás vínculos que tenga.

## Contrato y registro

`POST /api/v1/caregivers/{id}/revoke`, con la sesión de la cuenta que otorgó el
acceso, devuelve `200` y el vínculo actualizado, con `status: "revoked"`,
`revoked_at` en UTC y las cinco categorías de `permissions` en `false`.

- `401`: falta sesión; `404`: vínculo inexistente o ajeno; `409`: invitación
  pendiente o rechazada; `422`: identificador inválido.
- Repetir sobre un vínculo revocado devuelve el mismo estado y fecha, sin otro
  evento de auditoría. Un formulario anterior de permisos no puede reactivarlo.
- El estado, los permisos y `caregiver_access_revoked` se confirman en la misma
  transacción. La auditoría guarda códigos e identificadores, sin contenido de salud.
- La fila se conserva. La migración `0019_caregiver_access_revocation.py` agrega
  fecha, restricciones y generaciones de invitación a vínculos y alertas.

## Accesos y alertas

Desde que se confirma, nuevas consultas con la sesión que ya tenía el cuidador
reciben `404`, incluso desde un enlace directo o un correo anterior. La persona
ya no aparece en **Personas que cuido**. Al regresar a una pestaña, ambas vistas
del cuidador revalidan sus datos; el detalle descarta la información anterior
si la consulta falla. No se promete borrar información que ya se haya recibido.

El dispatcher revalida estado, permiso e invitación bajo un bloqueo de fila.
Mantiene ese bloqueo en una transacción separada mientras registra y entrega
el aviso, por lo que la revocación espera un envío ya iniciado antes de confirmar.
La confirmación impide iniciar nuevos envíos de ese vínculo; no puede retirar un
correo o push ya entregado al proveedor. Los envíos usan los timeouts existentes.
El reclamo de cada alerta se guarda antes de enviar para evitar duplicados.

Al volver a invitar se incrementa `generation`. Los trabajos seleccionados con
la generación anterior se descartan y las alertas anteriores no vuelven a verse.
La nueva etapa tampoco envía avisos por horarios anteriores a su aceptación.
El historial de auditoría permanece aunque se reutilice el vínculo.

Un downgrade convierte los vínculos revocados en rechazados, sin devolver acceso.
Se rechaza el downgrade si existen alertas de nuevas generaciones, para no perder
su separación ni violar la unicidad del esquema anterior.

## Prueba manual con datos sintéticos

Usá dos sesiones independientes: una de la persona que comparte y otra de su
cuidador. En la segunda, abrí el detalle y verificá las categorías antes de revocar.
Revocá desde la primera. En la segunda, probá **Actualizar**, volver a la pestaña,
la lista y el enlace directo: ya no deben mostrar información compartida.

Verificá también un cuidador sin categorías habilitadas, repetir la operación,
volver a invitar y aceptar con una elección diferente. Los demás cuidadores deben
conservar sus accesos. Los tests de alertas capturan correo y push sin envíos reales.

## Validación

- API: `tests/integration/test_caregiver_revocation_api.py`.
- Alertas y trabajos anteriores: `tests/integration/test_caregiver_alerts_api.py`.
- Bloqueos reales: `tests/integration/test_caregiver_revocation_concurrency.py`,
  con `TEST_DATABASE_URL` apuntando a PostgreSQL **vacío y descartable**.
- Migraciones: `tests/integration/test_migrations.py`, en SQLite y PostgreSQL.
- Interfaz, teclado, errores y pérdida de acceso: `frontend/tests/CaregiversPage.test.tsx`.
- Checks del repositorio: Ruff, pytest, TypeScript, ESLint, Vitest y build.

La implementación local requiere revisión de otro integrante, merge y despliegue
en el entorno de prueba para completar la Definition of Done. No se modifica Jira
automáticamente.

## Verificación local — 5 de noviembre de 2026

- Ruff sin errores. Suite completa del backend: **995 pasaron y 10 se omitieron en SQLite**; **1005 pasaron en PostgreSQL**, incluidas las pruebas de concurrencia y migraciones. Los warnings corresponden a deprecaciones y reflexión de índices existentes.
- Frontend: TypeScript, ESLint, suite completa de Vitest y build correctos. Los 30 tests de cuidadores incluyen confirmación, Escape, retorno de foco, error, reinvitación y pérdida de acceso al regresar a la pestaña.
- Chrome con API y base locales: confirmación, cancelación con teclado, revocación de Nico Demo HU23 y persistencia tras recargar. API posterior: Nico sin acceso (`404`), un solo evento de revocación; Lina mantiene sus cuatro tratamientos y dos alertas.
- Escritorio con el viewport habitual, celular de 390 × 844 px y reflow a 320 × 768 px; también texto al 200 % a 320 px, sin desbordamiento horizontal. Se restauraron el tamaño de lectura y el viewport. Contraste medido en los colores opacos de la confirmación: 6,99:1 en el botón y 6,26:1 en el panel. Esto no certifica por sí solo el cumplimiento completo de WCAG.
- La base descartable de PostgreSQL se mantuvo separada de los datos de prueba de la cuenta. La migración local conserva medicamentos, tratamientos, tomas y vínculos existentes.

# HU28 — Revocar resumen compartido

Historia SCRUM-29. Rama `feature/HU28-revocar-resumen-compartido`, sobre HU27 y
HU29.

> Como persona usuaria, quiero revocar un resumen que compartí, para impedir que
> el enlace continúe dando acceso a mi información.

## Recorrido

**La persona que compartió** entra a Resúmenes, abre una versión y baja hasta
«Enlaces y accesos». Cada enlace vigente tiene «Revocar enlace». Al tocarlo
aparece, en el mismo enlace, la confirmación «¿Querés revocar el enlace N?»:
explica que quien lo tenga ya no va a poder abrir el resumen y que los accesos
que ya hubo siguen en el registro. El foco arranca en «No, mantenerlo»; Escape
también cancela y devuelve el foco a «Revocar enlace».

Al confirmar, el enlace pasa a «Revocado», muestra la fecha y hora de la
revocación en lugar del vencimiento y deja de ofrecer la acción. El foco va al
título del enlace y se anuncia «Revocaste el enlace N: ya no da acceso al
resumen.». Los demás enlaces de la versión siguen funcionando.

**Quien tiene el enlace** y lo abre después de la revocación ve el mismo aviso
que con un enlace vencido: «Este enlace no está disponible o ya venció.».

## Criterios de aceptación

| Criterio | Cómo se cumple | Evidencia |
|---|---|---|
| Revocar un resumen antes de su expiración | `POST /summary-share-links/{id}/revoke` y «Revocar enlace» en cada enlace vigente. Un enlace vencido no se revoca (`409`) y no muestra la acción | `test_a_revoked_link_stops_giving_access_and_keeps_its_history`, `test_an_expired_link_cannot_be_revoked`; frontend «revokes an active link after confirming…» |
| Una vez revocado, el enlace deja de permitir acceso | `_available_link` rechaza los enlaces con `revoked_at`: no se abren ni se envían por correo, y responden igual que uno vencido | `test_a_revoked_link_answers_like_an_expired_one`, `test_a_revoked_link_cannot_be_emailed`, `test_revoking_one_link_leaves_the_others_of_the_version_working` |
| La revocación no elimina el historial original | Revocar solo marca `revoked_at`: el enlace, sus accesos y la versión del resumen se conservan y siguen en «Enlaces y accesos» | `test_a_revoked_link_stops_giving_access_and_keeps_its_history`; frontend: el último acceso sigue visible después de revocar |
| El sistema registra la revocación | Evento de auditoría `summary_link_revoked` con el id del enlace, sin el secreto | `test_the_revocation_is_audited_without_the_secret`, `test_revoking_again_keeps_the_first_date_and_one_event` |
| Identificar resúmenes activos, revocados y expirados | `GET /summaries/{id}/share-links` devuelve `status` `active`, `revoked` o `expired` y `revoked_at`; la pantalla lo dice con ícono y texto | `test_the_owner_tells_active_revoked_and_expired_links_apart`; frontend «shows a link revoked before with its date…» |

## Decisiones

- **Se revoca un enlace, no la versión.** Una versión puede tener varios
  enlaces (por ejemplo, uno por médica). Revocar uno no corta los demás; para
  dejar de compartir la versión entera, se revoca cada enlace.
- **Revocar no borra nada.** Por el criterio del historial, se marca
  `revoked_at` en `summary_share_links`. Por eso la acción es `POST …/revoke` y
  no `DELETE`. Solo la eliminación de la cuenta (HU31) borra enlaces y accesos.
- **Un enlace revocado responde igual que uno vencido.** Mismo `404` y mismo
  texto: quien tiene el enlace no se entera de si la persona lo revocó.
- **No exige consentimiento vigente.** Dejar de compartir tiene que ser siempre
  posible, como cancelar una invitación (HU21) o revocar a un cuidador (HU23).
  Crear y enviar enlaces sí lo siguen exigiendo.
- **Revocar dos veces no es un error.** Devuelve la fecha de la primera
  revocación y no registra otro evento. Un enlace ya vencido responde `409`:
  ya no da acceso, no hay nada que revocar.
- **El estado revocado gana.** Solo se puede revocar antes del vencimiento, así
  que un enlace revocado sigue figurando como «Revocado» después de su fecha de
  vencimiento.
- **No se puede deshacer.** Para volver a compartir la versión se crea un enlace
  nuevo; así el enlace revocado nunca vuelve a funcionar.

## Contrato

Ver [API](api.md#enlaces-temporales-de-resúmenes-hu27) y
[modelo de datos](modelo-de-datos.md#enlaces-temporales-y-accesos-hu27).
Migración `0025_summary_share_link_revoked_at.py`, generada con Alembic y
revisada a mano (autogenerate no detecta el check
`ck_summary_share_revoked_after_creation`).

## Verificación

Resultados al 15/11/2026 en la rama:

- Migración: `upgrade`, `alembic check` y `downgrade` de la 0025 en la base
  PostgreSQL de desarrollo; `upgrade head`, `alembic check` y `downgrade base` en
  SQLite.
- Backend: `ruff check .` aprobado. La suite no se pudo correr en la máquina de
  desarrollo (la red bloqueaba la descarga de dependencias de PyPI); se corrió en
  GitHub Actions sobre la rama: el job «Backend (ruff + pytest)» con SQLite
  aprobado.
- Frontend: `npm run lint`, `npm run typecheck` y `npm run build` aprobados;
  `npm test`: 910 pruebas aprobadas en 62 archivos, con axe sin infracciones en
  la confirmación y después de revocar.

No se revisó en el navegador (escritorio, celular, teclado, zoom al 200 % ni
lector de pantalla): queda para el QA manual de la historia. axe en las pruebas
no certifica por sí solo cumplimiento WCAG.

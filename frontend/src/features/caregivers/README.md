# Cuidadores (HU21, HU22, HU24)

Dos pantallas protegidas, con el mismo encuadre y composición que Medicamentos.

## «Mis cuidadores» (`/cuidadores`)

- Formulario «Invitar a un cuidador» con un campo de correo. Valida vacío y formato antes de enviar; un 422 del backend (por ejemplo, el propio correo) se muestra junto al campo y le devuelve el foco. Otros errores van al aviso del formulario, que toma el foco; ante `consent_required` incluye `ConsentRequiredLink`.
- Lista «Personas que invitaste», de la más nueva a la más vieja. El estado se dice con ícono y texto: «Invitación pendiente», «Es tu cuidador» (con su nombre) y «No aceptó la invitación».
- Pendiente: «Cancelar invitación» con confirmación en línea; empieza en «No, mantenerla» y Escape la cierra devolviendo el foco al botón.
- Rechazada: «Volver a invitar» (reabre la misma invitación y manda el correo otra vez) y «Quitar de la lista».
- Aceptada: «Elegir qué puede ver». «Revocar acceso» (HU23) abre una confirmación; al guardar, conserva el vínculo como «Acceso revocado» con fecha. «Volver a invitar» requiere una nueva aceptación y empieza sin categorías.
- Qué ve cada cuidador (HU22): el formulario de invitación trae las cuatro categorías sin marcar (`CaregiverPermissionsFields.tsx`, textos en `permissions.ts`). Una invitación pendiente o un cuidador aceptado tienen «Elegir qué puede ver», que abre la misma lista en la tarjeta; guardar llama a `PUT /caregivers/{id}/permissions` y el aviso dice qué ve ahora y que se aplica desde su próxima consulta. Un `consent_required` (agregar sin consentimiento) deja la lista abierta con `ConsentRequiredLink`. Volver a invitar usa lo elegido antes.
- Después de invitar, el aviso muestra el enlace de la invitación con «Copiar enlace». Si el servidor no pudo mandar el correo (`email_sent: false`), el aviso lo dice y pide pasárselo a la persona: el enlace lleva el código que se pide para aceptar.

## «Personas que cuido» (`/personas-que-cuido`)

- «Invitaciones pendientes»: quién invita (nombre y correo), la fecha, qué significa aceptar, y los botones «Aceptar» y «Rechazar». Al aceptar, el foco va a «Personas que cuidás»; al rechazar, a «Invitaciones pendientes».
- «Invitaciones pendientes» también dicen qué compartiría esa persona.
- «Personas que cuidás»: las invitaciones aceptadas, con lo que comparte cada una y el enlace a su pantalla.

## «Lo que te comparte» (`/personas-que-cuido/:id`, HU22)

- `CaredPersonPage.tsx` con `hooks/useCaredPerson.ts`. Muestra solo las secciones que llegan (tratamientos activos, próximas tomas por día, tomas omitidas con su motivo, stock de cada medicamento con su cantidad o «Sin informar») y en una línea lo que no comparte. «Actualizar» vuelve a pedirlo, así se ve un cambio de permisos.
- `sharing_paused`: aviso de que la persona tiene que aceptar las condiciones vigentes. 404 o id inválido: «No encontramos a esa persona entre las que cuidás.»
- Es el destino del enlace del correo. Sin sesión, lleva a `/login` y vuelve después de entrar.

## Alertas de tomas sin registrar (HU24)

- Es una categoría más de los permisos (`dose_alerts`, «Alertas de tomas sin registrar»): la persona la elige al invitar o con «Elegir qué puede ver».
- La alerta la manda el backend (notificación y correo, con los canales que el cuidador activó en `/privacidad`) y la notificación abre `/personas-que-cuido/:id`.
- En «Lo que te comparte», la sección «Alertas de tomas sin registrar» lista las de los últimos 7 días: día y hora de la toma, medicamento y cantidad, si estaba pospuesta, el estado actual con ícono y texto («Todavía sin registrar» o «Registrada después del aviso: …») y la última sincronización del MediTrace de la persona antes del aviso. Aclara que sin registrar no significa que no la haya tomado.

## Enlace del correo de invitación (`/invitacion-cuidador`)

- `CaregiverInvitationRoute.tsx`. El enlace trae la invitación, su código y el correo invitado después de `#` (`#invitacion=…&codigo=…&correo=…`), que el navegador no manda al servidor. El código queda en el `sessionStorage` de la pestaña (`invitationCodes.ts`) hasta que se responde la invitación; sin él, «Aceptar» queda deshabilitado y pide abrir el enlace.
- Si el navegador tiene abierta otra cuenta (por ejemplo, la de quien invitó), cierra esa sesión. Sin sesión, abre `/login` con el correo precargado y el aviso «Te invitaron a ser cuidador»; «Crear cuenta» también lo precarga. Después de entrar vuelve a `/personas-que-cuido`.
- Con la cuenta invitada ya abierta, o con un enlace sin correo válido, va directo a `/personas-que-cuido`.
- Tests: `tests/CaregiverInvitationRoute.test.tsx`.

## Aviso en la agenda

`PendingInvitationsNotice.tsx` se muestra arriba de la agenda (la pantalla a la que se llega al entrar) cuando hay invitaciones pendientes, con un enlace a `/personas-que-cuido`. No muestra nada mientras carga o si la consulta falla.

## Contratos y pruebas

- API en [`docs/api.md`](../../../../docs/api.md#cuidadores-caregivers): `services/caregiverService.ts`, tipos en `types/caregiver.ts`, hooks `useCaregivers.ts` y `useCaredPeople.ts`. «Personas que cuido» se comparte en el área privada con `context/CaredPeopleProvider.tsx` (los avisos de la barra superior, el aviso de la agenda y la página leen la misma consulta).
- Tests: `tests/CaregiversPage.test.tsx` (las tres pantallas, permisos, foco, errores, axe) y `tests/AgendaPage.test.tsx` (aviso).
- Verificación manual (26/10/2026): Chromium con backend real en PostgreSQL y un servidor SMTP local, cuentas sintéticas. Flujo completo: invitar a un correo sin cuenta, recibir el correo, crear la cuenta, ver el aviso en la agenda, aceptar y verlo como cuidador en la cuenta que invitó; cancelar otra invitación. Escritorio 1440×900 y celular 390×844, sin scroll horizontal ni errores de JavaScript. No se probaron lector de pantalla ni dispositivos físicos.
- Verificación manual HU22 (29/10/2026): Chromium con backend real en PostgreSQL, cuentas sintéticas. Invitar marcando dos categorías, ver en la invitación qué compartiría, aceptar, ver solo esas dos secciones, cambiar los permisos desde «Mis cuidadores» y ver el cambio con «Actualizar»; el texto de «Otro» no aparece y la actividad de la persona registra cada consulta y el cambio. Escritorio 1440×900 y celular 390×844, sin scroll horizontal ni errores de JavaScript (solo el 401 esperado del refresh antes de iniciar sesión). No se probaron lector de pantalla ni dispositivos físicos.

HU23: `revokeCaregiver` y `useCaregivers.revoke` actualizan la tarjeta únicamente tras la respuesta real. Escape y cancelar devuelven el foco; los errores se anuncian y reciben foco. Las vistas del cuidador revalidan al volver a la pestaña (`useRefreshOnFocus`); un rechazo descarta la información anterior. Guía completa: [`docs/hu23-revocar-acceso-cuidador.md`](../../../../docs/hu23-revocar-acceso-cuidador.md).

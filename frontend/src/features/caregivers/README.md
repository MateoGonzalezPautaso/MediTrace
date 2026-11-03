# Cuidadores (HU21, HU22)

Dos pantallas protegidas, con el mismo encuadre y composición que Medicamentos.

## «Mis cuidadores» (`/cuidadores`)

- Formulario «Invitar a un cuidador» con un campo de correo. Valida vacío y formato antes de enviar; un 422 del backend (por ejemplo, el propio correo) se muestra junto al campo y le devuelve el foco. Otros errores van al aviso del formulario, que toma el foco; ante `consent_required` incluye `ConsentRequiredLink`.
- Lista «Personas que invitaste», de la más nueva a la más vieja. El estado se dice con ícono y texto: «Invitación pendiente», «Es tu cuidador» (con su nombre) y «No aceptó la invitación».
- Pendiente: «Cancelar invitación» con confirmación en línea; empieza en «No, mantenerla» y Escape la cierra devolviendo el foco al botón.
- Rechazada: «Volver a invitar» (reabre la misma invitación y manda el correo otra vez) y «Quitar de la lista».
- Aceptada: «Elegir qué puede ver». Quitar el acceso es HU23.
- Qué ve cada cuidador (HU22): el formulario de invitación trae las cuatro categorías sin marcar (`CaregiverPermissionsFields.tsx`, textos en `permissions.ts`). Una invitación pendiente o un cuidador aceptado tienen «Elegir qué puede ver», que abre la misma lista en la tarjeta; guardar llama a `PUT /caregivers/{id}/permissions` y el aviso dice qué ve ahora y que se aplica desde su próxima consulta. Un `consent_required` (agregar sin consentimiento) deja la lista abierta con `ConsentRequiredLink`. Volver a invitar usa lo elegido antes.
- Si el servidor no pudo mandar el correo (`email_sent: false`), el aviso lo dice y explica que la persona igual ve la invitación si entra con ese correo.

## «Personas que cuido» (`/personas-que-cuido`)

- «Invitaciones pendientes»: quién invita (nombre y correo), la fecha, qué significa aceptar, y los botones «Aceptar» y «Rechazar». Al aceptar, el foco va a «Personas que cuidás»; al rechazar, a «Invitaciones pendientes».
- «Invitaciones pendientes» también dicen qué compartiría esa persona.
- «Personas que cuidás»: las invitaciones aceptadas, con lo que comparte cada una y el enlace a su pantalla.

## «Lo que te comparte» (`/personas-que-cuido/:id`, HU22)

- `CaredPersonPage.tsx` con `hooks/useCaredPerson.ts`. Muestra solo las secciones que llegan (tratamientos activos, próximas tomas por día, tomas omitidas con su motivo, stock de cada medicamento con su cantidad o «Sin informar») y en una línea lo que no comparte. «Actualizar» vuelve a pedirlo, así se ve un cambio de permisos.
- `sharing_paused`: aviso de que la persona tiene que aceptar las condiciones vigentes. 404 o id inválido: «No encontramos a esa persona entre las que cuidás.»
- Es el destino del enlace del correo. Sin sesión, lleva a `/login` y vuelve después de entrar.

## Aviso en la agenda

`PendingInvitationsNotice.tsx` se muestra arriba de la agenda (la pantalla a la que se llega al entrar) cuando hay invitaciones pendientes, con un enlace a `/personas-que-cuido`. No muestra nada mientras carga o si la consulta falla.

## Contratos y pruebas

- API en [`docs/api.md`](../../../../docs/api.md#cuidadores-caregivers): `services/caregiverService.ts`, tipos en `types/caregiver.ts`, hooks `useCaregivers.ts` y `useCaredPeople.ts`.
- Tests: `tests/CaregiversPage.test.tsx` (las tres pantallas, permisos, foco, errores, axe) y `tests/AgendaPage.test.tsx` (aviso).
- Verificación manual (26/10/2026): Chromium con backend real en PostgreSQL y un servidor SMTP local, cuentas sintéticas. Flujo completo: invitar a un correo sin cuenta, recibir el correo, crear la cuenta, ver el aviso en la agenda, aceptar y verlo como cuidador en la cuenta que invitó; cancelar otra invitación. Escritorio 1440×900 y celular 390×844, sin scroll horizontal ni errores de JavaScript. No se probaron lector de pantalla ni dispositivos físicos.
- Verificación manual HU22 (29/10/2026): Chromium con backend real en PostgreSQL, cuentas sintéticas. Invitar marcando dos categorías, ver en la invitación qué compartiría, aceptar, ver solo esas dos secciones, cambiar los permisos desde «Mis cuidadores» y ver el cambio con «Actualizar»; el texto de «Otro» no aparece y la actividad de la persona registra cada consulta y el cambio. Escritorio 1440×900 y celular 390×844, sin scroll horizontal ni errores de JavaScript (solo el 401 esperado del refresh antes de iniciar sesión). No se probaron lector de pantalla ni dispositivos físicos.

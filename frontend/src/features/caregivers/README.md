# Cuidadores (HU21)

Dos pantallas protegidas, con el mismo encuadre y composición que Medicamentos.

## «Mis cuidadores» (`/cuidadores`)

- Formulario «Invitar a un cuidador» con un campo de correo. Valida vacío y formato antes de enviar; un 422 del backend (por ejemplo, el propio correo) se muestra junto al campo y le devuelve el foco. Otros errores van al aviso del formulario, que toma el foco; ante `consent_required` incluye `ConsentRequiredLink`.
- Lista «Personas que invitaste», de la más nueva a la más vieja. El estado se dice con ícono y texto: «Invitación pendiente», «Es tu cuidador» (con su nombre) y «No aceptó la invitación».
- Pendiente: «Cancelar invitación» con confirmación en línea; empieza en «No, mantenerla» y Escape la cierra devolviendo el foco al botón.
- Rechazada: «Volver a invitar» (reabre la misma invitación y manda el correo otra vez) y «Quitar de la lista».
- Aceptada: sin acciones. Quitar el acceso es HU23 y elegir qué ve el cuidador es HU22; la tarjeta lo dice.
- Si el servidor no pudo mandar el correo (`email_sent: false`), el aviso lo dice y explica que la persona igual ve la invitación si entra con ese correo.

## «Personas que cuido» (`/personas-que-cuido`)

- «Invitaciones pendientes»: quién invita (nombre y correo), la fecha, qué significa aceptar, y los botones «Aceptar» y «Rechazar». Al aceptar, el foco va a «Personas que cuidás»; al rechazar, a «Invitaciones pendientes».
- «Personas que cuidás»: las invitaciones aceptadas. Todavía no muestra información de esas personas (HU22).
- Es el destino del enlace del correo. Sin sesión, lleva a `/login` y vuelve después de entrar.

## Aviso en la agenda

`PendingInvitationsNotice.tsx` se muestra arriba de la agenda (la pantalla a la que se llega al entrar) cuando hay invitaciones pendientes, con un enlace a `/personas-que-cuido`. No muestra nada mientras carga o si la consulta falla.

## Contratos y pruebas

- API en [`docs/api.md`](../../../../docs/api.md#cuidadores-caregivers): `services/caregiverService.ts`, tipos en `types/caregiver.ts`, hooks `useCaregivers.ts` y `useCaredPeople.ts`.
- Tests: `tests/CaregiversPage.test.tsx` (las dos pantallas, foco, errores, axe) y `tests/AgendaPage.test.tsx` (aviso).
- Verificación manual (26/10/2026): Chromium con backend real en PostgreSQL y un servidor SMTP local, cuentas sintéticas. Flujo completo: invitar a un correo sin cuenta, recibir el correo, crear la cuenta, ver el aviso en la agenda, aceptar y verlo como cuidador en la cuenta que invitó; cancelar otra invitación. Escritorio 1440×900 y celular 390×844, sin scroll horizontal ni errores de JavaScript. No se probaron lector de pantalla ni dispositivos físicos.

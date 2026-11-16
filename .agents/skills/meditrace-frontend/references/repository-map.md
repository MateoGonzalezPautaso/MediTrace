# Mapa del repositorio (frontend)

Este mapa describe el código al 22/10/2026. Antes de usarlo, verificá el checkout actual: el código es la fuente de verdad, y que una ruta figure acá no prueba que la función siga existiendo.

## Stack y convenciones

React 19, React Router 7, Vite 8, TypeScript estricto, Tailwind 4 con plugin de Vite, Axios, Lucide y `cn` (clsx + tailwind-merge). Tests con Vitest, Testing Library, user-event y jest-axe sobre jsdom. De Radix solo están instalados `@radix-ui/react-label` y `@radix-ui/react-slot`.

`frontend/package.json` y su lockfile mandan. Docker usa Node 22.22.2 (`frontend/Dockerfile`) y la CI, la última 22 (`node-version: '22'`); algunos paquetes del lock exigen 22.22.2 o superior. Si falla la instalación, revisá la versión de Node: los `engines` de las dependencias (por ejemplo jsdom) piden 22.22.2 o superior; no bajes versiones ni regeneres el lock para esconder el problema.

## Rutas

`App.tsx` envuelve todo con `AuthProvider` y `MainLayout`.

| Ruta | Implementación | Acceso |
| --- | --- | --- |
| `/` | `features/home/HomeRoute.tsx` → `HomePage.tsx` (landing) | Pública. Con sesión redirige a `/agenda`; mientras restaura muestra «Verificando tu sesión…» |
| `/login` | `features/auth/LoginPage.tsx` | Pública. Con sesión vuelve al destino guardado (`utils/authNavigation.ts`) o a `/agenda` |
| `/registro` | `features/auth/RegisterPage.tsx` bajo `RegistrationRoute.tsx` | Pública. Con sesión redirige a `/agenda` |
| `/agenda` | `features/agenda/AgendaPage.tsx`, `AgendaWeek.tsx`, encuadre `AgendaShell.tsx` desde `MainLayout` | Protegida; vistas Día/Semana. Muestra las tomas de `GET /doses` (`services/doseService.ts`, `hooks/useDayDoses.ts`); `AgendaDosesSection.tsx` y `AgendaDoseList.tsx`, en Día y debajo de la grilla de Semana, registran las realizadas (`POST /doses/{id}/taken`), las omitidas con motivo opcional (`POST /doses/{id}/skipped`, `DoseSkipForm.tsx`) y las pospuestas (`POST /doses/{id}/postpone`, `PostponeForm.tsx`). «Próximo recordatorio» con `GET /reminders/next` (`AgendaNextReminder.tsx`, `hooks/useNextReminder.ts`), también para las tomas pospuestas. `?fecha=AAAA-MM-DD&toma=ID` (enlace de un recordatorio) abre ese día en Día y enfoca la toma |
| `/medicamentos` | `features/medications/MedicationPage.tsx`, `MedicationForm.tsx`, `MedicationItem.tsx`; encuadre `AgendaShell` | Protegida; lista personal, búsqueda compartida del VNM, carga manual (con cantidad y umbral opcionales), edición de nombre y presentación de los manuales y confirmación de borrado. El stock se muestra como lectura con enlace a `/stock?medicamento=ID`; los avisos, como `StockAlertsNotice` |
| `/stock` | `features/stock/StockPage.tsx`, `StockItem.tsx`; encuadre `AgendaShell` (`activeSection="stock"`) | Protegida; «Stock y reposición» (HU18–HU20): avisos abiertos de `GET /stock-alerts` y cantidad disponible de cada medicamento (`useMedications`), primero los de stock bajo, con «Actualizar stock» en el lugar (`MedicationForm` con `fields="stock"`, `PATCH /medications/{id}` solo con los campos cambiados). Es el único lugar donde se editan cantidad y umbral; `?medicamento=ID` abre esa actualización. Explica cuando un umbral no avisa por no haber tratamiento activo (`hooks/useActiveMedicationIds.ts`) |
| `/historial` | `features/doses/DoseHistoryPage.tsx`, `DoseHistoryPeriodPicker.tsx`, `DoseHistorySummary.tsx`, `DoseHistoryList.tsx`; encuadre `AgendaShell` | Protegida; HU15–HU16 unificadas, período de días cerrados hasta ayer en la cuenta, resumen global y timeline agrupada por fecha/hora, con «Cargar más» de 10 tomas, cuatro estados y detalles guardados. Usa `GET /doses/history`, `services/doseService.ts` y `hooks/useDoseHistory.ts`; lectura con aviso común cuando falta consentimiento vigente; hoy/futuro se rechazan antes de consultar. Accesible desde Día/Semana y el menú, con retorno seguro tras login |
| `/tratamientos` | `features/treatments/TreatmentListPage.tsx`, `TreatmentCard.tsx`, `TreatmentDetailPanel.tsx`; encuadre `AgendaShell` | Protegida; filtros Activos/Finalizados y detalle integrado. Las tarjetas de activos con frecuencia fija sin horarios llevan la etiqueta «Sin horarios» (`hooks/useMissingSchedules.ts`, una consulta de horarios por tratamiento) |
| `/tratamientos/nuevo` | `features/treatments/TreatmentPage.tsx`, `TreatmentForm.tsx`, `TreatmentFields.tsx`, `CatalogPickerDialog.tsx`, `TreatmentCreated.tsx`; encuadre `AgendaShell` | Protegida; alta real, grupos Medicamento y toma / Duración, tipo de tratamiento en radios, catálogo en una ventana, «Volver»/«Cancelar» y confirmación que reemplaza el formulario con acceso a horarios |
| `/tratamientos/:id` | `features/treatments/TreatmentDetailPage.tsx`; encuadre `AgendaShell` | Protegida |
| `/tratamientos/:id/editar` | `features/treatments/TreatmentEditPage.tsx`, `TreatmentEditForm.tsx`, `TreatmentFields.tsx`; encuadre `AgendaShell` | Protegida; edición con `PATCH /treatments/{id}` (HU09), solo para tratamientos activos |
| `/tratamientos/:treatmentId/horarios` | `features/treatments/SchedulePage.tsx`; encuadre `AgendaShell` | Protegida |
| `/privacidad` | `features/privacy/PrivacyPage.tsx`, `ReminderSettings.tsx`, `ReadingPreferences.tsx`; encuadre `AgendaShell` | Protegida; consentimiento real, ajustes de recordatorios (`services/reminderService.ts`, `hooks/useReminderSettings.ts`, `utils/pushNotifications.ts`, service worker `public/sw.js`), preferencias locales de lectura y actividad de la cuenta (`AccountActivitySection.tsx`, `AccountActivityDialog.tsx`, `services/activityService.ts`, `hooks/useAccountActivity.ts`) |
| `/cuidadores` | `features/caregivers/CaregiversPage.tsx`, `CaregiverInviteForm.tsx`, `CaregiverItem.tsx`; encuadre `AgendaShell` | Protegida; «Mis cuidadores» (HU21): invitar por correo (`POST /caregivers/invitations`), estado de cada invitación, cancelar con confirmación, revocar el acceso de un cuidador aceptado (`POST /caregivers/{id}/revoke`, HU23), conservar la fecha de revocación y volver a invitar con nueva aceptación; quitar de la lista solo a quien rechazó. `hooks/useCaregivers.ts`, `services/caregiverService.ts` |
| `/invitacion-cuidador` | `features/caregivers/CaregiverInvitationRoute.tsx` | Pública; enlace del correo de invitación, con el correo invitado después de `#correo=`. Con otra cuenta abierta cierra la sesión; sin sesión abre `/login` con ese correo precargado (estado `invitedEmail`, también para «Crear cuenta») y vuelve a `/personas-que-cuido`; con la cuenta invitada va directo |
| `/personas-que-cuido` | `features/caregivers/CaredPeoplePage.tsx`; encuadre `AgendaShell` | Protegida; invitaciones recibidas (aceptar o rechazar) y personas que ya cuida. `hooks/useCaredPeople.ts`. Destino del enlace del correo de invitación (después de `/invitacion-cuidador`); la agenda muestra `PendingInvitationsNotice.tsx` cuando hay invitaciones pendientes |
| `/resumenes` | `features/summary/SummaryPage.tsx`, `categories.ts`; encuadre `AgendaShell` | Protegida; «Preparar un resumen» (HU25): categorías sin marcar, medicamentos que se pueden quitar y vista previa en vivo con `POST /summaries/preview` (`hooks/useSummaryPreview.ts`, `services/summaryService.ts`). No genera ni comparte nada. Enlace «Compartir resumen» del menú (sección `summary`). |
| `*` | Redirige a `/` | — |

Las rutas protegidas están bajo `ProtectedRoute`. Sin sesión, llevan a `/login` guardando el destino.

Las carpetas que solo tienen `.gitkeep` son lugares reservados para historias pendientes: `components/accessibility`. Stock y reposición (HU18–HU20) vive en `features/stock/`. Los resúmenes (HU25) viven en `features/summary/`. Los cuidadores (HU21) viven en `features/caregivers/`. El registro de tomas (HU12–HU14) vive en `features/agenda/`; su historial y dashboard de seguimiento (HU15–HU16), en `features/doses/`.

## Sesión y HTTP

- `context/AuthProvider.tsx` expone `useAuth()` con tres estados: `restoring`, `authenticated` y `unauthenticated`. Expone además `login`, `logout` y `deleteAccount` (HU31), con `accountDeleted` para mostrar el resultado confirmado en login.
- `context/sessionController.ts` maneja fuera de React la restauración, la renovación programada, los reintentos ante fallas transitorias (red, 5xx y 429 no cierran la sesión) y una época que descarta renovaciones que terminan después de un logout.
- `services/accessTokenStore.ts` guarda el access token solo en memoria. El refresh token viaja en una cookie httpOnly (`withCredentials`).
- `services/api.ts`:
  - El interceptor de request adjunta `Authorization`, y renueva el token antes si hace falta.
  - El de response renueva y reintenta una vez ante un 401.
  - Los servicios no adjuntan tokens a mano.
- `services/refreshLock.ts` hace que la renovación corra bajo un candado entre pestañas.
- No muevas tokens a `localStorage` o `sessionStorage` ni reemplaces la sesión por un booleano.

## Errores de la API

`services/errors.ts` interpreta todas las respuestas de error. No repitas ese parseo en hooks ni componentes.

- `extractErrorMessage(error)`: mensaje en español para el aviso general, incluido el de red.
- `extractValidationIssues(error)`: lista de problemas de un 422. El backend siempre responde `{"detail":[{"type","loc","msg"}]}`, con el `loc` más específico. Los helpers `issueRootField`, `issueItemIndex`, `fieldErrorsFromIssues` y `describeIssues` ubican cada mensaje junto a su campo.
- `isConsentRequiredError(error)`: detecta el 403 con `code: "consent_required"`. En ese caso, el `Alert` del formulario incluye `features/privacy/ConsentRequiredLink.tsx`, que lleva a `/privacidad`. No acepta nada por sí solo.

## Componentes y hooks

- `components/ui/Button.tsx`: variantes `primary`, `secondary` y `danger` (solo acciones irreversibles, hoy la eliminación de cuenta), `appearance="brand"` para las pantallas de acceso y `asChild` con Slot. No anides botones ni enlaces.
- `components/ui/TextField.tsx`: input controlado con Label, ids, hint y error asociados, `describedBy` extra y mostrar/ocultar contraseña. Todos los campos se marcan como obligatorios; si hace falta uno opcional, ampliá el contrato de forma explícita.
- `components/ui/TimeField.tsx`: horario en formato 24 horas (`HH:MM`) sobre `TextField`, con teclado numérico. Agrega los dos puntos al escribir y completa la hora de un dígito al salir; la lógica está en `utils/timeInput.ts`. Usarlo en lugar de `type="time"`, que en es-AR muestra a. m./p. m.
- `components/ui/Alert.tsx`: icono y texto según el tono. La página administra las regiones `aria-live`; no sumes anuncios dobles. Con `focusRef`, el aviso puede recibir el foco: se usa con `hooks/useFocusOnFailure.ts` para llevar el foco al error cuando el servidor rechaza un envío.
- `components/ui/ConsentCheckbox.tsx`: casilla de consentimiento del registro. Preservá su semántica y sus condiciones.
- `components/layout/MainLayout.tsx` maneja:
  - el título del documento, el salto al contenido y el anuncio de navegación, a partir de una tabla de rutas que acepta barra final y mayúsculas;
  - el foco en `contenido-principal` después de navegar;
  - el cierre de sesión que usa `AgendaShell`.

  Todas las rutas privadas usan `features/agenda/AgendaShell.tsx` con navegación lateral, encabezado, acceso a privacidad y cierre de sesión. La prop optativa `activeSection` selecciona la navegación actual (`agenda` por defecto; `treatments`, `medications`, `stock`, `history`, `caregivers`, `cared-people`, `summary` y `privacy` para las otras secciones). Los íconos Lucide de todas las secciones son persistentes; `activeSection` solo controla el resaltado y `aria-current`. «Stock y reposición» es un enlace real a `/stock` con un contador de avisos abiertos (texto oculto «N avisos de stock bajo» en el nombre del enlace) que lee `StockAlertsContext`; «Compartir resumen» pasó a enlace real a `/resumenes` (HU25); Cuidadores pasó a dos enlaces reales, «Mis cuidadores» y «Personas que cuido» (HU21). `data-section` limita el encabezado compacto móvil a Medicamentos. El guard sigue protegiendo el contenido.

  `/`, `/login` y `/registro` tienen su propio layout (`features/auth/AuthLayout.tsx` y la landing). Ya no hay encabezado ni pie heredados.
- `context/StockAlertsContext.ts` y `StockAlertsProvider.tsx`: `MainLayout` envuelve `AgendaShell` con el proveedor, que hace una sola consulta a `GET /stock-alerts` para todo el área privada y la repite al volver a la pestaña. `hooks/useStockAlerts.ts` devuelve ese estado compartido (`alerts`, `loadError`, `isLoading`, `reload`); fuera del proveedor (pantallas aisladas en tests) consulta por su cuenta. La agenda, Medicamentos y Stock llaman a `reload` después de registrar tomas o cambiar el stock, y así el contador del menú se actualiza.
- `components/layout/ProtectedRoute.tsx`: estados de restauración, sin sesión y autenticado. Preservá esa secuencia si cambiás el layout.
- Hooks de formularios: `useLoginForm`, `useRegisterForm`, `useMedicationForm`, `useTreatmentForm`, `useScheduleForm` y `useTreatmentEditForm`. Cada uno valida en el cliente, marca los campos que señala un 422 y expone `firstInvalidField` (o `firstInvalidIndex`; `focusTarget` en la edición) y `failedSubmitCount` para manejar el foco. Leé los consumidores y los tests antes de cambiar sus firmas.
- `features/privacy/PrivacyNotice.tsx` y `features/auth/LoginPrivacyNotice.tsx` muestran el aviso público de `GET /consent/notice` (`services/consentService.ts`). `PrivacyNotice` acepta `headingLevel` (2 por defecto) para anidarse en el esquema de encabezados. El aviso incluye `revocation_consequences` y `revocation_options`, y `/privacidad` los muestra antes de confirmar una revocación (HU03).

## Marca y assets

- `frontend/src/assets/meditrace-logo-transparent.png`: logo horizontal transparente, usado en la landing, en `HomeRoute` y en `AgendaShell` (todas las rutas privadas).
- `frontend/src/assets/meditrace-logo-dark.png`: variante del logo sobre fondo oscuro que usan login y registro, recortada de la lámina `docs/wireframes/Meditrace-logos.png`.
- `docs/wireframes/Meditrace-logos.png`: lámina original de referencia. No extraigas ni redibujes logos sin pedirlo.
- Wireframes disponibles: `docs/wireframes/login-desktop.jpeg`, `register-desktop.png`, `agenda-diaria-desktop.png`, `Tratamientos y detalle.png` y `Configuración, recordatorios y privacidad.png`.

## Arranque

- `npm run dev`, desde `frontend/`, levanta Vite en el puerto 5173. `services/api.ts` usa `VITE_API_URL` o `/api/v1`, y `vite.config.ts` no define proxy.
- Para usar el backend local en el 8000, configurá `VITE_API_URL=http://localhost:8000/api/v1` en el proceso o en un `frontend/.env.local` no versionado. Si hay errores de conexión, revisá host, CORS y cookies en vez de cambiar el backend.
- Docker Compose levanta los servicios locales. El backend corre `scripts/start.sh`, que aplica las migraciones (`alembic upgrade head`) y arranca uvicorn.
- No uses `docker compose down -v` para QA de rutina: borra los datos. Los cambios de esquema se aplican con migraciones. `down -v` queda solo para el reinicio único documentado en el README.
- Si el contenedor del frontend tiene dependencias viejas, usá la renovación del volumen anónimo que explica el README (`--renew-anon-volumes`). No borra la base.

## Pantallas ya implementadas a partir de wireframes

`/tratamientos` filtra la lista real por estado y muestra un único detalle junto a la lista (debajo de su tarjeta en celular). `TreatmentDetailPanel`, montado con clave por tratamiento, usa `useTreatmentSchedule` para consultar sólo los horarios seleccionados y descartar respuestas tardías. Se preservan carga, error/reintento, vacío, rutas existentes y estado del servidor; la edición vive en `/tratamientos/:id/editar` y la indicación transcripta sigue pendiente; según necesidad tiene integración real desde HU17. Contratos faltantes y diferencias respecto a la imagen en `frontend/src/features/treatments/README.md`.

Login y registro siguen sus wireframes; sus decisiones están en `docs/ui-decisions.md`. Para revisarlas o extenderlas, tené en cuenta:

- No muestres ejemplos de error ni anotaciones del prototipo como contenido inicial. Los errores de credenciales no dicen cuál de los datos falló.
- No hay ruta ni endpoint de recuperación de contraseña. No crees un enlace falso; señalá la falta.
- `/privacidad` es privada: el aviso público se lee en la landing, en el login (desplegable) y en el registro, antes de la casilla.
- `/agenda` conserva la vista diaria del wireframe y ofrece la vista semanal acordada: siete columnas cuando el contenido dispone de 54 rem, lista por días con menos espacio. La selección local de fecha se conserva al cambiar de vista; las flechas recorren días o semanas, «Hoy» siempre está visible y «Ver día» abre/enfoca el detalle diario. Semana es el valor inicial desde 64 rem de viewport; Día en tamaños menores. `features/agenda/useAgendaView.ts` recuerda exclusivamente `day`/`week` en `meditrace.agenda.view`, sin fechas, datos de salud ni sesión, con fallback en memoria si el almacenamiento falla. El título de documento es «Agenda | MediTrace». Día y la lista del día seleccionado debajo de la grilla de Semana muestran las tomas generadas (HU08) y permiten registrarlas como realizadas (HU12), pospuestas (HU13) u omitidas (HU14); el panel «Próximo recordatorio» usa datos reales (HU11) y ambas vistas enlazan al historial (HU15). Stock: `features/stock/StockAlertsNotice.tsx` muestra arriba de la agenda los avisos abiertos (hasta tres nombres) con enlace a `/stock`, y el panel «Stock y reposición» de Día y Semana dice cuántos avisos hay (`StockStatusText.tsx`); registrar una toma vuelve a consultar los avisos (HU19 descuenta el stock). HU17 permite registrar tomas según necesidad desde Día y Semana; no muestra ejemplos sintéticos como datos reales ni simula persistencia. Evidencia en `features/agenda/README.md`. El destino inicial autenticado es `/agenda`.

## Configuración y privacidad — 13/10/2026

`/privacidad` se ordena en grupos (`features/privacy/PrivacyGroup.tsx`: Consentimiento, Recordatorios, Lectura y accesibilidad, Tu información y tu cuenta), con el título al costado de las tarjetas desde 56 rem de contenido. Presenta primero el consentimiento real y permite consultar las condiciones vigentes de `/consent/notice` en un desplegable. Mantiene estado, historial, aceptación, revocación, motivo, consecuencias y foco; la región desplazable del historial es posicionada para contener también su caption oculto. `MainLayout` usa `AgendaShell` con `activeSection="privacy"`, sin duplicar encabezados ni cambiar el guard. Estado e historial se consultan por separado: una revocación confirmada actualiza el estado inmediatamente aunque fallen las recargas. El historial tiene error y reintento propios; al completar el reintento, el foco vuelve a su encabezado. «Tu información y tu cuenta» empieza con «Actividad de tu cuenta» (`GET /auth/me/activity`), con los 5 eventos más recientes y «Ver toda la actividad», que abre `AccountActivityDialog.tsx` con la lista completa de a 10 eventos; separada del historial de decisiones.

`features/privacy/ReadingPreferences.tsx` permite guardar texto al 100%, 150% o 200% y contraste reforzado para este navegador. `utils/readingPreferences.ts` valida y aplica solo esos valores en `meditrace.reading.preferences`; `main.tsx` los restaura antes del montaje. Si el almacenamiento falla, se aplican durante la visita y se explica el límite. No hay persistencia en la cuenta ni sincronización entre pestañas ya abiertas. La escala y el contraste afectan todas las rutas. Button, Alert y ConsentCheckbox permiten reflow del texto; body corta palabras que exceden su contenedor.

La tarjeta Recordatorios (HU11) activa las notificaciones del navegador, el correo y un aviso de prueba; un canal que el servidor no ofrece se informa sin botones (ver `features/privacy/README.md`). Exportación (HU30, `ExportDataSection.tsx`) y eliminación (HU31, `DeleteAccountSection.tsx`) son reales; la eliminación ofrece «Exportar mis datos primero», que abre el paso de exportación mediante la prop `openRequest`. El backend ya registra actividad de la cuenta y ofrece `GET /auth/me/activity`; su consulta desde esta pantalla sigue pendiente. La ausencia de avisos históricos y de política de conservación separada está documentada en `features/privacy/README.md` junto a los contratos observados. 

## Medicamentos — 13/10/2026

`/medicamentos` presenta las pestañas Catálogo argentino (inicial) y Mi lista. La carga manual se abre a demanda en un diálogo; un resultado sin coincidencias ofrece precargar el texto buscado como nombre editable. La lista conserva carga, vacío, error/reintento, edición en la tarjeta, confirmación de eliminación, consentimiento y retorno de foco con Cancelar/Escape. El reintento enfoca el título antes de retirar su botón. Wireframe aprobado: `docs/wireframes/medicamentos-propuesta.png`.

`useMedications` combina una respuesta pendiente de carga con las escrituras ya confirmadas para preservar una creación concurrente sin duplicarla. Los cambios pendientes se mantienen solo en memoria durante esa consulta. Se conservan `medicationService`, `useMedicationForm`, los contratos de sesión y los endpoints existentes. No se infieren stock, dosis ni asociaciones a tratamientos. Alcance y contratos en `features/medications/README.md`; decisiones visuales y verificación en `docs/ui-decisions.md`.

## Nuevo tratamiento — 14/10/2026

`/tratamientos/nuevo` reutiliza `AgendaShell` con `activeSection="treatments"`, también con barra final o mayúsculas. `MainLayout` mantiene título, anuncios, salto al contenido, restauración, guard y logout. El detalle por URL, la edición y la configuración de horarios usan el mismo encuadre.

`TreatmentForm` conserva `useTreatmentForm` y todos sus contratos: validación, foco del primer campo inválido, 422, consentimiento, valores tras rechazo, deshabilitado durante envío, limpieza y foco al medicamento después del éxito. Se agrupa en dos fieldsets nativos, usa `appearance="brand"` de TextField/Button y dispone pares de campos en dos columnas desde 38 rem de contenido. Desde el 16/11 el tipo de tratamiento son dos radios en tarjetas, el catálogo se busca en una ventana (`CatalogPickerDialog.tsx`), las fechas van en una columna (inicio, continuo, finalización) y hay «Volver a mis tratamientos» y «Cancelar» a `/tratamientos`. Después del alta, `TreatmentCreated.tsx` reemplaza el formulario: datos guardados, el paso pendiente y «Configurar horarios» (o «Ir a la agenda» si es según necesidad) con el id devuelto por `POST /treatments`; «Crear otro tratamiento» recarga la lista y vuelve al formulario (ver «Crear tratamiento más claro» en `docs/ui-decisions.md`). El reintento de `GET /medications` enfoca el título antes de retirar el botón. El catálogo compartido agrega los endpoints documentados más abajo, sin dependencias nuevas.


## Calendario compartido e historial (HU16)

`features/agenda/AgendaCalendarDialog.tsx` admite Día, Semana y rango mediante props discriminadas. `maxDate` es configurable: Agenda conserva 2100; el historial usa `last_selectable_date` de la API. En rango, dos clics completan un borrador normalizado; Aplicar confirma y Cancelar/Escape descartan. Se reutilizan mes/año, grilla, teclado, foco y scroll interno. `historyDates.ts` calcula los siete días cerrados iniciales en la zona de la cuenta y valida las fechas recibidas en la URL. Los atajos se limitan al pasado. `MainLayout` titula `/historial` «Historial y seguimiento»; conserva el mismo enlace del menú y la restauración segura tras login.

`GET /doses/history` devuelve `summary: {total, counts: {taken, skipped, postponed, not_registered}}` para todo el período y `last_selectable_date`, además de los campos previos y las filas paginadas. `useDoseHistory` separa las revisiones de período y pedido: al confirmar un período oculta juntos resumen/detalle y descarta lo acumulado; «Cargar más» conserva lo visible y agrega otra página, actualizando IDs repetidos sin duplicarlos. Un error adicional conserva los resultados y permite reintentar el mismo offset. Se descartan respuestas tardías incluso al volver de A a B y luego a A. `DoseHistoryList` agrupa por fecha/hora programadas o declaradas (`doseInstant`) en la zona de la cuenta, con separadores grises por día y un punto por horario. El eje alterna tarjetas en escritorio y queda a la izquierda con poco espacio; tras cargar más se enfoca la primera toma nueva. Tests de agrupación en `DoseHistoryList.test.tsx`; acumulación, errores y concurrencia en `useDoseHistory.test.tsx` y `DoseHistoryPage.test.tsx`. Una URL inválida no consulta; los 422 de fechas se asocian al selector con aria-invalid y descripción del error, y lo enfocan para corregir. La página no registra tomas ni interpreta clínicamente los recuentos. Resultados y límites de la verificación: `docs/ui-decisions.md`; tests del selector en `DoseHistoryPeriodPicker.test.tsx`, con regresión de Día/Semana en `AgendaPeriodPicker.test.tsx`.

## HU17 — según necesidad (21/10/2026)

El alta permite elegir schedule_type=fixed/as_needed mediante TreatmentFields; la edición conserva el tipo. Para as_needed la frecuencia es nula y no se configuran horarios. Agenda usa AsNeededSection y POST /doses/as-needed con clave de reintento; cantidad y fecha/hora se registran en la zona de la cuenta. Agenda e historial usan doseInstant para distinguir scheduled_at de occurred_at. AgendaDaySummary separa el recuento manual de las programadas. Contratos, migración y QA: docs/hu17-segun-necesidad.md. Tests: AsNeeded.test.tsx y AgendaPage.test.tsx. No cambia tokens, layouts globales ni dependencias.

## Catálogo compartido del VNM — 22/10/2026

`features/medications/CatalogSearch.tsx` comparte búsqueda e incorporación en
`/medicamentos` y en `TreatmentFields` (alta y edición). Usa
`services/catalogService.ts`, `types/catalog.ts` y los endpoints reales
`GET /medication-catalog` y `POST /medications/from-catalog`. Busca por botón o
Enter, pagina de a 20 resultados, cancela y descarta respuestas anteriores;
no anida formularios. Muestra composición, forma, envase, laboratorio, código
opcional y procedencia. Advierte composiciones truncadas y no infiere stock.

`useMedications.addFromCatalog` integra el id personal devuelto con la lista y
las escrituras concurrentes. Los nuevos campos opcionales de `Medication` son
`catalog_medication_id` y `catalog_snapshot`. Los importados son de solo lectura;
la carga manual conserva su contrato y las operaciones existentes. En
tratamientos, la selección se incorpora a las opciones personales y se elige
sin completar cantidades ni horarios; alta y edición bloquean controles durante
la incorporación. El alta permite una lista personal vacía. No cambian rutas,
layout, tokens ni sesión. Los estilos `.catalog-*` son locales a esta búsqueda.

Backend: migración `0010_shared_medication_catalog.py`, CSV en `backend/data/`,
importador transaccional y carga inicial en `scripts/start.sh`, sin sobrescribir
actualizaciones posteriores. Contratos en `docs/api.md`; operación en
`docs/catalogo-medicamentos.md`. Pruebas del componente y su uso en tratamientos
en `frontend/tests/CatalogSearch.test.tsx`.

En tratamientos, `TreatmentFields` cierra el buscador después de incorporar
y seleccionar, confirma la presentación y devuelve el foco al selector para
seguir con cantidad y frecuencia. Puede volver a abrirse con el desplegable.


## UX de Medicamentos con catálogo — 22/10/2026

`MedicationPage` implementa pestañas accesibles que mantienen montados sus paneles,
con búsqueda/resultados y ediciones conservados al alternar. El recuento personal
se muestra solo tras una carga correcta. El título de documento de esta ruta en
`MainLayout` es «Medicamentos»; no cambia el layout compartido.

`ManualMedicationDialog` usa diálogo nativo y `MedicationForm`: foco inicial en
Nombre, navegación contenida, Cancelar/Escape, retorno al disparador y bloqueo de
cierre durante el guardado. Tras el éxito, abre Mi lista y enfoca su encabezado.
Errores de formulario y consentimiento siguen usando las integraciones existentes.

`CatalogSearch` agrega las props optativas `presentation="workspace"` y
`onManualCreate`. La primera aplica buscador y filas del wireframe solo en
Medicamentos; la variante compacta sigue en `TreatmentFields`. La segunda ofrece
carga manual al confirmar cero coincidencias, con la consulta enviada como nombre
inicial editable. Los errores y las consultas pendientes no disparan esa salida.
Se mantiene paginación, cancelación/descarte de respuestas, bloqueo de selección
y foco al recuento o al aviso correspondiente.

`CatalogResult` presenta nombre/composición, envase/forma, laboratorio y acciones;
«Ver detalles» despliega el código opcional y los datos completos. Escape cierra
con retorno de foco. `MedicationComposition` mantiene visible la advertencia de
composición incompleta en la fila. `MedicationDetails` también se usa en la lista
personal, que distingue Catálogo VNM/Carga manual y conserva sus operaciones.

Los estilos se limitan a `.medication-*` y `.catalog-*`; columnas desde 58 rem
de contenido y tarjetas por debajo. No cambian backend, API, tokens o dependencias.
Pruebas de interacciones en `MedicationsPage.test.tsx` y `CatalogSearch.test.tsx`,
y regresiones de autenticación en `AuthNavigation.test.tsx`/`authProvider.test.tsx`.
Decisiones, QA y límites en `docs/ui-decisions.md`.


## Mi lista compacta — 22/10/2026

`MedicationItem` comparte encabezado de nombre/origen para registros manuales y
VNM, con «Solo lectura» junto al origen importado. Sus acciones se alinean a la
derecha desde 52 rem de contenido y se apilan bajo los datos con menos espacio;
el contenido usa todo el ancho en pantallas pequeñas. Errores y confirmaciones
ocupan una fila completa, conservando sus contratos y foco.

`MedicationDetails` agrega `compact?: boolean` (false por defecto), usada solo en
la lista personal. Alinea etiquetas y valores en grupos flexibles y conserva
composición, forma, envase, laboratorio y advertencias completos. El catálogo y
tratamientos mantienen el formato anterior. Estilos locales `.medication-item-*`
y `.medication-product-compact`, sin cambios de tokens, endpoints o dependencias.

## HU23: revocación de acceso

`CaregiverStatus` incluye `revoked` y `Caregiver.revoked_at` guarda la fecha. `useCaregivers.revoke` integra `revokeCaregiver` y conserva el resultado real en la lista, también frente a respuestas de carga anteriores. `CaregiverItem` confirma dentro de la tarjeta, comunica el corte de acceso y nuevas alertas, conserva el vínculo revocado y permite volver a invitar sin categorías heredadas. `useRefreshOnFocus` revalida `useCaredPeople` y `useCaredPerson` al volver a la pestaña; el detalle descarta la información anterior ante un rechazo. No se cierra la sesión del cuidador ni se modifican otros vínculos. Guía: `docs/hu23-revocar-acceso-cuidador.md`.

## Hard delete (HU31)

`features/privacy/DeleteAccountSection.tsx` usa `services/userDataService.ts` y `types/userData.ts`. El contrato expone consecuencias versionadas y confirma eliminación con contraseña y casilla. `SessionController.deleteAccount` coordina con el candado de refresh, invalida respuestas tardías y limpia sesión/push tras éxito; `services/sessionEvents.ts` comunica el borrado entre pestañas sin persistir identificadores. El interceptor no reintenta automáticamente el POST de eliminación. Los tests de contextos incluyen `deleteAccount`; no simular persistencia de producción.


## Enlaces temporales de resúmenes (HU27)

`/resumenes/:id` integra `SummarySharePanel` con `useSummarySharing` y
`services/summaryShareService.ts`: crear (1–72 h), copiar y enviar explícitamente
por email. URL completa solo en memoria; no persistir tokens ni destinatarios.
La ruta pública `/resumen-compartido#TOKEN` usa `SharedSummaryPage` y
`useSharedSummary`; POST público con token en cuerpo y cliente sin interceptores
de sesión. `SummarySections` tiene una prop `shared` optativa, con default privado.
`MainLayout` agrega título de documento sin encuadre privado. Se preservan las
rutas protegidas, auth y los contratos de HU25/HU26. Backend guarda la huella y
registra lecturas autorizadas sin IP. Tests: `SummarySharing.test.tsx` y regresión
de `GeneratedSummaryPage.test.tsx`. Guía/limitación de QA visual:
`docs/hu27-enlace-temporal.md`.

HU29: `SharedSummaryPage` pide «Tu nombre» antes de abrir (`useSharedSummary.open`,
sin pedido ni registro hasta tener un nombre válido). `/resumenes/:id` suma
`SummaryShareAccesses` con `useSummaryShareAccesses` (`listSummaryShares`), de solo
lectura; `SummarySharePanel` acepta `onLinkCreated` para refrescarla. Tests en
`SummarySharing.test.tsx`. Guía: `docs/hu29-consultar-accesos.md`.

HU28: en `SummaryShareAccesses`, cada enlace vigente tiene «Revocar enlace» con
confirmación en el lugar (Escape cancela). `useSummaryShareAccesses.revoke` llama a
`revokeSummaryShare` y marca el enlace como revocado sin recargar la lista. Tests en
`SummarySharing.test.tsx`. Guía: `docs/hu28-revocar-resumen.md`.

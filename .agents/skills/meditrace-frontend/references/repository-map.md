<<<<<<< HEAD
# Mapa del repositorio (frontend)

Este mapa describe el código al 12/10/2026. Antes de usarlo, verificá el checkout actual: el código es la fuente de verdad, y que una ruta figure acá no prueba que la función siga existiendo.

## Stack y convenciones

React 18, React Router 7, Vite 8, TypeScript estricto, Tailwind 4 con plugin de Vite, Axios, Lucide y `cn` (clsx + tailwind-merge). Tests con Vitest, Testing Library, user-event y jest-axe sobre jsdom. De Radix solo están instalados `@radix-ui/react-label` y `@radix-ui/react-slot`.

`frontend/package.json` y su lockfile mandan. La CI y Docker usan Node 22.22.2 (`frontend/Dockerfile`); algunos paquetes del lock exigen 22.22.2 o superior. Si falla la instalación, revisá `engines`; no bajes versiones ni regeneres el lock para esconder el problema.

## Rutas

`App.tsx` envuelve todo con `AuthProvider` y `MainLayout`.

| Ruta | Implementación | Acceso |
| --- | --- | --- |
| `/` | `features/home/HomeRoute.tsx` → `HomePage.tsx` (landing) | Pública. Con sesión redirige a `/tratamientos`; mientras restaura muestra «Verificando tu sesión…» |
| `/login` | `features/auth/LoginPage.tsx` | Pública. Con sesión vuelve al destino guardado (`utils/authNavigation.ts`) o a `/tratamientos` |
| `/registro` | `features/auth/RegisterPage.tsx` bajo `RegistrationRoute.tsx` | Pública. Con sesión redirige a `/tratamientos` |
=======
# Mapa verificado del repositorio

Esta referencia corresponde al ZIP inicial. Verificar siempre el checkout actual; no usar estas rutas como prueba de que una función sigue disponible.

## Stack y convenciones

React 18, React Router 7, Vite 8, TypeScript estricto, Tailwind 4 con plugin de Vite, Axios, Lucide y `cn` basado en clsx/tailwind-merge. Vitest + Testing Library + user-event + jest-axe, con jsdom. Solo `@radix-ui/react-label` y `@radix-ui/react-slot` están instalados al inicio.

`frontend/package.json` y su lockfile son autoritativos. CI y Docker usan Node 22; algunos paquetes del lock requieren 22.22.2+ o versiones compatibles posteriores. Inspeccionar engines si falla instalación; no degradar paquetes ni regenerar el lock para ocultarlo.

## Rutas iniciales

| Ruta | Implementación | Acceso |
| --- | --- | --- |
| `/login` | `features/auth/LoginPage.tsx` | Pública, incluye sesión restaurada y cierre de sesión |
| `/registro` | `features/auth/RegisterPage.tsx` | Pública |
| `/privacidad` | `features/privacy/PrivacyPage.tsx` | La página gestiona sesión y consentimiento |
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)
| `/medicamentos` | `features/medications/MedicationPage.tsx` | Protegida |
| `/tratamientos` | `features/treatments/TreatmentListPage.tsx` | Protegida |
| `/tratamientos/nuevo` | `features/treatments/TreatmentPage.tsx` | Protegida |
| `/tratamientos/:id` | `features/treatments/TreatmentDetailPage.tsx` | Protegida |
| `/tratamientos/:treatmentId/horarios` | `features/treatments/SchedulePage.tsx` | Protegida |
<<<<<<< HEAD
| `/privacidad` | `features/privacy/PrivacyPage.tsx` | Protegida |
| `*` | Redirige a `/` | — |

Las rutas protegidas están bajo `ProtectedRoute`. Sin sesión, llevan a `/login` guardando el destino.

Las carpetas que solo tienen `.gitkeep` son lugares reservados para historias pendientes: `features/agenda`, `doses`, `stock`, `caregivers`, `summary` y `components/accessibility`. No inventes rutas ni pantallas para ellas sin la historia correspondiente.

## Sesión y HTTP

- `context/AuthProvider.tsx` expone `useAuth()` con tres estados: `restoring`, `authenticated` y `unauthenticated`. Expone además `login` y `logout`.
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

- `components/ui/Button.tsx`: variantes `primary` y `secondary`, `appearance="brand"` para las pantallas de acceso y `asChild` con Slot. No anides botones ni enlaces.
- `components/ui/TextField.tsx`: input controlado con Label, ids, hint y error asociados, `describedBy` extra y mostrar/ocultar contraseña. Todos los campos se marcan como obligatorios; si hace falta uno opcional, ampliá el contrato de forma explícita.
- `components/ui/Alert.tsx`: icono y texto según el tono. La página administra las regiones `aria-live`; no sumes anuncios dobles. Con `focusRef`, el aviso puede recibir el foco: se usa con `hooks/useFocusOnFailure.ts` para llevar el foco al error cuando el servidor rechaza un envío.
- `components/ui/ConsentCheckbox.tsx`: casilla de consentimiento del registro. Preservá su semántica y sus condiciones.
- `components/layout/MainLayout.tsx` maneja:
  - el título del documento, el salto al contenido y el anuncio de navegación;
  - el foco en `contenido-principal` después de navegar;
  - la navegación autenticada con «Cerrar sesión» y el pie con los límites del producto.

  `/`, `/login` y `/registro` no usan el encabezado ni el pie: tienen su propio layout (`features/auth/AuthLayout.tsx` y la landing).
- `components/layout/ProtectedRoute.tsx`: estados de restauración, sin sesión y autenticado. Preservá esa secuencia si cambiás el layout.
- Hooks de formularios: `useLoginForm`, `useRegisterForm`, `useMedicationForm`, `useTreatmentForm` y `useScheduleForm`. Cada uno valida en el cliente, marca los campos que señala un 422 y expone `firstInvalidField` (o `firstInvalidIndex`) y `failedSubmitCount` para manejar el foco. Leé los consumidores y los tests antes de cambiar sus firmas.
- `features/privacy/PrivacyNotice.tsx` y `features/auth/LoginPrivacyNotice.tsx` muestran el aviso público de `GET /consent/notice` (`services/consentService.ts`). El aviso incluye `revocation_consequences` y `revocation_options`, y `/privacidad` los muestra antes de confirmar una revocación (HU03).

## Marca y assets

- `frontend/src/assets/meditrace-logo-transparent.png`: logo horizontal transparente, usado en la landing y en `HomeRoute`.
- `frontend/src/assets/meditrace-brand.png`: lámina completa de logos (≈1 MB). Login y registro recortan de ahí la variante sobre fondo oscuro; falta un asset independiente de esa variante.
- `docs/wireframes/Meditrace-logos.png`: lámina original de referencia. No extraigas ni redibujes logos sin pedirlo.
- Wireframes disponibles: `docs/wireframes/login-desktop.jpeg` y `register-desktop.png`.

## Arranque

- `npm run dev`, desde `frontend/`, levanta Vite en el puerto 5173. `services/api.ts` usa `VITE_API_URL` o `/api/v1`, y `vite.config.ts` no define proxy.
- Para usar el backend local en el 8000, configurá `VITE_API_URL=http://localhost:8000/api/v1` en el proceso o en un `frontend/.env.local` no versionado. Si hay errores de conexión, revisá host, CORS y cookies en vez de cambiar el backend.
- Docker Compose levanta los servicios locales. El backend corre `scripts/start.sh`, que aplica las migraciones (`alembic upgrade head`) y arranca uvicorn.
- No uses `docker compose down -v` para QA de rutina: borra los datos. Los cambios de esquema se aplican con migraciones. `down -v` queda solo para el reinicio único documentado en el README.
- Si el contenedor del frontend tiene dependencias viejas, usá la renovación del volumen anónimo que explica el README (`--renew-anon-volumes`). No borra la base.

## Pantallas ya implementadas a partir de wireframes

Login y registro siguen sus wireframes; sus decisiones están en `docs/ui-decisions.md`. Para revisarlas o extenderlas, tené en cuenta:

- No muestres ejemplos de error ni anotaciones del prototipo como contenido inicial. Los errores de credenciales no dicen cuál de los datos falló.
- No hay ruta ni endpoint de recuperación de contraseña. No crees un enlace falso; señalá la falta.
- `/privacidad` es privada: el aviso público se lee en la landing, en el login (desplegable) y en el registro, antes de la casilla.
- No hay agenda implementada. El texto tiene que ser fiel a las funciones que existen.
=======

`App.tsx` envuelve rutas con `AuthProvider` y `MainLayout`; `/` y rutas desconocidas redirigen a login. No inventar rutas de agenda, cuidadores, stock o resumen porque hay carpetas con `archivo.txt`.

## Componentes y contratos importantes

- `components/ui/Button.tsx`: variantes primary/secondary y `asChild` con Slot. Evitar botones o enlaces anidados.
- `components/ui/TextField.tsx`: input controlado, Label, IDs, hint/error asociados, foco y mostrar/ocultar contraseña ya implementado. Al inicio marca todos los campos como required; si se necesitan opcionales, ampliar ese contrato explícitamente.
- `components/ui/Alert.tsx`: icono + texto por tono; la página administra anuncios live. Evitar dobles anuncios agregando alert y aria-live indiscriminadamente.
- `components/ui/ConsentCheckbox.tsx`: preservar semántica y condiciones.
- `MainLayout.tsx`: título de documento, skip link, live region de navegación, navegación autenticada y pie con límites del producto. Su contenedor max-width/header/footer iniciales pueden interferir con una pantalla split de ancho completo.
- `ProtectedRoute.tsx`: restaurando, sin sesión y autenticado. Preservar esa secuencia al cambiar layout.
- `context/AuthProvider.tsx`, `services/accessTokenStore.ts`, `services/api.ts`: tokens en memoria, refresh, logout, interceptor y cookies con credenciales. No simplificar su comportamiento al renovar UI.
- `hooks/useLoginForm.ts`, `useRegisterForm.ts`, hooks de tratamientos/horarios: validación y envío. Leer consumidores y tests antes de cambiar firmas.
- `services/*Service.ts`, `types/`: preservar payloads, errores y contratos. Hay convenciones de token diferentes entre servicios; no unificarlas como parte de un cambio visual sin necesidad.

## Arranque

`npm run dev` desde frontend inicia Vite en 5173. `services/api.ts` usa `VITE_API_URL` o `/api/v1`; `vite.config.ts` inicial no define proxy. Para backend local en 8000 usar `VITE_API_URL=http://localhost:8000/api/v1` en el proceso o `.env.local` no versionado. Confirmar host/CORS/cookies en vez de cambiar backend si hay errores de conexión.

Docker Compose existente permite levantar los servicios locales. No usar `docker compose down -v`: elimina datos y no es necesario para QA visual. Si frontend Docker tiene dependencias antiguas, leer la solución de renovación de volumen anónimo del README sin eliminar el volumen PostgreSQL.

## Primera referencia: login

Imagen disponible en `docs/wireframes/login-desktop.jpeg`. Es referencia visual, no especificación completa.

- Mantener el formulario real y sus estados: restauración, envío, errores, sesión iniciada y logout.
- No mostrar permanentemente la tarjeta roja de ejemplo ni las anotaciones del prototipo. Usar los errores reales con mensajes que no indiquen qué credencial falló.
- No precargar correo/contraseña de la captura en producción.
- `TextField` ya ofrece mostrar contraseña; conservarlo aunque la imagen no lo tenga.
- `/registro` existe. No hay ruta ni endpoint de recuperación de contraseña en la implementación inicial: señalar la falta, proponer omitir temporalmente esa acción o mostrar indisponibilidad clara y consultar si cambia el flujo; nunca crear un enlace falso.
- El aviso público se obtiene mediante `services/consentService.ts` (`/consent/notice`) y hay un componente `PrivacyNotice.tsx`; `/privacidad` administra consentimiento y redirige a login sin sesión. No enlazar esa ruta como política pública desde login. Proponer una presentación pública del aviso existente y consultar si cambia el flujo; no presentarlo como política completa sin evidencia ni inventar promesas legales.
- La imagen menciona agenda y registros, pero no hay ruta de agenda implementada. Señalar esa diferencia y proponer copy fiel a las funciones existentes antes de cambiar contenido importante.
- El ZIP inicial no contiene logo: `src/assets/` solo tiene un placeholder. Solicitar el asset real para completar la identidad; continuar estructura y estados sin inventarlo.
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)

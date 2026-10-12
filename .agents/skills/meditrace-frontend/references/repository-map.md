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
| `/medicamentos` | `features/medications/MedicationPage.tsx` | Protegida |
| `/tratamientos` | `features/treatments/TreatmentListPage.tsx` | Protegida |
| `/tratamientos/nuevo` | `features/treatments/TreatmentPage.tsx` | Protegida |
| `/tratamientos/:id` | `features/treatments/TreatmentDetailPage.tsx` | Protegida |
| `/tratamientos/:treatmentId/horarios` | `features/treatments/SchedulePage.tsx` | Protegida |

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

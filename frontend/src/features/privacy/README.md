# Configuración y privacidad

`/privacidad` toma como referencia `docs/wireframes/Configuración, recordatorios y privacidad.png`. Comparte `AgendaShell` con agenda y lista de tratamientos, con Privacidad y consentimiento como sección activa. Se preservan `ProtectedRoute`, sesión, cierre de sesión, título de documento, anuncio de navegación y salto al contenido. El contenido principal también admite foco al entrar directamente.

## Composición y comportamiento

El consentimiento aparece primero, junto a las condiciones **vigentes** consultadas por `GET /consent/notice`. Estas se despliegan inicialmente cuando falta consentimiento o hace falta aceptar una versión nueva. No se presenta el aviso actual como una copia de una versión histórica aceptada: el contrato no ofrece consulta de avisos por versión.

Se conservan las consultas de estado e historial, aceptación, revocación, motivo opcional de hasta 255 caracteres, consecuencias y opciones del servidor. Abrir la revocación enfoca su título; Cancelar y Escape descartan el motivo y devuelven el foco. Un rechazo enfoca el aviso de error. La aceptación enfoca el estado actualizado y la revocación sus consecuencias. La recarga posterior ocurre sin desmontar el resultado.

Las condiciones y el historial tienen carga, error y reintento propios: un fallo de estas consultas no impide mostrar el estado de consentimiento. Una revocación exitosa actualiza inmediatamente el estado con la fecha confirmada por la API y el motivo enviado, incluso si falla la recarga posterior. Si el historial no se puede actualizar, se informa que puede estar desactualizado y se ofrece reintentar solo esa consulta. El historial conserva su tabla, con una región nombrada y accesible con Tab y flechas cuando necesita desplazamiento horizontal. El ancho interno mínimo evita partir los rótulos en celular; el contenedor posiciona también el caption oculto para que no desborde la página.

Con 48 rem de ancho de contenido las tarjetas se presentan en dos columnas; con menos espacio se apilan en orden de lectura. Se reutilizan logo y tokens existentes, sin dependencias nuevas. Los ejemplos del wireframe, nombre ficticio, fecha fija y anotaciones de implementación no se muestran como datos de la cuenta.

## Preferencias de lectura (alcance global)

`ReadingPreferences.tsx` ofrece texto al 100%, 150% o 200% y contraste reforzado. Solo se aplican al pulsar Guardar preferencias. `utils/readingPreferences.ts` valida el almacenamiento y guarda únicamente tamaño y contraste en `meditrace.reading.preferences`, sin sesión, identidad ni datos de salud. `main.tsx` restaura los ajustes antes de montar React.

La persistencia corresponde a este navegador, no a la cuenta ni a otros dispositivos. Si el navegador bloquea el almacenamiento, la selección se aplica a la visita actual y se informa ese límite; volver a la pantalla conserva el ajuste aplicado. No se solicita a la API guardar preferencias. No se sincronizan cambios entre pestañas que ya están abiertas.

El contraste modifica los tokens semánticos y los colores oscuros de las utilidades slate/blue todavía usadas por pantallas anteriores. La tipografía cambia la escala de rem sin impedir el zoom propio del navegador. Para el reflow se permite cortar palabras que exceden su contenedor; Button limita su ancho y Alert y ConsentCheckbox permiten que su texto se reduzca dentro de filas flex. Estos ajustes afectan también acceso, registro, medicamentos, tratamientos y horarios, conservando sus contratos y acciones.

## Integraciones pendientes

| Función de la imagen | Evidencia actual | Resultado visible |
| --- | --- | --- |
| Web Push, correo de respaldo y espera para alertar al cuidador | `backend/app/services/notifications.py` es un placeholder; `backend/app/api/v1/api.py` no registra estos routers. | Tarjeta En progreso; sin pedir permiso, ingresar un correo ni aparentar guardar ajustes. |
| Exportación | No existe servicio frontend ni endpoint de exportación en los routers actuales. | Tarjeta En progreso; sin descarga o solicitud ficticia. |
| Eliminación de cuenta | `backend/app/core/privacy.py` declara `ACCOUNT_DELETION_AVAILABLE = False`; no hay endpoint de eliminación de cuenta. | Tarjeta En progreso; sin confirmación destructiva. Se aclara que revocar no elimina la cuenta. |
| Consulta de actividad de la cuenta | `backend/app/models/audit.py` registra acciones reales y `GET /auth/me/activity` permite consultarlas; falta conectar su pantalla en el frontend. `/consent/history` devuelve exclusivamente decisiones de consentimiento. | Se conserva Historial de decisiones y se aclara que la consulta de actividad desde esta pantalla todavía no está disponible. |
| Condiciones aceptadas de una versión anterior | `/consent/notice` solo devuelve el aviso vigente; el historial almacena el identificador de versión. | Enlace desplegable a las condiciones vigentes, sin inventar archivos o texto histórico. |
| Política de conservación separada | No hay recurso independiente en el contrato de privacidad. | Se mantienen las consecuencias y opciones que provee el aviso de la API, sin agregar un enlace inexistente. |

No se modificó backend ni infraestructura. Hace falta implementar y conectar los contratos respectivos para habilitar estas funciones.

## Verificación — 13 de octubre de 2026

Pasan typecheck, ESLint, build y 385 tests en 27 archivos. Los nuevos tests verifican aplicación solo al guardar, restauración, retorno al tamaño estándar, rechazo de valores inválidos, almacenamiento bloqueado, condiciones consultables ante un error de consentimiento y ausencia de acciones ficticias. Se mantienen los tests de consecuencias, payloads, aceptación, revocación, motivo, errores, sesión, foco, Escape y acceso al historial.

Chromium headless, frontend real con respuestas sintéticas de API aisladas: 1440×2754 (tamaño del wireframe), 1440×900, 768×1024, 390×844, 320×740 y 844×390. Se verificaron condiciones vigentes y versión anterior, estado revocado, éxito, errores/reintentos de estado y aviso, rechazo de revocación, historial vacío, foco y teclado, persistencia real de lectura tras recarga, texto al 150% y 200%, contraste reforzado, zoom CSS al 200% y movimiento reducido. Regresiones de agenda, tratamientos, medicamentos, alta, detalle, horarios, landing, login y registro, incluidas rutas privadas sin sesión. Treinta y dos auditorías axe sin infracciones, sin desbordamiento general ni errores JavaScript. Las capturas usan exclusivamente datos sintéticos y se guardan fuera de Git.

Contrastes sólidos medidos: texto secundario/surface 6,26:1; foco/landing-soft 5,30:1; borde de control/surface 3,53:1. Con contraste reforzado, texto secundario/surface 11,54:1 y borde/surface 7,17:1. No se probó con lector de pantalla, dispositivos físicos ni zoom nativo del navegador; axe no certifica cumplimiento WCAG completo.

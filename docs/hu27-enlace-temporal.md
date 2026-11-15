# HU27 — Compartir resumen mediante enlace temporal

Historia SCRUM-28. Implementación local en
`feature/HU27-compartir-resumen-mediante-enlace-temporal`, pendiente de revisión,
CI remota y despliegue. El estado de publicación y CI se consulta en el PR.
No se modificó Jira.

## Recorrido

1. Generar un resumen con HU26 y abrir su versión guardada.
2. Abrir «Crear enlace temporal» dentro de «Compartir esta versión».
3. Elegir entre 1 y 72 horas enteras; el valor inicial es 24.
4. Crear el enlace y copiarlo, o indicar un email y confirmar el envío.
5. La persona que recibe el enlace abre una página pública de solo lectura,
   sin iniciar sesión. Solo ve el contenido de esa versión inmutable.

Crear no envía correos. El email contiene el enlace y su vencimiento, sin nombre,
medicamentos, contenido del resumen ni adjuntos. Requiere la configuración SMTP
existente (`SMTP_*` y `MAIL_FROM`). Sin configuración se permite copiar el enlace
y se explica la indisponibilidad. Un fallo de envío conserva el mismo enlace.

La URL completa se devuelve únicamente al crear y se conserva en memoria en esa
pantalla. No se guarda en localStorage ni se recupera del servidor: se pide copiar
antes de salir. Crear otro enlace no invalida los anteriores. Revocar enlaces
individualmente corresponde a HU28; consultar sus accesos, a HU29.

## Contrato y seguridad

- `POST /summaries/{id}/share-links`: autenticación, pertenencia y consentimiento
  vigente; recibe `expires_in_hours` (entero estricto de 1 a 72). Devuelve id,
  creación, vencimiento, URL completa y disponibilidad del correo.
- `POST /summary-share-links/{id}/email`: autenticación, pertenencia,
  consentimiento, token correcto y enlace vigente; recibe `token` y `recipient`.
  Devuelve `sent: true` cuando SMTP acepta el mensaje; no certifica su entrega.
  No conserva el destinatario.
- `POST /shared-summaries/open`: lectura pública mediante `token` en el cuerpo,
  con vencimiento validado en el servidor. Devuelve snapshot, versión y fechas
  de generación, expiración y acceso; sin selección, ids de cuenta/resumen ni
  credenciales. El público no tiene endpoint de modificación.
- Se generan 32 bytes aleatorios con `secrets.token_urlsafe`; se guarda solo
  SHA-256 con índice único. No se usan UUIDs como credencial.
- La URL usa `/resumen-compartido#TOKEN`: el fragmento no llega al servidor web
  ni a sus logs. El token viaja por POST, fuera de rutas y consultas HTTP.
  Respuestas con `Cache-Control: no-store`, `Referrer-Policy: no-referrer` y
  exclusión de indexación. La página agrega metadatos equivalentes y usa un
  cliente HTTP sin interceptores de sesión.
- Enlace desconocido o vencido: mismo 404 sin contenido. A partir de `expires_at`
  no permite leer. Tampoco permite leer con cuenta inactiva, borrada o sin
  consentimiento vigente. Reaceptar permite leer si el enlace aún no venció.
- Límites en memoria: 20 creaciones por hora por cuenta, 5 correos cada 10 minutos
  por cuenta y 60 intentos de lectura por minuto por dirección de origen.
  El limitador existente no persiste esa dirección.
- La pantalla pública retira el contenido al alcanzar el plazo informado por
  el servidor. No puede retirar copias que alguien haya hecho previamente.

Quien tenga el enlace puede leerlo: no se verifica su identidad ni se exige que
sea titular del email de destino. Compartir es una decisión explícita.

## Persistencia e integración con HU31

Migración `0023_summary_share_links_and_access_records.py`, generada con Alembic
y revisada. Agrega `summary_share_links` (resumen, huella única y fechas, con
`expires_at > created_at`) y `summary_share_accesses` (enlace y fecha/hora).
La restricción de 72 horas se aplica en la validación de creación de la API.

Se registra cada lectura pública autorizada aceptada por la API, sin IP,
identidad, email, user agent o token. Cuenta peticiones, no personas únicas.
Las lecturas privadas de HU26 no cuentan como accesos al enlace. StrictMode
reutiliza la petición en curso para no duplicar registros al repetir efectos.

Auditoría: `summary_link_created` y `summary_link_emailed`, solo códigos e ids.
Los accesos viven en su propia tabla, preparada para HU29, sin edición pública.
El registro del acceso se confirma antes de devolver el contenido.

El borrado de cuenta elimina enlaces, accesos y sus referencias de auditoría.
Todos los endpoints usan `get_db` y participan del gate de HU31, que cubre también
el envío SMTP. El snapshot no cambia ni incluye datos fuera de lo seleccionado.

## Criterios de aceptación y evidencia

| Criterio | Evidencia |
|---|---|
| Enlace único | Generación criptográfica, huella única y prueba de enlaces distintos |
| Expiración configurable, máximo 72 horas | Límites inválidos parametrizados e instante exacto de vencimiento |
| Envío por email | Endpoint y formulario con envío explícito, disponibilidad y reintento |
| Correo contiene solo enlace | MIME texto/HTML con URL, sin nombre del resumen ni adjuntos |
| Acceso de solo lectura | Snapshot inmutable, sin endpoint público de modificación; payload extra rechazado |
| Registra accesos | Filas por lectura autorizada y limpieza al borrar la cuenta |

Backend: `tests/integration/test_summary_shares_api.py`, migraciones y borrado.
Frontend: `tests/SummarySharing.test.tsx` y regresiones de HU26. Cubren payloads,
validación, copia, SMTP, foco, Escape, consentimiento, StrictMode, exclusión de
secciones, reintento, expiración en pantalla y axe.

## Verificación local — 13/11/2026

- SQLite final: 1116 pruebas aprobadas, 29 omitidas; 220,77 segundos.
- PostgreSQL 15 aislado: 33 pruebas de enlaces, migraciones y coordinación del
  borrado aprobadas; 57,79 segundos. No se ejecutó la suite PostgreSQL completa.
- Ruff y `git diff --check` aprobados. Migración verificada en ambos motores.
- Frontend final: 900 pruebas aprobadas, sin fallos ni omitidas, con las versiones
  del lockfile. TypeScript, ESLint y build aprobados.
- `alembic check` en PostgreSQL no detecta diferencias. Se prueba también que un
  snapshot corrupto no expone sus valores en logs ni registra un acceso exitoso.
- Se hizo determinista el test preexistente de consentimiento «later grant»,
  dando fechas distintas a sus tres eventos en vez de depender del reloj real.
  Se preservan todas sus assertions; no se cambió el servicio de consentimiento.
- API/PostgreSQL aislados: smoke HTTP aprobado de creación, límite de 72 horas,
  lectura sin sesión, snapshot, no-store y rechazo de modificación/token inválido.
  Los correos se probaron con un transporte sintético, sin envíos externos.
- La revisión visual quedó bloqueada: el control de Windows se detuvo al no
  poder verificar la URL del navegador. No se afirma QA visual, capturas,
  teclado manual, responsive, zoom al 200%, movimiento reducido, dispositivos
  físicos ni lector de pantalla. Teclado/foco y axe fueron verificados en jsdom.

Pendientes: revisión humana, CI remota, QA manual y despliegue de prueba.
Axe no certifica por sí solo cumplimiento WCAG.

## Reproducción y controles manuales pendientes

Ejecutar `docker compose up --build`: aplica 0023 antes de arrancar la API.
En Resúmenes, generar una versión, abrirla y usar «Crear enlace temporal».
Probar duración inválida, creación válida, copia, Escape y retorno de foco.
Abrir la URL copiada en una ventana sin sesión y comprobar versión, secciones
incluidas y ausencia de controles de edición. Cambiar los datos de origen y
comprobar que el resumen compartido conserva su contenido.

Para correo, configurar el SMTP existente y `FRONTEND_URL`: en un despliegue debe
ser la URL accesible del frontend, con HTTPS. El valor localhost de desarrollo
solo sirve en el mismo equipo. Revisar texto/HTML del correo con datos sintéticos,
sin adjuntos y con un enlace al mismo resumen. No probar con información real.

Completar la revisión visual en 1440×900, 768×1024, 390×844 y 320 px, teclado,
zoom nativo y texto al 200%, movimiento reducido y contraste. Los tests de backend
simulan el reloj para verificar el límite exacto de expiración sin esperar 72 h.

`npm ci` se ejecutó para alinear el entorno con el lockfile, sin modificar
dependencias versionadas. Su auditoría informó 11 avisos en el árbol existente
(9 moderados y 2 altos; `follow-redirects` y `zod` transitivos). No se ejecutó
`audit fix` ni se actualizaron dependencias fuera del alcance de HU27.

## Corrección del arranque Docker — 14/11/2026

El volumen existente de `node_modules` conservaba React 18.3.1 y Lucide 0.292.0,
aunque el lockfile requiere React 19.3.1 y Lucide 1.63.0. `CircleCheck`, importado
por `SummarySections`, no existía en esa versión de Lucide e impedía cargar el
módulo de Resúmenes. Reconstruir la imagen por sí solo no reemplazaba el volumen.

El arranque del frontend ahora verifica la huella de `package.json` y
`package-lock.json` y ejecuta `npm ci` si el volumen no corresponde. El Dockerfile
guarda la huella en las instalaciones nuevas. Se actualizó solo el contenedor
frontend, conservando la base y los registros.

Verificación dentro del contenedor: versiones iguales al lockfile, `CircleCheck`
disponible, sintaxis del script y Compose válidos, build aprobado y 28 pruebas
de preparación, detalle y compartir resumen aprobadas. Un segundo reinicio no
reinstaló dependencias; el módulo `SummarySections` responde HTTP 200. Se requiere
recargar el navegador para descartar los módulos optimizados anteriores.

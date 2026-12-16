# Despliegue de demostración en Render

MediTrace se puede desplegar en el plan gratuito de [Render](https://render.com) para que la app se pueda usar desde un link, por ejemplo en el coloquio. La configuración está en [`render.yaml`](../render.yaml) (un Blueprint) y crea tres recursos:

| Recurso | Tipo | Qué hace |
| --- | --- | --- |
| `meditrace-cetec` | Sitio estático | Sirve el build de Vite en `https://meditrace-cetec.onrender.com` y reenvía `/api/*` al backend. |
| `meditrace-cetec-api` | Web service (Docker) | Construye `backend/Dockerfile`: aplica las migraciones, carga el catálogo si la base está vacía y arranca la API. |
| `meditrace-db` | PostgreSQL 15 | La base de datos. |

Es un despliegue de demostración, con datos sintéticos. No es un entorno de producción: ver [Límites del plan gratuito](#límites-del-plan-gratuito).

## Por qué la API pasa por el sitio estático

La app y la API quedan bajo el mismo dominio. El navegador llama a `/api/v1` (`VITE_API_URL=/api/v1`) y el sitio estático reenvía esos pedidos a `meditrace-cetec-api`.

Los subdominios de `onrender.com` cuentan como sitios distintos para el navegador, porque `onrender.com` está en la Public Suffix List. Con la API en otro subdominio, la cookie de refresh (`SameSite=strict`) no viajaría, y la sesión se perdería al recargar la página. Con el reenvío la cookie es de primera parte, igual que en local, y no hace falta tocar la configuración de la sesión.

## Crear el despliegue

Lo hace una sola persona, la dueña del repositorio en GitHub.

1. Creá una cuenta en Render entrando con GitHub y dale acceso al repositorio `MediTrace`.
2. En el panel, elegí **New → Blueprint**, seleccioná el repositorio y la rama (`main`, o la rama del despliegue si todavía no se mergeó). Render lee `render.yaml` y muestra los tres recursos.
3. Render pide las variables marcadas con `sync: false`. Para que funcionen los recordatorios, completalas con los mismos valores del `.env` local (ver [Recordatorios en el README](../README.md#pasos)): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `SMTP_HOST`, `SMTP_USERNAME`, `SMTP_PASSWORD` y `MAIL_FROM`. Si las dejás vacías, la app funciona igual y muestra esos canales como no disponibles.
4. Confirmá con **Apply**. El primer build del backend tarda unos minutos (instala Tesseract y las dependencias). `SECRET_KEY` la genera Render y no aparece en el repositorio.
5. Cuando los tres recursos estén en verde, abrí `https://meditrace-cetec.onrender.com`.

### Si Render cambia los nombres

Los subdominios de `onrender.com` son compartidos entre todos los usuarios de Render. Por eso los servicios se llaman `meditrace-cetec` y `meditrace-cetec-api`: `meditrace` y `meditrace-api` ya eran de otras cuentas, y con esos nombres el reenvío de `/api/*` habría mandado los inicios de sesión a un servidor ajeno.

Si `meditrace-cetec` o `meditrace-cetec-api` ya están tomados, Render agrega un sufijo (por ejemplo `meditrace-cetec-api-x1y2`). En ese caso, corregí las URLs:

- En `meditrace-cetec-api` → **Environment**: `FRONTEND_URL` y `CORS_ORIGINS` con la URL real del sitio.
- En `meditrace-cetec` → **Redirects/Rewrites**: el destino de `/api/*` con la URL real de la API.

Conviene hacer el mismo cambio en `render.yaml` para que el Blueprint no lo vuelva a pisar. Antes de aplicar, confirmá que el destino del reenvío de `/api/*` sea la API de este despliegue y no otro servicio.

## Cargar los datos de la demo

En el plan gratuito no hay consola en el servidor, así que [`demo_seed.py`](../backend/scripts/demo_seed.py) se corre desde una computadora del equipo, contra la base y la API de Render:

1. En `meditrace-db` → **Connect**, copiá la **External Database URL** y agregale `?ssl=require` al final.
2. Con el repositorio clonado y Docker andando:

   ```bash
   docker compose run --rm --no-deps \
       -e DATABASE_URL='postgresql://…?ssl=require' \
       -e DEMO_API_URL=https://meditrace-cetec-api.onrender.com/api/v1 \
       backend python /app/scripts/demo_seed.py --reset
   ```

El script crea las cuentas con la API real y después corre las fechas hacia atrás en la base, así que necesita las dos URLs. Igual que en local, hay que correrlo **el mismo día de la demo**: la agenda de hoy y las alertas dependen de la fecha. La URL externa de la base tiene la contraseña: no la pegues en el repositorio ni en el chat.

## Antes de mostrarla

El backend gratuito se duerme después de 15 minutos sin pedidos y tarda alrededor de un minuto en despertar. Unos minutos antes de la demo:

1. Abrí `https://meditrace-cetec-api.onrender.com/api/v1/consent/notice` y esperá a que responda.
2. Abrí la app e iniciá sesión con la cuenta de la demo.

Mientras alguien la use, no se vuelve a dormir.

## Límites del plan gratuito

- **El backend se duerme.** Mientras duerme no corren las tareas programadas: no salen recordatorios, alertas al cuidador ni avisos de stock. Al despertar, los recordatorios atrasados más de `REMINDER_GRACE_MINUTES` (30) ya no se mandan.
- **La base gratuita vence a los 30 días** de creada y Render la borra si no se pasa a un plan pago. Para el coloquio alcanza; si hace falta más tiempo, se crea de nuevo y se vuelve a cargar la demo.
- **Sin consola ni tareas previas al deploy.** Las migraciones corren al arrancar el contenedor (`scripts/start.sh`), igual que en local.
- **Límites de intentos.** Cuentan por IP: uvicorn toma la dirección real del encabezado `X-Forwarded-For` que agrega el proxy de Render (`FORWARDED_ALLOW_IPS=*`). Ese encabezado lo puede mandar el cliente, así que el límite por IP es orientativo; el límite por cuenta del inicio de sesión no depende de eso.
- **Una sola instancia, 512 MB.** Alcanza para la demo. La lectura de fotos (HU32) es la tarea más pesada.

## Qué se cambió en el código para desplegar

- `DATABASE_URL` acepta la URL que entrega Render (`postgresql://…`) y le agrega el driver `asyncpg` (`app/core/config.py`).
- `scripts/start.sh` escucha en el puerto de la variable `PORT` si existe; si no, en el 8000 de siempre.
- `demo_seed.py` toma la URL de la API de `DEMO_API_URL`; sin la variable, sigue usando la local.

Docker Compose y el desarrollo local no cambian.

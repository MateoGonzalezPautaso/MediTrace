# MediTrace 💊

Plataforma accesible y trazable para la gestión cotidiana de tratamientos farmacológicos, control de stock y acompañamiento con permisos granulares.

Proyecto del Grupo 05 para la materia Gestión del Desarrollo de Sistemas Informáticos.

## Tecnologías

- **Backend:** Python 3.11 + FastAPI.
- **Base de datos:** PostgreSQL 15 + SQLAlchemy 2.1 async (asyncpg). El esquema lo manejan las migraciones de Alembic: al arrancar, el contenedor del backend aplica las pendientes (`alembic upgrade head`).
- **Frontend:** React 19 + TypeScript 5 (estricto) + Vite 8 + Tailwind CSS 4. De Radix UI se usan solo los primitives instalados (`Label` y `Slot`).
- **Contenedores:** Docker con Compose v2.

## Cómo correr el proyecto

### Requisitos

- Docker con Compose v2 (Docker Desktop o Docker Engine con el plugin `docker compose`). El servicio tiene que estar corriendo.
- Para correr los checks fuera de Docker (opcional): Python 3.11 y Node 22.22.2 o superior dentro de la rama 22 (es la versión de `frontend/Dockerfile`; algunas dependencias de desarrollo la exigen).

### Pasos

1. Cloná el repositorio y entrá en la carpeta:

   ```bash
   git clone https://github.com/MateoGonzalezPautaso/MediTrace.git
   cd MediTrace
   ```

2. (Opcional en desarrollo) Copiá las variables de ejemplo:

   ```bash
   cp .env.example .env
   ```

   Compose funciona sin `.env`: todas las variables de desarrollo ya están en `docker-compose.yml`. Del `.env` de la raíz toma `SECRET_KEY` y las variables de recordatorios (`FRONTEND_URL`, `VAPID_*`, `SMTP_*` y `MAIL_FROM`); el resto se lista como referencia. Si vas a correr el backend sin Docker, usá `backend/.env.example` → `backend/.env`.

   **Recordatorios (HU11).** Para que salgan las notificaciones del navegador y los correos, completá en ese `.env` las variables de la sección «Recordatorios» de `.env.example`:

   - `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`: generalas una vez con `cd backend && python scripts/generate_vapid_keys.py` (necesita las dependencias del backend instaladas) o, con los contenedores levantados, con `docker compose exec backend python scripts/generate_vapid_keys.py`. Cambiarlas obliga a reactivar las notificaciones en cada navegador.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY`, `SMTP_USERNAME`, `SMTP_PASSWORD` y `MAIL_FROM`: los datos de tu servidor de correo. Con Gmail: `smtp.gmail.com`, `587`, `starttls`, tu cuenta y una contraseña de aplicación de Google.

   Sin esas variables la app funciona igual y la pantalla de configuración muestra esos canales como no disponibles. Nunca las subas al repositorio.

   `ENVIRONMENT` vale `development` en Compose. Con cualquier otro valor (`production`, `staging`, …) el backend **se niega a arrancar** si `SECRET_KEY` sigue siendo la de ejemplo, si `REFRESH_COOKIE_SECURE` es `false` o si hay `SMTP_HOST` con `SMTP_SECURITY=none`.

3. Levantá el entorno:

   ```bash
   docker compose up --build
   ```

   Con `-d` al final los contenedores corren en segundo plano.

4. Verificá los servicios:

   - **Frontend (React + Vite):** http://localhost:5173
   - **Documentación interactiva de la API (Swagger):** http://localhost:8000/docs
   - **PostgreSQL:** `127.0.0.1:5432` (usuario `postgres`, contraseña `postgrespassword`, base `meditrace_db`).

   Los tres puertos quedan publicados solo en la interfaz local de tu máquina (`127.0.0.1`), no en la red: desde otro dispositivo, como un celular, no se llega a la app.

Las migraciones se aplican solas: después de traer cambios con migraciones nuevas, alcanza con `docker compose up --build`. El contenedor del backend corre `scripts/start.sh`, que ejecuta `alembic upgrade head` y después levanta la API.

El frontend también verifica sus dependencias al arrancar: `scripts/start.sh`
compara `package.json` y `package-lock.json` con la huella guardada en el volumen
de `node_modules`. Si cambian o el volumen es anterior a esta verificación, corre
`npm ci` antes de iniciar Vite. Así un pull no conserva versiones incompatibles
de React o de los íconos aunque el volumen se reutilice.

> [!WARNING]
> **Paso único si tu base de desarrollo es anterior a Alembic.** Si la creaste antes de que el proyecto tuviera migraciones, el backend no arranca hasta hacer una de estas dos cosas:
>
> - **Recomendado:** empezar de cero. Se borran los datos de desarrollo.
>
>   ```bash
>   docker compose down -v
>   docker compose up --build
>   ```
>
> - **Conservar los datos:** marcar la base como migrada sin tocarla. Se usa `run` y no `exec` porque, con una base vieja, el contenedor del backend no llega a arrancar (`alembic upgrade head` choca con las tablas que ya existen):
>
>   ```bash
>   docker compose run --rm backend alembic stamp head
>   docker compose up --build
>   ```
>
>   Solo sirve si la base ya tiene el esquema de los modelos actuales. Los nombres de las restricciones pueden no coincidir con los de las migraciones, y una migración futura que las toque podría fallar.
>
> Después de este paso no hace falta volver a usar `down -v`: los cambios de esquema llegan como migraciones.

### Comandos útiles

- Detener los contenedores:

  ```bash
  docker compose down
  ```

- Detener y borrar los volúmenes (incluida la base de PostgreSQL):

  ```bash
  docker compose down -v
  ```

- Ver los logs del backend en tiempo real:

  ```bash
  docker compose logs -f backend
  ```

- Después de cambiar `package.json` del frontend (dependencias nuevas):

  El frontend usa un volumen anónimo para `/app/node_modules` y Docker Compose **reusa ese volumen** entre recreaciones, así que las dependencias nuevas quedan tapadas por las viejas y el contenedor de Vite falla con `Cannot find package '...'`. Hay que renovar el volumen:

  ```bash
  docker compose up -d --build --renew-anon-volumes frontend
  ```

  Esto **no** borra la base de datos. Para limpiar todo, `docker compose down -v`.

## Desarrollo y checks

Son los mismos checks que corre la CI (`.github/workflows/ci.yml`) en cada PR a `main`. Corrélos antes de abrir el PR.

| Parte | Check | Comando |
|---|---|---|
| Backend | Lint | `ruff check .` |
| Backend | Tests (SQLite en memoria, no necesitan PostgreSQL) | `pytest` |
| Frontend | Lint (corta también con warnings) | `npm run lint` |
| Frontend | Tipos | `npm run typecheck` |
| Frontend | Tests (incluye auditorías axe) | `npm test` |
| Frontend | Build | `npm run build` |

La CI además aplica las migraciones sobre un SQLite descartable y corre `alembic check`: falla si un modelo cambió sin su migración. En cada PR y en cada push a `main` también corre `alembic check` y toda la suite del backend contra PostgreSQL 15 (job «Backend contra PostgreSQL»), porque SQLite acepta cosas que PostgreSQL rechaza.

Para correr esa misma suite contra PostgreSQL en tu máquina, apuntá `TEST_DATABASE_URL` a una base **vacía y descartable** (los tests crean y borran las tablas), por ejemplo `TEST_DATABASE_URL=postgresql+asyncpg://postgres:postgrespassword@localhost:5432/meditrace_test pytest`. Nunca uses `meditrace_db`.

### Con Docker Compose (con los contenedores levantados)

```bash
docker compose exec backend ruff check .
docker compose exec backend pytest

docker compose exec frontend npm run lint
docker compose exec frontend npm run typecheck
docker compose exec frontend npm test
docker compose exec frontend npm run build
```

### Localmente, sin Docker

Backend, con Python 3.11:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # en Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
ruff check .
pytest
```

Frontend, con Node 22.22.2+ (rama 22):

```bash
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

Para correr el frontend fuera de Docker contra el backend local, copiá `frontend/.env.example` a `frontend/.env.local` (Git lo ignora) y corré `npm run dev`. Sin `VITE_API_URL` el cliente usa `/api/v1` relativo y Vite no tiene proxy, así que las llamadas fallan.

### Migraciones de la base

Si cambiás un modelo del backend, generá la migración, revisala a mano e incluila en el mismo PR:

```bash
docker compose exec backend alembic revision --autogenerate -m "add stock items"
docker compose exec backend alembic upgrade head
```

Un modelo nuevo tiene que importarse en `backend/app/db/all_models.py`, o autogenerate no ve su tabla. El detalle está en [`backend/AGENTS.md`](backend/AGENTS.md#base-de-datos).

### Script de demostración del consentimiento

`backend/scripts/consent_demo.py` recorre el flujo de consentimiento informado contra la API real:

```bash
docker compose exec -T backend python /app/scripts/consent_demo.py
```

Tené en cuenta que **escribe en la base de desarrollo** (crea una cuenta sintética nueva en cada corrida) y que el registro tiene un límite de intentos por IP: correrlo varias veces seguidas puede devolver `429` durante unos minutos.

## Documentación

- [Arquitectura](docs/arquitectura.md): contenedores, capas, sesión, consentimiento y límites de intentos.
- [API](docs/api.md): endpoints, códigos de error y paginación.
- [Modelo de datos](docs/modelo-de-datos.md): tablas actuales y planificadas.
- [Estado de las historias de usuario](docs/estado-historias.md).
- [Despliegue de demostración en Render](docs/despliegue.md): cómo crear el Blueprint, cargar la demo y los límites del plan gratuito.
- [Decisiones de diseño](docs/decisiones/): una por archivo, con el problema, la decisión y su impacto. La primera es la de [HU17 «según necesidad»](docs/decisiones/0001-hu17-segun-necesidad.md).
- [Cómo contribuir](CONTRIBUTING.md): ramas, commits, PR y Definition of Done.
- [Skill de frontend](.agents/skills/meditrace-frontend/README.md) para agentes de código.
- [Reglas de desarrollo](docs/ai-development-rules.md) y [decisiones de UI](docs/ui-decisions.md).
- Instrucciones para agentes de IA: [`AGENTS.md`](AGENTS.md), [`backend/AGENTS.md`](backend/AGENTS.md), [`frontend/AGENTS.md`](frontend/AGENTS.md) y [flujo de trabajo de frontend](docs/ai-frontend-workflow.md).

## Catálogo compartido de medicamentos

El backend incluye las 15.866 presentaciones del CSV del VNM extraído el
15/10/2026. El arranque aplica la migración `0010` y realiza la carga inicial
solo si todavía no hay importaciones. Todas las cuentas pueden buscar desde
Medicamentos y desde el alta o edición de tratamientos; la lista personal
guarda únicamente las selecciones y las cargas manuales.

La validación previa, las actualizaciones y el arranque sin Docker están en
[Catálogo de medicamentos](docs/catalogo-medicamentos.md).

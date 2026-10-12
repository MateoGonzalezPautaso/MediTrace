# MediTrace 💊

Plataforma accesible y trazable para la gestión cotidiana de tratamientos farmacológicos, control de stock y acompañamiento con permisos granulares.

Proyecto del Grupo 05 para la materia Gestión del Desarrollo de Sistemas Informáticos.

## Tecnologías

- **Backend:** Python 3.11 + FastAPI.
- **Base de datos:** PostgreSQL 15 + SQLAlchemy 2.0 async (asyncpg). El esquema se crea con `create_all` al arrancar el backend. Alembic está **planificado (todavía no configurado)**: no hay migraciones.
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS 4. De Radix UI se usan solo los primitives instalados (`Label` y `Slot`).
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

   Compose funciona sin `.env`: todas las variables de desarrollo ya están en `docker-compose.yml`. Del `.env` de la raíz solo toma `SECRET_KEY`; el resto se lista como referencia. Si vas a correr el backend sin Docker, usá `backend/.env.example` → `backend/.env`.

   `ENVIRONMENT` vale `development` en Compose. Con cualquier otro valor (`production`, `staging`, …) el backend **se niega a arrancar** si `SECRET_KEY` sigue siendo la de ejemplo o si `REFRESH_COOKIE_SECURE` es `false`.

3. Levantá el entorno:

   ```bash
   docker compose up --build
   ```

   Con `-d` al final los contenedores corren en segundo plano.

4. Verificá los servicios:

   - **Frontend (React + Vite):** http://localhost:5173
   - **Documentación interactiva de la API (Swagger):** http://localhost:8000/docs
   - **PostgreSQL:** `127.0.0.1:5432` (usuario `postgres`, contraseña `postgrespassword`, base `meditrace_db`). El puerto queda publicado solo en la interfaz local de tu máquina, no en la red.

> [!WARNING]
> **Después de traer cambios en los modelos, recreá la base de desarrollo.** Todavía no hay migraciones: `create_all` crea las tablas que faltan, pero **no modifica las que ya existen**. Por ejemplo, esta versión agregó `deleted_at` a `medications`, una FK compuesta en `treatments` y nuevas restricciones; con una base vieja el backend falla. Para empezar de cero (se borran los datos de desarrollo):
>
> ```bash
> docker compose down -v
> docker compose up --build
> ```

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
- [Cómo contribuir](CONTRIBUTING.md): ramas, commits, PR y Definition of Done.
- [Reglas de desarrollo](docs/ai-development-rules.md) y [decisiones de UI](docs/ui-decisions.md).
- Instrucciones para agentes de IA: [`AGENTS.md`](AGENTS.md), [`backend/AGENTS.md`](backend/AGENTS.md), [`frontend/AGENTS.md`](frontend/AGENTS.md) y [flujo de trabajo de frontend](docs/ai-frontend-workflow.md).

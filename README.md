# MediTrace 💊

Plataforma accesible y trazable para la gestión cotidiana de tratamientos farmacológicos, control de stock y acompañamiento con permisos granulares.

## 🛠️ Tecnologías del Proyecto
- **Backend:** Python 3.11 + FastAPI
- **Base de Datos:** PostgreSQL 15 + SQLAlchemy 2.0 Async (asyncpg) + Alembic
- **Frontend:** React + Vite + Tailwind CSS + Radix UI
- **Contenerización:** Docker & Docker Compose

## 🚀 Cómo Correr el Proyecto
### Requisitos Previos
Tener instalado Docker Desktop y asegurarse de que el servicio esté corriendo.
### Pasos para Ejecutar

1. #### Clonar el repositorio y situarse en la raíz:

``` bash
cd meditrace
```

2. #### Levantar el entorno con Docker Compose:

``` bash
docker compose up --build
```
*(Agregando `-d` al final se corren los contenedores en segundo plano).*

3. #### Verificar los servicios:

- **Frontend (React + Vite):** http://localhost:5173
- **Documentación Interactiva (Swagger):** http://localhost:8000/docs
- **Base de Datos PostgreSQL:** Conexión en `localhost:5432` (Usuario: `postgres`, Password: `postgrespassword`, BD: `meditrace_db`).

### 🛑 Comandos Útiles

- #### Detener los contenedores:

``` bash
docker compose down
```

- #### Detener y borrar los volúmenes de datos de PostgreSQL:

``` bash
docker compose down -v
```

- #### Ver logs del Backend en tiempo real:

``` bash
docker compose logs -f backend
```

- #### Después de cambiar `package.json` del frontend (deps nuevas):

El frontend usa un volumen anónimo para `/app/node_modules` y Docker Compose **reusa ese volumen** entre recreaciones, así que las dependencias nuevas quedan tapadas por las viejas y el container de Vite crashea con `Cannot find package '...'`. Hay que renovar el volumen:

``` bash
docker compose up -d --build --renew-anon-volumes frontend
```

> Esto **no** borra la base de datos. Para limpiar todo, `docker compose down -v`.

- #### Correr los tests:

``` bash
docker compose exec backend pytest -v
docker compose exec frontend npm test
```
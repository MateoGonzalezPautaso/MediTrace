from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="MediTrace API",
    description="API para la gestión y seguimiento de tratamientos farmacológicos",
    version="1.0.0"
)

# Configuración de CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # En producción se especifica el dominio del frontend
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/", tags=["Healthcheck"])
async def root():
    return {
        "status": "ok",
        "app": "MediTrace API",
        "version": "1.0.0"
    }

@app.get("/api/v1/health", tags=["Healthcheck"])
async def health_check():
    return {
        "status": "healthy",
        "database": "connected"
    }
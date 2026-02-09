from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from app.core.config import HOST, PORT, CORS_ORIGINS
from app.core.database import init_db, close_db
from app.services.file_service import init_directories
from app.api.routes import health, project, companies, settings, sectors, pdfs, pipeline, knowledge, export, funding, combined_export, assistant
from app.services.knowledge_service import knowledge_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    init_directories()
    await init_db()
    await knowledge_service.initialize()
    yield
    # Shutdown
    await close_db()


app = FastAPI(
    title="PDForce API",
    description="Extract financial data from Swedish annual reports (årsredovisningar)",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — critical for frontend-backend communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(health.router, prefix="/api/v1", tags=["health"])
app.include_router(project.router, prefix="/api/v1", tags=["project"])
app.include_router(companies.router, prefix="/api/v1", tags=["companies"])
app.include_router(settings.router, prefix="/api/v1", tags=["settings"])
app.include_router(sectors.router, prefix="/api/v1", tags=["sectors"])
app.include_router(pdfs.router, prefix="/api/v1", tags=["pdfs"])
app.include_router(pipeline.router, prefix="/api/v1", tags=["pipeline"])
app.include_router(knowledge.router, prefix="/api/v1", tags=["knowledge-base"])
app.include_router(export.router, prefix="/api/v1", tags=["export"])
app.include_router(funding.router, prefix="/api/v1", tags=["funding"])
app.include_router(combined_export.router, prefix="/api/v1", tags=["combined-export"])
app.include_router(assistant.router, prefix="/api/v1", tags=["assistant"])


# Serve frontend static files (single-service deployment)
# In Docker: backend/ is /app, frontend build is copied to /app/frontend_dist
# In local dev: frontend/dist sits next to backend/ in the repo root
FRONTEND_DIST = Path(__file__).parent.parent / "frontend_dist"
if not FRONTEND_DIST.exists():
    FRONTEND_DIST = Path(__file__).parent.parent.parent / "frontend" / "dist"

if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="frontend-assets")

    @app.get("/favicon.ico")
    async def favicon():
        favicon_path = FRONTEND_DIST / "favicon.ico"
        if favicon_path.exists():
            return FileResponse(favicon_path)

    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("ws/"):
            return
        file_path = FRONTEND_DIST / full_path
        if file_path.exists() and file_path.is_file():
            return FileResponse(file_path)
        return FileResponse(FRONTEND_DIST / "index.html")


if __name__ == "__main__":
    uvicorn.run("app.main:app", host=HOST, port=int(PORT), reload=True)

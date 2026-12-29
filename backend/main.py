"""
PathForge API entry point.

Run from the backend folder:
    uvicorn main:app --reload
"""

import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from core import config, data_store
from core.exceptions import PathForgeError
from routers.agents import router as agents_router
from routers.analysis import router as analysis_router
from routers.job_hunter import router as job_hunter_router
from routers.progress import router as progress_router
from routers.resume import router as resume_router

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")



@asynccontextmanager
async def lifespan(_: FastAPI):
    if config.WARMUP_MODELS:
        from services.embedding_service import semantic_available

        threading.Thread(target=semantic_available, name="warmup", daemon=True).start()
    if config.WARMUP_JOB_BOARDS:
        # Read the company job boards in the background, so the first job search is quick.
        from routers.job_hunter import get_job_hunter

        def warm_boards():
            for source in get_job_hunter().discovery.sources:
                if hasattr(source, "warm"):
                    source.warm()

        threading.Thread(target=warm_boards, name="warm-job-boards", daemon=True).start()
    yield


app = FastAPI(
    lifespan=lifespan,
    title="PathForge API",
    description="Career intelligence, skill-gap analysis, role matching, learning roadmaps and career resilience.",
    version="0.4.0",
)

# The Vite dev server (localhost:5173) is a different origin from the API,
# so the browser needs CORS headers before it will accept API responses.
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.FRONTEND_ORIGINS,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)


@app.exception_handler(PathForgeError)
def pathforge_error_handler(_: Request, exc: PathForgeError):
    # Same {"detail": ...} shape FastAPI uses for HTTPException.
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


app.include_router(analysis_router)
app.include_router(resume_router)
app.include_router(agents_router)
app.include_router(job_hunter_router)
app.include_router(progress_router)


@app.get("/")
def home():
    return {"project": "PathForge", "status": "running", "version": app.version}


@app.get("/health")
def health_check():
    return {"status": "healthy"}


@app.get("/roles")
def get_roles():
    roles = data_store.list_roles()
    return {"count": len(roles), "roles": roles}

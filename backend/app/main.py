"""FastAPI application entrypoint."""

from contextlib import asynccontextmanager
from importlib.util import find_spec

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.core.config import (
    APP_DESCRIPTION,
    APP_TITLE,
    APP_VERSION,
    CORS_ALLOWED_HEADERS,
    CORS_ALLOWED_METHODS,
    CORS_ORIGINS,
    OPENAPI_TAGS,
)
from app.core.limiter import limiter
from app.middleware.request_size_limit import RequestBodyLimitMiddleware
from app.routes.export import router as export_router
from app.routes.history import router as history_router
from app.routes.scraper import router as scraper_router
from app.services.history_store import check_db_health, init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite history schema once on application startup."""
    init_db()
    yield


app = FastAPI(
    title=APP_TITLE,
    description=APP_DESCRIPTION,
    version=APP_VERSION,
    openapi_tags=OPENAPI_TAGS,
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=CORS_ALLOWED_METHODS,
    allow_headers=CORS_ALLOWED_HEADERS,
)
app.add_middleware(RequestBodyLimitMiddleware, max_body_size=256 * 1024)

# API v1 routes
app.include_router(scraper_router, prefix="/api/v1")
app.include_router(history_router, prefix="/api/v1")
app.include_router(export_router, prefix="/api/v1")

# Temporary legacy /api aliases (hidden from /docs schema)
app.include_router(scraper_router, prefix="/api", include_in_schema=False)
app.include_router(history_router, prefix="/api", include_in_schema=False)
app.include_router(export_router, prefix="/api", include_in_schema=False)


@app.get("/", tags=["Health"], summary="API root")
async def root():
    return {
        "message": "Welcome to ScrapeCode API",
        "version": APP_VERSION,
        "status": "running",
        "docs_url": "/docs",
    }


@app.get(
    "/health",
    tags=["Health"],
    summary="Readiness and dependency health check",
    description="Check SQLite history database connectivity and core scraping dependencies.",
    responses={
        200: {"description": "All required services and dependencies are healthy."},
        503: {"description": "Database or core scraping dependency check failed."},
    },
)
async def health_check():
    db_ok, db_detail = check_db_health()
    dependencies = {
        "httpx": find_spec("httpx") is not None,
        "beautifulsoup4": find_spec("bs4") is not None,
        "playwright": find_spec("playwright") is not None,
    }
    core_ok = db_ok and dependencies["httpx"] and dependencies["beautifulsoup4"]

    payload = {
        "status": "healthy" if core_ok else "degraded",
        "version": APP_VERSION,
        "checks": {
            "database": {"healthy": db_ok, "detail": db_detail},
            "dependencies": dependencies,
        },
    }
    return JSONResponse(status_code=200 if core_ok else 503, content=payload)

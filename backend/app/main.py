from fastapi import Depends, FastAPI # type: ignore
from fastapi.exceptions import RequestValidationError # type: ignore
from fastapi.responses import JSONResponse # type: ignore
from sqlalchemy import text # type: ignore

from app.api.auth import router as auth_router
from app.api.concept2 import router as concept2_router
from app.api.garmin import router as garmin_router
from app.api.goals import router as goals_router
from app.api.workouts import router as workouts_router
from app.core.config import ENABLE_API_DOCS
from app.db.session import engine
from app.models.user import User
from app.security.dependencies import get_current_user
from app.security.origin import is_cross_site_write

app = FastAPI(
    title="Aequitas API",
    docs_url="/docs" if ENABLE_API_DOCS else None,
    redoc_url="/redoc" if ENABLE_API_DOCS else None,
    openapi_url="/openapi.json" if ENABLE_API_DOCS else None,
)

@app.middleware("http")
async def protect(request, call_next):
    if is_cross_site_write(request):
        response = JSONResponse({"detail": "Request came from another site"}, 403)
    else:
        response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    # API responses hold personal data. Don't let shared caches keep them.
    response.headers.setdefault("Cache-Control", "no-store")
    return response

@app.exception_handler(RequestValidationError)
async def invalid_input(request, exc):
    # FastAPI's default also repeats the rejected value, which can be a
    # password, or an infinite number that can't be written as JSON.
    return JSONResponse(
        {"detail": [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in exc.errors()]},
        422,
    )

app.include_router(auth_router)
app.include_router(workouts_router)
app.include_router(goals_router)
app.include_router(concept2_router)
app.include_router(garmin_router)

@app.get("/")
def root():
    return {"message": "Aequitas API running"}

@app.get("/health")
def health():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}

@app.get("/me")
def read_current_user(current_user: User = Depends(get_current_user)): # type: ignore
    return {
        "email": current_user.email,
        "first_name": current_user.first_name,
    }

from fastapi import Depends, FastAPI # type: ignore
from fastapi.middleware.cors import CORSMiddleware # type: ignore
from sqlalchemy import text # type: ignore

from app.api.auth import router as auth_router
from app.api.goals import router as goals_router
from app.api.workouts import router as workouts_router
from app.core.config import CORS_ORIGINS, ENABLE_API_DOCS
from app.db.session import engine
from app.models.user import User
from app.security.dependencies import get_current_user

app = FastAPI(
    title="Aequitas API",
    docs_url="/docs" if ENABLE_API_DOCS else None,
    redoc_url="/redoc" if ENABLE_API_DOCS else None,
    openapi_url="/openapi.json" if ENABLE_API_DOCS else None,
)

# The frontend sends the token in the Authorization header, not a cookie,
# so credentialed CORS isn't needed.
app.add_middleware(
    CORSMiddleware, # type: ignore
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    # API responses hold personal data. Don't let shared caches keep them.
    response.headers.setdefault("Cache-Control", "no-store")
    return response

app.include_router(auth_router)
app.include_router(workouts_router)
app.include_router(goals_router)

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

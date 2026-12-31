from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.auth import router as auth_router
from app.api.routes.attachments import router as attachments_router
from app.api.routes.inventory import router as inventory_router
from app.api.routes.receipts import router as receipts_router
from app.api.routes.requisitions import router as requisitions_router
from app.api.routes.returns_survey import router as returns_survey_router
from app.api.routes.analytics import router as analytics_router
from app.core.config import get_settings

settings = get_settings()
app = FastAPI(title="HTU Stores and Inventory Management API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(auth_router, prefix="/api/v1")
app.include_router(inventory_router, prefix="/api/v1")
app.include_router(receipts_router, prefix="/api/v1")
app.include_router(requisitions_router, prefix="/api/v1")
app.include_router(returns_survey_router, prefix="/api/v1")
app.include_router(analytics_router, prefix="/api/v1")
app.include_router(attachments_router, prefix="/api/v1")


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok"}


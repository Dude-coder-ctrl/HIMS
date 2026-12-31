from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.security import create_access_token, create_refresh_token, hash_refresh_token, verify_password
from app.models.auth_session import AuthSession
from app.models.user import User
from app.schemas.auth import LoginRequest, RefreshRequest, TokenResponse, UserResponse

router = APIRouter(prefix="/auth", tags=["authentication"])


def issue_tokens(db: Session, user: User) -> TokenResponse:
    settings = get_settings()
    access_token, access_expires = create_access_token(user.id)
    refresh_token = create_refresh_token()
    refresh_expires = datetime.now(UTC) + timedelta(days=settings.refresh_token_days)
    db.add(AuthSession(id=str(uuid4()), user_id=user.id, refresh_token_hash=hash_refresh_token(refresh_token), expires_at=refresh_expires))
    db.commit()
    safe_user = UserResponse(id=user.id, name=user.name, email=user.email, role=user.role, department_id=user.department_id, department=user.department.name if user.department else None, active=user.active)
    return TokenResponse(access_token=access_token, expires_at=access_expires, refresh_token=refresh_token, user=safe_user)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: DbSession) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    if user is None or not user.active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password", headers={"WWW-Authenticate": "Bearer"})
    return issue_tokens(db, user)


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest, db: DbSession) -> TokenResponse:
    token_hash = hash_refresh_token(payload.refresh_token)
    session = db.scalar(select(AuthSession).where(AuthSession.refresh_token_hash == token_hash).with_for_update())
    now = datetime.now(UTC)
    expires_at = session.expires_at.replace(tzinfo=UTC) if session is not None and session.expires_at.tzinfo is None else session.expires_at if session is not None else now
    if session is None or session.revoked_at is not None or expires_at <= now or not session.user.active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token is invalid or expired")
    session.revoked_at = now
    db.flush()
    return issue_tokens(db, session.user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(payload: RefreshRequest, db: DbSession) -> None:
    session = db.scalar(select(AuthSession).where(AuthSession.refresh_token_hash == hash_refresh_token(payload.refresh_token)))
    if session is not None and session.revoked_at is None:
        session.revoked_at = datetime.now(UTC)
        db.commit()


@router.get("/me", response_model=UserResponse)
def me(user: CurrentUser) -> User:
    return UserResponse(id=user.id, name=user.name, email=user.email, role=user.role, department_id=user.department_id, department=user.department.name if user.department else None, active=user.active)


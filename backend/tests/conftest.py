import os

os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-with-at-least-32-characters")
os.environ.setdefault("DATABASE_URL", "sqlite+pysqlite://")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import AuthSession, Category, Department, User  # noqa: F401
from app.core.security import hash_password


@pytest.fixture
def client():
    engine = create_engine("sqlite+pysqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(engine)
    with TestingSession.begin() as db:
        department = Department(id="dept-cs", name="Computer Science")
        db.add(department)
        db.add(User(id="user-1", name="Test User", email="test@example.com", password_hash=hash_password("correct-password"), role="department-user", department_id=department.id, active=True))
        db.add(User(id="storekeeper-1", name="Storekeeper", email="storekeeper@example.com", password_hash=hash_password("correct-password"), role="storekeeper", active=True))
        db.add(User(id="head-1", name="Head of Stores", email="head@example.com", password_hash=hash_password("correct-password"), role="head-of-stores", active=True))
        db.add(Category(id="cat-1", name="Stationery", description="Office supplies"))

    def override_get_db():
        with TestingSession() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


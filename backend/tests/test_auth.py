def test_login_returns_tokens_and_role(client):
    response = client.post("/api/v1/auth/login", json={"email": "test@example.com", "password": "correct-password"})
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "department-user"
    assert body["user"]["department_id"] == "dept-cs"
    assert body["access_token"]
    assert body["refresh_token"]


def test_login_rejects_bad_credentials(client):
    response = client.post("/api/v1/auth/login", json={"email": "test@example.com", "password": "wrong-password"})
    assert response.status_code == 401


def test_me_requires_valid_access_token(client):
    assert client.get("/api/v1/auth/me").status_code == 401
    login = client.post("/api/v1/auth/login", json={"email": "test@example.com", "password": "correct-password"}).json()
    response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {login['access_token']}"})
    assert response.status_code == 200
    assert response.json()["id"] == "user-1"


def test_refresh_rotates_and_logout_revokes_refresh_token(client):
    login = client.post("/api/v1/auth/login", json={"email": "test@example.com", "password": "correct-password"}).json()
    refreshed = client.post("/api/v1/auth/refresh", json={"refresh_token": login["refresh_token"]})
    assert refreshed.status_code == 200
    assert refreshed.json()["refresh_token"] != login["refresh_token"]
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": login["refresh_token"]}).status_code == 401
    assert client.post("/api/v1/auth/logout", json={"refresh_token": refreshed.json()["refresh_token"]}).status_code == 204
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": refreshed.json()["refresh_token"]}).status_code == 401


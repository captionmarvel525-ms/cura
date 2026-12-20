"""Shared test helpers."""
from fastapi.testclient import TestClient

PASSWORD = "Demo@12345"

# Seeded synthetic accounts. These are not real phone numbers.
MOBILE_BY_ABHA = {
    "12345678901234": "+919876543210",
    "11223344556677": "+919812345670",
    "98765432109876": "+919900112233",
    "87654321098765": "+919900445566",
}


def csrf(client: TestClient) -> str:
    return client.cookies.get("cura_csrf") or ""


def sign_in(client: TestClient, abha: str, portal: str = "patient", password: str = PASSWORD) -> dict:
    response = client.post("/auth/login", json={"abha_number": abha, "password": password, "portal": portal})
    assert response.status_code == 200, response.text
    return response.json()["user"]


def signup(client: TestClient, payload: dict, portal: str = "patient") -> dict:
    response = client.post(f"/auth/signup/{portal}", json=payload)
    assert response.status_code == 201, response.text
    return response.json()["user"]


def sign_out(client: TestClient) -> None:
    client.post("/auth/logout", headers={"X-CSRF-Token": csrf(client)})

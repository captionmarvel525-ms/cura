"""Auth: password-only sign-in, single-stage signup, separate portals, CSRF, lockout."""
from helpers import PASSWORD, csrf, sign_in, sign_out, signup


def test_health_and_demo_accounts(client):
    assert client.get("/health").json()["status"] == "ok"
    body = client.get("/auth/demo-accounts").json()
    assert body["password"] == PASSWORD
    assert {account["role"] for account in body["accounts"]} == {"patient", "professional"}
    assert any(account["name"] == "Asha Verma" for account in body["accounts"])


def test_patient_login_csrf_and_logout(client):
    login = client.post("/auth/login", json={
        "abha_number": "12-3456-7890-1234", "password": PASSWORD, "portal": "patient",
    })
    assert login.status_code == 200, login.text
    body = login.json()
    assert body["user"]["role"] == "patient"
    assert body["user"]["name"] == "Asha Verma"
    assert "requires_otp" not in body
    assert body["csrf_token"]
    assert csrf(client)

    me = client.get("/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["patient_id"] == "pat_001"

    # Mutating requests require the CSRF header that matches the readable cookie.
    assert client.post("/auth/logout").status_code == 403
    assert client.post("/auth/logout", headers={"X-CSRF-Token": csrf(client)}).status_code == 200
    assert client.get("/auth/me").status_code == 401


def test_login_rejects_wrong_password(client):
    response = client.post("/auth/login", json={
        "abha_number": "12345678901234", "password": "WrongPass123", "portal": "patient",
    })
    assert response.status_code == 401
    assert "incorrect" in response.json()["detail"].lower()


def test_portal_role_must_match(client):
    response = client.post("/auth/login", json={
        "abha_number": "12345678901234", "password": PASSWORD, "portal": "professional",
    })
    assert response.status_code == 403
    assert "patient" in response.json()["detail"].lower()


def test_otp_endpoints_are_gone(client):
    assert client.post("/auth/verify-otp", json={"challenge_id": "x", "otp": "000000"}).status_code == 404
    assert client.post("/auth/resend-otp", json={"challenge_id": "x"}).status_code == 404
    assert client.post("/auth/signup/patient/start", json={}).status_code == 404
    assert client.post("/auth/signup/verify", json={}).status_code == 404


def test_signup_is_single_stage_without_mobile(client):
    payload = {
        "name": "Signup Tester", "abha_number": "99990000111122",
        "password": PASSWORD,
    }
    created = client.post("/auth/signup/patient", json=payload)
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["user"]["name"] == "Signup Tester"
    assert body["user"]["mobile"] is None
    assert body["csrf_token"]
    assert client.get("/auth/me").json()["user"]["abha_number"] == "99-9900-0011-1122"
    sign_out(client)


def test_signup_with_optional_mobile(client):
    payload = {
        "name": "Mobile Tester", "abha_number": "99990000113344",
        "mobile": "+919999000011", "password": PASSWORD,
    }
    user = signup(client, payload)
    assert user["mobile"] == payload["mobile"]
    assert client.get("/auth/me").json()["user"]["mobile"] == payload["mobile"]
    sign_out(client)


def test_signup_rejects_short_password_bad_abha_and_non_e164_mobile(client):
    short = client.post("/auth/signup/patient", json={
        "name": "Short", "abha_number": "12340000999988", "password": "short",
    })
    assert short.status_code == 422
    bad_abha = client.post("/auth/signup/patient", json={
        "name": "Bad ABHA", "abha_number": "1234", "password": PASSWORD,
    })
    assert bad_abha.status_code == 422
    no_country = client.post("/auth/signup/patient", json={
        "name": "No Country", "abha_number": "12340000999977", "mobile": "9999000033", "password": PASSWORD,
    })
    assert no_country.status_code == 422
    assert "e.164" in no_country.json()["detail"].lower()


def test_duplicate_abha_rejected(client):
    payload = {
        "name": "Duplicate", "abha_number": "12345678901234", "password": PASSWORD,
    }
    response = client.post("/auth/signup/patient", json=payload)
    assert response.status_code == 409
    assert "already exists" in response.json()["detail"].lower()


def test_lockout_after_five_failures(client):
    payload = {
        "name": "Lockout Tester", "abha_number": "99990000333344",
        "mobile": "+919999000044", "password": PASSWORD,
    }
    user = signup(client, payload)
    assert user["name"] == "Lockout Tester"
    sign_out(client)

    for attempt in range(1, 6):
        response = client.post("/auth/login", json={
            "abha_number": payload["abha_number"], "password": "WrongPass123", "portal": "patient",
        })
        if attempt < 5:
            assert response.status_code == 401, response.text
        else:
            assert response.status_code == 423, response.text
    locked = client.post("/auth/login", json={
        "abha_number": payload["abha_number"], "password": PASSWORD, "portal": "patient",
    })
    assert locked.status_code == 423


def test_logout_clears_session(client):
    sign_in(client, "12345678901234")
    assert client.get("/auth/me").status_code == 200
    sign_out(client)
    assert client.get("/auth/me").status_code == 401

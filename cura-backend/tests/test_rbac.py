"""Role separation and cross-patient isolation."""
from helpers import csrf, sign_in, sign_out


def test_patient_cannot_read_another_patients_data(client):
    sign_in(client, "11223344556677")  # Rohan, pat_002
    comparison = client.get("/patients/pat_001/comparison")
    assert comparison.status_code == 403
    document = client.get("/documents/1")
    assert document.status_code == 404
    file_response = client.get("/documents/1/file")
    assert file_response.status_code == 404
    sign_out(client)


def test_professional_needs_an_active_share(client):
    sign_in(client, "87654321098765", portal="professional")  # Dr. Arjun Rao has no grants
    comparison = client.get("/patients/pat_001/comparison")
    assert comparison.status_code == 403
    queue = client.get("/review-queue").json()
    assert queue["shared_patients"] == []
    sharing = client.get("/sharing").json()
    assert sharing["shared_patients"] == []
    sign_out(client)


def test_shared_professional_can_review_patient_one(client):
    sign_in(client, "98765432109876", portal="professional")  # Dr. Meera Iyer has all three grants
    comparison = client.get("/patients/pat_001/comparison")
    assert comparison.status_code == 200, comparison.text
    assert comparison.json()["viewer_role"] == "professional"
    queue = client.get("/review-queue")
    assert queue.status_code == 200
    assert queue.json()["shared_patients"][0]["patient_id"] == "pat_001"

    # A flag assigned to this professional exposes only sources tied to the flag.
    flag = queue.json()["flags"][0]
    detail = client.get(f"/flags/{flag['id']}")
    assert detail.status_code == 200
    assert detail.json()["sources"]
    sign_out(client)


def test_patient_cannot_use_professional_endpoints(client):
    sign_in(client, "12345678901234")
    assert client.get("/review-queue").status_code == 403
    flag = client.get("/flags").json()["items"][0]
    response = client.post(f"/flags/{flag['id']}/decision", json={"decision": "approved"},
                           headers={"X-CSRF-Token": csrf(client)})
    assert response.status_code == 403
    sign_out(client)


def test_professional_cannot_upload_as_patient(client):
    sign_in(client, "98765432109876", portal="professional")
    response = client.post("/upload", files={"files": ("x.png", b"\x89PNG\r\n\x1a\n", "image/png")},
                           headers={"X-CSRF-Token": csrf(client)})
    assert response.status_code == 403
    sign_out(client)

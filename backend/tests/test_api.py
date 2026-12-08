import pytest
from fastapi.testclient import TestClient
from app.main import app, require_admin, validate_production_config
from app.database.session import SessionLocal
from app.models.models import SchoolEnquiry

client = TestClient(app)

def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}

def test_products_seeded():
    response = client.get("/api/products")
    assert response.status_code == 200
    products = response.json()
    assert len(products) == 1
    assert len(products[0]["variants"]) == 2

def test_school_enquiry_validation():
    response = client.post("/api/enquiries/school", json={
        "school_name": "Test School", "contact_person": "Test Person",
        "phone": "9999999999", "email": "test@example.com",
        "location": "Kochi", "student_count": 50, "message": "Workshop"
    })
    try:
        assert response.status_code == 200
        assert response.json()["status"] == "received"
    finally:
        enquiry_id = response.json().get("id") if response.status_code == 200 else None
        if enquiry_id is not None:
            db = SessionLocal()
            try:
                db.query(SchoolEnquiry).filter_by(
                    id=enquiry_id,
                    school_name="Test School",
                    contact_person="Test Person",
                ).delete(synchronize_session=False)
                db.commit()
            finally:
                db.close()

def test_admin_requires_authentication():
    response = client.get("/api/admin/dashboard")
    assert response.status_code == 401

def test_production_rejects_default_admin_credentials(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("ADMIN_EMAIL", "owner@example.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "change-me")
    monkeypatch.setenv("JWT_SECRET", "a-production-secret")
    with pytest.raises(RuntimeError, match="ADMIN_PASSWORD"):
        validate_production_config()

def test_dashboard_reports_today_sales():
    previous = app.dependency_overrides.get(require_admin)
    app.dependency_overrides[require_admin] = lambda: None
    try:
        response = client.get("/api/admin/dashboard")
    finally:
        if previous is None:
            app.dependency_overrides.pop(require_admin, None)
        else:
            app.dependency_overrides[require_admin] = previous
    assert response.status_code == 200
    assert "today_sales" in response.json()

def test_admin_orders_include_line_items():
    previous = app.dependency_overrides.get(require_admin)
    app.dependency_overrides[require_admin] = lambda: None
    try:
        response = client.get("/api/admin/orders")
    finally:
        if previous is None:
            app.dependency_overrides.pop(require_admin, None)
        else:
            app.dependency_overrides[require_admin] = previous
    assert response.status_code == 200
    assert all(isinstance(order.get("items"), list) for order in response.json())

def test_variant_updates_require_authentication():
    response = client.patch("/api/admin/variants/1", json={"stock": 10})
    assert response.status_code == 401

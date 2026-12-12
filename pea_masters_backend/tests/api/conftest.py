import os
import tempfile
import uuid
from pathlib import Path

# Configure before the app is imported: tests use their own database and never the real Google client
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://pea:pea@127.0.0.1:5434/pea_test")
os.environ["GOOGLE_CLIENT_ID"] = "test-client.apps.googleusercontent.com"
os.environ["GOOGLE_CLIENT_SECRET"] = "test-secret"
os.environ["SESSION_SECRET"] = "test-session-secret"
os.environ["PUBLIC_URL"] = "http://localhost:5173"
os.environ["SECURE_COOKIES"] = "false"
# ORCID is never called either: tests/api/test_orcid.py replaces its calls. These keep the real .env values out.
os.environ["ORCID_CLIENT_ID"] = "APP-TESTCLIENT"
os.environ["ORCID_CLIENT_SECRET"] = "test-orcid-secret"
os.environ["ORCID_BASE_URL"] = "https://orcid.test"
os.environ["ORCID_REDIRECT_URI"] = "https://forwarder.test/pea-orcid/callback/"
os.environ["CLARIVATE_API_KEY"] = "test-key"  # Clarivate itself is replaced in tests/api/test_wos.py
os.environ["ANTHROPIC_API_KEY"] = ""  # EVA never calls Anthropic in tests: the stand-in answers
os.environ["ASSISTANT_FAKE"] = "true"
os.environ["STORAGE_DIR"] = tempfile.mkdtemp(prefix="pea-test-storage-")  # uploads go to a throwaway folder

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import func, text  # noqa: E402

from app.auth import google  # noqa: E402
from app.db import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Organization, OrganizationDomain, OrganizationMembership, RoleAssignment, User  # noqa: E402
from app.profiles import profile_of  # noqa: E402
from app.security import limiter

TABLES = ", ".join([  # emptied before every test; child tables first
    "assistant_usage", "research_outputs", "notifications", "evaluation_entry_files", "evaluation_entries",
    "evaluations",
    "evaluation_forms",
    "evaluation_periods",
    "cvs", "profile_entry_files", "profile_entries", "external_lookups",
    "wos_author_searches", "wos_lookups", "audit_log", "profiles", "files", "coordinator_assignments",
    "affiliations", "positions", "organization_units", "unit_types", "role_assignments", "organization_memberships",
    "sessions", "auth_identities", "organization_domains",
    "organizations", "users",
])


@pytest.fixture(scope="session", autouse=True)
def schema():
    """Fresh schema built by the real migrations, so tests also check them."""
    with engine.begin() as conn:
        conn.execute(text("drop schema public cascade; create schema public"))
    command.upgrade(Config(str(Path(__file__).parents[2] / "alembic.ini")), "head")


@pytest.fixture(autouse=True)
def clean():
    with engine.begin() as conn:
        conn.execute(text(f"truncate {TABLES} restart identity cascade"))  # truncate skips the append-only trigger
    limiter.reset()  # rate limits are counted per test


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def client():
    with TestClient(app, base_url="http://localhost:5173") as c:
        yield c


@pytest.fixture
def org(db):
    org = Organization(slug="iliauni", name={"en": "Ilia State University"}, kind="university")
    db.add(org)
    db.flush()
    db.add(OrganizationDomain(organization_id=org.id, domain="iliauni.edu.ge", verified_at=func.now()))
    db.commit()
    return org


@pytest.fixture
def make_user(db, org):
    def make(email="nino.beridze@iliauni.edu.ge", roles=("member",), membership="active", status="invited"):
        user = User(email=email, display_name="Nino Beridze", status=status)
        db.add(user)
        db.flush()
        db.add(OrganizationMembership(user_id=user.id, organization_id=org.id, status=membership))
        for role in roles:
            db.add(RoleAssignment(user_id=user.id, organization_id=org.id, role=role))
        db.commit()
        return user
    return make


@pytest.fixture
def google_returns(monkeypatch):
    """Makes the callback receive these ID-token claims, as if Google had verified them."""
    def set_claims(**overrides):
        claims = {"sub": "google-sub-1", "email": "nino.beridze@iliauni.edu.ge", "email_verified": True,
                  "hd": "iliauni.edu.ge", "name": "Nino Beridze", "given_name": "Nino", "family_name": "Beridze"}
        claims.update(overrides)
        claims = {k: v for k, v in claims.items() if v is not None}

        async def fake_exchange(request):
            return {"userinfo": claims}
        monkeypatch.setattr(google.oauth.google, "authorize_access_token", fake_exchange)
    return set_claims


@pytest.fixture
def signed_in():
    """Returns a new client signed in as the given user (each client has its own cookies)."""
    from app.auth.sessions import COOKIE_NAME, create_session

    clients = []

    def sign_in(user):
        with SessionLocal() as session:
            raw, _ = create_session(session, user.id, None, "pytest")
            session.commit()
        c = TestClient(app, base_url="http://localhost:5173")
        c.cookies.set(COOKIE_NAME, raw)
        clients.append(c)
        return c
    yield sign_in
    for c in clients:
        c.close()


@pytest.fixture
def admin(make_user):
    return make_user(email="admin@iliauni.edu.ge", roles=("admin", "member"), status="active")


@pytest.fixture
def as_admin(signed_in, admin):
    return signed_in(admin)


@pytest.fixture
def base(org):
    return f"/api/v1/orgs/{org.id}"


@pytest.fixture
def typed_orcid(db, researcher):
    """Puts an ORCID iD on the researcher's profile that isn't proven, as people could type in earlier."""
    def put(orcid_id: str) -> None:
        profile = profile_of(db, uuid.UUID(researcher.get("/api/v1/auth/me").json()["id"]))
        profile.identifiers = {**profile.identifiers, "orcid": orcid_id}
        profile.orcid_verified_at = None
        db.commit()
    return put

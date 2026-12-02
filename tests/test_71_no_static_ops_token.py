"""CR-021: the static ops-token gate stays gone.

require_ops_access / verify_ops_token / OPS_API_TOKEN guarded no route after
GET /api/reports/latest and /api/health became tenant-gated, and the secret's
lineage was exposed (2026-12-02: a local copy went to Cursor via Filesync).
Dormant auth tied to a leaked-lineage secret is a trap: the next route to
use it looks protected while being guarded by a string others may hold. So
the symbols must not come back, under any of their old names. A future
service-to-service auth needs its own design and a fresh secret.
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"

PATTERN = re.compile(r"require_ops_access|verify_ops_token|OPS_API_TOKEN|ops_api_token", re.IGNORECASE)


def _offenders():
    files = list(SRC.rglob("*.py")) + [ROOT / ".env.example"]
    frontend = ROOT / "frontend" / "src"
    if frontend.exists():
        files += [p for p in frontend.rglob("*") if p.suffix in {".ts", ".tsx", ".js", ".jsx"}]
    return [str(p.relative_to(ROOT)) for p in files
            if p.is_file() and PATTERN.search(p.read_text(encoding="utf-8", errors="replace"))]


def test_static_ops_token_gate_does_not_come_back():
    assert _offenders() == [], (
        "The static ops-token gate was removed in CR-021 and must not return; "
        f"design service auth afresh instead: {_offenders()}")


def test_the_guard_would_catch_a_reintroduction():
    assert PATTERN.search("def require_ops_access(creds=Depends(_bearer)):")
    assert PATTERN.search("expected = os.getenv('OPS_API_TOKEN')")
    assert PATTERN.search("if not auth.verify_ops_token(token):")
    assert PATTERN.search("OPS_API_TOKEN=")
    assert not PATTERN.search("def require_tenant(creds=Depends(_bearer)):")


def test_auth_module_exposes_no_shared_secret_check():
    import auth
    assert not hasattr(auth, "verify_ops_token")
    import api
    assert not hasattr(api, "require_ops_access")

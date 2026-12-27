import os
import pytest
import requests

BASE_URL = os.getenv("NURALYF_BASE_URL", "https://nuralyf-ai-ecosystem-7ria.vercel.app").rstrip("/")


@pytest.mark.parametrize(
    "endpoint,expected_module",
    [
        ("/api/gateway/health", "01 | Nuralyf Gateway"),
        ("/api/orchestrator/health", "03 | Nuralyf Orchestrator"),
        ("/api/ops/health", "04 | Nuralyf Ops Engine"),
        ("/api/quant/health", "06 | Nuralyf Quant Engine"),
    ],
)
def test_module_health(endpoint: str, expected_module: str):
    res = requests.get(f"{BASE_URL}{endpoint}", timeout=20)
    assert res.status_code == 200, f"{endpoint} returned {res.status_code}: {res.text}"
    data = res.json()
    assert data.get("status") == "ok"
    assert data.get("module") == expected_module
    assert "key_pool" in data
    assert data["key_pool"]["groq_keys_loaded"] >= 1
    assert data["key_pool"]["gemini_keys_loaded"] >= 1


def test_ops_logs_endpoint():
    res = requests.get(f"{BASE_URL}/api/ops/logs?limit=5", timeout=20)
    assert res.status_code == 200
    data = res.json()
    assert "summary" in data
    assert "logs" in data
    assert isinstance(data["logs"], list)


def test_quant_analyze_smoke():
    sample_csv = (
        "date,ALPHA,BETA\n"
        "2026-01-01,100,50\n"
        "2026-01-02,102,49\n"
        "2026-01-03,101,51\n"
        "2026-01-04,104,52\n"
        "2026-01-05,103,50\n"
    )
    res = requests.post(
        f"{BASE_URL}/api/quant/analyze",
        json={"data": sample_csv, "confidence_level": 0.95, "include_ai_commentary": False},
        timeout=20,
    )
    assert res.status_code == 200
    data = res.json()
    assert "strategies" in data
    assert "equally_weighted" in data["strategies"]
    assert "inverse_volatility" in data["strategies"]
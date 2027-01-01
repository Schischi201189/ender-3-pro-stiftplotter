import json
import os
import unittest
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

from backend.main import app, call_ollama, parse_settings

client = TestClient(app)


class BackendTests(unittest.TestCase):
    def test_parse_settings_clamps_and_normalizes(self):
        raw = json.dumps(
            {
                "maxPasses": 50,
                "whiteLevel": 200,
                "blackLevel": 200,
                "strength": 5,
                "hatchSpacing": 0.1,
                "plotWidth": 500,
                "plotHeight": 100,
                "threshold": 128,
                "edge": 25,
                "autocontrast": "false",
                "includeContours": True,
                "smoothContours": True,
                "penUp": 5,
                "penDown": 10,
                "feed": 999999,
                "travelFeed": 0,
                "margin": 100,
                "reason": "Test",
            }
        )
        settings = parse_settings(raw)
        self.assertEqual(settings["maxPasses"], 20)
        self.assertEqual(settings["whiteLevel"], 200)
        self.assertEqual(settings["blackLevel"], 199)
        self.assertEqual(settings["strength"], 2.0)
        self.assertEqual(settings["hatchSpacing"], 0.3)
        self.assertEqual(settings["plotWidth"], 220)
        self.assertEqual(settings["plotHeight"], 100)
        self.assertFalse(settings["autocontrast"])
        self.assertEqual(settings["penDown"], 4.5)
        self.assertEqual(settings["feed"], 10000)
        self.assertEqual(settings["travelFeed"], 1)
        self.assertEqual(settings["margin"], 49.9)

    def test_ai_settings_endpoint_uses_mocked_mistral(self):
        fake_response = json.dumps(
            {
                "maxPasses": 12,
                "whiteLevel": 255,
                "blackLevel": 0,
                "strength": 1.2,
                "hatchSpacing": 0.8,
                "plotWidth": 180,
                "plotHeight": 160,
                "threshold": 120,
                "edge": 40,
                "autocontrast": True,
                "includeContours": True,
                "smoothContours": True,
                "reason": "Ausgewogene Schraffur",
            }
        )
        with patch("backend.main.call_mistral", return_value=fake_response):
            response = client.post(
                "/api/ai-settings",
                files={"image": ("test.png", b"fake-image", "image/png")},
                data={"instruction": "helle Schraffur"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["maxPasses"], 12)
        self.assertEqual(response.json()["plotWidth"], 180)
        self.assertEqual(response.json()["reason"], "Ausgewogene Schraffur")

    def test_ai_settings_rejects_svg(self):
        response = client.post(
            "/api/ai-settings",
            files={"image": ("test.svg", b"<svg></svg>", "image/svg+xml")},
        )
        self.assertEqual(response.status_code, 415)

    def test_ai_settings_reports_missing_configuration(self):
        with patch("backend.main.call_mistral", side_effect=RuntimeError("MISTRAL_API_KEY ist nicht gesetzt.")):
            response = client.post(
                "/api/ai-settings",
                files={"image": ("test.png", b"fake-image", "image/png")},
            )
        self.assertEqual(response.status_code, 503)

    def test_ollama_request_uses_open_source_payload(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"message": {"content": "{\"maxPasses\": 8}"}}
        with patch("backend.main.httpx.post", return_value=response) as post:
            with patch.dict(os.environ, {"OLLAMA_MODEL": "llava", "OLLAMA_API_URL": "http://localhost:11434/api/chat"}):
                raw = call_ollama("aW1hZ2U=", "image/png", "test")
        self.assertEqual(raw, "{\"maxPasses\": 8}")
        payload = post.call_args.kwargs["json"]
        self.assertEqual(payload["model"], "llava")
        self.assertEqual(payload["images"], ["aW1hZ2U="])
        self.assertFalse(payload["stream"])
        self.assertIn("test", payload["messages"][0]["content"])

    def test_health_endpoint(self):
        response = client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})


if __name__ == "__main__":
    unittest.main()

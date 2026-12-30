import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request

BACKEND_DIR = Path(__file__).resolve().parent.parent
TEST_PIN = "test-dispatch-pin-999"
TEST_PORT = 8019
BASE_URL = f"http://127.0.0.1:{TEST_PORT}"


def api_request(method: str, path: str, body=None, headers=None):
    req_headers = dict(headers or {})
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        req_headers["Content-Type"] = "application/json"

    req = urllib.request.Request(
        f"{BASE_URL}{path}",
        data=data,
        headers=req_headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = {"raw": raw}
        return err.code, parsed


class ReliefGridAPITest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "test_reliefgrid.db"

        env = os.environ.copy()
        env["RELIEFGRID_DB_PATH"] = str(cls.db_path)
        env["DISPATCH_PIN"] = TEST_PIN
        # Blank Gemini key forces deterministic "needs manual review" fallback in tests
        env["GEMINI_API_KEY"] = ""
        env["GEMINI_MODEL"] = ""

        cls.proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "main:app",
                "--host",
                "127.0.0.1",
                "--port",
                str(TEST_PORT),
            ],
            cwd=str(BACKEND_DIR),
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        # Wait up to 8s for server readiness
        for _ in range(40):
            try:
                status_code, _ = api_request("GET", "/api/health")
                if status_code == 200:
                    return
            except Exception:
                time.sleep(0.2)
        raise RuntimeError("Test uvicorn server did not start in time.")

    @classmethod
    def tearDownClass(cls):
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(cls.proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            cls.proc.terminate()
        try:
            cls.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()
        time.sleep(0.2)
        cls.tmp_dir.cleanup()

    def test_01_health_and_seeded_public_endpoints(self):
        code, health = api_request("GET", "/api/health")
        self.assertEqual(code, 200)
        self.assertEqual(health["status"], "ok")

        code, shelters = api_request("GET", "/api/shelters/nearby?lat=22.5726&lng=88.3639")
        self.assertEqual(code, 200)
        self.assertEqual(len(shelters), 5)
        distances = [s["distance_km"] for s in shelters]
        self.assertEqual(distances, sorted(distances))

        code, alerts = api_request("GET", "/api/alerts")
        self.assertEqual(code, 200)
        self.assertEqual(len(alerts), 3)

        code, reports = api_request("GET", "/api/reports")
        self.assertEqual(code, 200)
        self.assertEqual(len(reports), 3)

    def test_02_authentication_failures(self):
        protected = [
            ("GET", "/api/sos", None),
            ("GET", "/api/teams", None),
            ("GET", "/api/missions", None),
            ("GET", "/api/audit-logs", None),
            ("GET", "/api/resources", None),
            ("GET", "/api/resources/history", None),
            ("GET", "/api/ai/situation-summary", None),
            ("GET", "/api/transparency/history", None),
            ("POST", "/api/resources/recommend-allocation", {"people_affected": 10}),
            ("POST", "/api/resources/allocate", {"resource_id": 1, "quantity": 1, "destination": "test"}),
            ("GET", "/api/sos/nonexistent/recommendations", None),
            ("PATCH", "/api/sos/nonexistent/status", {"status": "approved"}),
            ("PATCH", "/api/teams/1", {"available": False}),
            ("PATCH", "/api/resources/1", {"delta": 5}),
        ]
        for method, path, body in protected:
            code_missing, _ = api_request(method, path, body)
            self.assertEqual(code_missing, 401, f"Expected 401 without PIN on {method} {path}")
            code_wrong, _ = api_request(method, path, body, {"X-Dispatch-Pin": "wrong-pin"})
            self.assertEqual(code_wrong, 401, f"Expected 401 with wrong PIN on {method} {path}")

    def test_03_sos_creation_validation_and_retrieval(self):
        # Invalid coordinates rejected
        code_bad, _ = api_request("POST", "/api/sos", {"message": "Help", "lat": 120.0, "lng": 88.3, "people": 2})
        self.assertEqual(code_bad, 422)

        # Valid SOS — spoofed score/priority must NOT persist
        code, created = api_request(
            "POST",
            "/api/sos",
            {
                "message": "DEMO test flood alert",
                "lat": 22.5726,
                "lng": 88.3639,
                "people": 3,
                "category": "rescue",
                "priority": "high",
                "score": 999,
            },
        )
        self.assertEqual(code, 201)
        self.assertGreaterEqual(len(created["id"]), 20)
        self.assertIsNone(created["team_id"])
        self.assertEqual(created["score"], 0)
        self.assertEqual(created["status"], "needs manual review")

        # Retrieve SOS & public updates timeline
        code_get, fetched = api_request("GET", f"/api/sos/{created['id']}")
        self.assertEqual(code_get, 200)
        self.assertEqual(fetched["id"], created["id"])

        code_upd, updates = api_request("GET", f"/api/sos/{created['id']}/updates")
        self.assertEqual(code_upd, 200)
        self.assertGreaterEqual(len(updates), 1)

        code_404, _ = api_request("GET", "/api/sos/does-not-exist")
        self.assertEqual(code_404, 404)

        self.__class__.created_sos_id = created["id"]

    def test_04_dispatcher_actions_audit_and_persistence(self):
        sos_id = self.__class__.created_sos_id
        auth = {"X-Dispatch-Pin": TEST_PIN}

        # Invalid team ID rejected with 404
        code_bad_team, _ = api_request(
            "PATCH",
            f"/api/sos/{sos_id}/status",
            {"status": "approved", "team_id": 9999},
            auth,
        )
        self.assertEqual(code_bad_team, 404)

        # Dispatch without team rejected with 400 (human approval guard)
        code_no_team, _ = api_request(
            "PATCH",
            f"/api/sos/{sos_id}/status",
            {"status": "dispatched", "team_id": None},
            auth,
        )
        self.assertEqual(code_no_team, 400)

        # Approve & dispatch with valid team 1
        code_ok, dispatched = api_request(
            "PATCH",
            f"/api/sos/{sos_id}/status",
            {"status": "dispatched", "team_id": 1, "approved_by": "test-dispatcher", "note": "Boat launched"},
            auth,
        )
        self.assertEqual(code_ok, 200)
        self.assertEqual(dispatched["status"], "dispatched")
        self.assertEqual(dispatched["team_id"], 1)

        # Team 1 automatically marked busy
        _, teams = api_request("GET", "/api/teams", headers=auth)
        team1 = next(t for t in teams if t["id"] == 1)
        self.assertFalse(team1["available"])

        # Mission created and audit log persisted
        code_m, missions = api_request("GET", "/api/missions", headers=auth)
        self.assertEqual(code_m, 200)
        self.assertTrue(any(m["sos_id"] == sos_id and m["team_id"] == 1 for m in missions))

        code_log, logs = api_request("GET", "/api/audit-logs", headers=auth)
        self.assertEqual(code_log, 200)
        self.assertTrue(any(l["entity_id"] == sos_id and l["actor"] == "test-dispatcher" for l in logs))

        # Mark rescued -> team 1 becomes available again
        code_res, _ = api_request(
            "PATCH",
            f"/api/sos/{sos_id}/status",
            {"status": "rescued", "team_id": 1, "approved_by": "test-dispatcher"},
            auth,
        )
        self.assertEqual(code_res, 200)
        _, teams_after = api_request("GET", "/api/teams", headers=auth)
        self.assertTrue(next(t for t in teams_after if t["id"] == 1)["available"])

    def test_05_reports_and_resources(self):
        auth = {"X-Dispatch-Pin": TEST_PIN}

        # Community report cannot self-verify
        code, report = api_request(
            "POST",
            "/api/reports",
            {"area": "Shyambazar", "report_type": "Road Blocked", "note": "Water near crossing", "verified": True},
        )
        self.assertEqual(code, 201)
        self.assertFalse(report["verified"])
        self.assertTrue(report["note"].startswith("DEMO:"))

        # Resources read + all core categories + negative stock rejected + valid adjustment persisted
        code_res, resources = api_request("GET", "/api/resources", headers=auth)
        self.assertEqual(code_res, 200)
        self.assertEqual(len(resources), 9)
        cats = {r["category"] for r in resources}
        for core_cat in ("Food", "Drinking Water", "Medicine", "Blankets", "First-Aid Supplies"):
            self.assertIn(core_cat, cats)
        first = resources[0]

        code_neg, _ = api_request("PATCH", f"/api/resources/{first['id']}", {"delta": -(first["stock"] + 10)}, auth)
        self.assertEqual(code_neg, 400)

        code_adj, updated = api_request("PATCH", f"/api/resources/{first['id']}", {"delta": 5}, auth)
        self.assertEqual(code_adj, 200)
        self.assertEqual(updated["stock"], first["stock"] + 5)

        # AI preview returns safe fallback cleanly without key
        code_ai, preview = api_request("POST", "/api/ai/preview", {"message": "Water rising", "people": 2})
        self.assertEqual(code_ai, 200)
        self.assertFalse(preview["available"])

        # Database persistence sanity check: temp DB file exists and is non-empty
        self.assertTrue(self.db_path.exists())
        self.assertGreater(self.db_path.stat().st_size, 0)

    def test_06_stage7_full_coordination_lifecycle(self):
        auth = {"X-Dispatch-Pin": TEST_PIN}

        # 1. Create a fresh SOS near Howrah
        code, sos = api_request(
            "POST",
            "/api/sos",
            {
                "message": "DEMO Stage 7: 4 people trapped on ground floor in Howrah",
                "lat": 22.5920,
                "lng": 88.2700,
                "people": 4,
                "category": "rescue",
            },
        )
        self.assertEqual(code, 201)
        sos_id = sos["id"]
        self.assertIsNone(sos["team_id"])

        # 2. Fetch recommendations — must include equipment & demo_location and NEVER auto-assign
        code_rec, rec_body = api_request("GET", f"/api/sos/{sos_id}/recommendations", headers=auth)
        self.assertEqual(code_rec, 200)
        recs = rec_body["recommendations"]
        self.assertEqual(len(recs), 5)
        self.assertIn("must select", rec_body["notice"].lower())
        self.assertTrue(all(r["demo_location"] for r in recs))
        self.assertTrue(all(bool(r["equipment"]) for r in recs))
        # Verify SOS is still unassigned after calling recommendations
        _, sos_check = api_request("GET", f"/api/sos/{sos_id}")
        self.assertIsNone(sos_check["team_id"])

        # Confirm GET /api/teams includes equipment for all 5 DEMO teams
        code_t, teams = api_request("GET", "/api/teams", headers=auth)
        self.assertEqual(code_t, 200)
        self.assertTrue(all(bool(t["equipment"]) for t in teams))

        # 3. under_review -> approved (no team required yet)
        for st in ("under_review", "approved"):
            code_st, updated = api_request(
                "PATCH",
                f"/api/sos/{sos_id}/status",
                {"status": st, "approved_by": "stage7-dispatcher"},
                auth,
            )
            self.assertEqual(code_st, 200)
            self.assertEqual(updated["status"], st)

        # 4. team_assigned, en_route, arrived WITHOUT a team_id must return 400
        for st in ("team_assigned", "en_route", "arrived"):
            code_req, _ = api_request(
                "PATCH",
                f"/api/sos/{sos_id}/status",
                {"status": st, "team_id": None, "approved_by": "stage7-dispatcher"},
                auth,
            )
            self.assertEqual(code_req, 400, f"Expected 400 for {st} without team_id")

        # 5. Explicitly assign Team 1 -> team becomes busy
        code_asg, assigned = api_request(
            "PATCH",
            f"/api/sos/{sos_id}/status",
            {
                "status": "team_assigned",
                "team_id": 1,
                "approved_by": "stage7-dispatcher",
                "note": "Alpha boat unit approved after review",
            },
            auth,
        )
        self.assertEqual(code_asg, 200)
        self.assertEqual(assigned["team_id"], 1)
        _, teams_busy = api_request("GET", "/api/teams", headers=auth)
        self.assertFalse(next(t for t in teams_busy if t["id"] == 1)["available"])

        # 6. Progress en_route -> arrived (Team 1 stays busy)
        for st in ("en_route", "arrived"):
            code_p, prog = api_request(
                "PATCH",
                f"/api/sos/{sos_id}/status",
                {"status": st, "approved_by": "stage7-dispatcher"},
                auth,
            )
            self.assertEqual(code_p, 200)
            self.assertEqual(prog["team_id"], 1)
            _, teams_mid = api_request("GET", "/api/teams", headers=auth)
            self.assertFalse(next(t for t in teams_mid if t["id"] == 1)["available"])

        # 7. Complete mission -> Team 1 becomes available again
        code_done, done_sos = api_request(
            "PATCH",
            f"/api/sos/{sos_id}/status",
            {"status": "completed", "approved_by": "stage7-dispatcher", "note": "Evacuated safely"},
            auth,
        )
        self.assertEqual(code_done, 200)
        self.assertEqual(done_sos["status"], "completed")
        _, teams_free = api_request("GET", "/api/teams", headers=auth)
        self.assertTrue(next(t for t in teams_free if t["id"] == 1)["available"])

        # 8. Verify citizen updates timeline, mission record, and audit log
        _, updates = api_request("GET", f"/api/sos/{sos_id}/updates")
        statuses_seen = {u["status"] for u in updates}
        for expected in ("under_review", "approved", "team_assigned", "en_route", "arrived", "completed"):
            self.assertIn(expected, statuses_seen)

        _, missions = api_request("GET", "/api/missions", headers=auth)
        self.assertTrue(any(m["sos_id"] == sos_id and m["team_id"] == 1 and m["status"] == "completed" for m in missions))

        _, logs = api_request("GET", "/api/audit-logs?limit=50", headers=auth)
        self.assertTrue(any(l["entity_id"] == sos_id and l["actor"] == "stage7-dispatcher" for l in logs))

        # 9. Verify unable_to_complete frees the assigned team and saves the note
        code2, sos2 = api_request(
            "POST",
            "/api/sos",
            {"message": "DEMO Stage 7: Blocked access test", "lat": 22.501, "lng": 88.32, "people": 2, "category": "rescue"},
        )
        self.assertEqual(code2, 201)
        api_request(
            "PATCH",
            f"/api/sos/{sos2['id']}/status",
            {"status": "team_assigned", "team_id": 4, "approved_by": "stage7-dispatcher"},
            auth,
        )
        _, teams_t4_busy = api_request("GET", "/api/teams", headers=auth)
        self.assertFalse(next(t for t in teams_t4_busy if t["id"] == 4)["available"])

        code_u, _ = api_request(
            "PATCH",
            f"/api/sos/{sos2['id']}/status",
            {"status": "unable_to_complete", "approved_by": "stage7-dispatcher", "note": "Live power line hazard"},
            auth,
        )
        self.assertEqual(code_u, 200)
        _, teams_t4_free = api_request("GET", "/api/teams", headers=auth)
        self.assertTrue(next(t for t in teams_t4_free if t["id"] == 4)["available"])
        _, updates2 = api_request("GET", f"/api/sos/{sos2['id']}/updates")
        self.assertTrue(any(u["status"] == "unable_to_complete" and "power line" in u["message"].lower() for u in updates2))

    def test_07_stage8_shelters_and_resource_allocation(self):
        auth = {"X-Dispatch-Pin": TEST_PIN}

        # 1. Shelters include Stage 8 metadata
        code_s, shelters = api_request("GET", "/api/shelters/nearby?lat=22.5726&lng=88.3639&limit=10")
        self.assertEqual(code_s, 200)
        self.assertEqual(len(shelters), 5)
        for sh in shelters:
            self.assertTrue(sh["is_demo"])
            self.assertTrue(sh["location_label"])
            self.assertIsInstance(sh["facilities"], list)
            self.assertGreater(len(sh["facilities"]), 0)
            self.assertTrue(sh["accessibility"])
            self.assertEqual(sh["available_capacity"], max(0, sh["capacity"] - sh["occupancy"]))
            self.assertIsNotNone(sh["updated_at"])

        # 2. Shelter filters work server-side
        _, acc = api_request("GET", "/api/shelters/nearby?lat=22.5726&lng=88.3639&accessible_only=true")
        self.assertTrue(len(acc) >= 3 and all(s["is_accessible"] for s in acc))

        _, kitchen = api_request("GET", "/api/shelters/nearby?lat=22.5726&lng=88.3639&facility=Community%20kitchen")
        self.assertEqual(len(kitchen), 1)
        self.assertIn("Jadavpur", kitchen[0]["name"])

        _, big = api_request("GET", "/api/shelters/nearby?lat=22.5726&lng=88.3639&min_available=100")
        self.assertTrue(len(big) >= 1 and all(s["available_capacity"] >= 100 for s in big))

        _, close = api_request("GET", "/api/shelters/nearby?lat=22.5726&lng=88.3639&max_distance_km=5")
        self.assertTrue(len(close) >= 1 and all(s["distance_km"] <= 5.0 for s in close))

        # 3. Transparent allocation recommendation caps at available stock & never modifies DB
        _, resources = api_request("GET", "/api/resources", headers=auth)
        medicine = next(r for r in resources if r["category"] == "Medicine")
        before_stock = medicine["stock"]

        code_rec, rec_body = api_request(
            "POST",
            "/api/resources/recommend-allocation",
            {
                "resource_id": medicine["id"],
                "people_affected": 500,
                "severity": "high",
                "shelter_id": shelters[0]["id"],
            },
            auth,
        )
        self.assertEqual(code_rec, 200)
        rec = rec_body["recommendations"][0]
        self.assertTrue(rec["requires_human_approval"])
        self.assertEqual(rec["recommended_qty"], before_stock)
        self.assertGreater(rec["shortfall_qty"], 0)
        self.assertIsNotNone(rec["distance_km"])
        self.assertGreaterEqual(len(rec["steps"]), 3)

        # Verify stock unchanged after recommendation
        _, resources_check = api_request("GET", "/api/resources", headers=auth)
        self.assertEqual(next(r for r in resources_check if r["id"] == medicine["id"])["stock"], before_stock)

        # 4. Reject over-allocation (> available stock)
        code_over, _ = api_request(
            "POST",
            "/api/resources/allocate",
            {
                "resource_id": medicine["id"],
                "quantity": before_stock + 5,
                "destination": shelters[0]["name"],
                "approved_by": "stage8-dispatcher",
            },
            auth,
        )
        self.assertEqual(code_over, 400)

        # 5. Valid human-approved allocation deducts stock & logs to inventory history
        code_alloc, alloc_res = api_request(
            "POST",
            "/api/resources/allocate",
            {
                "resource_id": medicine["id"],
                "quantity": 10,
                "destination": shelters[0]["name"],
                "shelter_id": shelters[0]["id"],
                "people_affected": 20,
                "severity": "high",
                "approved_by": "stage8-dispatcher",
                "note": "Initial ORS dispatch",
            },
            auth,
        )
        self.assertEqual(code_alloc, 200)
        self.assertEqual(alloc_res["resource"]["stock"], before_stock - 10)
        self.assertTrue(alloc_res["allocation"]["is_demo"])

        code_hist, hist = api_request("GET", "/api/resources/history", headers=auth)
        self.assertEqual(code_hist, 200)
        self.assertTrue(
            any(
                h["action"] == "resource_allocation"
                and h["actor"] == "stage8-dispatcher"
                and "Initial ORS dispatch" in (h["details"] or "")
                for h in hist
            )
        )

    def test_08_stage9_innovations(self):
        auth = {"X-Dispatch-Pin": TEST_PIN}

        # 1. Offline SOS idempotency protection (retry with same client_request_id returns same record)
        idem_key = "rg-test-idem-key-123456"
        code1, first = api_request(
            "POST",
            "/api/sos",
            {
                "message": "DEMO Stage 9: Water rising near Howrah ghat",
                "lat": 22.5890,
                "lng": 88.2950,
                "people": 3,
                "category": "rescue",
                "client_request_id": idem_key,
            },
        )
        self.assertEqual(code1, 201)

        code2, second = api_request(
            "POST",
            "/api/sos",
            {
                "message": "DEMO Stage 9: Water rising near Howrah ghat",
                "lat": 22.5890,
                "lng": 88.2950,
                "people": 3,
                "category": "rescue",
                "client_request_id": idem_key,
            },
        )
        self.assertEqual(code2, 200)
        self.assertEqual(second["id"], first["id"])

        _, all_sos = api_request("GET", "/api/sos", headers=auth)
        matches = [s for s in all_sos if s.get("client_request_id") == idem_key]
        self.assertEqual(len(matches), 1)

        # 2. Citizen feedback submission & retrieval
        code_fb, fb = api_request(
            "POST",
            f"/api/sos/{first['id']}/feedback",
            {"rating": 5, "comment": "Very clear tracking status"},
        )
        self.assertEqual(code_fb, 201)
        self.assertEqual(fb["rating"], 5)

        code_fbl, fb_list = api_request("GET", f"/api/sos/{first['id']}/feedback")
        self.assertEqual(code_fbl, 200)
        self.assertEqual(len(fb_list), 1)

        # 3. AI situation summary (privacy-safe aggregate, marked as suggestion)
        code_sum, summary = api_request("GET", "/api/ai/situation-summary", headers=auth)
        self.assertEqual(code_sum, 200)
        self.assertTrue(summary["is_ai_suggestion"])
        self.assertIn("not verified", summary["notice"].lower())
        self.assertIn("coarse", summary["privacy_note"].lower())
        self.assertGreaterEqual(len(summary["categories"]), 1)
        self.assertGreaterEqual(len(summary["top_areas"]), 1)
        self.assertGreaterEqual(len(summary["recommendations"]), 1)
        self.assertIn("utilization_pct", summary["shelter_pressure"])
        self.assertIn("shortages", summary)

        # 4. Transparency history (no raw GPS exposed, IDs masked)
        code_tr, tr = api_request("GET", "/api/transparency/history?limit=15", headers=auth)
        self.assertEqual(code_tr, 200)
        self.assertGreaterEqual(len(tr["incident_history"]), 1)
        self.assertGreaterEqual(len(tr["dispatcher_history"]), 1)
        self.assertGreaterEqual(len(tr["allocation_history"]), 1)
        self.assertGreaterEqual(len(tr["citizen_feedback"]), 1)
        for entry in tr["incident_history"]:
            self.assertNotIn("lat", entry)
            self.assertNotIn("lng", entry)
            self.assertTrue(entry["sos_id_masked"].endswith("…"))
        for fb_entry in tr["citizen_feedback"]:
            self.assertNotIn("lat", fb_entry)
            self.assertNotIn("lng", fb_entry)


if __name__ == "__main__":
    unittest.main(verbosity=2)

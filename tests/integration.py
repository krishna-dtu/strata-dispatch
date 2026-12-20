"""Standard-library black-box HTTP, WebSocket, concurrency and restart tests."""

import base64
import concurrent.futures
import csv
import http.client
import io
import json
import os
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

EXE = str(Path(sys.argv.pop(1)).resolve())
ROOT = Path(__file__).resolve().parents[1]
PASS = "Demo Only Test 42!"


class Client:
    def __init__(self, port):
        self.port = port
        self.cookie = ""

    def request(self, path, method="GET", data=None, status=200, extra=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        headers = {
            "X-Strata": "1",
            "Content-Type": "application/json",
            "Cookie": self.cookie,
        }
        headers.update(extra or {})
        body = (
            data
            if isinstance(data, bytes)
            else json.dumps(data if data is not None else {})
        )
        c.request(method, "/api/" + path, None if method == "GET" else body, headers)
        r = c.getresponse()
        raw = r.read()
        c.close()
        if r.status != status:
            raise AssertionError((path, r.status, status, raw[:200]))
        if r.getheader("Set-Cookie"):
            cookie = r.getheader("Set-Cookie")
            if "HttpOnly" not in cookie or "SameSite=Strict" not in cookie:
                raise AssertionError("Cookie missing policy")
            self.cookie = cookie.split(";", 1)[0]
        return (
            raw.decode()
            if path.startswith("export/") and status == 200
            else json.loads(raw)
        )

    def post(self, path, data=None, status=200, extra=None):
        return self.request(path, "POST", data, status, extra)

    def websocket(self, allowed=True, origin=None, path="/live", host=None, protocols=""):
        sock = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        key = base64.b64encode(os.urandom(16)).decode()
        host = host or f"127.0.0.1:{self.port}"
        protocol_header = f"Sec-WebSocket-Protocol: {protocols}\r\n" if protocols else ""
        req = (
            f"GET {path} HTTP/1.1\r\nHost: {host}\r\nConnection: Upgrade\r\n"
            f"Upgrade: websocket\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
            f"Cookie: {self.cookie}\r\nOrigin: {origin or 'http://' + host}\r\n"
            f"{protocol_header}\r\n"
        )
        sock.sendall(req.encode())
        stream = sock.makefile("rb")
        first = stream.readline()
        headers = {}
        for line in iter(stream.readline, b"\r\n"):
            if not line:
                break
            key, value = line.decode().split(":", 1)
            headers[key.lower()] = value.strip()
        sock.close()
        if (b" 101 " in first) != allowed:
            stream.close()
            raise AssertionError(first)
        if protocols and allowed and headers.get("sec-websocket-protocol") != "strata.v2":
            stream.close()
            raise AssertionError("Incorrect WebSocket subprotocol")
        return stream


def read_message(stream):
    header = stream.read(2)
    if len(header) != 2 or header[0] != 129 or header[1] >= 128:
        raise AssertionError(header)
    size = header[1]
    if size == 126:
        size = int.from_bytes(stream.read(2), "big")
    elif size == 127:
        size = int.from_bytes(stream.read(8), "big")
    if size > 2_000_000:
        raise AssertionError("Unexpected payload size")
    return json.loads(stream.read(size))


def event(stream):
    return read_message(stream)["event"]


def next_event(stream, name):
    for _ in range(40):
        frame = read_message(stream)
        if frame["event"] == name:
            return frame
    raise AssertionError("Missing " + name)


class Integration(unittest.TestCase):
    def start(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.proc = subprocess.Popen(
            [EXE, "--port", str(self.port), "--db", str(self.path)],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            text=True,
        )
        self.url = self.proc.stdout.readline().strip()
        self.c = Client(self.port)
        for _ in range(100):
            try:
                return self.c.request("session")
            except OSError:
                time.sleep(0.04)
        self.fail("Server failed to start")

    def stop(self):
        if self.proc.poll() is None:
            self.proc.terminate()
            self.proc.wait(timeout=5)
        self.proc.stdout.close()

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "campus.db"
        self.addCleanup(self.stop)
        self.assertTrue(self.start()["setup"])
        self.credentials = {"name": "admin", "password": PASS}
        self.c.post("setup", {**self.credentials, "code": self.url.split("#setup=")[1]})

    def test_auth_policy(self):
        guest = Client(self.port)
        guest.request("snapshot", status=401)
        guest.post("setup", self.credentials, 409)
        guest.post("login", {"name": "admin", "password": "wrong"}, 401)
        guest.post("login", self.credentials, 403, {"Origin": "https://example.org"})
        guest.post("login", self.credentials, 403, {"X-Strata": ""})
        guest.post("login", self.credentials, 415, {"Content-Type": "text/plain"})
        guest.request("session", status=403, extra={"Host": "example.org"})
        self.c.request("users/1", "DELETE", status=409)
        reader = self.c.post(
            "users", {"name": "reader", "password": PASS, "role": "viewer"}, 201
        )
        guest.post("login", {"name": "reader", "password": PASS})
        guest.request("bins")
        guest.post("bins/1/fill", status=403)
        guest.request("audit", status=403)
        guest.post("routes/preview", {"vehicle_id": 1, "threshold": 80})
        self.c.request(
            f"users/{reader['id']}", "PUT", {"role": "operator", "enabled": True}
        )
        guest.request("snapshot", status=401)
        guest.post("login", {"name": "reader", "password": PASS})
        guest.post("bins/1/fill")
        guest.request("bins/1", "DELETE", status=403)
        guest.post("users", status=403)
        self.c.request("users/2", "DELETE")
        guest.request("snapshot", status=401)
        self.c.post("password", {"current": PASS, "password": PASS + "x"})
        self.c.request("bins", status=401)
        self.c.post("login", {"name": "admin", "password": PASS + "x"})
        self.c.post("logout")
        self.c.request("session")
        self.c.request("bins", status=401)
        self.assertNotIn(PASS.encode(), self.path.read_bytes())

    def test_validation_exports_and_assets(self):
        c = self.c
        for body in [b"{", b"[]", b'{"value":[[[[[[[]]]]]]]}', b'{"fill":NaN}']:
            c.post("bins", body, 400)
        c.post("bins", b" " * 20000, 413)
        c.request("bins/2147483648", status=400)
        c.request("bins/2x", status=400)
        c.request("bins/9999", status=404)
        c.request("analytics/3", status=422)
        b = {
            "name": '=Test,"alpha" <b>',
            "node": 2,
            "type": "food",
            "capacity": 130,
            "fill": 23,
        }
        for bad in [
            {"fill": -1},
            {"fill": 101},
            {"fill": "0"},
            {"node": 0},
            {"type": "bogus"},
            {"name": " "},
            {"node": 2.5},
            {"name": "x\x00y"},
            {"capacity": 2**63 + 2},
            {"extra": "x"},
        ]:
            c.post("bins", {**b, **bad}, 422)
        item = c.post("bins", b, 201)
        c.post("bins", b, 409)
        rows = list(csv.DictReader(io.StringIO(c.request("export/bins"))))
        self.assertEqual(rows[-1]["name"], "'" + b["name"])
        url = f"bins/{item['id']}"
        c.request(url, "PUT", {**b, "name": "New name", "fill": 95})
        self.assertEqual(c.post(url + "/sort")["recovered"], 49.4)
        c.request(url, "PUT", {**b, "previous_fill": 23}, 409)
        self.assertEqual(c.request(url)["fill"], 95)
        c.request(url, "DELETE")
        c.request(url, status=404)
        self.assertEqual(len(c.request(url + "/history")), 2)
        for key in ["pickups", "readings", "routes"]:
            self.assertTrue(c.request("export/" + key).startswith("dataset,"))
        v = c.post(
            "vehicles", {"name": "Van", "capacity": 60, "maintenance": False}, 201
        )
        url = f"vehicles/{v['id']}"
        c.request(url, "PUT", {"name": "Van 2", "capacity": 42, "maintenance": True})
        c.post("routes/preview", {"vehicle_id": v["id"], "threshold": 80}, 409)
        c.request(url, "DELETE")
        c.request(url, status=404)

    def test_trip_and_restart(self):
        c = self.c
        config = {"vehicle_id": 1, "threshold": 80}
        preview = c.post("routes/preview", config)
        self.assertEqual(preview["optimized"]["metres"], 3890.88)
        self.assertEqual(preview["baseline"]["metres"], 5600.7)
        c.post("bins/1/fill")
        c.post("trips", {**config, "revision": preview["revision"]}, 409)
        plan = c.post("routes/preview", config)
        t = c.post("trips", {**config, "revision": plan["revision"]}, 201)
        self.assertEqual(t["state"], "planned")
        sequence = plan["optimized"]["order"]
        c.post("trips/1/collect", {"bin_id": sequence[0]}, 409)
        c.post("routes/preview", config, 409)
        c.post(f"bins/{sequence[0]}/fill", status=409)
        c.request("vehicles/1", "DELETE", status=409)
        c.post("trips/1/start")
        c.post("trips/1/collect", {"bin_id": sequence[1]}, 409)
        c.post("lab/step", {"hours": 1})
        self.stop()
        self.assertFalse(self.start()["setup"])
        c = self.c
        c.post("login", self.credentials)
        self.assertEqual(c.request("trips/1")["state"], "active")
        self.assertEqual(c.request("positions")[0]["seq"], 1)
        for bin_id in sequence:
            t = c.post("trips/1/collect", {"bin_id": bin_id})
            self.assertEqual(c.request(f"bins/{bin_id}")["fill"], 0)
        self.assertEqual(t["state"], "completed")
        c.post("trips/1/collect", {"bin_id": sequence[-1]}, 409)
        self.assertEqual(c.request("analytics/7")["routes"]["count"], 1)
        with sqlite3.connect(self.path) as sql:
            self.assertEqual(
                sql.execute("SELECT count(*) FROM pickups WHERE trip_id=1").fetchone()[
                    0
                ],
                7,
            )
            self.assertEqual(sql.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertFalse(sql.execute("PRAGMA foreign_key_check").fetchall())
        sql.close()

    def test_limited_vehicle_cancellation(self):
        c = self.c
        config = {"vehicle_id": 2, "threshold": 80}
        p = c.post("routes/preview", config)
        self.assertTrue(p["deferred"])
        self.assertLessEqual(p["load"], 650)
        c.post("trips", {**config, "revision": p["revision"]}, 201)
        c.post("trips/1/start")
        first = p["optimized"]["order"][0]
        c.post("trips/1/collect", {"bin_id": first})
        t = c.post("trips/1/cancel")
        self.assertEqual(t["stops"][0]["state"], "collected")
        self.assertTrue(all(x["state"] == "skipped" for x in t["stops"][1:]))
        self.assertFalse(any(x["trip_id"] for x in c.request("bins")))
        c.post("trips/1/start", status=409)

    def test_concurrent_updates(self):
        c = self.c
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(lambda _: c.post("bins/1/fill", {"amount": 1}), range(32)))
        self.assertEqual(c.request("bins/1")["fill"], 72)
        self.assertEqual(len(c.request("audit")), 33)

    def test_websocket_and_timer(self):
        c = self.c
        Client(self.port).websocket(False).close()
        c.websocket(False, "https://example.org").close()
        with c.websocket() as stream:
            self.assertEqual(event(stream), "ready")
            c.request(
                "lab", "PUT", {"scenario": "festival", "seconds": 2, "running": True}
            )
            self.assertEqual(event(stream), "refresh")
            self.assertEqual(event(stream), "refresh")
            c.request(
                "lab", "PUT", {"scenario": "quiet", "seconds": 5, "running": False}
            )
            self.assertGreater(c.request("lab")["hour"], 326)
            self.assertGreater(c.request("bins/1")["fill"], 40)

    def test_live_replication_and_tracking(self):
        c = self.c
        url = "/live?stream=2"
        Client(self.port).websocket(False, path=url).close()
        c.websocket(False, "https://example.org", url).close()
        with c.websocket(path=url) as a, c.websocket(path=url) as b:
            start = read_message(a)
            self.assertEqual(start, read_message(b))
            self.assertEqual(start["event"], "snapshot")
            self.assertEqual(start["positions"], [])
            self.assertNotIn("users", start["data"])
            self.assertNotIn("audit", start["data"])
            config = {"vehicle_id": 1, "threshold": 80}
            t = c.post("trips", {**config, "revision": start["revision"]}, 201)
            frame = next_event(a, "patch")
            self.assertEqual(frame, next_event(b, "patch"))
            self.assertEqual(frame["from"], start["revision"])
            self.assertNotIn("campus", frame["data"])
            self.assertEqual(frame["data"]["trips"][0]["state"], "planned")
            c.post("trips/1/start")
            active = next_event(a, "patch")
            self.assertEqual(active, next_event(b, "patch"))
            self.assertEqual(active["from"], frame["revision"])
            v = active["positions"][0]
            self.assertTrue(v["simulated"])
            self.assertEqual(v["seq"], 1)
            moving = next_event(a, "motion")
            self.assertNotIn("data", moving)
            self.assertEqual(moving["revision"], active["revision"])
            m = moving["positions"][0]
            self.assertLess(m["remaining_m"], v["remaining_m"])
            self.assertNotEqual((m["x"], m["y"]), (v["x"], v["y"]))
            c.post("trips/1/collect", {"bin_id": t["stops"][0]["bin_id"]})
            pickup = next_event(b, "patch")
            self.assertEqual(pickup["positions"][0]["seq"], 2)
            self.assertEqual(pickup["data"]["pickups"][0]["trip_id"], 1)
            self.assertEqual(c.request("positions")[0]["seq"], 2)
        with c.websocket(path=url) as stream:
            snap = read_message(stream)
            self.assertEqual(snap["revision"], pickup["revision"])
            self.assertEqual(snap["positions"][0]["seq"], 2)
            c.post("trips/1/cancel")
            self.assertEqual(next_event(stream, "patch")["positions"], [])
            self.assertEqual(c.request("positions"), [])

    def test_upgrade_from_original_strata_schema(self):
        # Version 1 has the same tables and route snapshots except for live_legs.
        config = {"vehicle_id": 1, "threshold": 80}
        preview = self.c.post("routes/preview", config)
        t = self.c.post("trips", {**config, "revision": preview["revision"]}, 201)
        self.c.post("trips/1/start")
        self.stop()
        with sqlite3.connect(str(self.path)) as db:
            db.execute("DROP TABLE live_legs")
        db.close()
        self.assertFalse(self.start()["setup"])
        self.c.post("login", self.credentials)
        point = self.c.request("positions")[0]
        self.assertTrue(point["arrived"])
        self.assertEqual(point["bin_id"], t["stops"][0]["bin_id"])
        self.assertEqual(len(self.c.request("bins")), 18)
        self.c.post("trips/1/collect", {"bin_id": point["bin_id"]})
        self.assertEqual(self.c.request("positions")[0]["seq"], 2)
        self.assertEqual(self.c.request("trips/1")["state"], "active")

    def test_duplicate_dispatch(self):
        c = self.c
        req = {"vehicle_id": 1, "threshold": 80, "revision": 0}

        def attempt(_):
            try:
                c.post("trips", req, 201)
                return "created"
            except AssertionError as error:
                if error.args[0][1] == 409:
                    return "conflict"
                raise

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(attempt, range(2)))
        self.assertCountEqual(outcomes, ["created", "conflict"])
        self.assertEqual(len(c.request("trips")), 1)
        self.assertEqual(sum(bool(b["trip_id"]) for b in c.request("bins")), 7)

    def test_split_deployment(self):
        self.stop()
        host = "api.example.test"
        frontend = "https://dispatch.example.test"
        env = dict(os.environ, PORT=str(self.port), STRATA_DB_PATH=str(self.path),
                   STRATA_PUBLIC_URL=f"https://{host}", STRATA_ALLOWED_ORIGINS=frontend)
        self.proc = subprocess.Popen([EXE], cwd=ROOT, env=env, stdout=subprocess.PIPE, text=True)
        self.assertIn(f"https://{host}/", self.proc.stdout.readline())
        client = Client(self.port)

        def raw(method, path, headers=None):
            connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
            try:
                connection.request(method, path, headers=headers or {})
                response = connection.getresponse()
                return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read()
            finally:
                connection.close()

        self.assertEqual(json.loads(raw("GET", "/health")[2]), {"status": "ok"})
        self.assertEqual(raw("GET", "/collections/fleet", {"Host": host})[0], 200)
        origin = {"Host": host, "Origin": frontend}
        status, headers, _ = raw("OPTIONS", "/api/login", {
            **origin, "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-strata,x-strata-session",
        })
        self.assertEqual(status, 204)
        self.assertEqual(headers["access-control-allow-origin"], frontend)
        self.assertIn("Authorization", headers["access-control-allow-headers"])
        self.assertNotIn("access-control-allow-credentials", headers)
        status, headers, _ = raw("OPTIONS", "/api/login", {**origin, "Origin": frontend + ".invalid"})
        self.assertEqual(status, 403)
        self.assertNotIn("access-control-allow-origin", headers)
        same_origin = {"Host": host, "Origin": f"https://{host}"}
        client.post("login", self.credentials, extra=same_origin)
        self.assertEqual(raw("GET", "/api/snapshot", {**origin, "Cookie": client.cookie})[0], 401)
        bearer = client.post("login", self.credentials, extra={**origin, "X-Strata-Session": "bearer"})["token"]
        auth = {**origin, "Authorization": f"Bearer {bearer}"}
        self.assertEqual(len(client.request("snapshot", extra=auth)["bins"]), 18)
        protocol = f"strata.v2, session.{bearer}"
        client.websocket(False, host=host, origin=frontend).close()
        client.websocket(False, host=host, origin=frontend + ".invalid", protocols=protocol).close()
        with client.websocket(host=host, origin=frontend, path="/live?stream=2", protocols=protocol) as stream:
            self.assertEqual(event(stream), "snapshot")
            client.post("bins/1/fill", {"amount": 10}, extra=auth)
            self.assertEqual(event(stream), "patch")
        client.post("logout", extra=auth)
        client.websocket(False, host=host, origin=frontend, protocols=protocol).close()

    def test_rate_limit(self):
        guest = Client(self.port)
        for _ in range(8):
            guest.post("login", {"name": "nobody", "password": PASS}, 401)
        guest.post("login", self.credentials, 429)


if __name__ == "__main__":
    unittest.main(verbosity=2)

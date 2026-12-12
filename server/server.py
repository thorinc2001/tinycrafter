#!/usr/bin/env python3
"""TinyCrafter server: serves the web app and a small JSON API.

Standard library only. Data is stored as JSON files in DATA_DIR (default /data):
  prices.json            user price overrides  {"prices": {key: price}}
  projects/<id>.json     saved designs
API:
  GET  /api/health
  GET  /api/prices            PUT /api/prices        {"prices": {...}}
  GET  /api/projects          POST /api/projects     {name, design, progress}
  GET  /api/projects/<id>     PUT /api/projects/<id> DELETE /api/projects/<id>
  GET  /api/models            POST /api/models       {"model": {...}}  (custom models)
  DELETE /api/models/<id>
"""
import json
import mimetypes
import os
import re
import tempfile
import time
import uuid
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.environ.get("WEB_DIR", os.path.join(ROOT, "..", "web"))
DATA_DIR = os.environ.get("DATA_DIR", "/data")
PORT = int(os.environ.get("PORT", "8080"))
MAX_BODY = 2 * 1024 * 1024
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("image/svg+xml", ".svg")


def _atomic_write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), suffix=".tmp")
    with os.fdopen(fd, "w") as f:
        json.dump(obj, f, indent=1)
    os.replace(tmp, path)


def _read(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def projects_dir():
    return os.path.join(DATA_DIR, "projects")


def models_dir():
    return os.path.join(DATA_DIR, "models")


class Handler(SimpleHTTPRequestHandler):
    server_version = "TinyCrafter/1.0"

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=WEB_DIR, **kw)

    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)

    # --- helpers
    def _json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ValueError("body too large")
        raw = self.rfile.read(n) if n else b"{}"
        data = json.loads(raw or b"{}")
        if not isinstance(data, dict):
            raise ValueError("expected a JSON object")
        return data

    def _route(self):
        path = urlparse(self.path).path
        parts = [unquote(p) for p in path.strip("/").split("/") if p]
        return parts

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    # --- methods
    def do_GET(self):
        p = self._route()
        if p[:1] != ["api"]:
            return super().do_GET()
        try:
            if p == ["api", "health"]:
                return self._json({"ok": True, "time": time.time()})
            if p == ["api", "prices"]:
                return self._json(_read(os.path.join(DATA_DIR, "prices.json"), {"prices": {}}))
            if p == ["api", "projects"]:
                out = []
                d = projects_dir()
                if os.path.isdir(d):
                    for fn in os.listdir(d):
                        if fn.endswith(".json"):
                            pr = _read(os.path.join(d, fn), None)
                            if pr:
                                out.append({"id": pr.get("id"), "name": pr.get("name"), "updated": pr.get("updated"),
                                            "modelId": (pr.get("design") or {}).get("modelId")})
                return self._json({"projects": out})
            if p == ["api", "models"]:
                out = []
                d = models_dir()
                if os.path.isdir(d):
                    for fn in sorted(os.listdir(d)):
                        if fn.endswith(".json"):
                            mo = _read(os.path.join(d, fn), None)
                            if mo:
                                out.append(mo)
                return self._json({"models": out})
            if len(p) == 3 and p[1] == "projects" and ID_RE.match(p[2]):
                pr = _read(os.path.join(projects_dir(), p[2] + ".json"), None)
                return self._json(pr) if pr else self._json({"error": "not found"}, 404)
            return self._json({"error": "not found"}, 404)
        except Exception as e:  # noqa: BLE001
            return self._json({"error": str(e)}, 500)

    def do_PUT(self):
        p = self._route()
        try:
            data = self._body()
            if p == ["api", "prices"]:
                prices = data.get("prices", {})
                if not isinstance(prices, dict):
                    raise ValueError("prices must be an object")
                clean = {str(k)[:64]: float(v) for k, v in prices.items() if isinstance(v, (int, float)) and v >= 0}
                _atomic_write(os.path.join(DATA_DIR, "prices.json"), {"prices": clean})
                return self._json({"ok": True, "count": len(clean)})
            if len(p) == 3 and p[1] == "projects" and ID_RE.match(p[2]):
                return self._save_project(data, p[2])
            return self._json({"error": "not found"}, 404)
        except (ValueError, json.JSONDecodeError) as e:
            return self._json({"error": str(e)}, 400)

    def do_POST(self):
        p = self._route()
        try:
            data = self._body()
            if p == ["api", "projects"]:
                return self._save_project(data, uuid.uuid4().hex[:12])
            if p == ["api", "models"]:
                model = data.get("model")
                if not isinstance(model, dict) or not ID_RE.match(str(model.get("id", ""))):
                    raise ValueError("model with a valid id is required")
                if len(json.dumps(model)) > 200_000:
                    raise ValueError("model too large")
                _atomic_write(os.path.join(models_dir(), model["id"] + ".json"), model)
                return self._json({"ok": True, "id": model["id"]})
            return self._json({"error": "not found"}, 404)
        except (ValueError, json.JSONDecodeError) as e:
            return self._json({"error": str(e)}, 400)

    def do_DELETE(self):
        p = self._route()
        if len(p) == 3 and p[:2] == ["api", "models"] and ID_RE.match(p[2]):
            try:
                os.remove(os.path.join(models_dir(), p[2] + ".json"))
                return self._json({"ok": True})
            except FileNotFoundError:
                return self._json({"error": "not found"}, 404)
        if len(p) == 3 and p[:2] == ["api", "projects"] and ID_RE.match(p[2]):
            try:
                os.remove(os.path.join(projects_dir(), p[2] + ".json"))
                return self._json({"ok": True})
            except FileNotFoundError:
                return self._json({"error": "not found"}, 404)
        return self._json({"error": "not found"}, 404)

    def _save_project(self, data, pid):
        if not isinstance(data.get("design"), dict):
            raise ValueError("design is required")
        rec = {
            "id": pid,
            "name": str(data.get("name") or "Untitled")[:120],
            "design": data["design"],
            "progress": data.get("progress") if isinstance(data.get("progress"), dict) else {},
            "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        _atomic_write(os.path.join(projects_dir(), pid + ".json"), rec)
        return self._json({"ok": True, "id": pid})


def main():
    os.makedirs(projects_dir(), exist_ok=True)
    os.makedirs(models_dir(), exist_ok=True)
    httpd = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"TinyCrafter listening on http://0.0.0.0:{PORT}  (web: {os.path.abspath(WEB_DIR)}, data: {DATA_DIR})", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

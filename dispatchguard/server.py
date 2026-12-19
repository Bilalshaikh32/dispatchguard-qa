"""Loopback-only demo server. Static assets are allowlisted and no real data is needed."""

import argparse
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from . import store

STATIC = Path(__file__).with_name("static")
ASSETS = {
    "/": ("index.html", "text/html"),
    "/app.js": ("app.js", "application/javascript"),
    "/style.css": ("style.css", "text/css"),
    "/dispatch-mark.svg": ("dispatch-mark.svg", "image/svg+xml"),
    "/warehouse-racks.webp": ("warehouse-racks.webp", "image/webp"),
}
ORDER_PATH = re.compile(r"/api/orders/([1-9][0-9]{0,8})")
MOVE_PATH = re.compile(r"/api/orders/([1-9][0-9]{0,8})/transition")


class Handler(BaseHTTPRequestHandler):
    def send_payload(self, status, data, media="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", media if media.startswith("image/") else media + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, status, value):
        self.send_payload(status, json.dumps(value, separators=(",", ":")).encode())

    def body(self):
        if self.headers.get_content_type() != "application/json":
            raise store.DomainError(415, "MEDIA_TYPE", "Use application/json.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise store.DomainError(400, "BODY_LENGTH", "Invalid content length.") from exc
        if not 1 <= length <= 2048:
            raise store.DomainError(400, "BODY_LENGTH", "Send a small JSON object.")
        try:
            payload = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeError) as exc:
            raise store.DomainError(400, "MALFORMED_JSON", "Body is not valid JSON.") from exc
        if not isinstance(payload, dict):
            raise store.DomainError(422, "OBJECT_REQUIRED", "Send a JSON object.")
        return payload

    def handle_request(self, method):
        path = urlsplit(self.path).path
        try:
            if method == "GET" and path in ASSETS:
                asset, mime = ASSETS[path]
                self.send_payload(200, (STATIC / asset).read_bytes(), mime)
                return
            if method == "GET" and path == "/health":
                self.send_json(200, {"status": "ready"})
                return
            if method == "GET" and path == "/api/board":
                self.send_json(200, store.snapshot(self.server.db_path))
                return
            if method == "GET" and (match := ORDER_PATH.fullmatch(path)):
                self.send_json(200, store.order_details(self.server.db_path, int(match[1])))
                return
            if method == "POST" and path == "/api/orders":
                self.send_json(201, store.reserve(self.server.db_path, self.body().get("quantity")))
                return
            if method == "POST" and (match := MOVE_PATH.fullmatch(path)):
                self.send_json(200, store.transition(self.server.db_path, int(match[1]), self.body().get("to")))
                return
            raise store.DomainError(404, "ROUTE_NOT_FOUND", "Route not found.")
        except store.DomainError as error:
            self.send_json(error.status, {"error": {"code": error.code, "message": str(error)}})

    def do_GET(self):
        self.handle_request("GET")

    def do_POST(self):
        self.handle_request("POST")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=".local/dispatchguard.sqlite")
    parser.add_argument("--port", default=8472, type=int)
    args = parser.parse_args()
    store.initialize(args.db)
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.db_path = args.db
        print(f"DispatchGuard at http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

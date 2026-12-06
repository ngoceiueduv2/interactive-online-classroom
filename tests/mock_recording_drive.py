"""Loopback Drive protocol double. It stores synthetic test media only in RAM."""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import secrets
from threading import Lock
from urllib.parse import parse_qs, urlsplit


class DriveMock(BaseHTTPRequestHandler):
    files = {}
    uploads = {}
    lock = Lock()
    cuts = 0
    probes = 0
    deletes = 0
    cut_uploads = set()
    fixture_sizes = {}

    def log_message(self, _fmt, *_args):
        pass

    def reply(self, status, body=None, headers=None):
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", self.server.allowed_origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "content-range,content-type")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        if isinstance(body, (dict, list)):
            self.send_header("Content-Type", "application/json")
            body = json.dumps(body).encode()
        self.send_header("Content-Length", str(len(body or b"")))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def read_body(self):
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            data = bytearray()
            while chunk := int(self.rfile.readline().strip().split(b";", 1)[0], 16):
                data.extend(self.rfile.read(chunk))
                self.rfile.read(2)
            self.rfile.readline()
            return bytes(data)
        return self.rfile.read(int(self.headers.get("Content-Length", 0)))

    def path_query(self):
        url = urlsplit(self.path)
        return url.path, parse_qs(url.query)

    def do_OPTIONS(self):
        self.reply(204)

    def do_GET(self):
        path, query = self.path_query()
        if path == "/stats":
            return self.reply(200, {"cuts": self.cuts, "probes": self.probes, "deletes": self.deletes})
        if self.headers.get("Authorization") != "Bearer fixture-access":
            return self.reply(401)
        if path.endswith("/generateIds"):
            return self.reply(200, {"ids": [secrets.token_hex(12)]})
        if path == "/drive/v3/files":
            return self.reply(200, {"files": [{"id": "fixture-month"}]})
        if path.endswith("/about"):
            return self.reply(200, {"storageQuota": {"usage": "5368709120", "limit": "10737418240"}})
        if path == "/drive/v3/files/fixture-root":
            return self.reply(200, {
                "mimeType": "application/vnd.google-apps.folder",
                "trashed": False,
                "capabilities": {"canAddChildren": True},
            })
        item = self.files.get(path.rsplit("/", 1)[-1])
        if item is None:
            return self.reply(404)
        if query.get("alt") == ["media"]:
            if header := self.headers.get("Range"):
                first, last = re.fullmatch(r"bytes=(\d+)-(\d*)", header).groups()
                first, last = int(first), min(int(last or len(item) - 1), len(item) - 1)
                return self.reply(206, item[first:last + 1], {"Content-Range": f"bytes {first}-{last}/{len(item)}"})
            return self.reply(200, item)
        size = self.fixture_sizes.get(path.rsplit("/", 1)[-1], len(item))
        return self.reply(200, {"size": str(size), "mimeType": "video/webm", "trashed": False})

    def do_POST(self):
        path, _ = self.path_query()
        data = self.read_body()
        if path == "/fixture-size":
            fixture = json.loads(data)
            with self.lock:
                item = self.uploads.get(fixture["ticket"])
                if item is None:
                    return self.reply(404)
                self.fixture_sizes[item[0]] = fixture["bytes"]
            return self.reply(204)
        if path == "/token":
            refresh = parse_qs(data.decode()).get("refresh_token")
            if refresh == ["fixture-refresh"]:
                return self.reply(200, {"access_token": "fixture-access", "expires_in": 3600})
            if refresh == ["fixture-revoked"]:
                return self.reply(400, {"error": "invalid_grant", "error_description": "Fixture diagnostic stays on the server."})
        if self.headers.get("Authorization") != "Bearer fixture-access":
            return self.reply(401)
        metadata = json.loads(data)
        file = metadata.get("id", "fixture-month")
        with self.lock:
            if file in self.files:
                return self.reply(409)
            self.files[file] = b""
        self.reply(200, {"id": file})

    def do_PATCH(self):
        self.read_body()
        if self.headers.get("Authorization") != "Bearer fixture-access":
            return self.reply(401)
        if self.headers.get("Origin") != self.server.allowed_origin:
            return self.reply(403)
        file = self.path_query()[0].rsplit("/", 1)[-1]
        ticket = secrets.token_hex(12)
        with self.lock:
            self.uploads[ticket] = (file, bytearray())
        origin = f"http://127.0.0.1:{self.server.server_port}"
        self.reply(200, headers={"Location": f"{origin}/upload/drive/v3/files?upload_id={ticket}"})

    def do_PUT(self):
        _, query = self.path_query()
        ticket = query.get("upload_id", [""])[0]
        if self.headers.get("Authorization"):
            return self.reply(403)
        body = self.read_body()
        with self.lock:
            upload = self.uploads.get(ticket)
            if upload is None:
                return self.reply(404)
            file, contents = upload
            content_range = self.headers.get("Content-Range", "")
            if re.fullmatch(r"bytes \*/(?:\*|\d+)", content_range):
                DriveMock.probes += 1
                if contents and content_range == f"bytes */{len(contents)}":
                    self.files[file] = bytes(contents)
                    self.uploads.pop(ticket)
                    return self.reply(200, {"id": file})
                return self.reply(308, headers={"Range": f"bytes=0-{len(contents)-1}"} if contents else None)
            matched = re.fullmatch(r"bytes (\d+)-(\d+)/(\*|\d+)", content_range)
            if not matched:
                return self.reply(400)
            first, last, total = matched.groups()
            if int(first) != len(contents) or int(last) != len(contents) + len(body) - 1:
                return self.reply(409)
            if total == "*" and (not 0 < len(body) <= 8 * 1024 * 1024 or len(body) % (256 * 1024)):
                return self.reply(400)
            contents.extend(body)
            if total != "*" and int(total) == len(contents):
                self.files[file] = bytes(contents)
                self.uploads.pop(ticket)
                return self.reply(200, {"id": file})
            if ticket not in self.cut_uploads:
                self.cut_uploads.add(ticket)
                DriveMock.cuts += 1
                return self.reply(503)
            self.reply(308, headers={"Range": f"bytes=0-{len(contents)-1}"})

    def do_DELETE(self):
        if self.headers.get("Authorization") != "Bearer fixture-access":
            return self.reply(401)
        file = self.path_query()[0].rsplit("/", 1)[-1]
        with self.lock:
            self.files.pop(file, None)
            self.fixture_sizes.pop(file, None)
            DriveMock.deletes += 1
        self.reply(204)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5156)
    parser.add_argument("--origin", default="http://localhost:5155")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), DriveMock) as instance:
        instance.allowed_origin = args.origin
        instance.serve_forever()

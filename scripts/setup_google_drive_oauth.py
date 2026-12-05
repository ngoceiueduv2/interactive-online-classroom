#!/usr/bin/env python3
"""Authorize the dedicated ILW storage account with a Desktop OAuth client."""

import argparse
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlencode, urlsplit, parse_qs
from urllib.request import Request, urlopen
from urllib.error import URLError
import webbrowser


def exchange(endpoint, data, token=None):
    content_type = "application/json" if token else "application/x-www-form-urlencoded"
    body = json.dumps(data).encode() if token else urlencode(data).encode()
    headers = {"Content-Type": content_type}
    if token:
        headers["Authorization"] = "Bearer " + token
    with urlopen(Request(endpoint, body, headers), timeout=20) as response:
        return json.load(response)


def authorize(client_id, client_secret):
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    result = {}

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, _format, *_args):
            pass

        def do_GET(self):
            url = urlsplit(self.path)
            query = parse_qs(url.query)
            returned_state = query.get("state", [""])[0]
            if url.path != "/oauth/callback" or not hmac.compare_digest(state, returned_state):
                self.send_error(400)
                return
            result.update(code=query.get("code", [None])[0], denied="error" in query)
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"Return to the ILW setup command to finish.")

    with HTTPServer(("127.0.0.1", 0), Callback) as server:
        server.timeout = 1
        redirect = f"http://127.0.0.1:{server.server_port}/oauth/callback"
        url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(
            {
                "client_id": client_id,
                "redirect_uri": redirect,
                "response_type": "code",
                "scope": "https://www.googleapis.com/auth/drive.file",
                "access_type": "offline",
                "prompt": "consent",
                "state": state,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            }
        )
        if not webbrowser.open(url):
            raise RuntimeError("Open a desktop browser on the machine running this command.")
        deadline = time.monotonic() + 180
        while not result and time.monotonic() < deadline:
            server.handle_request()
    if not result.get("code") or result.get("denied"):
        raise RuntimeError("Google authorization was cancelled or timed out.")
    return exchange(
        "https://oauth2.googleapis.com/token",
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "code": result["code"],
            "redirect_uri": redirect,
            "code_verifier": verifier,
            "grant_type": "authorization_code",
        },
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("desktop_client", type=Path, help="Downloaded Google Desktop OAuth client JSON")
    parser.add_argument("output", type=Path, help="New private file outside the repository")
    args = parser.parse_args()
    repository = Path(__file__).resolve().parents[1]
    if args.output.resolve().is_relative_to(repository) or args.output.exists():
        parser.error("Select a new output file in a private directory outside the repository.")
    try:
        client = json.loads(args.desktop_client.read_text(encoding="utf-8"))["installed"]
        client_id, client_secret = client["client_id"], client["client_secret"]
        token = authorize(client_id, client_secret)
        if not token.get("refresh_token") or not token.get("access_token"):
            raise RuntimeError("Google did not issue the credentials needed for offline access.")
        folder = exchange(
            "https://www.googleapis.com/drive/v3/files?fields=id",
            {"name": "ILW-Class-Recordings", "mimeType": "application/vnd.google-apps.folder"},
            token["access_token"],
        )
        settings = {"Recording": {"GoogleDrive": {
            "ClientId": client_id,
            "ClientSecret": client_secret,
            "RefreshToken": token["refresh_token"],
            "RootFolderId": folder["id"],
        }}}
        with os.fdopen(os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as target:
            json.dump(settings, target, indent=2)
            target.write("\n")
    except (KeyError, ValueError, URLError, OSError):
        parser.exit(1, "Setup failed. Check the Desktop client, account permission and output path.\n")
    except RuntimeError as error:
        parser.exit(1, str(error) + "\n")
    print("OAuth settings saved to the specified private file.")


if __name__ == "__main__":
    main()

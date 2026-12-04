#!/usr/bin/env python3
"""Deploy the flight-status Edge Function via the Management API.

Same multipart route as send-push's deploy_fn.py (verified with the
fleet's live functions): POST /v1/projects/{ref}/functions/deploy?slug=
with a `metadata` part plus one `file` part per source file.

verify_jwt is False on purpose: the app's flight status provider
(src/services/flight-status.ts) fetches with no auth headers, and the
function holds no user data and takes no writes; it answers public
flight facts for a flight number and a date.

Usage: deploy_fn.py
"""
import json
import sys
import urllib.request
import uuid
from pathlib import Path

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request

PROJECT = "replaqmcwynrxclunkck"
SLUG = "flight-status"
FUNC_DIR = Path(__file__).resolve().parent
FILES = ("index.ts",)

boundary = "----deploy" + uuid.uuid4().hex
parts = []


def add_field(name, value, filename=None, content_type="application/octet-stream"):
    disp = f'Content-Disposition: form-data; name="{name}"'
    if filename:
        disp += f'; filename="{filename}"'
    parts.append(
        f"--{boundary}\r\n{disp}\r\nContent-Type: {content_type}\r\n\r\n".encode()
        + (value if isinstance(value, bytes) else value.encode())
        + b"\r\n"
    )


metadata = {"name": SLUG, "verify_jwt": False, "entrypoint_path": "index.ts"}
add_field("metadata", json.dumps(metadata), content_type="application/json")
for name in FILES:
    add_field("file", (FUNC_DIR / name).read_bytes(), filename=name)

body = b"".join(parts) + f"--{boundary}--\r\n".encode()
url = f"https://api.supabase.com/v1/projects/{PROJECT}/functions/deploy?slug={SLUG}"
req = urllib.request.Request(url, data=body, method="POST")
req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
add_surrogate_to_request(
    req, "custom.supabase", allowed_hosts=["api.supabase.com"],
)
try:
    with urllib.request.urlopen(req, timeout=180) as resp:
        print("HTTP", resp.status)
        print(resp.read().decode())
except urllib.error.HTTPError as err:
    print("HTTP", err.code)
    print(err.read().decode())
    sys.exit(1)

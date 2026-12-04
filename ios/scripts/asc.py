#!/usr/bin/env python3
"""App Store Connect helper used by the TestFlight job.

Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH (path to the .p8), BUNDLE_ID, APP_NAME.
Commands:
  prepare          register the bundle id if needed, wait for the app record, print team_id / app_id
  testers APP_ID   make sure an internal TestFlight group exists with every team user in it
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

import jwt

API = "https://api.appstoreconnect.apple.com/v1"
UUID = re.compile(r"^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
KEY_ID = re.compile(r"^[A-Z0-9]{10}$")


def creds():
    """Key ID and issuer ID, forgiving the two usual slips: stray spaces or line
    breaks from pasting, and the two values entered the other way round."""
    kid = "".join(os.environ.get("ASC_KEY_ID", "").split())
    iss = "".join(os.environ.get("ASC_ISSUER_ID", "").split())
    if UUID.match(kid) and not UUID.match(iss):
        kid, iss = iss, kid
    return kid, iss


def describe_creds():
    """What the three secrets look like, without printing any of them."""
    kid, iss = creds()
    key = open(os.environ["ASC_KEY_PATH"]).read()
    lines = [
        "ASC_KEY_ID: %d characters, %s" % (len(kid), "looks right" if KEY_ID.match(kid) else "does NOT look like a key ID (expected 10 letters and digits, the XXXXXXXXXX in AuthKey_XXXXXXXXXX.p8)"),
        "ASC_ISSUER_ID: %d characters, %s" % (len(iss), "looks right" if UUID.match(iss) else "does NOT look like an issuer ID (expected 36 characters like 12345678-abcd-...)"),
        "ASC_KEY_P8: %d lines, %s" % (len(key.strip().splitlines()), "looks right" if "BEGIN PRIVATE KEY" in key and "END PRIVATE KEY" in key else "does NOT look like a .p8 file"),
    ]
    return lines


def token():
    key = open(os.environ["ASC_KEY_PATH"]).read()
    kid, iss = creds()
    now = int(time.time())
    return jwt.encode(
        {"iss": iss, "iat": now, "exp": now + 1100, "aud": "appstoreconnect-v1"},
        key,
        algorithm="ES256",
        headers={"kid": kid, "typ": "JWT"},
    )


def call(method, path, body=None, ok=()):
    req = urllib.request.Request(
        API + path,
        method=method,
        data=json.dumps(body).encode() if body else None,
        headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode()[:600]
        if e.code in ok:
            return {"skipped": e.code, "detail": detail}
        if e.code == 401:
            shape = describe_creds()
            for line in shape:
                print(line)
            msg = ("App Store Connect did not accept the API key. " + "; ".join(shape) + ". If all three look right, they are "
                   "not from the same key: the key ID and the .p8 file must be the same key, and the issuer ID must be the "
                   "one shown above the key list in App Store Connect > Users and Access > Integrations.")
            print("::error::" + msg)
            if os.environ.get("GITHUB_STEP_SUMMARY"):
                with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
                    f.write("### App Store Connect key rejected\n\n" + "\n".join("- " + x for x in shape) + "\n")
            raise SystemExit(1)
        raise SystemExit("App Store Connect %s %s failed: HTTP %s %s" % (method, path, e.code, detail))


def out(k, v):
    print("%s=%s" % (k, v))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write("%s=%s\n" % (k, v))


def prepare():
    bundle = os.environ["BUNDLE_ID"]
    name = os.environ.get("APP_NAME", "App")
    found = call("GET", "/bundleIds?filter[identifier]=%s&limit=5" % bundle)["data"]
    found = [b for b in found if b["attributes"]["identifier"] == bundle]
    if found:
        b = found[0]
    else:
        print("Registering bundle id %s" % bundle)
        b = call("POST", "/bundleIds", {"data": {"type": "bundleIds", "attributes": {
            "identifier": bundle, "name": name, "platform": "IOS"}}})["data"]
    team = os.environ.get("APPLE_TEAM_ID") or b["attributes"].get("seedId")
    out("team_id", team)

    deadline = time.time() + 45 * 60
    warned = False
    while True:
        apps = call("GET", "/apps?filter[bundleId]=%s" % bundle)["data"]
        if apps:
            out("app_id", apps[0]["id"])
            return
        if not warned:
            msg = ("No App Store Connect app record for %s yet. Create it now: App Store Connect > Apps > + > New App, "
                   "platform iOS, name %s, bundle ID %s, SKU anything. This job waits up to 45 minutes." % (bundle, name, bundle))
            print("::warning::" + msg)
            if os.environ.get("GITHUB_STEP_SUMMARY"):
                with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
                    f.write("### Waiting for the app record\n\n" + msg + "\n")
            warned = True
        if time.time() > deadline:
            raise SystemExit("Gave up waiting for the app record.")
        time.sleep(30)


def testers(app_id):
    groups = call("GET", "/apps/%s/betaGroups?limit=50" % app_id)["data"]
    internal = [g for g in groups if g["attributes"].get("isInternalGroup")]
    if internal:
        group = internal[0]["id"]
    else:
        print("Creating the internal TestFlight group")
        group = call("POST", "/betaGroups", {"data": {
            "type": "betaGroups",
            "attributes": {"name": "Team", "isInternalGroup": True, "hasAccessToAllBuilds": True},
            "relationships": {"app": {"data": {"type": "apps", "id": app_id}}},
        }})["data"]["id"]
    users = call("GET", "/users?limit=100")["data"]
    for u in users:
        a = u["attributes"]
        email = a.get("username") or a.get("email")
        if not email:
            continue
        r = call("POST", "/betaTesters", {"data": {
            "type": "betaTesters",
            "attributes": {"email": email, "firstName": a.get("firstName") or "", "lastName": a.get("lastName") or ""},
            "relationships": {"betaGroups": {"data": [{"type": "betaGroups", "id": group}]}},
        }}, ok=(409, 422))
        print("tester %s: %s" % (email, "already there" if "skipped" in r else "added"))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "prepare":
        prepare()
    elif cmd == "testers" and len(sys.argv) > 2:
        testers(sys.argv[2])
    else:
        raise SystemExit(__doc__)

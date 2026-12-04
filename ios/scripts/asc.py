#!/usr/bin/env python3
"""App Store Connect helper used by the TestFlight job.

Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH (path to the .p8), BUNDLE_ID, APP_NAME.
Commands:
  prepare          register the bundle id if needed, wait for the app record, print team_id / app_id
  testers APP_ID   make sure an internal TestFlight group exists with every team user in it
  listing          fill in the App Store page from store/listing.json and store/screenshots/:
                   text, category, age rating, price (free), review contact, pictures, build.
                   Every step reports and carries on, so one refusal does not stop the rest.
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


def req(method, path, body=None, base=API):
    """Like call(), but never stops the script: returns (status, parsed body or text)."""
    r = urllib.request.Request(
        (base + path) if path.startswith("/") else path,
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(r, timeout=90) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode(errors="replace")
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"raw": raw[:800]}


def step(title, status, body, good=(200, 201, 204)):
    """Prints one line per step, with Apple's own words when it says no."""
    if status in good:
        print("ok    %s" % title)
        return True
    detail = "; ".join("%s (%s)" % (e.get("detail") or e.get("title"), e.get("code")) for e in (body or {}).get("errors", [])) or str(body)[:400]
    print("FAIL  %s: HTTP %s %s" % (title, status, detail))
    return False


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


def listing():
    import hashlib
    import pathlib

    root = pathlib.Path(__file__).resolve().parents[2] / "store"
    text = json.loads((root / "listing.json").read_text())
    bundle = os.environ["BUNDLE_ID"]
    code, r = req("GET", "/apps?filter[bundleId]=%s" % bundle)
    if not step("find the app", code, r) or not r["data"]:
        raise SystemExit("No app record for %s" % bundle)
    app = r["data"][0]["id"]
    locale = text.get("locale", "en-US")

    # ---- App information: subtitle, privacy link, category, age rating ----
    code, r = req("GET", "/apps/%s/appInfos" % app)
    step("read app information", code, r)
    infos = r.get("data", [])
    info = next((i for i in infos if i["attributes"].get("appStoreState") in (None, "PREPARE_FOR_SUBMISSION") or i["attributes"].get("state") == "PREPARE_FOR_SUBMISSION"), infos[0] if infos else None)
    if info:
        iid = info["id"]
        code, r = req("GET", "/appInfos/%s/appInfoLocalizations" % iid)
        locs = r.get("data", [])
        loc = next((l for l in locs if l["attributes"].get("locale") == locale), locs[0] if locs else None)
        if loc:
            code, r = req("PATCH", "/appInfoLocalizations/%s" % loc["id"], {"data": {"type": "appInfoLocalizations", "id": loc["id"], "attributes": {
                "subtitle": text["subtitle"], "privacyPolicyUrl": text["privacyUrl"]}}})
            step("subtitle and privacy policy link", code, r)
        cats = {"primaryCategory": text["category"]}
        for k, v in zip(("primarySubcategoryOne", "primarySubcategoryTwo"), text.get("subcategories", [])):
            cats[k] = v
        code, r = req("PATCH", "/appInfos/%s" % iid, {"data": {"type": "appInfos", "id": iid, "relationships": {
            k: {"data": {"type": "appCategories", "id": v}} for k, v in cats.items()}}})
        step("category %s" % ", ".join(cats.values()), code, r)

        code, r = req("GET", "/appInfos/%s/ageRatingDeclaration" % iid)
        if step("read the age rating form", code, r) and r.get("data"):
            form = r["data"]
            # Nothing in the game needs a warning: every yes/no is no, every "how much" is none.
            yes_no = {"advertising", "ageAssurance", "datingAndRelationships", "gambling", "healthOrWellnessTopics", "lootBox", "messagingAndChat",
                      "parentalControls", "sharedLocation", "socialMedia", "socialMediaAgeRestricted", "unrestrictedWebAccess", "userGeneratedContent"}
            skip = {"kidsAgeBand", "ageRatingOverride", "ageRatingOverrideV2", "koreaAgeRatingOverride", "developerAgeRatingInfoUrl", "gracRatingClassificationNumber"}
            answers = {k: (False if k in yes_no else "NONE") for k in form["attributes"] if k not in skip}
            for attempt in range(5):
                code, r = req("PATCH", "/ageRatingDeclarations/%s" % form["id"], {"data": {"type": "ageRatingDeclarations", "id": form["id"], "attributes": answers}})
                if code in (200, 201):
                    break
                # Apple says which answers are the wrong kind. Flip those and try again.
                fixed = 0
                for e in r.get("errors", []):
                    m = re.search(r"attribute '(\w+)'\. Expected a (BOOLEAN|STRING)", e.get("detail") or "")
                    if m and m.group(1) in answers:
                        answers[m.group(1)] = False if m.group(2) == "BOOLEAN" else "NONE"
                        fixed += 1
                    m = re.search(r"provide a value for the attribute '(\w+)'", e.get("detail") or "")
                    if m and m.group(1) not in answers:
                        answers[m.group(1)] = False if m.group(1) in yes_no else "NONE"
                        fixed += 1
                if not fixed:
                    break
            step("age rating: nothing to declare (%d answers)" % len(answers), code, r)

    code, r = req("PATCH", "/apps/%s" % app, {"data": {"type": "apps", "id": app, "attributes": {"contentRightsDeclaration": "DOES_NOT_USE_THIRD_PARTY_CONTENT"}}})
    step("content rights: no third-party content", code, r)

    # ---- The version: text, copyright, release by hand, build ----
    code, r = req("GET", "/apps/%s/appStoreVersions?filter[platform]=IOS&limit=10" % app)
    step("read versions", code, r)
    versions = r.get("data", [])
    version = next((v for v in versions if (v["attributes"].get("appVersionState") or v["attributes"].get("appStoreState")) in ("PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED")), versions[0] if versions else None)
    if not version:
        raise SystemExit("No editable version found")
    vid = version["id"]
    print("version %s is %s" % (version["attributes"].get("versionString"), version["attributes"].get("appVersionState") or version["attributes"].get("appStoreState")))
    code, r = req("PATCH", "/appStoreVersions/%s" % vid, {"data": {"type": "appStoreVersions", "id": vid, "attributes": {"copyright": text["copyright"], "releaseType": text.get("releaseType", "MANUAL")}}})
    step("copyright, and release by hand after approval", code, r)

    code, r = req("GET", "/appStoreVersions/%s/appStoreVersionLocalizations" % vid)
    vlocs = r.get("data", [])
    vloc = next((l for l in vlocs if l["attributes"].get("locale") == locale), vlocs[0] if vlocs else None)
    if vloc:
        code, r = req("PATCH", "/appStoreVersionLocalizations/%s" % vloc["id"], {"data": {"type": "appStoreVersionLocalizations", "id": vloc["id"], "attributes": {
            "description": text["description"], "keywords": text["keywords"], "supportUrl": text["supportUrl"],
            "marketingUrl": text["marketingUrl"], "promotionalText": text["promotionalText"]}}})
        step("description, keywords, links, promotional text", code, r)

    code, r = req("GET", "/builds?filter[app]=%s&sort=-uploadedDate&limit=10" % app)
    step("read builds", code, r)
    builds = [b for b in r.get("data", []) if b["attributes"].get("processingState") == "VALID" and not b["attributes"].get("expired")]
    want = os.environ.get("BUILD_NUMBER", "")
    if want:
        # Asked for one build by number: attach that one or nothing, never an older one by surprise.
        states = ["%s:%s" % (b["attributes"].get("version"), b["attributes"].get("processingState")) for b in r.get("data", [])]
        builds = [b for b in builds if b["attributes"].get("version") == want]
        if not builds:
            print("FAIL  build %s is not ready yet (builds: %s)" % (want, ", ".join(states) or "none"))
    if builds:
        b = builds[0]
        code, r = req("PATCH", "/appStoreVersions/%s/relationships/build" % vid, {"data": {"type": "builds", "id": b["id"]}})
        step("attach build %s" % b["attributes"].get("version"), code, r)
        code, r = req("PATCH", "/builds/%s" % b["id"], {"data": {"type": "builds", "id": b["id"], "attributes": {"usesNonExemptEncryption": False}}})
        step("build %s: no export-controlled encryption" % b["attributes"].get("version"), code, r, good=(200, 201, 204, 409))
    elif not want:
        print("FAIL  no processed build to attach yet")

    # ---- App Review contact ----
    # The contact name, phone and email are typed into App Store Connect by hand.
    # This repo is public, so they do not belong in it.
    detail = {"demoAccountRequired": False, "notes": text["reviewNotes"]}
    code, r = req("GET", "/appStoreVersions/%s/appStoreReviewDetail" % vid)
    if code == 200 and r.get("data"):
        # Already there, with the contact details typed in by hand. Those are left
        # alone: only the notes are sent, and only if they have changed.
        have = r["data"]
        if (have.get("attributes") or {}).get("notes") != text["reviewNotes"]:
            code, r = req("PATCH", "/appStoreReviewDetails/%s" % have["id"], {"data": {"type": "appStoreReviewDetails", "id": have["id"],
                          "attributes": {"notes": text["reviewNotes"]}}})
        else:
            code, r = 200, {}
    else:
        code, r = req("POST", "/appStoreReviewDetails", {"data": {"type": "appStoreReviewDetails", "attributes": detail,
                      "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})
    step("App Review notes, no sign-in needed", code, r)

    # ---- Price: free, everywhere ----
    code, r = req("GET", "/apps/%s/appPricePoints?filter[territory]=USA&limit=200" % app)
    free = next((p for p in r.get("data", []) if float(p["attributes"].get("customerPrice") or 1) == 0.0), None)
    if step("read price points", code, r) and free:
        code, r = req("POST", "/appPriceSchedules", {
            "data": {"type": "appPriceSchedules", "relationships": {
                "app": {"data": {"type": "apps", "id": app}},
                "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
                "manualPrices": {"data": [{"type": "appPrices", "id": "${free}"}]}}},
            "included": [{"type": "appPrices", "id": "${free}", "attributes": {"startDate": None},
                          "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": free["id"]}}}}]})
        step("price: free", code, r)

    code, r = req("GET", "/apps/%s/appAvailabilityV2" % app)
    if code == 200 and r.get("data"):
        print("ok    availability is already set up")
    else:
        code, r = req("GET", "/territories?limit=200")
        places = [t["id"] for t in r.get("data", [])]
        if step("read the list of countries (%d)" % len(places), code, r) and places:
            code, r = req("POST", "/appAvailabilities", base=API.replace("/v1", "/v2"), body={
                "data": {"type": "appAvailabilities", "attributes": {"availableInNewTerritories": True}, "relationships": {
                    "app": {"data": {"type": "apps", "id": app}},
                    "territoryAvailabilities": {"data": [{"type": "territoryAvailabilities", "id": "${%s}" % t} for t in places]}}},
                "included": [{"type": "territoryAvailabilities", "id": "${%s}" % t, "attributes": {"available": True},
                              "relationships": {"territory": {"data": {"type": "territories", "id": t}}}} for t in places]})
            step("availability: every country", code, r)

    # ---- Pictures ----
    shots = sorted((root / "screenshots").glob("*.png")) if (root / "screenshots").is_dir() else []
    if vloc and shots:
        kind = text.get("screenshotType", "APP_IPHONE_67")
        code, r = req("GET", "/appStoreVersionLocalizations/%s/appScreenshotSets" % vloc["id"])
        sets = r.get("data", [])
        sset = next((x for x in sets if x["attributes"].get("screenshotDisplayType") == kind), None)
        if not sset:
            code, r = req("POST", "/appScreenshotSets", {"data": {"type": "appScreenshotSets", "attributes": {"screenshotDisplayType": kind},
                          "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": vloc["id"]}}}}})
            if step("make the screenshot set %s" % kind, code, r):
                sset = r["data"]
        if sset:
            code, r = req("GET", "/appScreenshotSets/%s/appScreenshots" % sset["id"])
            for old in r.get("data", []):
                c2, r2 = req("DELETE", "/appScreenshots/%s" % old["id"])
                step("remove old picture %s" % old["attributes"].get("fileName"), c2, r2)
            for path in shots:
                data = path.read_bytes()
                code, r = req("POST", "/appScreenshots", {"data": {"type": "appScreenshots", "attributes": {"fileName": path.name, "fileSize": len(data)},
                              "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": sset["id"]}}}}})
                if not step("reserve %s" % path.name, code, r):
                    continue
                sid = r["data"]["id"]
                sent = True
                for op in r["data"]["attributes"].get("uploadOperations", []):
                    part = data[op["offset"]:op["offset"] + op["length"]]
                    up = urllib.request.Request(op["url"], method=op["method"], data=part, headers={h["name"]: h["value"] for h in op.get("requestHeaders", [])})
                    try:
                        urllib.request.urlopen(up, timeout=180).read()
                    except urllib.error.HTTPError as e:
                        sent = False
                        print("FAIL  send %s: HTTP %s %s" % (path.name, e.code, e.read().decode(errors="replace")[:200]))
                if sent:
                    code, r = req("PATCH", "/appScreenshots/%s" % sid, {"data": {"type": "appScreenshots", "id": sid, "attributes": {
                        "uploaded": True, "sourceFileChecksum": hashlib.md5(data).hexdigest()}}})
                    step("picture %s" % path.name, code, r)
    else:
        print("note  no pictures in store/screenshots yet")
    print("done")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "prepare":
        prepare()
    elif cmd == "testers" and len(sys.argv) > 2:
        testers(sys.argv[2])
    elif cmd == "listing":
        listing()
    else:
        raise SystemExit(__doc__)

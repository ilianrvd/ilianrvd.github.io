"""Hourly freshness check of the five projects (docs/health.md).

Reads health/checks.json, fetches each file from Pages (cache-busted) or each branch from the GitHub API,
compares the age of the time field with the threshold and writes:
  <state>/health.json          - the result of this run;
  <state>/history/YYYY-MM.jsonl - one line per run (for the daily summary and repeated problems).
With --issues: while any check has a problem there is ONE common issue "health: проблеми с данните",
assigned to the owner. It is opened once; while it stays open only its text is edited (no comments, so no
new notifications); it is closed with a comment when all checks are ok.
Usage: python tools/health_check.py --checks health/checks.json --state <dir> [--issues]
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

UTC = timezone.utc
Z = "%Y-%m-%dT%H:%M:%SZ"
UA = "portal-health/1.0 (+https://github.com/ilianrvd/ilianrvd.github.io)"
API = "https://api.github.com"
LABEL = "health"
ASSIGNEE = "ilianrvd"      # an assignee is always notified, with or without Watch
TITLE_ALL = "health: проблеми с данните"


def parse_time(v):
    """ISO 8601 string, or a dict of them (e.g. run {"icon_eu": ...}) -> the newest, as aware UTC datetime."""
    if isinstance(v, dict):
        ts = [parse_time(x) for x in v.values() if x]
        ts = [t for t in ts if t]
        return max(ts) if ts else None
    if not v:
        return None
    t = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    return (t if t.tzinfo else t.replace(tzinfo=UTC)).astimezone(UTC)


def http_json(url, token=None, tries=3, pause=20):
    h = {"User-Agent": UA, "Accept": "application/json", "Cache-Control": "no-cache"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            last = e
            if e.code == 404:
                break
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            last = e
        if i < tries - 1:
            time.sleep(pause)
    raise last


def bust(url, now):
    return url + ("&" if "?" in url else "?") + "t=" + str(int(now.timestamp()))


def daily_problem(t, now, daily):
    """Problem if, after today's deadline, the time is not from today after after_utc (else: from yesterday)."""
    hh, mm = map(int, daily["after_utc"].split(":"))
    dh, dm = map(int, daily["deadline_utc"].split(":"))
    deadline = now.replace(hour=dh, minute=dm, second=0, microsecond=0)
    since = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
    if now < deadline:
        since -= timedelta(days=1)
    return t < since, since


def branch_names(pattern, now):
    if "{YYYY-MM}" not in pattern:
        return [pattern]
    prev = (now.replace(day=1) - timedelta(days=1))
    return [pattern.replace("{YYYY-MM}", now.strftime("%Y-%m")), pattern.replace("{YYYY-MM}", prev.strftime("%Y-%m"))]


def content_problems(check, data):
    """Content checks on a fresh file. min_count: {"list", "min"} - too few items in the list.
    max_flag_share: {"list", "flags", "max": {flag: share}} - too many items carrying a flag; "flags" is a
    dotted path inside each item (e.g. "qc.flags")."""
    out = []
    mc = check.get("min_count")
    if mc:
        n = len(data.get(mc["list"]) or [])
        if n < mc["min"]:
            out.append(f"само {n} в {mc['list']}, праг {mc['min']}")
    fs = check.get("max_flag_share")
    if fs:
        items = data.get(fs["list"]) or []
        for flag, lim in fs["max"].items():
            n = 0
            for it in items:
                v = it
                for k in fs["flags"].split("."):
                    v = v.get(k) if isinstance(v, dict) else None
                n += flag in (v or [])
            if items and n / len(items) > lim:
                out.append(f"{n} от {len(items)} с флаг {flag}, праг {round(lim * 100)} %")
    return out


def evaluate(check, now, get, base):
    """-> dict(status, time, age_min, detail). get(url, api) returns parsed JSON or raises."""
    r = {"id": check["id"], "project": check["project"], "name": check["name"]}
    try:
        if "branch" in check:
            b = check["branch"]
            data, err = None, None
            for name in branch_names(b["name"], now):
                try:
                    data = get(f"{API}/repos/{b['repo']}/branches/{urllib.parse.quote(name)}", True)
                    r["where"] = f"{b['repo']}@{name}"
                    break
                except Exception as e:      # the month's branch may not exist yet on the 1st
                    err = e
            if data is None:
                raise err
            t = parse_time(data["commit"]["commit"]["committer"]["date"])
        else:
            r["where"] = base + check["url"]
            data = get(bust(base + check["url"], now), False)
            t = parse_time(data.get(check["field"]))
            if t is None:
                return {**r, "status": "problem", "time": None, "age_min": None,
                        "detail": f"няма поле {check['field']}"}
    except Exception as e:
        return {**r, "status": "problem", "time": None, "age_min": None,
                "detail": f"не се чете: {type(e).__name__}: {e}"}
    age = round((now - t).total_seconds() / 60)
    r.update(time=t.strftime(Z), age_min=age)
    if "daily" in check:
        bad, since = daily_problem(t, now, check["daily"])
        detail = f"последно {t.strftime(Z)}, очаквано след {since.strftime(Z)}" if bad else None
    else:
        bad = age > check["max_age_min"]
        detail = f"на {age} мин, праг {check['max_age_min']} мин" if bad else None
    if not bad:
        content = content_problems(check, data)
        if content:
            bad, detail = True, "; ".join(content)
    errs = []
    if not bad and check.get("errors_in"):
        errs = sorted(k for k, v in (data.get(check["errors_in"]) or {}).items()
                      if isinstance(v, dict) and "error" in v)
        if errs:
            bad, detail = True, "грешка за " + ", ".join(errs)
    return {**r, "status": "problem" if bad else "ok", "detail": detail}


def run_checks(checks_doc, now, token):
    def get(url, api):
        return http_json(url, token if api else None)
    return [evaluate(c, now, get, checks_doc["base"]) for c in checks_doc["checks"]]


def write_state(state, results, now):
    state = Path(state)
    (state / "history").mkdir(parents=True, exist_ok=True)
    doc = {"schema": "portal.health/1.0", "generated_at": now.strftime(Z), "source": "ilianrvd.github.io",
           "ok": all(r["status"] == "ok" for r in results), "checks": results}
    (state / "health.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    line = {"t": now.strftime(Z), "problems": [r["id"] for r in results if r["status"] != "ok"],
            "age_min": {r["id"]: r["age_min"] for r in results}}
    with open(state / "history" / f"{now:%Y-%m}.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(line, ensure_ascii=False) + "\n")
    return doc


def problem_since(state, cid, now):
    """Start of the current unbroken run of problems for the check, from history/*.jsonl (the line of the first
    problem run after the last ok one). Falls back to now."""
    rows = []
    for f in sorted((Path(state) / "history").glob("*.jsonl")):
        for line in f.read_text(encoding="utf-8").splitlines():
            try:
                rows.append(json.loads(line))
            except ValueError:
                continue
    since = None
    for row in reversed(rows):
        if cid not in row.get("problems", []):
            break
        since = row["t"]
    return since or now.strftime(Z)


def body_all(problems, since, now):
    lines = [f"Състояние към {now.strftime(Z)}. Проблемни проверки: {len(problems)}.", "",
             "| Проект | Проверка | От | Състояние | Последно време | Източник |", "|---|---|---|---|---|---|"]
    for r in problems:
        lines.append(f"| {r['project']} | {r['name']} | {since[r['id']]} | {r['detail']} | "
                     f"{r.get('time') or '—'} | {r.get('where') or '—'} |")
    lines += ["", "Едно общо issue (проверка на час, `.github/workflows/health.yml`, `docs/health.md`). "
                  "Текстът се обновява при всяко пускане, без нови коментари и имейли. "
                  "Затваря се само, когато всички проверки са наред."]
    return "\n".join(lines)


class Issues:
    def __init__(self, repo, token):
        self.repo, self.token = repo, token

    def call(self, method, path, data=None):
        req = urllib.request.Request(f"{API}/repos/{self.repo}{path}", method=method,
                                     data=json.dumps(data).encode() if data is not None else None,
                                     headers={"Authorization": f"Bearer {self.token}", "User-Agent": UA,
                                              "Accept": "application/vnd.github+json",
                                              "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            txt = r.read().decode("utf-8")
            return json.loads(txt) if txt else None

    def open_by_title(self):
        out = {}
        for page in range(1, 6):
            items = self.call("GET", f"/issues?state=open&labels={LABEL}&per_page=100&page={page}")
            for i in items:
                out[i["title"]] = i["number"]
            if len(items) < 100:
                break
        return out

    def ensure_label(self):
        try:
            self.call("POST", "/labels", {"name": LABEL, "color": "d93f0b", "description": "Проверка на час"})
        except urllib.error.HTTPError as e:
            if e.code != 422:            # 422 = already exists
                raise

    def close(self, num, comment):
        self.call("POST", f"/issues/{num}/comments", {"body": comment})
        self.call("PATCH", f"/issues/{num}", {"state": "closed", "state_reason": "completed"})


def sync_issues(results, now, issues, since=None):
    """One issue for all problems. No problems: nothing, or close it. Problems: open it if none is open,
    otherwise only edit its text (no comment, so no new notification). Old per-check issues ("health: <id>")
    are closed once. Returns actions."""
    since = since or {}
    issues.ensure_label()
    open_ = issues.open_by_title()
    main = open_.get(TITLE_ALL)
    legacy = sorted(n for t, n in open_.items() if t.startswith("health: ") and t != TITLE_ALL)
    problems = [r for r in results if r["status"] != "ok"]
    actions = []
    if problems:
        sn = {r["id"]: since.get(r["id"], now.strftime(Z)) for r in problems}
        text = body_all(problems, sn, now)
        if main is None:
            main = issues.call("POST", "/issues", {"title": TITLE_ALL, "body": text, "labels": [LABEL],
                                                  "assignees": [ASSIGNEE]})["number"]
            actions.append(("opened", "all", main))
        else:
            issues.call("PATCH", f"/issues/{main}", {"body": text})
            actions.append(("updated", "all", main))
        for n in legacy:
            issues.close(n, f"Заменено от общото issue #{main}.")
            actions.append(("closed-legacy", "all", n))
    else:
        for n in ([main] if main else []) + legacy:
            issues.close(n, f"Всички проверки са наред към {now.strftime(Z)}.")
            actions.append(("closed", "all", n))
    return actions


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--checks", default="health/checks.json")
    ap.add_argument("--state", required=True)
    ap.add_argument("--issues", action="store_true")
    ap.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", "ilianrvd/ilianrvd.github.io"))
    a = ap.parse_args()
    token = os.environ.get("GITHUB_TOKEN")
    now = datetime.now(UTC).replace(microsecond=0)
    checks = json.loads(Path(a.checks).read_text(encoding="utf-8"))
    results = run_checks(checks, now, token)
    doc = write_state(a.state, results, now)
    for r in results:
        print(f"{'OK ' if r['status'] == 'ok' else 'ПРОБЛЕМ'} {r['id']}: "
              f"{r['detail'] or ('на ' + str(r['age_min']) + ' мин')}")
    if a.issues:
        since = {r['id']: problem_since(a.state, r['id'], now) for r in results if r['status'] != 'ok'}
        for act, cid, n in sync_issues(results, now, Issues(a.repo, token), since):
            print(f"issue #{n} {act}: {cid}")
    return 0     # a problem is reported by an issue, not by a failed run


if __name__ == "__main__":
    sys.exit(main())

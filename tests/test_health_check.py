import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import health_check as H

NOW = datetime(2026, 11, 29, 19, 23, 0, tzinfo=timezone.utc)
BASE = "https://example"


def getter(files):
    def get(url, api):
        key = url.split("?")[0]
        if key not in files:
            raise OSError("404")
        return files[key]
    return get


def test_parse_time_forms():
    assert H.parse_time("2026-11-29T19:12Z") == datetime(2026, 11, 29, 19, 12, tzinfo=timezone.utc)
    assert H.parse_time("2026-11-29T21:12:30.5+02:00").hour == 19
    assert H.parse_time({"icon_eu": "2026-11-29T12:00:00Z", "aladin": "2026-11-29T06:00:00Z"}).hour == 12
    assert H.parse_time(None) is None


def test_max_age():
    c = {"id": "a", "project": "p", "name": "n", "url": "/f.json", "field": "fetched_at", "max_age_min": 90}
    ok = H.evaluate(c, NOW, getter({BASE + "/f.json": {"fetched_at": "2026-11-29T18:00:00Z"}}), BASE)
    assert ok["status"] == "ok" and ok["age_min"] == 83
    bad = H.evaluate(c, NOW, getter({BASE + "/f.json": {"fetched_at": "2026-11-29T17:50:00Z"}}), BASE)
    assert bad["status"] == "problem" and "93 мин" in bad["detail"]


def test_unreadable_and_missing_field():
    c = {"id": "a", "project": "p", "name": "n", "url": "/f.json", "field": "created", "max_age_min": 90}
    assert H.evaluate(c, NOW, getter({}), BASE)["status"] == "problem"
    r = H.evaluate(c, NOW, getter({BASE + "/f.json": {"x": 1}}), BASE)
    assert r["status"] == "problem" and "created" in r["detail"]


def test_daily_deadline_and_errors():
    c = {"id": "fog", "project": "p", "name": "n", "url": "/fog.json", "field": "created",
         "daily": {"after_utc": "18:00", "deadline_utc": "20:30"}, "errors_in": "airports"}
    yesterday = {BASE + "/fog.json": {"created": "2026-11-28T18:15:00Z", "airports": {"LBSF": {}}}}
    assert H.evaluate(c, NOW, getter(yesterday), BASE)["status"] == "ok"          # before 20:30
    late = NOW.replace(hour=20, minute=45)
    assert H.evaluate(c, late, getter(yesterday), BASE)["status"] == "problem"    # after 20:30, still old
    today = {BASE + "/fog.json": {"created": "2026-11-29T18:15:00Z", "airports": {"LBGO": {"error": "x"}}}}
    r = H.evaluate(c, late, getter(today), BASE)
    assert r["status"] == "problem" and "LBGO" in r["detail"]


def test_month_branch_falls_back_to_previous():
    c = {"id": "b", "project": "p", "name": "n", "max_age_min": 100,
         "branch": {"repo": "o/r", "name": "archive-{YYYY-MM}"}}
    first = datetime(2026, 12, 1, 0, 30, tzinfo=timezone.utc)
    files = {H.API + "/repos/o/r/branches/archive-2026-11":
             {"commit": {"commit": {"committer": {"date": "2026-11-30T23:42:00Z"}}}}}
    r = H.evaluate(c, first, getter(files), BASE)
    assert r["status"] == "ok" and r["where"].endswith("archive-2026-11")


class FakeIssues:
    def __init__(self, open_):
        self.open_, self.calls = open_, []

    def ensure_label(self):
        pass

    def open_by_title(self):
        return dict(self.open_)

    def close(self, num, comment):
        self.calls.append(("close", num, comment))

    def call(self, method, path, data=None):
        self.calls.append((method, path, data))
        return {"number": 7}


def _res(**st):
    return [{"id": k, "project": "p", "name": "n", "status": v, "detail": "d", "time": "t", "age_min": 5}
            for k, v in st.items()]


def test_first_problem_opens_one_assigned_issue():
    fi = FakeIssues({})
    acts = H.sync_issues(_res(a="problem", b="problem", c="ok"), NOW, fi)
    assert acts == [("opened", "all", 7)]
    post = fi.calls[0]
    assert post[:2] == ("POST", "/issues") and post[2]["title"] == H.TITLE_ALL
    assert post[2]["assignees"] == ["ilianrvd"] and post[2]["body"].count("| p |") == 2


def test_second_problem_only_edits_the_open_issue():
    fi = FakeIssues({H.TITLE_ALL: 3})
    acts = H.sync_issues(_res(a="problem", b="problem"), NOW, fi, {"a": "2026-12-03T19:44:00Z"})
    assert acts == [("updated", "all", 3)]
    assert [c[0] for c in fi.calls] == ["PATCH"]                    # no new issue, no comment
    assert "2026-12-03T19:44:00Z" in fi.calls[0][2]["body"]


def test_recovery_closes_and_ok_does_nothing_when_nothing_open():
    fi = FakeIssues({H.TITLE_ALL: 3})
    assert H.sync_issues(_res(a="ok"), NOW, fi) == [("closed", "all", 3)]
    assert fi.calls[0][0] == "close"
    fi = FakeIssues({})
    assert H.sync_issues(_res(a="ok"), NOW, fi) == [] and fi.calls == []


def test_legacy_per_check_issues_are_closed_once():
    fi = FakeIssues({"health: multiconvect/run": 19, "health: multiconvect/archive-points": 20})
    acts = H.sync_issues(_res(a="problem"), NOW, fi)
    assert acts[0] == ("opened", "all", 7)
    assert [a[:2] for a in acts[1:]] == [("closed-legacy", "all")] * 2
    assert fi.calls[1][0] == "close" and "#7" in fi.calls[1][2]


def test_problem_since_streak(tmp_path):
    (tmp_path / "history").mkdir()
    rows = [{"t": "2026-12-03T10:00:00Z", "problems": ["a"]}, {"t": "2026-12-03T11:00:00Z", "problems": []},
            {"t": "2026-12-03T12:00:00Z", "problems": ["a"]}, {"t": "2026-12-03T13:00:00Z", "problems": ["a", "b"]}]
    import json
    (tmp_path / "history" / "2026-12.jsonl").write_text("\n".join(json.dumps(r) for r in rows), encoding="utf-8")
    assert H.problem_since(tmp_path, "a", NOW) == "2026-12-03T12:00:00Z"
    assert H.problem_since(tmp_path, "b", NOW) == "2026-12-03T13:00:00Z"
    assert H.problem_since(tmp_path, "zz", NOW) == NOW.strftime(H.Z)


def test_write_state(tmp_path):
    res = [{"id": "a", "status": "ok", "age_min": 3}, {"id": "b", "status": "problem", "age_min": None}]
    doc = H.write_state(tmp_path, res, NOW)
    assert doc["ok"] is False
    line = (tmp_path / "history" / "2026-11.jsonl").read_text().strip()
    assert '"problems": ["b"]' in line


def test_content_checks_on_fresh_file():
    c = {"id": "x", "project": "p", "name": "n", "url": "/f.json", "field": "generated_at", "max_age_min": 45,
         "min_count": {"list": "stations", "min": 3},
         "max_flag_share": {"list": "stations", "flags": "qc.flags", "max": {"late": 0.5, "t_frozen": 0.2}}}
    t = "2026-11-29T19:00:00Z"
    st = lambda *fl: {"qc": {"flags": list(fl)}}
    ok = {"generated_at": t, "stations": [st(), st("late"), st(), st(), {"qc": None}]}
    assert H.evaluate(c, NOW, getter({BASE + "/f.json": ok}), BASE)["status"] == "ok"
    few = {"generated_at": t, "stations": [st(), st()]}
    r = H.evaluate(c, NOW, getter({BASE + "/f.json": few}), BASE)
    assert r["status"] == "problem" and "само 2" in r["detail"]
    frozen = {"generated_at": t, "stations": [st("t_frozen"), st(), st(), st()]}
    r = H.evaluate(c, NOW, getter({BASE + "/f.json": frozen}), BASE)
    assert r["status"] == "problem" and "t_frozen" in r["detail"] and "late" not in r["detail"]
    stale = {"generated_at": "2026-11-29T17:00:00Z", "stations": []}
    r = H.evaluate(c, NOW, getter({BASE + "/f.json": stale}), BASE)
    assert r["status"] == "problem" and "мин" in r["detail"]          # age reported first

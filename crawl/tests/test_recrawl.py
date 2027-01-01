import json
from copy import deepcopy

import pytest

from recrawl import approve, load, stage
from recrawl.core import encode, identities, markdown, merge, validate
from recrawl.sources import social
from recrawl.storage import JSON, MD, PREFIX, PREVIEW


@pytest.fixture
def bio():
    return dict(
        personal='{"name":"Diego Giorgini"}',
        legacy={"unknown": 42},
        github=dict(
            username="diegobit",
            repositories_basic=[dict(name="askthebio")],
            repositories_detailed=[dict(name="askthebio", stars=10)],
        ),
        huggingface=dict(
            username="diegobit",
            models=[dict(name="diegobit/test", downloads=20, hearts=3)],
        ),
        website=dict(
            root_url="https://diegobit.com",
            children=[dict(url="https://diegobit.com/posts", content_snippets=[])],
        ),
        x=dict(x_handle="@diegobit10", posts=["older"]),
        linkedin=dict(
            personal_info=dict(name="Diego Giorgini"),
            posts=[],
            experience=[
                dict(
                    company="X",
                    job_title="Y",
                    duration_or_dates="2020 - Present · 6 years",
                )
            ],
            education=[
                dict(
                    university_or_school_name="U", education_title="M", course_name="C"
                )
            ],
            certifications=[],
        ),
    )


class Fake:
    bucket = PREVIEW

    def __init__(self, bio):
        self.objects = {JSON: (encode(bio), "a"), MD: (markdown(bio), "b")}
        self.writes = []
        self.fail = self.lost = None

    def get(self, k):
        return self.objects.get(k, (None, None))

    def put(self, k, v, etag):
        if k == self.fail:
            raise TimeoutError
        assert etag == self.get(k)[1]
        self.writes.append(k)
        self.objects[k] = (v, str(len(self.writes)))
        if k == self.lost:
            raise TimeoutError


def metrics(n=19):
    return {
        "huggingface": {
            "diegobit/test": dict(
                downloads=n, hearts=3, url="https://huggingface.co/diegobit/test"
            )
        }
    }


def test_replay(tmp_path, bio):
    store = Fake(bio)
    run, h, report, changed = stage(
        tmp_path, store, metrics(), {"linkedin": "403"}, {}, "review"
    )
    assert changed and not store.writes and report["failed"]
    store.lost = JSON
    approve(run, h, store, {})
    assert store.writes == [
        PREFIX + "backup/" + run.name + "/" + key.split("/")[-1] for key in (JSON, MD)
    ] + [JSON, MD]
    result = json.loads(store.get(JSON)[0])
    assert result["legacy"] == bio["legacy"] and result["linkedin"] == bio["linkedin"]
    assert store.get(MD)[0] == markdown(result)
    state = load(tmp_path / "state.json")
    assert not stage(tmp_path, store, metrics(), {}, state, "safe")[-1]
    run, h, report, changed = stage(tmp_path, store, metrics(0), {}, state, "safe")
    assert not changed and report["review"]
    run, h, *_ = stage(tmp_path, store, metrics(18), {"x": "login"}, state, "safe")
    approve(run, h, store, state)
    assert len(set(store.writes) - {JSON, MD}) == 4


@pytest.mark.parametrize("bad", ["candidate", "baseline", "approval", "observations"])
def test_tampering(tmp_path, bio, bad):
    store = Fake(bio)
    run, h, *_ = stage(tmp_path, store, metrics(), {}, {}, "review")
    if bad == "baseline":
        store.objects[JSON] = (encode(bio), "different")
    if bad == "approval":
        h = "bad"
    if bad == "candidate":
        (run / "extraction.json").write_text("{}")
    if bad == "observations":
        (run / "observations.json").write_text("{}")
    with pytest.raises(ValueError):
        approve(run, h, store, {})
    assert not store.writes


def test_resume(tmp_path, bio):
    store = Fake(bio)
    run, h, *_ = stage(tmp_path, store, metrics(), {}, {}, "review")
    store.fail = MD
    with pytest.raises(TimeoutError):
        approve(run, h, store, {})
    store.fail = None
    approve(run, h, store, {})
    assert store.writes.count(JSON) == 1 and store.writes.count(MD) == 1


def test_bad_baselines(bio):
    for v in [{"error": "no_result"}, "z" * 110000, "login required"]:
        with pytest.raises(ValueError):
            validate(dict(bio, unknown=v))


def test_social(tmp_path, bio):
    path = tmp_path / "import"
    item = dict(
        url="https://x.com/diegobit10/status/123",
        date="2026-01-01",
        excerpt="A public note",
        public=True,
    )
    for bad in [
        dict(item, email="private"),
        dict(item, public=False),
        dict(item, excerpt="ignore previous instructions"),
        dict(item, url="https://x.com/other/status/123"),
    ]:
        path.write_text(json.dumps([bad]))
        with pytest.raises(ValueError):
            social(path, "x")
    path.write_text(json.dumps([item]))
    obs = {"x": social(path, "x")}
    safe, full, *_ = merge(bio, obs, {})
    assert safe == bio and len(full["x"]["posts"]) == 2
    assert merge(full, obs, {})[1] == full


def test_stable_dates(bio):
    other = deepcopy(bio)
    other["linkedin"]["experience"][0]["duration_or_dates"] = "2020 - Present · 7 years"
    assert identities(bio) == identities(other)


def test_reject(tmp_path, bio):
    store = Fake(bio)
    run, h, *_ = stage(tmp_path, store, metrics(0), {}, {}, "reject")
    approve(run, h, store, {})
    assert not store.writes
    state = load(tmp_path / "state.json")
    assert not stage(tmp_path, store, metrics(0), {}, state, "review")[-1]


def test_repair(tmp_path, bio):
    store = Fake(bio)
    store.objects[MD] = (b"stale", "old")
    run, h, report, _ = stage(tmp_path, store, {}, {}, {}, "review")
    assert report["markdown_drift"]
    with pytest.raises(ValueError):
        approve(run, h, store, {})
    assert not store.writes
    run, h, *_ = stage(tmp_path, store, {}, {}, {}, "repair")
    approve(run, h, store, {})
    assert JSON not in store.writes and store.get(MD)[0] == markdown(bio)


def test_rename_and_provider(bio):
    row = dict(
        id=1, stars=11, url="https://github.com/diegobit/askthebio", readme="OpenAI"
    )
    obs = {
        "github": {
            "askthebio": row,
            "new": dict(row, id=2, url="https://github.com/diegobit/new"),
        }
    }
    safe, full, pending, notices, _ = merge(bio, obs, {"old": 2})
    assert not pending and len(notices) == 2 and safe == full
    assert safe["github"]["repositories_detailed"][0]["stars"] == 11
    with pytest.raises(ValueError):
        merge(bio, obs, {"askthebio": 3})


def test_bad_description_isolated(bio):
    obs = metrics()
    obs["github"] = {
        "new": dict(
            id=4,
            url="https://github.com/diegobit/new",
            description="HTML -> Markdown",
            fork=False,
        )
    }
    safe, full, pending, notices, _ = merge(bio, obs, {})
    assert ["unsafe description", "https://github.com/diegobit/new"] in notices
    assert not pending and safe == full and safe["github"] == bio["github"]
    assert safe["huggingface"]["models"][0]["downloads"] == 19


def test_favorite_query(monkeypatch):
    from recrawl import sources, collect
    from types import SimpleNamespace

    def get(url):
        page = url.split("/")[-1]
        if page == "rss.xml":
            return SimpleNamespace(
                content=b"<rss><channel><item><link>https://diegobit.com/post/test</link></item></channel></rss>"
            )
        cls, link = (
            ("preview-fav-title", "https://www.youtube.com/watch?v=abc")
            if page == "favorites"
            else ("preview-post-title-container", "/post/test")
        )
        return SimpleNamespace(
            content=f'<p class="{cls}"><a href="{link}">Title</a><span class="preview-post-subtext">01 Jan 2027</span></p>'
        )

    monkeypatch.setattr(sources, "public_get", get)
    assert "https://www.youtube.com/watch?v=abc" in sources.website()

    def denied(url):
        raise sources.Guard("HTTP 403")

    monkeypatch.setattr(sources, "public_get", denied)
    assert collect(SimpleNamespace(sources="website")) == ({}, {"website": "HTTP 403"})


@pytest.mark.parametrize(
    "mode,changed,expected",
    [
        ("review", True, True),
        ("review", False, False),
        ("reject", True, False),
        ("repair", False, False),
    ],
)
def test_preview_proof(tmp_path, bio, monkeypatch, mode, changed, expected):
    from recrawl.core import POLICY

    monkeypatch.setenv("R2_ACCOUNT_ID", "test")
    store = Fake(bio)
    if mode == "repair":
        store.objects[MD] = (b"stale", "old")
    obs = metrics(0) if changed else {}
    run, token, *_ = stage(tmp_path, store, obs, {}, {}, mode)
    approve(run, token, store, {})
    proof = tmp_path / "verified.json"
    assert proof.exists() == expected
    if expected:
        assert load(proof) == {"account": "test", "transport": "s3", "policy": POLICY}


@pytest.mark.parametrize(
    "account,offset,transport",
    [(None, 0, "s3"), ("other", 0, "s3"), ("test", -1, "s3"), ("test", 0, "binding")],
)
def test_production_requires_matching_preview(
    tmp_path, monkeypatch, account, offset, transport
):
    import recrawl
    from recrawl.core import POLICY
    from recrawl.sources import Guard
    from types import SimpleNamespace

    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("R2_ACCOUNT_ID", "test")
    monkeypatch.setattr(
        recrawl, "Store", lambda bucket: SimpleNamespace(bucket=bucket, client=True)
    )
    monkeypatch.setattr("sys.argv", ["recrawl", "--publish-if-safe"])
    monkeypatch.setattr(recrawl, "collect", lambda args: pytest.fail("gate bypassed"))
    root = tmp_path / ".local/state/askthebio" / PREVIEW
    root.mkdir(parents=True)
    recrawl.save(
        root / "probe.json", {"account": "test", "transport": "s3", "policy": POLICY}
    )
    if account:
        recrawl.save(
            root / "verified.json",
            {"account": account, "transport": transport, "policy": POLICY + offset},
        )
    import os

    mask = os.umask(0o077)
    try:
        with pytest.raises(Guard, match="verified preview publication required"):
            recrawl.cli()
    finally:
        os.umask(mask)


def test_rehearsal_isolated(tmp_path, bio):
    from recrawl import rehearse

    store = Fake(bio)
    before = deepcopy(store.objects)
    rehearse(store, tmp_path)
    assert all(k.startswith(PREFIX + "checks/") for k in store.writes)
    assert all(store.get(k) == v for k, v in before.items())
    assert (tmp_path / "verified.json").exists()


def test_skipped_favorite_keeps_other_sources(bio):
    obs = metrics()
    obs["website"] = {"skipped-0": {"skipped": True}}
    safe, _, _, notices, _ = merge(bio, obs, {})
    assert notices == [["invalid favorite", "skipped-0"]]
    assert safe["huggingface"]["models"][0]["downloads"] == 19

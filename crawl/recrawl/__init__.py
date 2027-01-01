"""Private recrawl workspaces, sealed review artifacts and explicit publication."""

import argparse
import difflib
import fcntl
import json
import os
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path

from . import sources
from .core import (
    POLICY,
    canonical,
    digest,
    encode,
    identities,
    markdown,
    merge,
    validate,
)
from .sources import require
from .storage import (
    BindingStore,
    JSON,
    MD,
    PREVIEW,
    PROD,
    Store,
    probe,
    publish,
    snapshot,
    versions,
)

PUBLIC = {
    "github": sources.github,
    "website": sources.website,
    "huggingface": sources.huggingface,
}


def save(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(encode(data))
    tmp.replace(path)


def load(path):
    return json.loads(path.read_bytes())


def diff(a, b):
    return "".join(
        difflib.unified_diff(
            encode(a).decode().splitlines(True),
            encode(b).decode().splitlines(True),
            fromfile="baseline",
            tofile="candidate",
        )
    )


def collect(args):
    obs = {}
    failed = {}
    for s in args.sources.split(","):
        require(s in PUBLIC or s in ("linkedin", "x"), "unknown source")
        try:
            obs[s] = PUBLIC[s]() if s in PUBLIC else sources.social(getattr(args, s), s)
        except Exception as e:
            failed[s] = str(e) if isinstance(e, sources.Guard) else type(e).__name__
    return obs, failed


def build(run, bucket, pair, obs, failed, state, mode):
    original = pair[JSON][0]
    base = json.loads(original)
    validate(base)
    rejected = state.get("rejected", [])
    safe, full, pending, notices, ids = merge(
        base, obs, state.get("repos", {}), rejected
    )
    drift = markdown(base) != pair[MD][0]
    migrated = state.get("json") == digest(original) and state.get("version") == POLICY
    if mode == "reject":
        require(pending, "no proposals to reject")
        rejected = rejected + [digest(canonical(change)) for change in pending]
        candidate = base
    elif mode == "safe":
        require(migrated and not drift, "review migration or Markdown drift first")
        require(
            all(
                r["name"] in state["repos"]
                for r in base["github"]["repositories_detailed"]
            )
            or "github" not in obs,
            "approve GitHub identities first",
        )
        candidate = safe
    elif mode == "repair":
        candidate = base
    else:
        candidate = full
    size = validate(candidate)
    target = {
        JSON: encode(candidate) if candidate != base else original,
        MD: markdown(candidate),
    }
    manifest = dict(
        policy=POLICY,
        run=run.name,
        bucket=bucket,
        mode=mode,
        baseline=versions(pair),
        state=digest(canonical(state)),
        observations=digest(canonical(obs)),
        failed=failed,
        targets={k: digest(v) for k, v in target.items()},
    )
    newstate = dict(
        version=POLICY,
        json=digest(target[JSON]),
        repos=ids if mode == "review" else state.get("repos", {}),
        identities=identities(candidate),
    )
    newstate["rejected"] = rejected
    if mode == "reject":
        newstate = dict(state, rejected=rejected)
    if mode == "repair":
        newstate = state
    if mode == "reject" and drift:
        require(False, "Markdown drift: use repair first")
    manifest["next_state"] = digest(canonical(newstate))
    report = dict(
        migration=not migrated,
        markdown_drift=drift,
        compact_chars=size,
        counts={s: len(rows) for s, rows in obs.items()},
        failed=failed,
        review=pending,
        notices=notices,
    )
    return target, manifest, newstate, report


def stage(root, store, obs, failed, state, mode):
    pair = snapshot(store)
    run = root / uuid.uuid4().hex
    run.mkdir()
    target, m, next_state, report = build(
        run, store.bucket, pair, obs, failed, state, mode
    )
    for key, name in [(JSON, "json"), (MD, "md")]:
        if pair[key][0] is not None:
            (run / ("base." + name)).write_bytes(pair[key][0])
        (run / ("extraction." + name)).write_bytes(target[key])
    save(run / "observations.json", obs)
    m["connection"] = proof_for(store)
    save(run / "manifest.json", m)
    save(run / "next-state.json", next_state)
    save(
        run / "report.json",
        dict(report, checked=datetime.now(UTC).isoformat()),
    )
    (run / "review.diff").write_text(
        diff(json.loads(pair[JSON][0]), json.loads(target[JSON]))
    )
    return (
        run,
        digest(canonical(m)),
        report,
        any(pair[k][0] != target[k] for k in target),
    )


def approve(run, token, store, state):
    m = load(run / "manifest.json")
    require(digest(canonical(m)) == token, "invalid approval")
    pair = {}
    for k, name in [(JSON, "json"), (MD, "md")]:
        f = run / ("base." + name)
        pair[k] = (f.read_bytes() if f.exists() else None, m["baseline"][k][1])
    target, expected, next_state, report = build(
        run,
        store.bucket,
        pair,
        load(run / "observations.json"),
        m["failed"],
        state,
        m["mode"],
    )
    require(
        not report["markdown_drift"] or m["mode"] == "repair",
        "Markdown drift: use repair first",
    )
    expected["connection"] = proof_for(store)
    require(expected == m, "invalid or stale manifest")
    require(
        target[JSON] == (run / "extraction.json").read_bytes()
        and target[MD] == (run / "extraction.md").read_bytes(),
        "candidate changed",
    )
    require(
        (run / "review.diff").read_text()
        == diff(json.loads(pair[JSON][0]), json.loads(target[JSON])),
        "diff changed",
    )
    require(load(run / "next-state.json") == next_state)
    publish(store, run, pair, target)
    save(run.parent / "state.json", next_state)
    if (
        store.bucket == PREVIEW
        and m["mode"] == "review"
        and target[JSON] != pair[JSON][0]
    ):
        save(
            run.parent / "verified.json",
            proof_for(store),
        )


def proof_for(store):
    return dict(
        account=os.environ.get("R2_ACCOUNT_ID"),
        policy=POLICY,
        transport="binding" if isinstance(store, BindingStore) else "s3",
    )


def cli():
    p = argparse.ArgumentParser()
    p.add_argument(
        "action",
        nargs="?",
        choices=["scan", "publish", "repair", "probe", "reject", "rehearse"],
        default="scan",
    )
    p.add_argument("run", nargs="?", type=Path)
    p.add_argument("--approve")
    p.add_argument("--binding", action="store_true")
    p.add_argument("--preview", action="store_true")
    p.add_argument("--sources", default=",".join(PUBLIC))
    p.add_argument("--linkedin")
    p.add_argument("--x")
    p.add_argument("--publish-if-safe", action="store_true")
    args = p.parse_args()
    os.umask(0o077)
    store = (BindingStore if args.binding else Store)(PREVIEW if args.preview else PROD)
    root = Path.home() / ".local/state/askthebio" / store.bucket
    root.mkdir(parents=True, exist_ok=True)
    lock = (root / "lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    if args.action == "probe":
        require(args.preview and not args.publish_if_safe)
        probe(store)
        save(
            root / "probe.json",
            proof_for(store),
        )
        print('{"status":"verified"}')
        return
    if args.action in ("publish", "rehearse") or args.publish_if_safe:
        require(store.client, "use --binding or S3 credentials")
        require(
            load(root.parent / PREVIEW / "probe.json") == proof_for(store),
            "preview probe required",
        )
        if args.action == "rehearse":
            require(args.preview and not args.publish_if_safe)
            rehearse(store, root)
            return
        if store.bucket == PROD:
            proof = root.parent / PREVIEW / "verified.json"
            require(
                proof.exists() and load(proof) == proof_for(store),
                "verified preview publication required",
            )
    state = load(root / "state.json") if (root / "state.json").exists() else {}
    if args.action == "publish":
        require(
            args.run
            and args.run.resolve().parent == root
            and args.approve
            and not args.publish_if_safe
        )
        run = args.run.resolve()
        approve(run, args.approve, store, state)
        print(json.dumps(dict(status="verified", run=str(run))))
        return
    require(
        not args.run
        and not args.approve
        and (not args.publish_if_safe or args.action == "scan")
    )
    obs, failed = collect(args) if args.action in ("scan", "reject") else ({}, {})
    mode = (
        "safe"
        if args.publish_if_safe
        else args.action
        if args.action != "scan"
        else "review"
    )
    run, token, report, changed = stage(root, store, obs, failed, state, mode)
    review = any(
        report[k] for k in ("review", "migration", "notices", "markdown_drift")
    )
    status = "review" if review else "ready" if changed else "unchanged"
    if args.publish_if_safe and changed:
        print(
            json.dumps(dict(status="publishing", run=str(run), sha256=token)),
            flush=True,
        )
        approve(run, token, store, state)
        status = "published"
    if failed and not obs:
        status = "failed"
    print(
        json.dumps(
            dict(
                status=status,
                run=str(run),
                sha256=token,
                failed=failed,
                review=review,
                counts=report["counts"],
            )
        )
    )
    if failed or review:
        raise SystemExit(2)


def main():
    try:
        cli()
    except Exception as e:
        print(
            json.dumps(
                dict(
                    status="failed",
                    reason=str(e) if type(e) is sources.Guard else type(e).__name__,
                )
            ),
            file=sys.stderr,
        )
        raise SystemExit(1)


def rehearse(store, root):
    from .storage import PREFIX, write

    require(store.bucket == PREVIEW)
    scope = PREFIX + "checks/" + uuid.uuid4().hex + "/"

    class Sandbox:
        bucket = PREVIEW

        def get(self, key):
            return store.get(scope + key)

        def put(self, key, data, etag):
            return store.put(scope + key, data, etag)

    box = Sandbox()
    directory = root / "checks" / scope.split("/")[-2]
    directory.mkdir(parents=True)
    bio = dict(
        personal='{"name":"Diego Giorgini"}',
        github=dict(
            username="diegobit",
            repositories_basic=[dict(name="test")],
            repositories_detailed=[dict(name="test", stars=1)],
        ),
        huggingface=dict(
            username="diegobit",
            models=[dict(name="diegobit/test", downloads=20, hearts=3)],
        ),
        website=dict(
            root_url="https://diegobit.com",
            children=[dict(url="https://diegobit.com/posts", content_snippets=[])],
        ),
        x=dict(x_handle="@diegobit10", posts=["fixture"]),
        linkedin=dict(
            personal_info=dict(name="Diego Giorgini"),
            posts=[],
            experience=[
                dict(company="fixture", job_title="test", duration_or_dates="2020")
            ],
            education=[
                dict(
                    university_or_school_name="U", education_title="M", course_name="C"
                )
            ],
            certifications=[],
        ),
    )
    for k, data in [(JSON, encode(bio)), (MD, markdown(bio))]:
        write(box, k, data, None)
    original = snapshot(box)
    obs = {
        "huggingface": {
            "diegobit/test": dict(
                downloads=21, hearts=3, url="https://huggingface.co/diegobit/test"
            )
        }
    }
    run, h, _, changed = stage(directory, box, obs, {}, {}, "review")
    require(changed)
    approve(run, h, box, {})
    current = snapshot(box)
    require(json.loads(current[JSON][0])["huggingface"]["models"][0]["downloads"] == 21)
    require(
        not stage(directory, box, obs, {}, load(directory / "state.json"), "review")[-1]
    )
    for key in (JSON, MD):
        backup = box.get(PREFIX + "backup/" + run.name + "/" + key.split("/")[-1])[0]
        require(backup == original[key][0])
        write(box, key, backup, current[key][1])
    require(all(box.get(k)[0] == original[k][0] for k in original))
    save(root / "verified.json", proof_for(store))
    print(json.dumps(dict(status="verified", scope=scope)))

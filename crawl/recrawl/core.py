import copy
import hashlib
import json
import re
import subprocess
import tomllib
from pathlib import Path

from .render import append_site_markdown
from .sources import SITE, Guard, clean, require

ROOT = Path(__file__).resolve().parents[2]
POLICY = 3


def digest(b):
    return hashlib.sha256(b).hexdigest()


def encode(d):
    return (
        json.dumps(d, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    ).encode()


def canonical(d):
    return json.dumps(d, sort_keys=True, ensure_ascii=False, allow_nan=False).encode()


def markdown(d):
    md = "# Diego Giorgini\n\n## personal\n" + d["personal"] + "\n\n"
    for k, v in d.items():
        if k != "personal":
            md = append_site_markdown(md, k, v)
    return md.encode()


def validate(d):
    require("personal" in d, "legacy baseline requires manual migration")
    require(json.loads(d["personal"])["name"] == "Diego Giorgini")
    require(d["github"]["username"] == d["huggingface"]["username"] == "diegobit")
    require(
        d["x"]["x_handle"] == "@diegobit10"
        and d["linkedin"]["personal_info"]["name"] == "Diego Giorgini"
    )
    require(d["website"]["root_url"].rstrip("/") == SITE)
    for section, key in [
        ("github", "repositories_basic"),
        ("github", "repositories_detailed"),
        ("website", "children"),
        ("huggingface", "models"),
        ("linkedin", "experience"),
        ("linkedin", "education"),
        ("x", "posts"),
    ]:
        require(isinstance(d[section][key], list) and d[section][key])

    def walk(x):
        if isinstance(x, dict):
            require(not {"error", "errors", "failure"} & x.keys())
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
        elif isinstance(x, str):
            require(
                not re.search(
                    r"(?i)^(no_result|access denied|login required|403 forbidden|information unavailable due to)",
                    x,
                )
            )

    walk(d)
    agent = ROOT / "agent"
    limit = int(
        tomllib.loads((agent / "wrangler.toml").read_text())["vars"][
            "CONTEXT_SNIPPET_LENGTH"
        ]
    )
    code = """import {prepareContext} from './src/context.ts';
 import fs from 'node:fs';
 console.log(prepareContext('extraction.json',fs.readFileSync(0,'utf8'),Number(process.argv[1])).length)"""
    size = int(
        subprocess.check_output(
            ["node", "--input-type=module", "-e", code, str(limit)],
            input=encode(d),
            cwd=agent,
            stderr=subprocess.PIPE,
        )
    )
    require(size <= min(100000, limit * 0.8), "context budget exceeded")
    return size


def identities(d):
    linkedin = d["linkedin"]
    return dict(
        experience=[
            [r[k] for k in ("company", "job_title")]
            + [r["duration_or_dates"].split(" - ")[0].split(" · ")[0]]
            for r in linkedin["experience"]
        ],
        education=[
            [r["university_or_school_name"], r["education_title"], r["course_name"]]
            for r in linkedin["education"]
        ],
        certifications=[
            [r["emitting_organization"], r["name"], r.get("url")]
            for r in linkedin["certifications"]
        ],
        posts={
            s: [
                re.findall(r"https?://\S+", p) or [digest(p.encode())]
                for p in d[s]["posts"]
            ]
            for s in ("x", "linkedin")
        },
    )


def merge(base, obs, ids, rejected=()):
    safe = copy.deepcopy(base)
    pending = []
    notices = []

    def metric(section, key, i, field, row):
        value = row[field]
        target = safe[section][key][i]
        old = target[field]
        require(all(type(x) is int and x >= 0 for x in (value, old)))
        if value == old:
            return
        # Only modest moves on an established nonzero counter.
        if old and value and abs(value - old) <= max(2, old // 2):
            target[field] = value
        else:
            pending.append(([section, key, i, field], value, row["url"]))

    gh = obs.get("github")
    newids = dict(ids)
    if gh:
        g = base["github"]
        known = {r["name"] for r in g["repositories_basic"]}
        require(len(known) == len(g["repositories_basic"]))
        for name, row in gh.items():
            if name in ids and ids[name] != row["id"]:
                raise ValueError("repository identity conflict")
            if row["id"] in ids.values() and name not in ids:
                notices.append(["rename", row["url"]])
                continue
            newids[name] = row["id"]
            if name not in known:
                try:
                    summary = ("Fork. " if row["fork"] else "") + clean(
                        row["description"] or name
                    )
                except Guard:
                    notices.append(["unsafe description", row["url"]])
                    continue
                pending.append(
                    (
                        ["github", "repositories_basic"],
                        dict(name=name, author="diegobit", short_summary=summary),
                        row["url"],
                    )
                )
        for i, r in enumerate(g["repositories_detailed"]):
            if r["name"] in gh and newids.get(r["name"]) == gh[r["name"]]["id"]:
                metric("github", "repositories_detailed", i, "stars", gh[r["name"]])
            else:
                notices.append(["missing", r["name"]])
            if r["name"] == "askthebio" and "readme" in gh.get("askthebio", {}):
                for provider in ("OpenAI", "Gemini"):
                    if (provider in gh["askthebio"]["readme"]) != (
                        provider in r.get("readme_summary", "")
                    ):
                        notices.append(["check README summary", gh["askthebio"]["url"]])
                        break
    hf = obs.get("huggingface")
    if hf:
        models = base["huggingface"]["models"]
        names = [m["name"] for m in models]
        require(len(set(names)) == len(names))
        for name in sorted(set(hf) ^ set(names)):
            notices.append(["model membership", name])
        for i, name in enumerate(names):
            if name in hf:
                for field in ("downloads", "hearts"):
                    metric("huggingface", "models", i, field, hf[name])
    for url, row in obs.get("website", {}).items():
        if row.get("skipped"):
            notices.append(["invalid favorite", url])
            continue
        (i,) = [
            i
            for i, c in enumerate(base["website"]["children"])
            if c["url"] == SITE + "/" + row["page"]
        ]
        path = ["website", "children", i, "content_snippets"]
        snippets = base["website"]["children"][i]["content_snippets"]
        matches = [
            s
            for s in snippets
            if url in s["snippet"].split() or row["title"] == s["title_or_tag"]
        ]
        if matches:
            if (
                len(matches) != 1
                or row["title"] != matches[0]["title_or_tag"]
                or url not in matches[0]["snippet"].split()
            ):
                notices.append(["check website match", url])
        else:
            pending.append(
                (
                    path,
                    dict(title_or_tag=row["title"], snippet=row["date"] + " " + url),
                    url,
                )
            )
    for s in ("linkedin", "x"):
        for url, r in obs.get(s, {}).items():
            if any(url in p.split() for p in base[s]["posts"]):
                continue
            if any(r["excerpt"] in p or p in r["excerpt"] for p in base[s]["posts"]):
                notices.append(["legacy post", url])
                continue
            pending.append(
                ([s, "posts"], r["date"] + ": " + r["excerpt"] + " " + url, url)
            )
    pending = [
        change for change in pending if digest(canonical(change)) not in rejected
    ]
    full = copy.deepcopy(safe)
    for path, value, _ in pending:
        node = full
        for k in path[:-1]:
            node = node[k]
        if isinstance(node[path[-1]], list):
            node[path[-1]].append(value)
        else:
            node[path[-1]] = value
    return safe, full, pending, notices, newids

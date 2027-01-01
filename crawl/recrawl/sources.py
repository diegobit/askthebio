"""Public observations only. Never import a browser profile or execute page text."""

import json
import re
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

SITE = "https://diegobit.com"
GH = "https://api.github.com"
HF = "https://huggingface.co"


class Guard(ValueError):
    pass


def require(ok, message="invalid evidence"):
    if not ok:
        raise Guard(message)


def public_get(url):
    with requests.Session() as s:
        s.trust_env = False
        s.mount(
            "https://",
            HTTPAdapter(
                max_retries=Retry(
                    total=2,
                    status_forcelist=[502, 503, 504],
                    respect_retry_after_header=False,
                )
            ),
        )
        r = s.get(url, timeout=(6, 20), allow_redirects=False)
        require(r.status_code == 200, "HTTP " + str(r.status_code))
        return r


def clean(text):
    require(isinstance(text, str) and 0 < len(text.strip()) <= 2000)
    require(
        not re.search(
            r"(?i)@\w+\.|\b(?:token|secret|password|api.key)\s*[:=]|(?:\d[ .()-]*){10}|[<>]|ignore previous instructions",
            text,
        ),
        "unsafe text",
    )
    return " ".join(text.split())


def github():
    rows = {}
    for page in range(1, 21):
        url = f"{GH}/users/diegobit/repos?type=owner&per_page=100&page={page}"
        batch = public_get(url).json()
        require(isinstance(batch, list))
        for r in batch:
            name = r["name"]
            require(
                r["owner"]["login"] == "diegobit"
                and r["visibility"] == "public"
                and not r["private"]
                and name not in rows
                and re.fullmatch(r"[\w.-]+", name)
            )
            rows[name] = dict(
                id=r["id"],
                stars=r["stargazers_count"],
                url="https://github.com/diegobit/" + name,
                description=r["description"],
                fork=r["fork"],
            )
        if len(batch) < 100:
            break
    else:
        raise ValueError("pagination incomplete")
    require("askthebio" in rows and len({r["id"] for r in rows.values()}) == len(rows))
    import base64

    doc = public_get(GH + "/repos/diegobit/askthebio/readme").json()
    rows["askthebio"]["revision"] = doc["sha"]
    rows["askthebio"]["readme"] = (
        base64.b64decode(doc["content"])
        .decode()
        .split("### agent/")[-1]
        .split("### gui/")[0][:1000]
    )
    return rows


def huggingface():
    url = HF + "/api/models?author=diegobit&limit=100"
    rows = {}
    for _ in range(20):
        r = public_get(url)
        for m in r.json():
            name = m["id"]
            require(
                name.startswith("diegobit/") and not m["private"] and name not in rows
            )
            rows[name] = dict(
                downloads=m["downloads"], hearts=m["likes"], url=HF + "/" + name
            )
        url = r.links.get("next", {}).get("url")
        if not url:
            break
        require(url.startswith(HF + "/api/models?"))
    else:
        raise ValueError("pagination incomplete")
    require(rows)
    return rows


def website():
    rows = {}
    for page, selector in [
        ("posts", ".preview-post-title-container"),
        ("favorites", ".preview-fav-title"),
    ]:
        dom = BeautifulSoup(public_get(SITE + "/" + page).content, "html.parser")
        items = dom.select(selector)
        require(items and not dom.select("[rel=next]"))
        for item in items:
            try:
                a = item.select_one("a[href]")
                title = clean(a.get_text(strip=True).replace("↩︎", ""))
                url = urljoin(SITE + "/", a["href"]).split("?si=")[0].split("?s=46&")[0]
                require(
                    urlsplit(url).scheme in ("https", "http")
                    and url not in rows
                    and not urlsplit(url).username
                )
                require(
                    (page == "favorites" or not urlsplit(url).query)
                    and not urlsplit(url).fragment
                    and not any(c.isspace() for c in url),
                    "unexpected URL",
                )
                if page == "posts":
                    require(url.startswith(SITE + "/post/"))
                date = re.search(
                    r"\d{2} [A-Z][a-z]+ \d{4}",
                    item.select_one(".preview-post-subtext").get_text(),
                ).group()
                rows[url] = dict(page=page, title=title, date=date, url=url)
            except (Guard, ValueError, AttributeError):
                if page != "favorites":
                    raise
                rows[f"skipped-{len(rows)}"] = {"skipped": True}
    from xml.etree import ElementTree

    feed = ElementTree.fromstring(public_get(SITE + "/rss.xml").content)
    links = feed.findall("./channel/item/link")
    require(
        links
        and all(
            link.text in rows
            for link in links
            if link.text and link.text.startswith(SITE + "/post/")
        ),
        "RSS/archive mismatch",
    )
    return rows


def social(path, source):
    # Only curated public links, never raw owner exports or owner-only fields.
    data = json.loads(Path(path).read_text())
    require(isinstance(data, list) and data)
    pattern = {
        "x": r"https://x\.com/diegobit10/status/\d+",
        "linkedin": r"https://www\.linkedin\.com/posts/diego-giorgini_[\w-]+",
    }[source]
    rows = {}
    for item in data:
        require(
            set(item) == {"url", "date", "excerpt", "public"} and item["public"] is True
        )
        url = item["url"]
        require(re.fullmatch(pattern, url) and url not in rows)
        from datetime import date

        rows[url] = dict(
            url=url,
            date=date.fromisoformat(item["date"]).isoformat(),
            excerpt=clean(item["excerpt"]),
        )
    return rows

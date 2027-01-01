import os
import subprocess
import tempfile
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

from .core import digest
from .sources import require

PREFIX = "diego-giorgini-y4tfirbg/"
JSON = PREFIX + "latest/extraction.json"
MD = PREFIX + "latest/extraction.md"
PROD = "askthebio-data"
PREVIEW = PROD + "-preview"


class Store:
    def __init__(self, bucket):
        require(bucket in (PROD, PREVIEW))
        self.bucket = bucket
        self.client = None
        if os.getenv("R2_ACCOUNT_ID"):
            import re

            account = os.environ["R2_ACCOUNT_ID"]
            require(re.fullmatch("[a-f0-9]{32}", account))
            self.client = boto3.client(
                "s3",
                endpoint_url=f"https://{account}.r2.cloudflarestorage.com",
                region_name="auto",
                aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
            )

    def get(self, key):
        if not self.client:
            with tempfile.TemporaryDirectory() as t:
                f = Path(t) / "object"
                subprocess.run(
                    [
                        "npx",
                        "--offline",
                        "wrangler",
                        "r2",
                        "object",
                        "get",
                        self.bucket + "/" + key,
                        "--remote",
                        "--file",
                        str(f),
                    ],
                    check=True,
                    capture_output=True,
                    timeout=60,
                )
                return f.read_bytes(), None
        try:
            r = self.client.get_object(Bucket=self.bucket, Key=key)
        except ClientError as e:
            if e.response["Error"]["Code"] == "NoSuchKey":
                return None, None
            raise
        return r["Body"].read(), r["ETag"]

    def put(self, key, data, etag):
        require(self.client, "S3 credentials required")
        cond = {"IfMatch": etag} if etag else {"IfNoneMatch": "*"}
        self.client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=(
                "application/json" if key.endswith(".json") else "text/markdown"
            )
            + "; charset=utf-8",
            **cond,
        )


def snapshot(store):
    return {k: store.get(k) for k in (JSON, MD)}


def versions(pair):
    return {k: [digest(v) if v is not None else None, e] for k, (v, e) in pair.items()}


def write(store, key, data, etag):
    try:
        store.put(key, data, etag)
    except Exception:
        if store.get(key)[0] != data:
            raise
    value, version = store.get(key)
    require(value == data and version, "readback mismatch")
    return version


def publish(store, run, baseline, target):
    # Recover a lost response only for a run that already verified its backups.
    before = snapshot(store)
    started = run / "started"
    if started.exists():
        require(started.read_text() == digest(target[JSON] + b"\0" + target[MD]))
        for k in before:
            require(
                before[k] == baseline[k] or before[k][0] == target[k],
                "concurrent update",
            )
    else:
        require(before == baseline, "baseline changed")
        if all(before[k][0] == target[k] for k in before):
            return
        for k, (v, e) in before.items():
            if v is None:
                continue
            require(e, "no conditional write support")
            write(
                store, PREFIX + "backup/" + run.name + "/" + k.split("/")[-1], v, None
            )
        require(snapshot(store) == before, "baseline changed")
        started.write_text(digest(target[JSON] + b"\0" + target[MD]))
    version = before[JSON][1]
    if before[JSON][0] != target[JSON]:
        version = write(store, JSON, target[JSON], version)
    require(store.get(JSON) == (target[JSON], version), "JSON changed")
    if before[MD][0] != target[MD]:
        write(store, MD, target[MD], before[MD][1])
    final = snapshot(store)
    require(
        final[JSON] == (target[JSON], version) and final[MD][0] == target[MD],
        "concurrent update",
    )


def probe(store):
    """Require real precondition failures before trusting a preview deployment."""
    from uuid import uuid4

    require(store.bucket == PREVIEW and store.client)
    key = PREFIX + "checks/" + uuid4().hex + ".json"
    first = write(store, key, b"{}", None)
    second = write(store, key, b'{"version":2}', first)
    for invalid in [None, first]:
        try:
            store.put(key, b'{"invalid":true}', invalid)
        except ClientError as e:
            require(e.response["ResponseMetadata"]["HTTPStatusCode"] == 412)
        else:
            raise ValueError("conditional write was ignored")
    require(store.get(key) == (b'{"version":2}', second))
    # Simulate interruption, readback and restoration in the same disposable prefix.
    old = b'{"version":2}'
    new = b'{"version":3}'
    mirror = key + ".md"
    original_md = write(store, mirror, b"2", None)
    changed = write(store, key, new, second)
    require(
        store.get(mirror) == (b"2", original_md) and store.get(key) == (new, changed)
    )
    repaired = write(store, mirror, b"3", original_md)
    write(store, key, old, changed)
    write(store, mirror, b"2", repaired)


class BindingStore:
    """Explicit Wrangler remote binding, pinned to the selected account."""

    def __init__(self, bucket):
        import atexit
        import json
        import re

        require(bucket in (PROD, PREVIEW))
        self.bucket = bucket
        account = (
            os.environ.get("R2_ACCOUNT_ID")
            or json.loads(Path(".wrangler/cache/wrangler-account.json").read_text())[
                "account"
            ]["id"]
        )
        require(re.fullmatch("[a-f0-9]{32}", account))
        os.environ["R2_ACCOUNT_ID"] = account
        self.temp = tempfile.TemporaryDirectory()
        work = Path(self.temp.name)
        binary = subprocess.check_output(
            ["npx", "--offline", "--package=wrangler@4.177.0", "-c", "which wrangler"],
            cwd=work,
            text=True,
            timeout=30,
        ).strip()
        package = Path(binary).resolve().parents[1]
        require(
            json.loads((package / "package.json").read_text())["version"] == "4.177.0"
        )
        (work / "wrangler.json").write_text(
            json.dumps(
                dict(
                    name="askthebio-check",
                    account_id=account,
                    compatibility_date="2026-01-01",
                    r2_buckets=[dict(binding="BIO", bucket_name=bucket, remote=True)],
                )
            )
        )
        self.client = subprocess.Popen(
            ["node", Path(__file__).with_name("binding.cjs"), package],
            cwd=work,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            env={**os.environ, "CLOUDFLARE_ACCOUNT_ID": account},
        )
        atexit.register(self.close)

    def close(self):
        self.client.stdin.close()
        try:
            self.client.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.client.kill()
            self.client.wait()
        self.temp.cleanup()

    def request(self, key, **kwargs):
        import json, select

        require(key.startswith(PREFIX))
        self.client.stdin.write(json.dumps(dict(key=key, **kwargs)) + "\n")
        self.client.stdin.flush()
        while select.select([self.client.stdout], [], [], 60)[0]:
            line = self.client.stdout.readline()
            require(line, "Wrangler connection closed")
            if line.startswith("R2:"):
                return json.loads(line[3:])
        raise TimeoutError

    def get(self, key):
        import base64

        body, etag = self.request(key)
        return (None if body is None else base64.b64decode(body), etag)

    def put(self, key, data, etag):
        import base64

        if not self.request(key, body=base64.b64encode(data).decode(), etag=etag):
            raise ClientError(
                {
                    "Error": {"Code": "PreconditionFailed"},
                    "ResponseMetadata": {"HTTPStatusCode": 412},
                },
                "PutObject",
            )

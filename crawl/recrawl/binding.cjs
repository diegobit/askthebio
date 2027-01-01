// One temporary Wrangler session per CLI run. Only the private pipes carry data.
const { getPlatformProxy } = require(process.argv[2]);
const { createInterface } = require("node:readline");
const reply = value => process.stdout.write("R2:" + JSON.stringify(value) + "\n");

async function main() {
  const proxy = await getPlatformProxy({ remoteBindings: true, persist: false });
  try {
    const bucket = proxy.env.BIO;
    for await (const line of createInterface({ input: process.stdin })) {
      const { key, body, etag } = JSON.parse(line);
      if (body === undefined) {
        const obj = await bucket.get(key);
        reply(obj ? [Buffer.from(await obj.arrayBuffer()).toString("base64"), obj.httpEtag] : [null, null]);
      } else {
        const obj = await bucket.put(key, Buffer.from(body, "base64"), {
          onlyIf: new Headers(etag ? {"If-Match": etag} : {"If-None-Match": "*"}),
          httpMetadata: {contentType: key.endsWith(".json") ? "application/json" : "text/markdown; charset=utf-8"},
        });
        reply(Boolean(obj));
      }
    }
  } finally {
    await proxy.dispose();
  }
}
main().catch(() => { process.exitCode = 1; });

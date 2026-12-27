const assert = require("assert");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");

let ready = true;
const server = http.createServer((req, res) => {
  res.setHeader("x-request-id", "test-request");
  if (req.url === "/healthz") return res.end("ok");
  if (req.url === "/status") return res.end("Red Thread サービス状況");
  if (req.url === "/status.json") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ ok: true, ready, status: { mode: "open" }, deployment: { version: "test" } }));
  }
  res.writeHead(404).end();
});

async function check() {
  const port = server.address().port;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, "status-check.js"), `http://127.0.0.1:${port}`], { stdio: "ignore" });
    child.once("error", reject);
    child.once("exit", resolve);
  });
}

server.listen(0, "127.0.0.1", async () => {
  try {
    assert.equal(await check(), 0, "ready service should pass");
    ready = false;
    assert.notEqual(await check(), 0, "not-ready service should fail");
    console.log("Status check test passed");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

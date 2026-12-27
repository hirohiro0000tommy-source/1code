const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const crypto = require("crypto");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "red-thread-identity-"));
const port = 18000 + Math.floor(Math.random() * 1000);
const root = path.join(__dirname, "..");
const child = spawn(process.execPath, ["server.js"], {
  cwd: root,
  env: { ...process.env, PORT: String(port), DATA_DIR: dir, STORAGE_DRIVER: "json", NODE_ENV: "development", ADMIN_PIN: "test-pin", ADMIN_ACCOUNT_IDS: "forged-admin" },
  stdio: "ignore"
});
const base = `http://127.0.0.1:${port}`;

async function request(route, options = {}) {
  return fetch(base + route, options);
}

async function main() {
  for (let i = 0; i < 80; i++) {
    try { if ((await request("/healthz")).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const denied = await request("/api/me", { headers: { "x-account-id": "forged-admin" } });
  assert.equal(denied.status, 401, "unverified account must be denied");
  const guest = await request("/auth/guest", { method: "POST" });
  assert.equal(guest.status, 200);
  const cookie = guest.headers.get("set-cookie").split(";")[0];
  const identity = await guest.json();
  assert.match(identity.id, /^guest:/);
  const me = await request("/api/me", { headers: { cookie, "x-account-id": "forged-admin" } });
  const meBody = await me.json();
  assert.equal(meBody.account.id, identity.id);
  assert.equal(meBody.role, "user", "forged staff id must not grant permissions");
  const admin = await request("/api/admin/stats", { headers: { cookie, "x-account-id": "forged-admin" } });
  assert.equal(admin.status, 401, "forged staff id must not grant admin access");
  const tampered = await request("/api/me", { headers: { cookie: cookie + "x", "x-account-id": identity.id } });
  assert.equal(tampered.status, 401, "tampered cookie must be rejected");
  const stranger = await request("/auth/guest", { method: "POST" });
  const strangerCookie = stranger.headers.get("set-cookie").split(";")[0];
  const strangerIdentity = await stranger.json();
  assert.notEqual(strangerIdentity.id, identity.id);
  const created = await request("/api/recruitments", {
    method: "POST", headers: { cookie, "content-type": "application/json", "x-display-name": "Owner" },
    body: JSON.stringify({ game: "Apex", platform: "PC", voice: "なし", body: "Test recruitment" })
  });
  assert.equal(created.status, 201);
  const post = await created.json();
  const sent = await request("/api/messages", {
    method: "POST", headers: { cookie: strangerCookie, "content-type": "application/json" },
    body: JSON.stringify({ recruitmentId: post.id, body: "private message" })
  });
  assert.equal(sent.status, 201);
  const attacker = await request("/auth/guest", { method: "POST" });
  const attackerCookie = attacker.headers.get("set-cookie").split(";")[0];
  const stolen = await request("/api/state", { headers: { cookie: attackerCookie, "x-account-id": identity.id } });
  assert.equal((await stolen.json()).messages.length, 0, "forged ID must not expose messages");
  const ownerState = await request("/api/state", { headers: { cookie } });
  assert.equal((await ownerState.json()).messages.length, 1, "owner should see messages");
  const oldPayload = Buffer.from(JSON.stringify({ id: "legacy-user", name: "Legacy", exp: Date.now() + 60000 })).toString("base64url");
  const oldSignature = crypto.createHmac("sha256", "local-session-secret").update(oldPayload).digest("base64url");
  const oldPost = await request("/api/recruitments", {
    method: "POST", headers: { cookie: `pf_session=${oldPayload}.${oldSignature}`, "content-type": "application/json" },
    body: JSON.stringify({ game: "Apex", platform: "PC", voice: "なし", body: "Legacy post" })
  });
  assert.equal(oldPost.status, 201);
  const oldPostId = (await oldPost.json()).id;
  const legacyMessage = await request("/api/messages", {
    method: "POST", headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ recruitmentId: oldPostId, body: "Message to legacy account" })
  });
  assert.equal(legacyMessage.status, 409, "messages to unverified legacy accounts must be rejected");
  const currentState = await request("/api/state", { headers: { cookie } });
  assert.equal((await currentState.json()).recruitments.find(item => item.id === oldPostId).canMessage, false);
  const dbPath = path.join(dir, "db.json");
  const originalData = fs.readFileSync(dbPath, "utf8");
  fs.writeFileSync(dbPath, "{invalid json", "utf8");
  const unhealthy = await request("/readyz");
  assert.equal(unhealthy.status, 503, "storage failure must mark readiness unhealthy");
  assert.equal((await unhealthy.json()).ready, false);
  fs.writeFileSync(dbPath, originalData, "utf8");
  assert.equal((await request("/readyz")).status, 200, "readiness should recover");
  console.log("Identity security test passed");
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

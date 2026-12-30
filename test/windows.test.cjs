const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(require("node:child_process").execFile);
const { hasAccount } = require("../dist/moodle");
const entry = path.resolve("dist/index.js");

test("doctor preserves both Windows runtime field names", { skip: process.platform !== "win32" }, async () => {
  const {stdout, stderr} = await exec(process.execPath, [entry, "doctor", "--json"]);
  const d = JSON.parse(stdout);
  assert.match(d.webview, /^\d+\./);
  assert.equal(d.webview2, d.webview);
  assert.equal(stderr, "");
});

test("WebView2 reports timeout and cancellation separately", () => {
  const { webViewError, loginTimeout } = require("../dist/login");
  assert.equal(loginTimeout(undefined), 3600000);
  assert.equal(loginTimeout("120"), 120000);
  for (const input of [true, "NaN", "0", "1.5", "86401"]) assert.throws(() => loginTimeout(input));
  assert.equal(webViewError({code:1}).reason, "login_cancelled");
  assert.equal(webViewError({code:5}).reason, "login_timeout");
  assert.equal(webViewError({killed:true}).reason, "login_timeout");
  assert.equal(webViewError({code:3}).reason, "session_capture_failed");
});

for (const sample of [null, '{"mode":', '{}', '{"mode":"cookie","cookies":[]}']) {
  test(sample === null ? "fresh install requires login" : "invalid session: " + sample, async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lmc-state-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    if (sample !== null) fs.writeFileSync(path.join(dir, "session.json"), sample);
    await assert.rejects(exec(process.execPath, [entry, "status", "--json"], {
      env: { ...process.env, LMC_HOME: dir, LMC_BASE_URL: "http://127.0.0.1:1" },
    }), e => {
      const status = JSON.parse(e.stdout);
      assert.equal(status.loggedIn, false);
      assert.equal(status.valid, false);
      assert.equal(status.error, sample === null ? "auth" : "state");
      return e.code === (sample === null ? 3 : 1);
    });
  });
}

const config = '<script>M.cfg={"sesskey":"synthetic"}</script>';
const dashboard = '<div data-region="user-menu"></div>' + config;
const login = '<form id="login" class="loginform"></form>' + config;

test("login and SSO pages cannot prove identity", () => {
  assert.equal(hasAccount(login), false);
  assert.equal(hasAccount(login + dashboard), false);
  assert.equal(hasAccount(config), false);
  assert.equal(hasAccount(dashboard), true);
});

test("CLI verifies the session before saving and reuses it across processes", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "课程 资料-"));
  const session = path.join(dir, "session.json");
  const pdf = path.join(dir, "测试 1.pdf");
  let scenario = "login";
  let dropped = false;
  const calls = new Set();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const fn = url.searchParams.get("info");
    if (fn === "tool_mobile_get_public_config") return res.end('[{"data":{}}]');
    if (!req.headers.cookie?.includes("MoodleSession=synthetic")) {
      res.writeHead(403);
      return res.end();
    }
    if (url.pathname === "/my/") {
      if (scenario === "ok" && !dropped) {
        dropped = true;
        return req.socket.destroy();
      }
      if (scenario === "redirect") {
        res.writeHead(302, { Location: "/login/index.php" });
        return res.end();
      }
      return res.end(scenario === "login" ? login : dashboard);
    }
    if (url.pathname === "/login/index.php") return res.end(dashboard);
    if (fn) {
      calls.add(fn);
      if (scenario === "outage") {
        res.writeHead(503);
        return res.end("<html>Temporarily unavailable</html>");
      }
      if (scenario === "invalid-json") return res.end('{"invalid":sensitive-example}');
      if (scenario === "denied") return res.end('[{"error":true,"exception":{"errorcode":"servicerequireslogin","message":"Denied"}}]');
      if (scenario === "bad") return res.end('[{"data":{}}]');
      if (fn === "core_courseformat_get_state") return res.end('[{"data":{"section":[],"cm":[{"id":5,"name":"Notes"}]}}]');
      return res.end('[{"data":{"courses":[{"id":42,"fullname":"Demo"}]}}]');
    }
    if (url.pathname === "/notes") return res.end('<a href="/notes.pdf">Notes</a>');
    if (url.pathname === "/view.php") {
      res.setHeader("Content-Disposition", "attachment; filename=brief.docx; filename*=UTF-8''%E4%BD%9C%E4%B8%9A%20CW2.docx");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      return res.end(Buffer.from("PK\x03\x04sample"));
    }
    if (url.pathname === "/redirect.php") {
      res.writeHead(302, { Location: "/notes.pdf" });
      return res.end();
    }
    if (url.pathname === "/unsafe.php") {
      res.setHeader("Content-Disposition", 'attachment; filename="../../demo:1?.pdf"');
      return res.end("%PDF-1.7\n%%EOF");
    }
    if (url.pathname === "/empty-name.php") return res.end("ambiguous");
    if (url.pathname === "/bad.docx") return res.end("This is not a Word document");
    if (url.pathname === "/notes.pdf") return res.end("%PDF-1.7\n%%EOF");
    if (url.pathname === "/invalid.pdf") return res.end("invalid content");
    if (url.pathname === "/expired.pdf") {
      res.setHeader("Content-Type", "text/html");
      return res.end(login);
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const env = { ...process.env, LMC_HOME: dir, LMC_BASE_URL: "http://127.0.0.1:" + server.address().port };
  for (const key of Object.keys(env)) if (/^https?_proxy$/i.test(key)) delete env[key];
  async function cli(...args) {
    const { stdout, stderr } = await exec(process.execPath, [entry, ...args, "--json"], { env, cwd: dir });
    assert.equal(stderr, "", "JSON mode must not report success on stderr");
    return JSON.parse(stdout);
  }
  const connect = () => cli("login", "--cookie-header", "MoodleSession=synthetic");
  for (scenario of ["login", "redirect", "denied", "bad"]) {
    await assert.rejects(connect, e => {
      const reply = JSON.parse(e.stdout);
      assert.equal(reply.reason, "session_verification_failed");
      assert.equal(e.stderr, "");
      return e.code === (scenario === "bad" ? 2 : 3);
    });
    assert.equal(fs.existsSync(session), false);
  }
  scenario = "ok";
  assert.equal((await connect()).loggedIn, true);
  assert.equal(dropped, true);
  assert.equal((await cli("status")).valid, true);
  const snapshot = fs.readFileSync(session);
  for (scenario of ["outage", "invalid-json"]) {
    await assert.rejects(cli("status"), e => {
      const reply = JSON.parse(e.stdout);
      assert.equal(reply.error, "ws");
      assert.equal(reply.valid, false);
      assert.doesNotMatch(e.stdout + e.stderr, /sensitive-example/);
      return e.code === 2;
    });
    assert.deepEqual(fs.readFileSync(session), snapshot);
  }
  scenario = "ok";
  assert.equal((await cli("courses"))[0].id, 42);
  assert.equal((await cli("course", "42")).cm[0].name, "Notes");
  assert.equal((await cli("page", "/notes", "--links")).links.length, 1);
  assert.deepEqual([...calls], ["core_course_get_enrolled_courses_by_timeline_classification", "core_courseformat_get_state"]);
  for (const url of ["/expired.pdf", "/missing.pdf", "/invalid.pdf", "https://example.invalid/file"]) {
    await assert.rejects(cli("download", url, "-o", pdf));
    assert.equal(fs.existsSync(pdf), false);
  }
  await cli("download", "/notes.pdf", "-o", pdf);
  assert.match(fs.readFileSync(pdf, "utf8"), /^%PDF-/);
  await assert.rejects(cli("download", "/notes.pdf", "-o", pdf));
  assert.equal((await cli("download", "/view.php?id=123")).saved, "作业 CW2.docx");
  assert.equal((await cli("download", "/redirect.php")).saved, "notes.pdf");
  assert.equal((await cli("download", "/unsafe.php")).saved, "demo_1_.pdf");
  const jsonFailure = pattern => e => {
    assert.equal(e.stderr, "");
    assert.match(JSON.parse(e.stdout).message, pattern);
    return e.code === 1;
  };
  await assert.rejects(cli("download", "/view.php?id=123"), jsonFailure(/already exists/));
  await assert.rejects(cli("download", "/empty-name.php"), jsonFailure(/-o/));
  await assert.rejects(cli("download", "/bad.docx"), jsonFailure(/Office/));
  assert.equal(fs.existsSync(path.join(dir, "view.php")), false);
  await assert.rejects(cli("download", "/notes.pdf", "-o"), jsonFailure(/Missing destination/));
  const plain = await exec(process.execPath, [entry, "download", "/notes.pdf", "-o", "plain.pdf"], { env, cwd: dir });
  assert.equal(plain.stderr, "");
  assert.match(plain.stdout, /Saved plain.pdf/);
  scenario = "login";
  await assert.rejects(cli("status"), e => e.code === 3 && JSON.parse(e.stdout).loggedIn === false);
  assert.equal((await cli("logout")).loggedIn, false);
  assert.equal(fs.existsSync(session), false);
});

test("Windows launcher includes all WebView2 loader architectures", { skip: process.platform !== "win32" }, () => {
  for (const [arch, machine] of Object.entries({ x86: 0x14c, x64: 0x8664, arm64: 0xaa64 })) {
    const lib = fs.readFileSync("dist/webview2/runtimes/win-" + arch + "/native/WebView2Loader.dll");
    assert.equal(lib.readUInt16LE(lib.readUInt32LE(0x3c) + 4), machine);
  }
});

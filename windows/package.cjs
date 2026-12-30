// Build from a checkout, never from the user's data directory.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

if (process.platform !== "win32") throw new Error("Package on Windows after npm.cmd ci.");
const targets = {
  x64: ["24.24.0", "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"],
  arm64: ["24.24.0", "e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"],
  x86: ["22.24.0", "84d57b85e8e4feb8331359194863713979278f5d27e1c50a2cd9a83aacfb532d"],
};
const cache = path.resolve("node_modules/.cache/lmc-release");
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync("release", { recursive: true });
const stage = fs.mkdtempSync(path.join(cache, "stage-"));
const checksums = [];
try {
  for (const file of ["package.json", "package-lock.json", "LICENSE", "lmc.cmd", "skill/SKILL.md", "codex/SKILL.md",
                      "windows/START.md", "dist/webview2", "dist/catalog.json"]) {
    fs.cpSync(file, path.join(stage, file === "windows/START.md" ? "START.md" : file), { recursive: true });
  }
  for (const source of fs.readdirSync("src").filter(f => f.endsWith(".ts"))) {
    const file = "dist/" + source.replace(/\.ts$/, ".js");
    fs.copyFileSync(file, path.join(stage, file));
  }
  execFileSync(process.execPath, [process.env.npm_execpath, "ci", "--omit=dev", "--ignore-scripts",
    "--no-audit", "--no-fund"], { cwd: stage, stdio: "inherit" });
  for (const [arch, [version, sha256]] of Object.entries(targets)) {
    const name = "node-v" + version + "-win-" + arch;
    const archive = path.join(cache, name + ".zip");
    if (!fs.existsSync(archive) || hash(archive) !== sha256) {
      execFileSync("curl.exe", ["-fsSL", "--retry", "2", "-o", archive,
        "https://nodejs.org/dist/v" + version + "/" + name + ".zip"]);
    }
    if (hash(archive) !== sha256) throw new Error("Node checksum mismatch for " + arch);
    const runtime = path.join(stage, "runtime");
    fs.mkdirSync(runtime, { recursive: true });
    execFileSync("tar.exe", ["-xf", archive, "-C", runtime, "--strip-components", "1",
      name + "/node.exe", name + "/LICENSE"]);
    const zip = "lmc-windows-" + arch + ".zip";
    execFileSync("tar.exe", ["-a", "-cf", path.resolve("release", zip), "-C", stage, "."]);
    checksums.push(hash(path.join("release", zip)) + "  " + zip);
  }
  const template = fs.readFileSync("windows/install.ps1", "utf8");
  const pins = checksums.map(line => {
    const [digest, name] = line.split("  ");
    return "    '" + name + "' = '" + digest + "'";
  });
  fs.writeFileSync("release/Install-Lmc.ps1", template.replace("    # RELEASE_HASHES", pins.join("\n")));
  checksums.push(hash("release/Install-Lmc.ps1") + "  Install-Lmc.ps1");
  fs.writeFileSync("release/SHA256SUMS.txt", checksums.join("\n") + "\n");
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");

fs.copyFileSync("src/catalog.json", "dist/catalog.json");
if (process.platform === "win32") {
  const out = path.resolve("dist/webview2");
  const sdk = path.resolve("node_modules/.cache/lmc-webview2");
  const archive = path.join(sdk, "sdk-1.0.3537.50.zip");
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(sdk, { recursive: true });
  const verified = file => fs.existsSync(file) && createHash("sha256").update(fs.readFileSync(file)).digest("hex")
    === "5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa";
  if (!verified(archive)) {
    execFileSync("curl.exe", ["-fsSL", "--retry", "2", "-o", archive + ".tmp",
      "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg"]);
    if (!verified(archive + ".tmp")) throw new Error("WebView2 SDK checksum mismatch");
    fs.renameSync(archive + ".tmp", archive);
  }

  const core = "Microsoft.Web.WebView2.Core.dll";
  const forms = "Microsoft.Web.WebView2.WinForms.dll";
  const files = ["lib/net462/" + core, "lib/net462/" + forms, "LICENSE.txt"];
  const loaders = ["x86","x64","arm64"].map(arch => "runtimes/win-" + arch + "/native/WebView2Loader.dll");
  execFileSync("tar.exe", ["-xf", archive, "-C", sdk, ...files, ...loaders]);
  for (const file of loaders) {
    fs.mkdirSync(path.join(out, path.dirname(file)), { recursive: true });
    fs.copyFileSync(path.join(sdk, file), path.join(out, file));
  }
  for (const file of files) fs.copyFileSync(path.join(sdk, file), path.join(out, path.basename(file)));
  const csc = path.join(process.env.WINDIR, "Microsoft.NET/Framework/v4.0.30319/csc.exe");
  if (!fs.existsSync(csc)) throw new Error("Install .NET Framework 4.8 or use the portable Windows package.");
  execFileSync(csc, ["/nologo", "/codepage:65001", "/target:winexe", "/platform:anycpu",
    "/out:" + path.join(out, "Login.exe"), "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll",
    "/r:System.Web.Extensions.dll", "/r:" + path.join(out, core), "/r:" + path.join(out, forms),
    path.resolve("windows/Login.cs")], { stdio: "inherit" });
}

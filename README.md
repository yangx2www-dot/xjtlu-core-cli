# lmc — XJTLU Learning Mall Core CLI

**Windows 内测版** · [让 Codex 安装和使用](CODEX.md) · [下载便携版](https://github.com/yangx2www-dot/xjtlu-core-cli/releases/tag/v0.2.0-beta.1)

这是独立维护的 Windows 测试分支。反馈请直接联系邀请人，不要向上游提交内测日志或个人资料。

A small, dependency-light TypeScript CLI that puts **XJTLU Learning Mall Core**
(`https://core.xjtlu.edu.cn`, the university's **Moodle**) on your command line —
courses, course structure, deadlines, calendar, grades, assignments, messages,
notifications, file downloads, and **any** Moodle AJAX web-service function.

- On Windows, sign in through the CLI's private WebView2 window.
  A new CLI process can reuse the verified Core session after the window closes.
- **Commands are never hard-coded.** The callable web-service functions are
  discovered live (`lmc sync`), so the tool tracks the server through upgrades and
  refactors instead of going stale.
- **Ships with a Claude Code / agent skill** (`skill/SKILL.md`) so an AI agent can
  drive the whole portal for you.

> Unofficial, community tool for **your own account**. Not affiliated with or
> endorsed by XJTLU. Use it within the university's acceptable-use policy.

## Windows

Choose the Windows release ZIP for x64, x86 or ARM64 and extract the entire
archive to a short path. The archive includes Node, the production dependencies,
and the login helper. Run commands from the extracted folder in PowerShell.
Read [the Chinese quick start](windows/START.md) for the complete workflow.

~~~powershell
.\lmc.cmd doctor --json
.\lmc.cmd login
.\lmc.cmd status --json
.\lmc.cmd courses --json
~~~

Use a desktop session with .NET Framework 4.8 and the
[Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
Use .NET Framework 4.8.1 for native ARM64. The helper is AnyCPU with separate
x86, x64 and ARM64 loaders. The portable app needs no global npm install or
SQLite. Legacy Windows and machines that block WebView2 are outside this target.

Sign in personally, including MFA. After returning to Learning Mall click the
top button. Closing the window cancels login. The CLI checks the dashboard
and enrolled-course service before recording the Core session. It does not
probe the full catalogue unless you request sync. Each machine needs its own
login. Never move session files between computers.

A bare lmc command may resolve to another version. For a separately installed
skill, set LMC_CLI to the full path of the local lmc.cmd. A bundled skill can
resolve the launcher relative to skill/SKILL.md.

Status returns JSON booleans loggedIn and valid. Exit 0 indicates successful
verification, 3 means authentication required, 2 indicates a service error,
and 1 indicates a local or network error. State errors name the problematic
file without printing its data. Check connectivity before attempting a new
login. Use logout to clear the local session.

Download uses Content-Disposition and then the final URL. Specify -o for
ambiguous filenames or to choose a new destination. Existing files are never
overwritten. HTML and invalid PDF or Office signatures are rejected. The
signature check is not a full document integrity test.

### Building and maintaining the Windows release

Use Node 22 or 24 (minimum 20.19.0), npm, curl.exe, tar.exe and the .NET
Framework compiler. Run in a clean checkout. The build verifies the pinned
WebView2 SDK archive before extraction.

~~~powershell
npm.cmd ci --ignore-scripts
npm.cmd test
npm.cmd run package:windows
~~~

The packaging task checks the official Node archives against pinned SHA-256
values, installs only production dependencies in staging and writes three ZIPs
and SHA256SUMS.txt under release/. Keep the x86 runtime on a Node release that
ships Windows x86. Update hashes and versions in windows/package.cjs together.
The Windows workflow uses test accounts on localhost only, with no university
credentials. Run doctor after extraction and perform a separate live login
and download on each target machine before declaring it fully supported.

## Install on other platforms

Requires Node ≥ 20.19.0 and `sqlite3` on PATH (preinstalled on macOS and most Linux).

```bash
git clone <this-repo> xjtlu-core-cli
cd xjtlu-core-cli
npm install
npm run build      # compiles to dist/ and copies the function catalogue
npm link           # exposes the global `lmc` command
npx playwright install chromium   # optional: only for the fallback SSO login
```

## Log in

Make sure you're logged in to <https://core.xjtlu.edu.cn/> in your normal
browser, then:

```bash
lmc login --from-browser auto              # tries edge, chrome, brave, firefox…
lmc login --from-browser edge              # or name it
lmc login --from-browser chrome --profile "Profile 1"
```

macOS will ask once for Keychain access to your browser's "Safe Storage" key —
click **Allow**.

**Fallbacks**

```bash
# Paste the Cookie request header from DevTools → Network → any
# core.xjtlu.edu.cn request → Request Headers → Cookie:
lmc login --cookie-header 'MoodleSession=…; SERVERID=…; …'

# Drive an SSO login in a real browser window (works only where the IdP's
# anti-bot allows it — usually prefer --from-browser):
lmc login --browser chrome
```

## Use

```bash
lmc status                     # login state, user, live function count
lmc whoami
lmc courses                    # your enrolled courses (+ ids)
lmc course 601                 # section/activity structure with URLs
lmc deadlines                  # upcoming due dates / events
lmc calendar --month 2026-10
lmc grades                     # overview; or `lmc grades 601`
lmc assignments 601
lmc messages
lmc notifications
lmc recent
lmc search "data structures"
lmc download "<fileurl>" -o file.pdf
lmc open /course/view.php?id=601

# Live catalogue — never hard-coded:
lmc sync                       # re-probe what's callable right now
lmc functions calendar         # search the catalogue (with availability)
lmc describe core_calendar_get_action_events_by_timesort

# Generic access to anything Moodle exposes, present or future:
lmc call core_courseformat_get_state -a courseid=601 --json
lmc call <function> --args '{"...":"..."}' --json
lmc api GET /grade/report/overview/index.php     # any page, cookie-authenticated
```

Add `--json` to any command for machine-readable output on stdout (human tables
go to stderr, so pipes stay clean).

## Full control (the design goal)

The aim is **functional parity with the web UI**, not a fixed menu of features.
Your session cookie carries the same authority as your logged-in browser, so
`lmc` exposes general primitives that can replay *any* action instead of
hard-coding one command per button:

```bash
lmc call <fn> [-a k=v ...]            # any Moodle AJAX function (incl. writes)
lmc page "<url>" [--forms] [--links]  # map every form + link on a page
lmc form "<url>" --list               # list a form's fields + submit buttons
lmc form "<url>" -f name=value ... [--file field=path] [--submit btn] [--dry-run]
lmc upload ./file.pdf --page "<url>"  # upload into a Moodle draft area → itemid
lmc api <METHOD> <path> [-d '<json>'] # raw authenticated request
lmc browser "<path>"                  # a REAL browser with your session injected
```

`lmc browser` is the escape hatch for JS-only / real-time widgets: it opens an
actual browser already logged in (session cookies injected — no SSO), so anything
the HTTP layer can't replay you can still drive by hand or with a browser agent.

`lmc form` pulls in every hidden field and the `sesskey`, so it submits exactly
like the browser (assignment submissions, forum posts, settings changes,
self-enrolment, …). `--dry-run` shows the payload without sending it.

**Honest ceiling.** Everything the server accepts over HTTP is reachable this way
— the large majority of Moodle. The exceptions are purely client-side / real-time
widgets (live quiz timers, H5P interactions, BigBlueButton rooms, some JS
drag-and-drop question types); for those the *same session* can be driven in a
real browser. So "100% control" = full HTTP action parity plus a real-browser
escape hatch for the JS-only remainder.

> ⚠️ **Writes are real.** `lmc form` (without `--dry-run`), write-type `lmc call`,
> and `lmc api POST/DELETE` perform real actions on your account. Use `--dry-run`
> / `--list` first, and be deliberate with anything irreversible or public.

## Security & privacy

- Keep session.json private. By default it is under
  %LOCALAPPDATA%\XJTLU-Core-CLI\windows-local on Windows and
  ~/.config/xjtlu-core on other systems. LMC_HOME overrides the directory.
  Do not put local state under a project or an archive directory.
- Desktop WebView2 login uses a separate private window. Credentials and MFA
  belong in the university sign-in page, never in chat, terminal arguments,
  bug reports, or screenshots. Do not publish raw debug logs.

## How the code is organized

```
src/
  index.ts          # CLI dispatch + arg parsing
  config.ts         # config / session / manifest storage (per-user directory)
  moodle.ts         # Moodle client: AJAX + REST transports, auth handling
  browserCookies.ts # read + decrypt cookies from Chrome/Edge/Brave/Firefox
  login.ts          # from-browser / cookie-header / SSO login flows
  discovery.ts      # live capability probing (the "never stale" catalogue)
  commands.ts       # curated commands (courses, grades, deadlines, …)
  catalog.json      # seed list of Moodle AJAX functions to probe
skill/SKILL.md      # Claude Code / agent operating guide for `lmc`
```

## Agent / Claude Code skill

Copy `skill/SKILL.md` (and `skill/references/`) to `~/.claude/skills/xjtlu-core/`,
or symlink it. Any tool-calling agent can also load `skill/SKILL.md` as context
and expose a shell tool; it then issues `lmc …` commands.

## License

MIT — see [LICENSE](LICENSE).

---
name: xjtlu-core
description: Operate XJTLU Learning Mall Core (core.xjtlu.edu.cn, a Moodle site) from the command line via the `lmc` CLI — courses, course structure, deadlines, calendar, grades, assignments, messages, notifications, files, and any Moodle AJAX web-service function. Windows uses a private WebView2 login window.
---

# XJTLU Learning Mall Core (`lmc`) — agent operating guide

A framework-neutral guide for any AI agent (or a human) to drive the `lmc`
command-line tool, which operates **XJTLU Learning Mall Core**
(`https://core.xjtlu.edu.cn`) — the university's **Moodle** learning platform.

The only capability assumed is that the agent can **run shell commands** (`lmc …`)
and read their stdout.

## Contract for the agent

- **`lmc` is the single tool.** Every action is a shell command starting with `lmc …`.
- **Ask for structured output.** Append `--json` to any command to get JSON on
  stdout (human tables and progress go to stderr).
- Keep the requested course and file scope. Use the CLI for course data and downloads.
- Never ask for a password, verification code, token or Cookie header. Never print
  private session files or the full list of unrelated courses.
- Broad discovery with lmc sync is optional and should only run when requested.

## 1. Verify login

On Windows resolve ../lmc.cmd relative to this SKILL.md file, or use the
absolute launcher path in LMC_CLI when this skill is installed separately.
Use the resolved launcher for every command. Do not silently use the global
npm shim. Run doctor --json for an offline dependency check, then status --json.
Exit code 3 means authentication is required. For a state error, report the
invalid local file without showing its contents. For a network or service
failure, preserve the session and report the error.
If authentication is required, run login and let
the user sign in normally in the private WebView2 window. They must click the
button above the page after returning to Learning Mall. Do not automate MFA.
After confirmation, require both loggedIn and valid in a new status process.
On other platforms, use the authentication instructions in README.md.

Use courses --json to identify only the requested course, then course <id> --json
and page <url> --links --json if needed. Download only the requested file from
the configured Core host to a new path. Validate its format. Do not count a
browser page or an earlier local download as a CLI result.

## 2. Keep the command set current (self-updating)

```bash
lmc sync                       # re-probe which functions are callable right now
lmc status --json              # login state, user, available-function count, age
lmc functions --json           # the catalogue with live availability (yes/no)
lmc functions calendar --json  # filter by keyword
lmc functions -c core_message  # filter by component
lmc functions --available      # only functions callable now
lmc describe core_calendar_get_action_events_by_timesort --json
```

Only `lmc sync` probes the full catalogue; after a Moodle upgrade or
config change, re-running `lmc sync` reflects the new availability with no code
changes.

## 3. Curated student commands (use these first)

| Task | Command |
|------|---------|
| Who am I | `lmc whoami --json` |
| My courses | `lmc courses --json` |
| Course structure (sections + activities, with URLs) | `lmc course <courseid> --json` |
| Upcoming deadlines / events | `lmc deadlines -n 20 --json` |
| Month calendar | `lmc calendar --month 2026-10 --json` |
| Grades (overview, or one course) | `lmc grades --json` · `lmc grades <courseid> --json` |
| Assignments (all in-progress, or one course) | `lmc assignments --json` · `lmc assignments <courseid> --json` |
| Messages | `lmc messages --json` |
| Notifications | `lmc notifications --json` |
| Recently accessed items | `lmc recent --json` |
| Search the course catalogue | `lmc search "data structures" --json` |
| Download a file (cookie-authenticated) | `lmc download "<fileurl>" -o out.pdf` |
| Open a page in the browser | `lmc open /course/view.php?id=601` |

Course/activity ids come from `lmc courses` and `lmc course <id>` (each activity
row has an `id` and a `url`). Because course structure is fetched live via
`core_courseformat_get_state`, it always reflects the current site — this is how
you "traverse every button" in a course.

## 4. Generic access (anything the site exposes, now or in future)

Call any Moodle AJAX web-service function by name — not limited to the catalogue:

```bash
lmc call core_calendar_get_calendar_upcoming_view --json
lmc call core_message_get_conversations -a userid=<your-userid> -a limitnum=5 --json
lmc call core_courseformat_get_state -a courseid=601 --json
lmc call <function> --args '{"nested":{"json":"args"}}' --json
```

Args: `-a key=value` (repeatable; numbers/booleans auto-detected) or
`--args '<json>'` for nested structures. Moodle does not expose per-function
argument schemas over the API; build args from the Moodle developer docs or by
mirroring what the web UI sends.

If a function returns `servicenotavailable`, it exists in Moodle but is **not**
reachable over this site's AJAX transport (web services are off) — use a curated
page-based command, or a raw request:

```bash
# Any page/endpoint with the session cookie (great for the ~half of Moodle that
# isn't exposed as an AJAX function): grades pages, mod/*/view.php, reports, etc.
lmc api GET /grade/report/overview/index.php
lmc api GET /mod/assign/view.php -q id=<cmid>
lmc api GET /calendar/export.php -q ...
```

## 5. Full control — drive ANY action (the path to 100%)

The session cookie carries the **same authority as the logged-in browser**, so any
action is reachable. Rather than hard-coding a command per feature, use these
general primitives — they replay anything the UI does and stay current:

- **AJAX actions (incl. writes):** `lmc call <fn> …` reaches every AJAX external
  function — completion toggles, favourites, calendar events, messages, prefs, …
- **Any form (the master key):** map a page, then replay its form:

  ```bash
  lmc page "/course/view.php?id=601" --links   # every actionable link on a page
  lmc page "/mod/assign/view.php?id=<cmid>"    # every form + field
  lmc form "/user/edit.php" --list             # show a form's fields + buttons
  lmc form "/user/edit.php" -f department="CS" --submit submitbutton --dry-run
  lmc form "<url>" -f field=value ... --file attachment=./f.pdf --submit save
  ```

  `lmc form` auto-includes every hidden field and the `sesskey`, so it submits
  Moodle forms the same way the browser does (assignment text, forum posts,
  settings, self-enrolment, quiz answers, …). `--dry-run` shows exactly what
  would be POSTed without sending; `--n <i>` / `--match <text>` pick the form.
- **File submissions:** upload into a Moodle draft area, then submit the form:

  ```bash
  lmc upload ./cw1.pdf --page "/mod/assign/view.php?id=<cmid>&action=editsubmission"
  # → prints the draft itemid; then submit the same page's form (its filemanager
  #   hidden field already carries that itemid):
  lmc form "/mod/assign/view.php?id=<cmid>&action=editsubmission" --submit submitbutton
  ```

  With no `--page`, `lmc upload` targets your private files' draft area (harmless
  test target — nothing persists unless a form is submitted).
- **Raw escape hatch:** `lmc api <METHOD> <path> -d '<json>' -q k=v` for anything
  else.
- **Browser escape hatch:** for the rare JS-only / real-time widgets (live quiz
  timers, H5P, BigBlueButton, JS drag-drop questions) that HTTP can't replay,
  `lmc browser <path>` opens a REAL browser with your saved session injected —
  already logged in, no SSO — so you (or the user) can interact directly.

> **Safety — writes are real.** `lmc form … ` (without `--dry-run`), `lmc call`
> on a write function, and `lmc api POST/DELETE` perform real actions on the
> user's account (submitting work, posting publicly, changing settings, deleting).
> An agent MUST confirm the specific action with the user first, and prefer
> `--dry-run` / `--list` to show what will happen. Irreversible or outward-facing
> actions (submit, post, delete, pay) always need explicit consent.

## 6. Debugging

- `lmc status --json` → `valid:false` means the session expired → re-login.
- `LMC_DEBUG=1 lmc <cmd>` prints the underlying HTTP requests.
- `servicenotavailable` = function not on the AJAX transport (not an auth error).
- A command that suddenly returns a login page → session expired → `lmc login`.

## Install / update

The CLI is a small TypeScript project. To (re)install:

```bash
cd <repo>            # e.g. ~/xjtlu-core-cli
npm install
npm run build        # compiles to dist/ and copies the function catalogue
npm link             # exposes the global `lmc` command
```

`npm link` creates the global `lmc`; the skill just invokes it. Nothing secret is
stored in the repo — the session lives only in `~/.config/xjtlu-core/`.

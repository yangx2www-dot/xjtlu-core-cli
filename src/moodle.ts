import * as fs from "fs";
import * as path from "path";
import { SiteConfig, Session, saveSession } from "./config";
import { debug } from "./output";
import { parse } from "node-html-parser";

/** Thrown when the token/cookie is no longer valid — the caller should re-login. */
export class AuthError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "AuthError";
  }
}

/** A Moodle web-service error (function-level, not an auth problem). */
export class WSError extends Error {
  errorcode?: string;
  debuginfo?: string;
  constructor(msg: string, errorcode?: string, debuginfo?: string) {
    super(msg);
    this.name = "WSError";
    this.errorcode = errorcode;
    this.debuginfo = debuginfo;
  }
}

// Error codes that mean "your login is dead, re-authenticate".
// NOTE: `servicenotavailable` is deliberately NOT here — on this site (web
// services disabled) it simply means the function is not reachable over the
// AJAX transport, not that the session expired.
const AUTH_DEAD_CODES = new Set([
  "invalidtoken",
  "invalidlogin",
  "requireloginerror",
  "servicerequireslogin",
  "sessionerroruser",
  "sessiontimedout",
  "loggedinnot",
  "notloggedin",
]);

// Functions that exist but are not exposed over the logged-in AJAX transport.
const NOT_AJAX_CODES = new Set(["servicenotavailable"]);

let proxyInstalled = false;
function maybeInstallProxy(): void {
  if (proxyInstalled) return;
  proxyInstalled = true;
  const proxy =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy;
  if (!proxy) return;
  try {
    // undici ships with Node but is not a resolvable module unless installed;
    // this is a best-effort enhancement.
    const undici = require("undici");
    undici.setGlobalDispatcher(new undici.ProxyAgent(proxy));
    debug("using configured proxy");
  } catch {
    debug("HTTPS_PROXY set but 'undici' module not available; ignoring");
  }
}

/**
 * fetch() with readable errors. Node only says "fetch failed"; the real reason
 * is in err.cause. An expired MoodleSession makes Moodle bounce between /my/
 * and /login/ until undici gives up with "redirect count exceeded", so report
 * that as an expired session instead.
 */
export async function siteFetch(url: string, init: RequestInit = {}): Promise<Response> {
  maybeInstallProxy();
  try {
    const target = new URL(url);
    const canRetry = (target.pathname === "/my/" && init.method === "GET") ||
      (target.pathname === "/lib/ajax/service.php" &&
        target.searchParams.get("info") === "core_course_get_enrolled_courses_by_timeline_classification");
    return await fetch(url, init).catch((err) => {
      if (!canRetry || err.cause?.code !== "UND_ERR_SOCKET") throw err;
      return fetch(url, init);
    });
  } catch (e: any) {
    const cause = e?.cause;
    const why = String(cause?.message || cause?.code || "");
    if (/redirect count exceeded/i.test(why)) {
      throw new Error("Too many redirects. Check the site and run lmc status.");
    }
    const code = cause?.code && cause.code !== why ? `${cause.code} ` : "";
    throw new Error(why ? `${e.message}: ${code}${why}` : String(e?.message || e));
  }
}

/** PHP-style nested-param serialisation used by Moodle's REST endpoint. */
export function flattenParams(
  obj: unknown,
  prefix = "",
  out: Record<string, string> = {}
): Record<string, string> {
  if (obj === null || obj === undefined) return out;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => {
      flattenParams(v, prefix ? `${prefix}[${i}]` : String(i), out);
    });
  } else if (typeof obj === "object") {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      flattenParams(v, prefix ? `${prefix}[${k}]` : k, out);
    }
  } else {
    // scalar
    let val: string;
    if (typeof obj === "boolean") val = obj ? "1" : "0";
    else val = String(obj);
    out[prefix] = val;
  }
  return out;
}

export interface RawResponse {
  url: string;
  status: number;
  headers: Headers;
  text: string;
}

export function hasAccount(html: string): boolean {
  const page = parse(html);
  return !page.querySelector('form#login, form.loginform, body.notloggedin, #page-login-index') &&
    !!page.querySelector('.usermenu .userbutton, [data-region="user-menu"], a[href*="/login/logout.php"], a[href*="/user/profile.php?id="]');
}

export class MoodleClient {
  constructor(
    private cfg: SiteConfig,
    private session: Session | null
  ) {}

  hasSession(): boolean {
    return !!this.session;
  }

  getSession(): Session | null {
    return this.session;
  }

  baseUrl(): string {
    return this.cfg.baseUrl;
  }

  config(): SiteConfig {
    return this.cfg;
  }

  /** GET a page/endpoint with the session cookie and return its text. */
  async htmlGet(pathOrUrl: string, query?: Record<string, string | number>): Promise<string> {
    const res = await this.raw("GET", pathOrUrl, { query, redirect: "follow" });
    if (new URL(res.url).origin !== new URL(this.cfg.baseUrl).origin ||
        /\/login\//.test(new URL(res.url).pathname) ||
        /<form\b[^>]*(?:id=["']login["']|class=["'][^"']*\bloginform\b)/i.test(res.text)) {
      throw new AuthError("Session expired (redirected to login). Run: lmc login");
    }
    if (res.status === 401) throw new AuthError("Session expired. Run: lmc login");
    if (res.status !== 200) throw new WSError("Page request failed (HTTP " + res.status + ")");
    return res.text;
  }

  private cookieHeader(): string | undefined {
    const s = this.session;
    if (s?.cookies && s.cookies.length) {
      return s.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    }
    if (s?.cookie) {
      const name = s.cookieName || "MoodleSession";
      return `${name}=${s.cookie}`;
    }
    return undefined;
  }

  /** Low-level authenticated HTTP request against the site. */
  async raw(
    method: string,
    pathOrUrl: string,
    opts: {
      query?: Record<string, string | number | undefined>;
      body?: string | URLSearchParams;
      headers?: Record<string, string>;
      redirect?: "follow" | "manual";
      useCookie?: boolean;
    } = {}
  ): Promise<RawResponse> {
    maybeInstallProxy();
    let url = /^https?:\/\//.test(pathOrUrl)
      ? pathOrUrl
      : this.cfg.baseUrl + (pathOrUrl.startsWith("/") ? "" : "/") + pathOrUrl;
    if (opts.query) {
      const u = new URL(url);
      for (const [k, v] of Object.entries(opts.query)) {
        if (v !== undefined) u.searchParams.set(k, String(v));
      }
      url = u.toString();
    }
    const headers: Record<string, string> = { ...(opts.headers || {}) };
    if (opts.useCookie !== false) {
      if (new URL(url).origin !== new URL(this.cfg.baseUrl).origin)
        throw new Error("Refusing to send a session outside the configured site.");
      const ch = this.cookieHeader();
      if (ch) headers["Cookie"] = ch;
    }
    debug("HTTP", method, new URL(url).pathname);
    const res = await siteFetch(url, {
      method,
      headers,
      body: opts.body,
      redirect: opts.redirect || "follow",
    });
    const text = await res.text();
    return { url: res.url, status: res.status, headers: res.headers, text };
  }

  /** Multipart POST (form fields + files) with the session cookie. */
  async postMultipart(
    action: string,
    fields: Record<string, string>,
    files: { field: string; path: string }[] = []
  ): Promise<RawResponse> {
    maybeInstallProxy();
    const url = /^https?:\/\//.test(action)
      ? action
      : this.cfg.baseUrl + (action.startsWith("/") ? "" : "/") + action;
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const f of files) {
      const buf = fs.readFileSync(f.path);
      fd.append(f.field, new Blob([buf]), path.basename(f.path));
    }
    const headers: Record<string, string> = {};
    const ch = this.cookieHeader();
    if (ch) headers["Cookie"] = ch;
    if (new URL(url).origin !== new URL(this.cfg.baseUrl).origin)
      throw new Error("Form action must be on the configured site.");
    debug("HTTP POST(multipart)", new URL(url).pathname);
    const res = await siteFetch(url, { method: "POST", headers, body: fd, redirect: "follow" });
    const text = await res.text();
    return { url: res.url, status: res.status, headers: res.headers, text };
  }

  /** Fetch raw bytes (for file downloads) with the session cookie. */
  async bytes(pathOrUrl: string) {
    maybeInstallProxy();
    const url = /^https?:\/\//.test(pathOrUrl)
      ? pathOrUrl
      : this.cfg.baseUrl + (pathOrUrl.startsWith("/") ? "" : "/") + pathOrUrl;
    const origin = new URL(this.cfg.baseUrl).origin;
    if (new URL(url).origin !== origin) throw new Error("Download must be on the configured site.");
    const headers: Record<string, string> = {};
    const ch = this.cookieHeader();
    if (ch) headers["Cookie"] = ch;
    const res = await siteFetch(url, { headers, redirect: "follow" });
    if (new URL(res.url).origin !== origin || /\/login\//.test(new URL(res.url).pathname))
      throw new AuthError("Download redirected outside the course site or to login.");
    if (res.status !== 200) throw new Error("Download failed (HTTP " + res.status + ")");
    const ab = await res.arrayBuffer();
    return {
      status: res.status, buf: Buffer.from(ab), contentType: res.headers.get("content-type"),
      disposition: res.headers.get("content-disposition"), url: res.url,
    };
  }

  /**
   * Call a Moodle external (web-service) function by name.
   * Uses the REST token transport when we have a token, otherwise the
   * logged-in AJAX transport (lib/ajax/service.php) with the session cookie.
   */
  async call<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    if (!this.session) throw new AuthError("Not logged in. Run: lmc login");
    if (this.session.mode === "token" && this.session.token) {
      return this.callRest<T>(fn, args);
    }
    return this.callAjax<T>(fn, args);
  }

  private async callRest<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const params = flattenParams(args);
    const body = new URLSearchParams({
      wstoken: this.session!.token!,
      wsfunction: fn,
      moodlewsrestformat: "json",
      ...params,
    });
    const res = await this.raw("POST", "/webservice/rest/server.php", {
      body,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      useCookie: false,
    });
    let json: any;
    try {
      json = res.text ? JSON.parse(res.text) : null;
    } catch {
      throw new WSError(
        `Unexpected non-JSON response (HTTP ${res.status})`,
        undefined,
        res.text.slice(0, 300)
      );
    }
    if (json && typeof json === "object" && json.exception) {
      this.throwForMoodleError(json.errorcode, json.message, json.debuginfo);
    }
    return json as T;
  }

  private async callAjax<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    if (!this.session?.sesskey) {
      await this.refreshSesskey();
    }
    const attempt = async (): Promise<T> => {
      const res = await this.raw("POST", "/lib/ajax/service.php", {
        query: { sesskey: this.session!.sesskey, info: fn },
        body: JSON.stringify([{ index: 0, methodname: fn, args }]),
        headers: { "Content-Type": "application/json" },
      });
      const final = new URL(res.url);
      if (res.status === 401 || final.origin !== new URL(this.cfg.baseUrl).origin ||
          final.pathname.startsWith("/login/")) {
        throw new AuthError("Session expired. Run: lmc login");
      }
      if (res.status !== 200) throw new WSError("Course service returned HTTP " + res.status);
      const trimmed = res.text.trimStart();
      if (trimmed.startsWith("<") && /<form\b[^>]*(?:loginform|id=["']login["'])/i.test(trimmed)) {
        throw new AuthError("Session expired. Run: lmc login");
      }
      let json: any;
      try {
        json = JSON.parse(res.text);
      } catch {
        throw new WSError("Invalid JSON returned by Moodle.");
      }
      const item = Array.isArray(json) ? json[0] : json;
      if (item && item.error) {
        const ex = item.exception || {};
        this.throwForMoodleError(ex.errorcode, ex.message || item.error, ex.debuginfo);
      }
      return (item ? item.data : null) as T;
    };
    try {
      return await attempt();
    } catch (e) {
      if (e instanceof WSError && e.errorcode === "invalidsesskey") {
        debug("invalidsesskey — refreshing sesskey and retrying");
        await this.refreshSesskey();
        return attempt();
      }
      throw e;
    }
  }

  private throwForMoodleError(
    errorcode: string | undefined,
    message: string | undefined,
    debuginfo?: string
  ): never {
    const code = errorcode || "";
    if (AUTH_DEAD_CODES.has(code)) {
      throw new AuthError(
        `${message || "Authentication failed"} [${code}]. Run: lmc login`
      );
    }
    if (NOT_AJAX_CODES.has(code)) {
      throw new WSError(
        "This function is not reachable over the site's logged-in AJAX transport " +
          "(web services are disabled on this Moodle). Use a page-based command or " +
          "'lmc api GET <path>' instead.",
        code,
        debuginfo
      );
    }
    throw new WSError(message || "Web service error", code, debuginfo);
  }

  async enrolledCourses(classification = "all", limit = 0): Promise<any[]> {
    const data = await this.call("core_course_get_enrolled_courses_by_timeline_classification", {
      classification, limit, offset: 0, sort: "fullname",
    });
    if (!Array.isArray(data?.courses)) throw new WSError("Invalid course list from Moodle.");
    return data.courses;
  }

  async verifySession(freshLogin = false): Promise<void> {
    if (!this.session) throw new AuthError("Not logged in. Run: lmc login");
    if (this.session.mode === "token") {
      await this.siteInfo();
    } else {
      if (!freshLogin || !this.session.sesskey) await this.refreshSesskey();
      await this.enrolledCourses("all", 1);
    }
    saveSession(this.session);
  }

  async refreshSesskey(): Promise<string> {
    if (!this.session) throw new AuthError("Not logged in. Run: lmc login");
    const html = await this.htmlGet("/my/");
    if (!hasAccount(html)) throw new AuthError("No authenticated account on dashboard. Run: lmc login");
    const m =
      html.match(/"sesskey"\s*:\s*"([^"]+)"/) ||
      html.match(/name="sesskey"\s+value="([^"]+)"/) ||
      html.match(/sesskey=([A-Za-z0-9]+)/);
    if (!m) {
      throw new AuthError(
        "Could not read a sesskey (session may be dead). Run: lmc login"
      );
    }
    this.session.sesskey = m[1];
    debug("refreshed sesskey");
    return html;
  }

  /** Convenience: pull core_webservice_get_site_info. */
  async siteInfo(): Promise<any> {
    return this.call("core_webservice_get_site_info", {});
  }
}

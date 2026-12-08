/**
 * Veyra error codes.
 *
 * Every failure a tab can hit resolves to one code here, the way a real browser
 * reports net::ERR_*. The code is what the user sees, what the error page
 * carries, and what a bug report can quote, so the same failure always reads
 * the same way no matter which layer noticed it (proxy status, server JSON,
 * browser lane, offline).
 */

const normalizeCode = value => String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");

/** Codes the Veyra server reports in JSON. Server codes are not browser codes. */
const SERVER_CODE_MAP = {
  INVALID_URL: "VEYRA_ERR_INVALID_URL",
  PRIVATE_ADDRESS: "VEYRA_ERR_PRIVATE_ADDRESS",
  BLOCKED_ADDRESS: "VEYRA_ERR_PRIVATE_ADDRESS",
  SESSION_EXPIRED: "VEYRA_ERR_SESSION_EXPIRED",
  SESSION_NOT_FOUND: "VEYRA_ERR_SESSION_EXPIRED",
  NO_SESSION: "VEYRA_ERR_SESSION_EXPIRED",
  BROWSER_SESSION_NOT_FOUND: "VEYRA_ERR_LANE_SESSION_LOST",
  BROWSER_SESSION_LIMIT: "VEYRA_ERR_LANE_BUSY",
  BROWSER_CAPACITY: "VEYRA_ERR_LANE_BUSY",
  BROWSER_ENGINE_UNAVAILABLE: "VEYRA_ERR_LANE_UNAVAILABLE",
  BROWSER_DISABLED: "VEYRA_ERR_LANE_UNAVAILABLE",
  BROWSER_NAVIGATION_TIMEOUT: "VEYRA_ERR_LANE_TIMEOUT",
  BROWSER_NAVIGATION_FAILED: "VEYRA_ERR_SITE_UNREACHABLE",
  UPSTREAM_TIMEOUT: "VEYRA_ERR_TIMEOUT",
  TIMEOUT: "VEYRA_ERR_TIMEOUT",
  PAYLOAD_TOO_LARGE: "VEYRA_ERR_TOO_LARGE",
  TOO_LARGE: "VEYRA_ERR_TOO_LARGE",
  RATE_LIMITED: "VEYRA_ERR_RATE_LIMITED",
  UNAUTHORIZED: "VEYRA_ERR_AUTH_REQUIRED",
  FORBIDDEN: "VEYRA_ERR_FORBIDDEN",
  NOT_FOUND: "VEYRA_ERR_NOT_FOUND",
  VPN_UNAVAILABLE: "VEYRA_ERR_VPN_UNAVAILABLE",
  VPN_FAILED: "VEYRA_ERR_VPN_UNAVAILABLE",
  DOWNLOAD_FAILED: "VEYRA_ERR_DOWNLOAD_FAILED",
  NETWORK_ERROR: "VEYRA_ERR_OFFLINE",
  FETCH_FAILED: "VEYRA_ERR_OFFLINE",
  PROXY_VIEW_ERROR: "VEYRA_ERR_SITE_UNREACHABLE",
  PROXY_RESOURCE_ERROR: "VEYRA_ERR_SITE_UNREACHABLE"
};

/**
 * Node/socket diagnostics and the proxy's own classification, so a DNS lookup
 * that fails reads DNS_FAILURE whether the proxy or the browser lane noticed.
 */
const NETWORK_CODE_MAP = {
  DNS_FAILURE: "VEYRA_ERR_DNS_FAILURE",
  ENOTFOUND: "VEYRA_ERR_DNS_FAILURE",
  EAI_AGAIN: "VEYRA_ERR_DNS_FAILURE",
  EAI_FAIL: "VEYRA_ERR_DNS_FAILURE",
  TLS_FAILURE: "VEYRA_ERR_TLS_FAILURE",
  CERT_HAS_EXPIRED: "VEYRA_ERR_TLS_FAILURE",
  DEPTH_ZERO_SELF_SIGNED_CERT: "VEYRA_ERR_TLS_FAILURE",
  SELF_SIGNED_CERT_IN_CHAIN: "VEYRA_ERR_TLS_FAILURE",
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: "VEYRA_ERR_TLS_FAILURE",
  ERR_TLS_CERT_ALTNAME_INVALID: "VEYRA_ERR_TLS_FAILURE",
  EPROTO: "VEYRA_ERR_TLS_FAILURE",
  TIMEOUT: "VEYRA_ERR_TIMEOUT",
  ETIMEDOUT: "VEYRA_ERR_TIMEOUT",
  UND_ERR_CONNECT_TIMEOUT: "VEYRA_ERR_TIMEOUT",
  TOO_MANY_REDIRECTS: "VEYRA_ERR_TOO_MANY_REDIRECTS",
  ERR_TOO_MANY_REDIRECTS: "VEYRA_ERR_TOO_MANY_REDIRECTS",
  ECONNREFUSED: "VEYRA_ERR_SITE_UNREACHABLE",
  EHOSTUNREACH: "VEYRA_ERR_SITE_UNREACHABLE",
  ENETUNREACH: "VEYRA_ERR_SITE_UNREACHABLE",
  ECONNRESET: "VEYRA_ERR_SITE_UNREACHABLE",
  SITE_UNREACHABLE: "VEYRA_ERR_SITE_UNREACHABLE",
  SITE_ERROR: "VEYRA_ERR_SITE_UNREACHABLE"
};

/**
 * The catalog. `title` is the headline, `message` explains it in one plain
 * sentence, `hint` says what usually works, `retry`/`direct` drive the actions
 * on the error page.
 */
export const ERROR_CODES = {
  VEYRA_ERR_OFFLINE: {
    title: "Veyra is offline",
    message: "This device cannot reach Veyra's servers, so nothing can load through the proxy.",
    hint: "Check the connection, then try again.",
    retry: true
  },
  VEYRA_ERR_SESSION_EXPIRED: {
    title: "This session ended",
    message: "The private proxy session behind this tab expired or was deleted.",
    hint: "Reload to start a fresh session and load the page again.",
    retry: true
  },
  VEYRA_ERR_INVALID_URL: {
    title: "That address is not valid",
    message: "Veyra could not read that as a public web address.",
    hint: "Check the spelling, or search for the site instead.",
    retry: false
  },
  VEYRA_ERR_UNSUPPORTED_SCHEME: {
    title: "This kind of link cannot open in a tab",
    message: "The address uses a scheme the proxy does not carry (mailto, tel, file and app links open elsewhere).",
    hint: "Use the web address of the page instead.",
    retry: false
  },
  VEYRA_ERR_PRIVATE_ADDRESS: {
    title: "That address is not public",
    message: "Veyra only proxies public web addresses, so local and private network addresses are refused.",
    hint: "Open local addresses directly rather than through Veyra.",
    retry: false
  },
  VEYRA_ERR_SITE_UNREACHABLE: {
    title: "This site could not be reached",
    message: "The site did not answer from Veyra's proxy network. It may be down, or refusing this network.",
    hint: "Try again, or open the original site in a new tab.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_DNS_FAILURE: {
    title: "That site does not exist",
    message: "The domain name did not resolve, so there is nothing to load.",
    hint: "Check the address for a typo.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_TLS_FAILURE: {
    title: "The secure connection failed",
    message: "Veyra could not establish a trusted HTTPS connection to this site.",
    hint: "The site's certificate may be expired or misconfigured. Try again later.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_TIMEOUT: {
    title: "This site took too long",
    message: "The site did not finish responding before Veyra's request deadline.",
    hint: "Try again, or open the original site in a new tab.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_TOO_MANY_REDIRECTS: {
    title: "This site kept redirecting",
    message: "The page bounced between addresses until Veyra stopped following it.",
    hint: "Open the original site and check whether it loads there.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_NOT_FOUND: {
    title: "This page does not exist",
    message: "The site answered that this address has no page (HTTP 404).",
    hint: "Check the address, or go to the site's home page.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_GONE: {
    title: "This page has been removed",
    message: "The site says this page is gone (HTTP 410).",
    hint: "Open the site's home page to find a current link.",
    retry: false,
    direct: true
  },
  VEYRA_ERR_AUTH_REQUIRED: {
    title: "This page needs a sign-in",
    message: "The site requires authorization before it will send the page (HTTP 401).",
    hint: "Sign in through the site, or open it in a new tab where your session exists.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_FORBIDDEN: {
    title: "This site refused the request",
    message: "The site answered with its own refusal instead of the page (HTTP 403).",
    hint: "Opening the original site in a new tab usually works, because the decision is made on Veyra's network address.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_RATE_LIMITED: {
    title: "This site is rate-limiting Veyra",
    message: "The site asked Veyra to slow down (HTTP 429).",
    hint: "Wait a moment, then try again.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_LEGAL_BLOCK: {
    title: "This page is unavailable here",
    message: "The site says this page cannot be served in this region (HTTP 451).",
    hint: "Try a VPN profile with an exit in another region.",
    retry: false,
    direct: true
  },
  VEYRA_ERR_SERVER_ERROR: {
    title: "This site broke",
    message: "The site returned a server error (HTTP 5xx) instead of the page.",
    hint: "Nothing on this end will change it; try again later.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_BAD_GATEWAY: {
    title: "This site's servers are not answering",
    message: "The site is behind a gateway that could not reach it (HTTP 502 or 504).",
    hint: "Try again in a minute, or open the original site.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_SECURITY_CHECK: {
    title: "This site is running a security check",
    message: "The site is verifying this session before it will send the page.",
    hint: "Wait a moment, or open the original site in a new tab where the check can pass.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_SITE_BLOCKED: {
    title: "This site refused Veyra",
    message: "The site answered with its own block page instead of the content.",
    hint: "That decision is made on Veyra's network address, so opening the original site in a new tab is the way through.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_ASSET_BLOCKED: {
    title: "Some of this page's files were blocked",
    message: "The page loaded, but the site refused a file it needs, so part of the page may stay blank.",
    hint: "A Veyra Relay fetches those files from your own computer; opening the original site also loads them.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_TOO_LARGE: {
    title: "That file is too big for the proxy",
    message: "The page or download exceeded the size Veyra will carry in one request.",
    hint: "Open the original site to fetch the file directly.",
    retry: false,
    direct: true
  },
  VEYRA_ERR_LANE_UNAVAILABLE: {
    title: "Chromium is not available",
    message: "The browser lane could not start a Chromium session for this page.",
    hint: "Veyra falls back to Fast Proxy; retry once the lane is healthy.",
    retry: true
  },
  VEYRA_ERR_LANE_BUSY: {
    title: "Chromium is busy",
    message: "Every browser lane slot is in use, so this page waited and gave up.",
    hint: "Close another Chromium tab and try again.",
    retry: true
  },
  VEYRA_ERR_LANE_TIMEOUT: {
    title: "Chromium did not finish loading",
    message: "The page did not settle in the browser lane before the deadline.",
    hint: "Retry, or open Fast Proxy instead.",
    retry: true
  },
  VEYRA_ERR_LANE_SESSION_LOST: {
    title: "The Chromium session ended",
    message: "The browser lane no longer has the session this tab was using.",
    hint: "Reload to start a new Chromium session.",
    retry: true
  },
  VEYRA_ERR_PROXY_REFUSED: {
    title: "The proxy refused this page",
    message: "Veyra's proxy declined to carry this request.",
    hint: "Retry, or open the original site in a new tab.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_EXTENSION_BLOCKED: {
    title: "An extension blocked this page",
    message: "A Veyra extension stopped the request before the page could load.",
    hint: "Disable the extension for this site, then reload.",
    retry: true
  },
  VEYRA_ERR_VPN_UNAVAILABLE: {
    title: "The VPN tunnel is not available",
    message: "This page needs the VPN, but no tunnel could be opened.",
    hint: "Check the VPN profile, or turn the VPN off and retry.",
    retry: true
  },
  VEYRA_ERR_DOWNLOAD_FAILED: {
    title: "That download failed",
    message: "Veyra could not finish fetching the file.",
    hint: "Retry the download, or fetch it from the original site.",
    retry: true,
    direct: true
  },
  VEYRA_ERR_ABORTED: {
    title: "Loading was stopped",
    message: "The load was cancelled before the page arrived.",
    hint: "Reload to try again.",
    retry: true
  },
  VEYRA_ERR_UNKNOWN: {
    title: "This page could not be displayed",
    message: "Something went wrong while loading this page and Veyra could not identify the cause.",
    hint: "Retry, then open the original site if it keeps happening.",
    retry: true,
    direct: true
  }
};

/** HTTP status → code, for anything the proxy or upstream reports by number. */
const STATUS_CODES = new Map([
  [400, "VEYRA_ERR_INVALID_URL"],
  [401, "VEYRA_ERR_AUTH_REQUIRED"],
  [403, "VEYRA_ERR_FORBIDDEN"],
  [404, "VEYRA_ERR_NOT_FOUND"],
  [408, "VEYRA_ERR_TIMEOUT"],
  [410, "VEYRA_ERR_GONE"],
  [413, "VEYRA_ERR_TOO_LARGE"],
  [421, "VEYRA_ERR_SITE_UNREACHABLE"],
  [429, "VEYRA_ERR_RATE_LIMITED"],
  [451, "VEYRA_ERR_LEGAL_BLOCK"],
  [500, "VEYRA_ERR_SERVER_ERROR"],
  [501, "VEYRA_ERR_SERVER_ERROR"],
  [502, "VEYRA_ERR_BAD_GATEWAY"],
  [503, "VEYRA_ERR_BAD_GATEWAY"],
  [504, "VEYRA_ERR_BAD_GATEWAY"],
  [508, "VEYRA_ERR_TOO_MANY_REDIRECTS"]
]);

export function codeFromStatus(status) {
  const n = Number(status);
  if (!Number.isFinite(n) || n < 400) return "";
  return STATUS_CODES.get(n) || (n >= 500 ? "VEYRA_ERR_SERVER_ERROR" : "VEYRA_ERR_PROXY_REFUSED");
}

/** Turn any server/lane code, or a raw status, into a Veyra code. */
export function normalizeErrorCode({ code, status, kind, upstreamCode, networkCode } = {}) {
  const network = normalizeCode(networkCode) || normalizeCode(upstreamCode);
  if (network && NETWORK_CODE_MAP[network]) return NETWORK_CODE_MAP[network];
  const server = normalizeCode(code);
  if (server && NETWORK_CODE_MAP[server]) return NETWORK_CODE_MAP[server];
  if (server) {
    if (ERROR_CODES[server]) return server;
    if (SERVER_CODE_MAP[server]) return SERVER_CODE_MAP[server];
    if (/^BROWSER_|^LANE_/.test(server)) return "VEYRA_ERR_LANE_UNAVAILABLE";
  }
  if (kind === "server") return "VEYRA_ERR_OFFLINE";
  if (kind === "unsupported") return "VEYRA_ERR_UNSUPPORTED_SCHEME";
  if (kind === "invalid") return "VEYRA_ERR_INVALID_URL";
  if (kind === "challenge") return "VEYRA_ERR_SECURITY_CHECK";
  if (kind === "blocked") return "VEYRA_ERR_SITE_BLOCKED";
  if (kind === "resource" || kind === "asset") return "VEYRA_ERR_ASSET_BLOCKED";
  if (kind === "lane") return "VEYRA_ERR_LANE_UNAVAILABLE";
  if (kind === "network") return "VEYRA_ERR_SITE_UNREACHABLE";
  if (kind === "offline") return "VEYRA_ERR_OFFLINE";
  const byStatus = codeFromStatus(status);
  if (byStatus) return byStatus;
  return "VEYRA_ERR_UNKNOWN";
}

/**
 * Resolve a failure into the record the UI shows: the code, the words, and the
 * actions. `detail` keeps the raw message for the copyable report.
 */
export function describeError(input = {}) {
  const code = normalizeErrorCode(input);
  const entry = ERROR_CODES[code] || ERROR_CODES.VEYRA_ERR_UNKNOWN;
  const detail = String(input.detail || input.message || "").trim();
  return {
    code,
    title: entry.title,
    message: detail && detail !== entry.message ? `${entry.message} ${detail}` : entry.message,
    hint: entry.hint || "",
    retry: entry.retry !== false,
    direct: entry.direct !== false,
    status: Number(input.status) || 0,
    requestId: String(input.requestId || ""),
    url: String(input.url || "")
  };
}

/** One copyable block for a bug report. */
export function errorReportText(record = {}, { app = "", at = new Date() } = {}) {
  const lines = [
    `Code: ${record.code || "VEYRA_ERR_UNKNOWN"}`,
    record.title ? `Title: ${record.title}` : "",
    record.message ? `Message: ${record.message}` : "",
    record.url ? `URL: ${record.url}` : "",
    record.status ? `Status: ${record.status}` : "",
    record.requestId ? `Request: ${record.requestId}` : "",
    app ? `Version: ${app}` : "",
    `When: ${at instanceof Date ? at.toISOString() : String(at)}`
  ];
  return lines.filter(Boolean).join("\n");
}

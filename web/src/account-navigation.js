export const GOOGLE_SIGN_IN = "https://accounts.google.com/";
export const GOOGLE_SIGN_UP = "https://accounts.google.com/signup";
export const GITHUB_SIGN_UP = "https://github.com/signup";

const SIGNIN_PATH_SEGMENT = /^(?:auth|login|log[-_]in|signin|sign[-_]in|login[_-]with|oauth2?|openid|sso|authorize|authentication|session)$/i;
const SIGNUP_PATH_SEGMENT = /^(?:signup|sign[-_]up|register|registration|join|create[-_]account)$/i;
const SIGNIN_HOST_LABEL = /^(?:auth|account|accounts|login|signin|sso|identity|idp|appleid)$/i;

export function isSignInUrl(input) {
  let url;
  try { url = new URL(input); } catch { return false; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return false;
  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.some(segment => SIGNUP_PATH_SEGMENT.test(segment))) return false;
  const labels = url.hostname.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length > 1 && SIGNIN_HOST_LABEL.test(labels[0])) return true;
  if (segments.some(segment => SIGNIN_PATH_SEGMENT.test(segment))) return true;
  return [...url.searchParams.entries()].some(([key, value]) =>
    /^(?:action|flow|mode|screen|type)$/i.test(key) && /^(?:login|signin|sign-in|authenticate|oauth|authorize)$/i.test(value)
  );
}

export function accountDestination(input) {
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  if (url.hostname === "accounts.google.com") {
    const signup = /(?:^|\/)signup(?:\/|$)/i.test(url.pathname);
    return { provider: "Google", url: signup ? GOOGLE_SIGN_UP : GOOGLE_SIGN_IN, signup };
  }
  if (url.hostname === "github.com") {
    const signup = /^\/(?:signup|join)(?:\/|$)/i.test(url.pathname);
    if (signup || /^\/(?:login|session|sessions)(?:\/|$)/i.test(url.pathname)) {
      return { provider: "GitHub", url: signup ? GITHUB_SIGN_UP : "https://github.com/login", signup };
    }
  }
  return null;
}

export function withGitHubSignupBookmark(bookmarks) {
  if (bookmarks.some(b => accountDestination(b?.url)?.url === GITHUB_SIGN_UP)) return bookmarks;
  return [...bookmarks, {
    id: "veyra-default-github-signup", url: GITHUB_SIGN_UP, title: "GitHub signup", time: Date.now()
  }];
}

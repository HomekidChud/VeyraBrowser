export function isXnxxVideoPage(value) {
  try {
    const url = new URL(value);
    return /(^|\.)xnxx\.com$/i.test(url.hostname)
      && /^\/video-[a-z0-9]+(?:\/|$)/i.test(url.pathname);
  } catch {
    return false;
  }
}

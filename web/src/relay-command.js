// Builds the one-line Veyra Relay command shown in Settings → Veyra VPN.
//
// The code and secret are issued per session and are base64url, so anything
// else is refused rather than pasted into a shell command.
export const RELAY_SCRIPT_URL = "https://raw.githubusercontent.com/HomekidChud/VeyraServer/main/relay/veyra-relay.js";

const CREDENTIAL = /^[A-Za-z0-9_-]{8,80}$/;
const MASK = "•";

export function relayCredential(value) {
  const text = String(value || "");
  return CREDENTIAL.test(text) ? text : "";
}

export function relayCommand({ code, secret, scriptUrl = RELAY_SCRIPT_URL, platform = "unix" } = {}) {
  const safeCode = relayCredential(code);
  const safeSecret = relayCredential(secret);
  if (!safeCode || !safeSecret) return "";
  if (platform === "win") {
    return `curl.exe -fsSL "${scriptUrl}" -o veyra-relay.js; node veyra-relay.js --code ${safeCode} --secret ${safeSecret}`;
  }
  return `curl -fsSL ${scriptUrl} | node - --code ${safeCode} --secret ${safeSecret}`;
}

// Settings shows the command with the secret masked so a screenshot of the
// panel does not hand over a live session, while Copy still yields the whole
// line.
export function maskRelaySecret(command) {
  return String(command || "").replace(/(--secret\s+)(\S+)/, (_, flag, secret) => `${flag}${MASK.repeat(Math.min(12, secret.length))}`);
}

export function relayStatusText({ code, connected } = {}) {
  if (!relayCredential(code)) return "";
  return connected ? "A relay is running for this session." : "No relay is running for this session yet.";
}

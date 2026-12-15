/**
 * Which engine actually carried a page, as the site panel should name it.
 *
 * The site panel used to describe the lane as "Fast proxy" for every proxied
 * document, even while a connected relay was the thing fetching it. That reads
 * as if Veyra had ignored the relay, and it hid the one fact worth showing: the
 * bytes came from the visitor's own computer.
 *
 * The relay wins whenever it carries the session, because every page on that
 * lane is fetched by it — a render adds a browser on the same computer, not a
 * different engine. "Chromium (streamed)" is only correct when the hosted
 * browser lane answered, and "Fast proxy (limited)" only when a named failover
 * reason is in force.
 */
export function engineLabel({
  localPage, directSite, relayConnected, relayMode, renderCapable,
  browserStreamed, failoverReason, relayPending, pageEngine
} = {}) {
  if (localPage) {
    return {
      label: localPage === "youtube" ? "Direct player" : "Direct launch",
      tone: "",
      note: "outside Veyra"
    };
  }
  if (directSite) return { label: "Direct", tone: "", note: "" };
  // "fallback" is the relay answering that it cannot carry this session, so the
  // page really is on the proxy lane and must not be labelled with the relay.
  if (relayConnected && relayMode !== "fallback") {
    // The Chromium engines are only what carried the page when this computer
    // can actually render. A relay without a browser (a phone, a machine with
    // no Chrome) is still a relay, so it keeps the plain name rather than
    // claiming a browser that is not there.
    if (renderCapable && pageEngine === "relay-chromium") {
      return { label: "Relay Chromium", tone: "ok", note: "your computer · every page rendered in Chromium" };
    }
    if (renderCapable && pageEngine === "relay-both") {
      return { label: "Relay Chromium + Relay Proxy", tone: "ok", note: "your computer · Chromium, with the proxy as backup" };
    }
    // A Chromium engine was selected but this relay cannot render: an older,
    // unsigned or Gatekeeper-blocked install never started its browser. The
    // page did load, through the proxy half of the relay, so name that engine
    // and say why instead of quietly dropping the Chromium part of the name.
    if (pageEngine === "relay-chromium" || pageEngine === "relay-both") {
      return {
        label: "Veyra Relay",
        tone: "warn",
        note: "your computer · Chromium unavailable, so pages use the relay proxy"
      };
    }
    return {
      label: "Veyra Relay",
      tone: "ok",
      note: renderCapable ? "your computer · renders pages" : "your computer"
    };
  }
  if (relayPending) return { label: "Checking relay…", tone: "", note: "", pending: true };
  if (browserStreamed) return { label: "Chromium (streamed)", tone: "", note: "Veyra's browser lane" };
  if (failoverReason) {
    return { label: `Fast proxy (limited — ${failoverReason})`, tone: "warn", note: "" };
  }
  return { label: "Fast proxy", tone: "", note: "" };
}

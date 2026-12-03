# Veyra Rendering QA Fixture

Published route: `https://homekidchud.github.io/VeyraBrowser/web/qa-rendering/`

This is a harmless static test site for exercising Veyra's rendering paths. It does not collect or transmit test results. Its report lives only in the current tab. The page deliberately references one missing PNG and one malformed SVG; those two failures are expected and are used to confirm that a bad asset does not blank the document.

## Repeatable pass

1. Open the route in Veyra and note which renderer/lane is active. Run the page once in Fast Proxy; if the Chromium lane is available, open the same URL there and run it separately. Do not compare results without recording the renderer.
2. Click **Run automatic checks** and wait for the report to finish. Record pass / note / fail counts and any messages. `Note` means the test could not distinguish an upstream/proxy restriction from an engine failure; it is not a pass.
3. Click **Play sample clip** once. Verify that the flower video displays a moving frame and pauses after a few seconds. The automatic run checks codec support and metadata only; it does not claim playback passed.
4. Exercise interactions: increment the counter; submit the local validation form; submit the GET form; expand the disclosure; follow the relative link, root-relative project link, redirect, and fragment link; then use Veyra Back and Forward.
5. Repeat at desktop, tablet, and narrow phone widths (approximately 1440 px, 768 px, and 390 px). Confirm the header, cards and forms reflow and only the sample table scrolls horizontally. Try keyboard Tab/Enter and use the download link.
6. Reload and repeat after a session refresh to check repeatability. For each failure, retain the active renderer, route, viewport, exact on-page detail, and whether the same failure reproduces after reload.

## Coverage

The fixture includes UTF-8 text and long content; a `<base>` tag and relative links; local SVG, CSS background, `srcset`, external PNG, and downloadable text; canvas drawing and pixel readback; MP4/WebM metadata and user-triggered playback; a sandboxed external iframe; delayed content hydration; flex/grid/sticky/responsive layout; forms, local storage, buttons, keyboard focus, History API, anchors, nested paths, a meta-refresh redirect, an intentional 404, and malformed SVG.

## Lane and service limitations

A Fast Proxy result is not a Chromium-lane result. If Veyra reports the Chromium lane as unavailable, mark that pass **not run** rather than passing or failing Chromium. Video playback can also be affected by upstream availability, codec support, and proxy media routing. The fixture is served from GitHub Pages independently of Veyra's API and does not repair or change Render service capacity.

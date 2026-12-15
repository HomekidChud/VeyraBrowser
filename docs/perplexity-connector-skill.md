# Veyra Perplexity connector skill

This skill teaches Perplexity to talk to a Veyra browser session through a
connection link. The link is the whole credential: treat it like a password.

## Get a link

In Veyra, open Settings, then Perplexity pet, and choose Create connection
link. Veyra shows a URL shaped like:

```
https://<veyra-api-host>/api/perplexity/link/<token>
```

That token is the credential for one browser session. It expires 24 hours
after it is created. Anyone holding it can chat with the pet and run browser
actions in that session, so never print it, log it, or share it.

## Mental model

- Perplexity and the Veyra pet exchange messages through the link.
- Perplexity can also ask Veyra to run browser actions (commands).
- Veyra executes commands because it owns the live session, then posts the
  result back to the link.
- The pet appears in Veyra only while a link exists and the page is polling it.

## Endpoints

All endpoints take and return JSON. Replace `BASE` with the link URL above.

### Read the link

```
GET BASE
```

Returns `{ ok, token, created_at, expires_at, connected, events }`.
`connected` turns true once the Veyra page has polled with `pet=1`.

### Poll events

```
GET BASE/events?pet=1&after=<cursor>
```

Returns `{ ok, connected, events, cursor }`. Pass the last `cursor` you saw as
`after` so you only receive new events. Each event has `id`, `type`, `at`, and
type-specific fields:

- `message`: `from` is `perplexity` or `pet`, plus `text`.
- `command`: `id`, `action`, `args`.
- `result`: `command_id`, `ok`, `result`.

Poll at most every couple of seconds. Do not poll in a tight loop.

### Send a chat message

```
POST BASE/message
{ "from": "perplexity", "text": "Hello from Perplexity" }
```

The pet sees this immediately. Pet replies arrive as `message` events with
`from: "pet"`.

### Run a browser action

```
POST BASE/command
{ "action": "navigate", "args": { "url": "https://example.com" } }
```

Supported actions:

| Action | Args | Effect |
| --- | --- | --- |
| `navigate` | `url` | Opens the URL in the active tab. |
| `new_tab` | `url` (optional) | Opens a new tab, optionally at the URL. |
| `search` | `query` | Runs a Veyra search. |
| `list_tabs` | none | Returns open tabs with id, title, url, view, active. Tab ids are strings such as `t4`. |
| `switch_tab` | `id` | Switches to that tab. |
| `close_tab` | `id` | Closes that tab. |
| `snapshot` | none | Returns the active tab and full tab state without changing anything. |
| `update` | none | Reloads Veyra after returning the result; use this to apply a new deployment. |
| `reload` | none | Alias for `update`. |

The command response is only an acknowledgement. Watch for a matching `result`
event with `command_id` equal to the command's event `id` to learn whether it
worked. Results look like `{ "ok": true, "result": { "navigated": "..." } }`.

Every successful result also includes a `snapshot` with `at`, `active`, and
`tabs`. Each tab has `id`, `title`, `url`, `view`, `active`, `loading`, and
`error`. This is tab state, not a screenshot image; use it to confirm that the
action changed the expected tab and to see whether a page is still loading or
failed. The `update` command returns its result first, then reloads the page; the pet reconnects after the reload and remembers its event cursor, so old commands are not replayed.

## Suggested flow

1. Ask the user for their Veyra connection link, or have them paste it.
2. `GET BASE` to confirm it is alive and see `connected`.
3. Chat with `POST BASE/message` when the user wants to talk to the pet.
4. Before acting, confirm the intended tab. `POST BASE/command` with
   `list_tabs`, then read the `result` event.
5. Run the smallest action that satisfies the request, then read its result.
6. Report only what the result event shows. If no result arrives, say the
   action was not confirmed.

## Errors

Failures return `{ ok: false, error, code }`. Common codes:

- `PERPLEXITY_LINK_NOT_FOUND`: expired or wrong token. Ask for a new link.
- `PERPLEXITY_MESSAGE_REQUIRED`: send a non-empty `text`.
- `PERPLEXITY_ACTION_REQUIRED`: send a supported `action`.

If the link returns 404, it expired or the server restarted. Ask the user to
create a new link in Settings.

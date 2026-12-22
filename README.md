# Local Preview

In a Coding session, choose **+ → Local Preview** next to Chat. Start the server separately. A new pane opens the server running in the session's project when there is exactly one, and otherwise lists the running servers to pick from. A project is the nearest folder with a `.git` or `.jj`, or the session's own folder without one. Enter a local URL, or press Escape to cancel an edit. The arrows reopen earlier/later URLs in this pane only. The circular arrow reloads the displayed address. Each session has its own address: the last URL persists per Pi session in the current browser tab. The history (up to 100 entries) lasts while the pane is mounted. Avoid putting secrets in URLs.

## Pick a running server

The button at the end of the address bar lists the web servers running on This device, each with the folder and program it runs from. It looks each time you open it: it reads the listening ports from `/proc` (so Linux only), then sends each port from 1024 up that `localhost` reaches one `HEAD /` request and keeps those that answer like a web page. This Pi is left out. HTTPS servers, and servers whose start page isn't HTML, aren't listed; type their address if it is HTTP. Only people in the session with **Use** on This device can see the list.

## Let an agent open a page

Agents have `roman__local_preview__tools__open({ url })`. It opens the pane beside Chat for everyone viewing the session, without taking the focus. Opening the same address again reloads it. The call waits up to 5 seconds for a server that is starting and is refused if nothing listens, if the address isn't local HTTP, or if the conversation doesn't work on This device. Addresses are limited to 200 characters. The agent gets no picture or errors back. The call's card in the chat opens the page again.

Turn it off in **Settings → Agent tools → Local Preview**, for the whole Pi or one place.

## Addresses and history

Browsers hide cross-origin frame URLs. On sites with a development helper, including Leftovers under `hugo server` with Pi on loopback, link clicks and in-page URL changes update the address automatically. Without the helper, only typed URLs are tracked. The buttons reload pages rather than restoring scroll or form state. No browser keys or mouse buttons are intercepted.

The helper must verify the parent window and its origin when it receives `roman.local-preview.subscribe` via postMessage. Reply to that exact origin with `{type: 'roman.local-preview.location', url: location.href, replace: false}` at subscription and after navigation. Use `replace: true` for replaceState. The pane accepts messages only from its own frame and URLs on the selected origin.

Use a trusted dev server on the browser's own machine, not a remote workspace. Accepts HTTP on `localhost` and `127.0.0.1`, ports 1024–65535, excluding the Pi page origin. The plugin adds these two loopback hosts with wildcard ports to Pi’s frame-src policy only. It does not proxy requests or publish any ports. The sandbox permits scripts, forms and the site's own origin, not popups or top navigation. Sites with anti-framing headers may not work. Reload Pi after installing for the updated frame policy.

## Development

Run `npm ci --ignore-scripts` and link `@earendil-works/pi-roam`, `@earendil-works/elanor-react` and `react` under `node_modules` from the installed Pi release. `npm run check` checks the plugin. `npm test` uses Playwright Chromium and a temporary Pi. It needs Node 26.15.1 or newer, such as the one in the installed release: `PATH=~/.local/share/pi/install/current/node/bin:$PATH npm test`. `test/agent.test.ts` runs an agent with a scripted model; `PREVIEW_SHOT=<path>` keeps its pictures. Set `TEST_HUGO=1` to check a running Leftovers site on port 1313 as well. Install with `pi-roam plugin install "$PWD"`, remove with `pi-roam plugin remove "$PWD"`.

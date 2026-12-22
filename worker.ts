// The agents' tool: open a dev server's page in the Local Preview pane of everyone viewing the session.

import { contribute, defineFacet, described, forbidden, invalid, obj, str } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	HeldThings,
	SessionHarness,
	Shows,
	switchedTools,
	switchesTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { destination } from "./address.ts";
import { ADDRESS_MAX, OPEN_TOOL, PREVIEW_SWITCHES, PreviewTools } from "./own.ts";
import { previewPlugin } from "./plugin.ts";
import { answers } from "./ports.ts";

/** How long a server just started may take to listen. */
const STARTING_MS = 5000;

export default defineFacet((host, self) => {
	// Registries are read from an object's own `self`, not the facet's.
	contribute(host, previewPlugin.id("agent-part"), (part) => {
		const harness = part.registry(SessionHarness);
		const held = part.registry(HeldThings);
		/** Whether the agents may work on `machine` and it is This device: another machine's localhost isn't the reader's. */
		const onThisDevice = (machine: string) =>
			[...(held.value?.things.values() ?? [])].some((things) =>
				things.some(
					({ kind, thing, granted }) => kind === ThisDevice.name && thing === machine && granted.has("work"),
				),
			);
		switchedTools(part, PreviewTools, [
			defineTool({
				name: OPEN_TOOL,
				description:
					"Shows a page of a dev server you started to the people viewing this session: it opens in the Local " +
					"Preview pane beside the chat, without taking the focus. Use it once the server runs, or to bring people " +
					"to the page you changed; opening the address shown reloads it. Only http on localhost or 127.0.0.1, " +
					"ports 1024 to 65535, on This device. Waits up to 5 seconds for the port and is refused when nothing " +
					"listens there. It loads in each person's own browser, so only people at this computer see it, and you " +
					"get no picture or errors back. Answers `{ url }`.",
				parameters: obj({
					url: described(
						str({ min: 1, max: ADDRESS_MAX }),
						"The page's address, such as http://localhost:5173/about. No secrets: it stays in the transcript.",
					),
				}),
				structuredOutputSchema: obj({ url: str() }),
				execute: async ({ url: asked }, api, context) => {
					const location = await harness.value?.location(conversationKey(api.conversationId), context);
					if (location === undefined || !onThisDevice(location.machine))
						throw forbidden(
							"local-preview: this conversation doesn't work on This device, so its localhost isn't the one people's browsers open",
						);
					// The pane also refuses Pi's own address, which only the page knows.
					const url = destination(asked, "");
					if (url === undefined || url.length > ADDRESS_MAX)
						throw invalid(
							"args",
							`local-preview: ${asked} is no address it opens: http on localhost or 127.0.0.1 with a port from 1024 to 65535, at most ${ADDRESS_MAX} characters`,
						);
					if (!(await answers(url, STARTING_MS, context.abortSignal)))
						throw invalid(
							"args",
							`local-preview: nothing listens at ${new URL(url).host}: start the dev server first`,
						);
					await chord(
						async (ctx) =>
							(await ctx.get(Shows, {})).showPart({ part: previewPlugin.id("pane"), value: url }, ctx),
						context,
					);
					return answered({ url });
				},
			}),
		]);
	});
	switchesTools(self, PreviewTools, {
		description: "Local Preview: show people a page of your local dev server beside the chat.",
		names: PREVIEW_SWITCHES,
		seed: "Local Preview",
	});
});

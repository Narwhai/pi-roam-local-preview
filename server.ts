import { type Admission, allow, contribute, defineFacet, deny, forbidden } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, givesTo, Http, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { foldersNow, PlaceFoldersOf, placeReachNow } from "@earendil-works/pi-roam/v1/server/files";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { frameSources } from "./address.ts";
import { messages } from "./messages.ts";
import { DevServers, PREVIEW_SWITCHES, PreviewTools } from "./own.ts";
import { previewPlugin } from "./plugin.ts";
import { devServers } from "./ports.ts";

const PreviewSwitches = previewPlugin.thingValue(PreviewTools, "switches", switchesValue(PREVIEW_SWITCHES));
const NOT_HERE: Admission<never> = deny("local-preview: people in this session only", messages.message("notHere"));

export default defineFacet((host) => {
	// Only the page's frame policy changes. No proxy: the reader's own browser loads the page.
	contribute(host, previewPlugin.id("local-frames"), (self) =>
		self.contribute(Http, { csp: { "frame-src": frameSources } }),
	);
	serveToolSwitches(host, PreviewTools, PREVIEW_SWITCHES, PreviewSwitches);
	host.serve(
		DevServers,
		({ session }, principal, { machine }, self) => {
			const things = self.get(Things, {});
			return {
				// What runs on the computer is for people who may use it, checked at each look.
				list: async (_args, ctx) => {
					const reach = await placeReachNow(
						things,
						{ workspace: session, machine },
						callerOfPrincipal(principal),
						ctx,
					);
					if (reach.kind !== "use")
						throw forbidden("local-preview: needs Use on This device", {
							message: messages.message("needsUse"),
						});
					// Where the session's conversations work: which servers are its project's.
					const place = await ctx.get(PlaceFoldersOf, { workspace: session, machine });
					try {
						return await devServers(await foldersNow(place, ctx), ctx.abortSignal);
					} finally {
						place.release();
					}
				},
			};
		},
		{
			admit: ({ session }, principal, self) => {
				const device = self.get(OneThing, { kind: ThisDevice.name }).thing;
				const given = givesTo(self, session, callerOfPrincipal(principal));
				return self.derive([device, given], ([machine, gives]) =>
					principal.kind === "person" && machine !== "" && Object.hasOwn(gives, session)
						? allow({ machine: machine as MachineId })
						: NOT_HERE,
				);
			},
		},
	);
});

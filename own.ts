// The agents' preview tool with its switch in Settings, and the dev servers the pane's picker lists.

import {
	agentTool,
	arr,
	bool,
	method,
	nul,
	obj,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { previewPlugin } from "./plugin.ts";

/** One switch per tool; a place can turn it off or override it. */
export const PREVIEW_SWITCHES = ["open"] as const;
export const PreviewTools = previewPlugin.thing("tools", toolSwitches(PREVIEW_SWITCHES, "Local Preview"));

/** The tool's installed name: `roman__local_preview__tools__open`. */
export const OPEN_TOOL = agentTool(PreviewTools.name, "open");

/** The most characters an address the agents open has: the limit of what a tool can hand a side pane. */
export const ADDRESS_MAX = 200;

/**
 * A web server on This device: its address, the name of the folder it runs in and its program, where they can be read,
 * and whether it runs in the project the session works in (`here`).
 */
export const DevServer = obj({
	url: str(),
	folder: union([str(), nul()]),
	program: union([str(), nul()]),
	here: bool(),
});
export type DevServer = Static<typeof DevServer>;

/** `null`: This device can't list its ports (anything but Linux). */
export const DevServers = previewPlugin.remote("dev-servers", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({ machine: MachineId }),
	state: {},
	methods: { list: method(obj({}), union([arr(DevServer), nul()])) },
});

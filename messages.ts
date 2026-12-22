import { previewPlugin } from "./plugin.ts";
export const messages = previewPlugin.messages({
	en: {
		title: "Local Preview",
		address: "Preview URL",
		back: "Back",
		forward: "Forward",
		open: "Go",
		reload: "Reload preview",
		invalid:
			"Enter a local HTTP address with a dev port (1024–65535), e.g. localhost:1313. Pi’s own address is excluded.",
		// The picker.
		servers: "Running dev servers",
		looking: "Looking for dev servers…",
		noServers: "No dev servers running",
		lookAgain: "Look again",
		startHint: "Or type an address above.",
		cantLook: "Finding dev servers only works on Linux.",
		notHere: "Only people in this session can see its dev servers.",
		needsUse: "You need Use on This device to see its dev servers.",
		// The agents' tool: its switch in Settings and its card.
		toolsNote: "Agents can open a dev server’s page in the Local Preview pane.",
		toolsHidden: "Disabled here: agents here and below can’t open Local Preview.",
		toolOpen: "Open pages in Local Preview",
		cardOpening: (host: string) => `Opening ${host}`,
		cardOpened: (host: string) => `Opened ${host}`,
		cardOpeningNothing: "Opening a preview",
		cardOpenedNothing: "Opened a preview",
		openHere: "Open in Local Preview",
	},
});

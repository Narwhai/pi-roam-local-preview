// The open tool's row in the transcript: the page it opened, and a way back to it for whoever wasn't looking then.

import { FileCard } from "@earendil-works/elanor-react";
import { LinkIcon, type SidePartToken, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CardCall, type Label, type ToolCard, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { destination } from "./address.ts";
import { messages } from "./messages.ts";

/** The address a call names. The model wrote it, so it is checked as anything typed into the pane is. */
function addressOf(call: CardCall): string | undefined {
	const url = call.args.kind === "object" ? call.args.value.url : undefined;
	return typeof url === "string" ? destination(url, location.origin) : undefined;
}

function label(
	call: CardCall,
	named: "cardOpened" | "cardOpening",
	nothing: "cardOpenedNothing" | "cardOpeningNothing",
): Label {
	const url = addressOf(call);
	if (url === undefined) return { kind: "tool", verb: messages.message(nothing) };
	const { host } = new URL(url);
	return { kind: "tool", verb: messages.message(named, host), object: host };
}

export function openCard(pane: SidePartToken<string | undefined>): ToolCard {
	return {
		describe: (call) => label(call, "cardOpened", "cardOpenedNothing"),
		running: (call) => label(call, "cardOpening", "cardOpeningNothing"),
		standalone: true,
		item: ({ call }) => <Opened pane={pane} url={call.status === "done" ? addressOf(call) : undefined} />,
	};
}

function Opened({ pane, url }: { readonly pane: SidePartToken<string | undefined>; readonly url: string | undefined }) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	if (url === undefined) return null;
	const { host, pathname, search, hash } = new URL(url);
	return (
		<FileCard.Root data-preview-card={url}>
			<FileCard.Icon>
				<LinkIcon />
			</FileCard.Icon>
			<FileCard.Title
				render={
					side === undefined ? undefined : (
						<button type="button" title={t("openHere")} onClick={() => side.open(pane, url)} />
					)
				}
			>
				{`${host}${pathname === "/" ? "" : pathname}${search}${hash}`}
			</FileCard.Title>
			<FileCard.Description>{t("title")}</FileCard.Description>
		</FileCard.Root>
	);
}

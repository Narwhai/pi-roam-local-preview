// The web servers running on This device, to pick one: a menu beside the address, and what an empty pane shows.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, LanIcon, Menu, useAction, useHeld, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { destination } from "./address.ts";
import { messages } from "./messages.ts";
import { type DevServer, DevServers } from "./own.ts";
import styles from "./preview.module.css";

const NOTHING = [] as const;

/** The session's lookup; `undefined` while connecting, or for someone not in the session. */
function useServers(session: SessionId) {
	const hold = useHeld(DevServers, { session }, NOTHING);
	return hold.kind === "ready" ? hold.held.plain : undefined;
}
type Servers = NonNullable<ReturnType<typeof useServers>>;

/** Looks as the component mounts and again on `look`. `servers`: `undefined` until known, `null` where it can't be. */
function useLook(from: Servers, onFound?: (servers: readonly DevServer[]) => void) {
	const action = useAction();
	const [servers, setServers] = useState<readonly DevServer[] | null>();
	const look = async () => {
		const result = await action.run((ctx) => from.list({}, ctx));
		if (result.kind !== "done") return;
		// Never Pi itself, however this page reached it.
		const found = result.value?.filter(({ url }) => destination(url, location.origin) !== undefined) ?? null;
		setServers(found);
		if (found !== null) onFound?.(found);
	};
	const first = useEffectEvent(look);
	useEffect(() => void first(), []);
	return { servers, look, pending: action.pending, error: action.error };
}

function ServerName({ server: { url, folder, program } }: { readonly server: DevServer }) {
	return (
		<span className={styles.server}>
			<span>{new URL(url).host}</span>
			<span className={styles.from}>{[folder, program].filter(Boolean).join(" · ")}</span>
		</span>
	);
}

type Picks = { readonly session: SessionId; readonly onPick: (url: string) => void };

export function ServerPicker({ session, onPick }: Picks) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const from = useServers(session);
	// Typing an address works without it.
	if (from === undefined) return null;
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger render={<button type="button" title={t("servers")} aria-label={t("servers")} />}>
				<LanIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup className={styles.servers} data-preview-servers="">
						<MenuServers from={from} onPick={onPick} />
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** Mounted only while the menu is open, so each opening looks again. */
function MenuServers({ from, onPick }: { readonly from: Servers; readonly onPick: (url: string) => void }) {
	const { t } = useMessages(messages);
	const { servers, error } = useLook(from);
	if (error !== undefined) return <ErrorLine text={error} />;
	return (
		<Menu.Group>
			<Menu.GroupLabel>{t(headingOf(servers))}</Menu.GroupLabel>
			{servers?.map((server) => (
				<Menu.Item key={server.url} onClick={() => onPick(server.url)} data-preview-server={server.url}>
					<ServerName server={server} />
				</Menu.Item>
			))}
		</Menu.Group>
	);
}

function headingOf(servers: readonly DevServer[] | null | undefined) {
	if (servers === undefined) return "looking";
	if (servers === null) return "cantLook";
	return servers.length === 0 ? "noServers" : "servers";
}

/** A pane with no address yet: `onOnly` gets the one server of the session's project, else the reader picks. */
export function Start({ session, onPick, onOnly }: Picks & { readonly onOnly: (url: string) => void }) {
	const { t } = useMessages(messages);
	const from = useServers(session);
	return (
		<div className={styles.start} data-preview-start="">
			{from === undefined ? null : <StartServers from={from} onOnly={onOnly} onPick={onPick} />}
			<p className={styles.hint}>{t("startHint")}</p>
		</div>
	);
}

function StartServers({
	from,
	onPick,
	onOnly,
}: {
	readonly from: Servers;
	readonly onPick: (url: string) => void;
	readonly onOnly: (url: string) => void;
}) {
	const { t } = useMessages(messages);
	const only = useEffectEvent((servers: readonly DevServer[]) => {
		const here = servers.filter((server) => server.here);
		if (here.length === 1) onOnly(here[0]!.url);
	});
	const { servers, look, pending, error } = useLook(from, (found) => only(found));
	return (
		<>
			{error === undefined ? <h2>{t(headingOf(servers))}</h2> : <ErrorLine text={error} />}
			{servers?.map((server) => (
				<button
					type="button"
					key={server.url}
					onClick={() => onPick(server.url)}
					data-preview-start-server={server.url}
				>
					<ServerName server={server} />
				</button>
			))}
			{servers === null ? null : (
				<button type="button" className={styles.again} disabled={pending} onClick={() => void look()}>
					{t("lookAgain")}
				</button>
			)}
		</>
	);
}

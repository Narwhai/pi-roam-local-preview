import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import {
	CheckRow,
	ChevronLeftIcon,
	ChevronRightIcon,
	LinkIcon,
	plugin,
	RefreshIcon,
	type RouteShape,
	useMessages,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { SessionParts, type SidePartProps, sidePart, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { destination } from "./address.ts";
import { openCard } from "./cards.tsx";
import { messages } from "./messages.ts";
import { OPEN_TOOL, PREVIEW_SWITCHES, PreviewTools } from "./own.ts";
import styles from "./preview.module.css";
import { ServerPicker, Start } from "./servers.tsx";

const token = plugin("roman.local-preview").sidePart<string | undefined>("pane");

/** An address handed to the pane (the agents' tool, its card). The pane takes it and clears it: see `Preview`. */
const route: RouteShape<string | undefined> = {
	parse: ([url, ...inner]) => ({ value: url, inner }),
	format: (url) => (url === undefined ? [] : [url]),
};

// The address belongs to the local browser tab, not a shared session route. None yet: `Start` finds one.
function initial(key: string) {
	try {
		const saved = sessionStorage.getItem(key);
		if (saved) return destination(saved, location.origin);
	} catch {
		/* Storage can be disabled in an embedded Pi. */
	}
	return undefined;
}
type Trail = { urls: string[]; index: number };
function visit(trail: Trail, url: string, replace = false): Trail {
	if (url === trail.urls[trail.index]) return trail;
	if (replace && trail.index >= 0) return { ...trail, urls: trail.urls.with(trail.index, url) };
	const urls = [...trail.urls.slice(0, trail.index + 1), url].slice(-100);
	return { urls, index: urls.length - 1 };
}
function Preview({
	session,
	storageKey,
	handed,
}: {
	readonly session: SessionId;
	readonly storageKey: string;
	readonly handed: ViewRoute<string | undefined>;
}) {
	const { t } = useMessages(messages);
	const [src, setSrc] = useState(() => initial(storageKey));
	const [trail, setTrail] = useState<Trail>(() => (src ? { urls: [src], index: 0 } : { urls: [], index: -1 }));
	const current = trail.urls[trail.index];
	const [draft, setDraft] = useState<string>();
	const [invalid, setInvalid] = useState(false);
	const [version, bump] = useState(0);
	const frame = useRef<HTMLIFrameElement>(null);
	const pending = useRef<string | undefined>(undefined);
	const input = draft ?? current ?? "";
	const dirty = input !== current;
	const origin = src ? new URL(src).origin : undefined;
	useEffect(() => {
		// Do not let an unsubmitted address hide a new page after a link click.
		setDraft(undefined);
		setInvalid(false);
		if (current)
			try {
				sessionStorage.setItem(storageKey, current);
			} catch {
				/* Optional in embedded browsers. */
			}
	}, [storageKey, current]);

	// A report updates the address and trail, NOT the iframe src: reassigning it would
	// load the page twice and disrupt same-document navigation and scroll position.
	const subscribe = useCallback(() => {
		if (origin) frame.current?.contentWindow?.postMessage("roman.local-preview.subscribe", origin);
	}, [origin]);
	useLayoutEffect(() => {
		function receive(event: MessageEvent) {
			if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== origin) return;
			const data = event.data;
			if (data === "roman.local-preview.ready") {
				pending.current = undefined;
				subscribe();
				return;
			}
			if (data?.type !== "roman.local-preview.location" && data?.type !== "roman.local-preview.pending") return;
			if (typeof data.url !== "string") return;
			const next = destination(data.url, location.origin);
			if (!next || new URL(next).origin !== origin) return;
			if (data.type === "roman.local-preview.pending") {
				pending.current = next;
				return;
			}
			setTrail((old) => visit(old, next, data.replace === true));
		}
		window.addEventListener("message", receive);
		return () => window.removeEventListener("message", receive);
	}, [origin, subscribe]);

	// Use the outgoing page's hint only after a load without a new helper's ready signal.
	function loaded() {
		const fallback = pending.current;
		pending.current = undefined;
		if (fallback) setTrail((old) => visit(old, fallback));
		subscribe();
	}

	// Fresh frames keep the pane buttons independent of the top-level browser's history.
	function load(next: Trail) {
		pending.current = undefined;
		setTrail(next);
		setSrc(next.urls[next.index]);
		bump((v) => v + 1);
		setDraft(undefined);
		setInvalid(false);
	}
	function visitNow(url: string) {
		const next = destination(url, location.origin);
		if (next) load(visit(trail, next));
		else setInvalid(true);
	}

	// Cleared once taken, so the same address handed again loads again, and Pi's own address never keeps it: where the
	// pane is stays this browser tab's.
	const take = useEffectEvent((url: string) => {
		visitNow(url);
		handed.replace(undefined);
	});
	useEffect(() => {
		if (handed.value !== undefined) take(handed.value);
	}, [handed.value]);
	return (
		<div className={styles.pane}>
			<form
				className={styles.bar}
				onSubmit={(event) => {
					event.preventDefault();
					visitNow(input);
				}}
			>
				<button
					type="button"
					title={t("back")}
					aria-label={t("back")}
					disabled={trail.index <= 0}
					onClick={() => load({ ...trail, index: trail.index - 1 })}
				>
					<ChevronLeftIcon />
				</button>
				<button
					type="button"
					title={t("forward")}
					aria-label={t("forward")}
					disabled={trail.index + 1 >= trail.urls.length}
					onClick={() => load({ ...trail, index: trail.index + 1 })}
				>
					<ChevronRightIcon />
				</button>
				<input
					aria-label={t("address")}
					aria-invalid={invalid}
					placeholder="localhost:5173"
					spellCheck={false}
					autoComplete="off"
					value={input}
					onChange={(e) => {
						setDraft(e.currentTarget.value === current ? undefined : e.currentTarget.value);
						setInvalid(false);
					}}
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.stopPropagation();
							setDraft(undefined);
							setInvalid(false);
						}
					}}
				/>
				<button type="submit" title={dirty ? t("open") : t("reload")} aria-label={dirty ? t("open") : t("reload")}>
					{dirty ? t("open") : <RefreshIcon />}
				</button>
				<ServerPicker session={session} onPick={visitNow} />
			</form>
			{invalid && (
				<div role="alert" className={styles.error}>
					{t("invalid")}
				</div>
			)}
			{!src && handed.value === undefined && (
				<Start
					session={session}
					onPick={visitNow}
					// Never over an address being typed.
					onOnly={(url) => {
						if (draft === undefined) visitNow(url);
					}}
				/>
			)}
			{src && (
				<iframe
					ref={frame}
					onLoad={loaded}
					key={version}
					title={t("title")}
					src={src}
					sandbox="allow-scripts allow-same-origin allow-forms"
					referrerPolicy="no-referrer"
				/>
			)}
		</div>
	);
}
function Pane({ session, route: handed }: SidePartProps<string | undefined>) {
	return <Preview handed={handed} key={session} session={session} storageKey={`roman.local-preview:${session}`} />;
}
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, [
		sidePart({
			token,
			title: messages.message("title"),
			icon: LinkIcon,
			component: Pane,
			route,
			placement: "beside",
			keepMounted: true,
		}),
	]);
	toolCard(self, OPEN_TOOL, openCard(token));
	switchesPage(self, PreviewTools, {
		makeRow: CheckRow,
		title: messages.message("title"),
		icon: LinkIcon,
		switches: PREVIEW_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: { open: { label: messages.message("toolOpen") } },
	});
});

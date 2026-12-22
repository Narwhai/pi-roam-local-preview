// The web servers listening on this computer's loopback, read from Linux's /proc. Each port found is asked for its
// start page's headers once, so databases, editors' and chat apps' ports stay out of the list. Looked up on demand only.

import { access, readdir, readFile, readlink, realpath } from "node:fs/promises";
import { connect } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { DevServer } from "./own.ts";

const PORT_MIN = 1024;
const PROBE_MS = 1500;
const LISTENING = "0A";

/** /proc's spelling of the addresses `localhost` reaches: 0.0.0.0, 127.0.0.1, ::, ::1 and the mapped 127.0.0.1. */
const REACHED = new Set([
	"00000000",
	"0100007F",
	"00000000000000000000000000000000",
	"00000000000000000000000001000000",
	"0000000000000000FFFF00000100007F",
]);

/** The ports of a /proc/net/tcp table that listen where `localhost` reaches them, each with its sockets' inodes. */
export function listening(table: string): Map<number, string[]> {
	const ports = new Map<number, string[]>();
	for (const line of table.split("\n").slice(1)) {
		const fields = line.trim().split(/\s+/);
		const [address = "", hex = ""] = (fields[1] ?? "").split(":");
		const inode = fields[9];
		if (fields[3] !== LISTENING || inode === undefined || !REACHED.has(address)) continue;
		const port = Number.parseInt(hex, 16);
		if (port >= PORT_MIN) ports.set(port, [...(ports.get(port) ?? []), inode]);
	}
	return ports;
}

/** The process holding each of `inodes`, where this user may see it. */
async function owners(inodes: ReadonlySet<string>): Promise<Map<string, number>> {
	const found = new Map<string, number>();
	const processes = (await readdir("/proc")).filter((name) => /^\d+$/.test(name));
	await Promise.all(
		processes.map(async (pid) => {
			// Another user's process, or one that ended meanwhile: its port is listed without a name.
			const handles = await readdir(`/proc/${pid}/fd`).catch(() => []);
			for (const handle of handles) {
				const target = await readlink(`/proc/${pid}/fd/${handle}`).catch(() => "");
				const inode = /^socket:\[(\d+)\]$/.exec(target)?.[1];
				if (inode !== undefined && inodes.has(inode)) found.set(inode, Number(pid));
			}
		}),
	);
	return found;
}

/** Whether `url` answers as a web page would. HEAD only; a server that refuses HEAD is still a web server. */
async function servesPages(url: string, signal: AbortSignal | undefined): Promise<boolean> {
	const limit = AbortSignal.timeout(PROBE_MS);
	try {
		const answer = await fetch(url, {
			method: "HEAD",
			redirect: "manual",
			headers: { accept: "text/html" },
			signal: signal === undefined ? limit : AbortSignal.any([signal, limit]),
		});
		const { status } = answer;
		return (
			(answer.headers.get("content-type") ?? "").includes("text/html") ||
			(status >= 300 && status < 400) ||
			status === 405 ||
			status === 501
		);
	} catch {
		signal?.throwIfAborted();
		return false;
	}
}

/**
 * The project `folder` is in: the nearest folder at or above it holding a repository, else `folder` itself. So a folder
 * of many projects isn't taken for one of them, and a server started in a project's subfolder is still that project's.
 */
export async function projectOf(folder: string): Promise<string> {
	const start = await realpath(folder).catch(() => folder);
	// The home may be a repository of dotfiles: no project.
	for (let at = start; at !== homedir() && at !== dirname(at); at = dirname(at))
		for (const mark of [".git", ".jj"])
			if (
				await access(join(at, mark)).then(
					() => true,
					() => false,
				)
			)
				return at;
	return start;
}

/**
 * The web servers here by port, this Pi's own left out, each marked when it runs in the project of one of `folders`;
 * `null` where /proc isn't there to read.
 */
export async function devServers(folders: readonly string[], signal?: AbortSignal): Promise<DevServer[] | null> {
	if (process.platform !== "linux") return null;
	const tables = await Promise.all(
		["/proc/net/tcp", "/proc/net/tcp6"].map((path) => readFile(path, "utf8").catch(() => "")),
	);
	const ports = new Map<number, string[]>();
	for (const table of tables)
		for (const [port, inodes] of listening(table)) ports.set(port, [...(ports.get(port) ?? []), ...inodes]);
	const projects = new Set(await Promise.all(folders.map(projectOf)));
	const pids = await owners(new Set([...ports.values()].flat()));
	const found = await Promise.all(
		[...ports].map(async ([port, inodes]) => {
			const pid = inodes.map((inode) => pids.get(inode)).find((each) => each !== undefined);
			const url = `http://localhost:${port}/`;
			if (pid === process.pid || !(await servesPages(url, signal))) return [];
			if (pid === undefined) return [{ port, url, folder: null, program: null, here: false }];
			const [cwd, program] = await Promise.all([
				readlink(`/proc/${pid}/cwd`).catch(() => ""),
				readFile(`/proc/${pid}/comm`, "utf8").catch(() => ""),
			]);
			// The home and the root say nothing about which project it is.
			const folder = cwd === homedir() ? "" : basename(cwd);
			// Node names its main thread, which is what the kernel shows for the process.
			const name = program.trim().replace(/-MainThread$/, "");
			const here = cwd !== "" && projects.has(await projectOf(cwd));
			return [{ port, url, folder: folder || null, program: name || null, here }];
		}),
	);
	return found
		.flat()
		.sort((a, b) => a.port - b.port)
		.map(({ url, folder, program, here }) => ({ url, folder, program, here }));
}

function accepts(host: string, port: number): Promise<boolean> {
	return new Promise((answer) => {
		const socket = connect({ host, port, timeout: PROBE_MS });
		const end = (open: boolean) => {
			socket.destroy();
			answer(open);
		};
		socket.once("connect", () => end(true));
		socket.once("timeout", () => end(false));
		socket.once("error", () => end(false));
	});
}

/** Whether something listens at `url`, waiting up to `ms` for a server that is still starting. */
export async function answers(url: string, ms: number, signal?: AbortSignal): Promise<boolean> {
	const { hostname, port } = new URL(url);
	const until = Date.now() + ms;
	while (!(await accepts(hostname, Number(port)))) {
		if (Date.now() >= until) return false;
		await sleep(200, undefined, signal === undefined ? {} : { signal });
	}
	return true;
}

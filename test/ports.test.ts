import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { type AddressInfo, createServer as createTcp, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { answers, listening, projectOf } from "../ports.ts";

const listen = async (server: Server, port = 0, host = "127.0.0.1") => {
	await new Promise<void>((done) => server.listen(port, host, done));
	return (server.address() as AddressInfo).port;
};

it("reads the ports localhost reaches from /proc/net/tcp", () => {
	const line = (address: string, state: string, inode: string) =>
		`   0: ${address} 00000000:0000 ${state} 00000000:00000000 00:00000000 00000000  1000        0 ${inode} 1 0 100 0 0 10 0`;
	const table = [
		"  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
		line("0100007F:1435", "0A", "11"), // 127.0.0.1:5173
		line("00000000:0BB8", "0A", "12"), // 0.0.0.0:3000
		line("00000000000000000000000001000000:0BB8", "0A", "13"), // [::1]:3000
		line("0100007F:1F90", "01", "14"), // a connection, not a server
		line("A600A8C0:1F90", "0A", "15"), // the network address only
		line("0100007F:0050", "0A", "16"), // port 80
		"",
	].join("\n");
	assert.deepEqual(
		[...listening(table)],
		[
			[5173, ["11"]],
			[3000, ["12", "13"]],
		],
	);
});

it("takes the nearest repository for the project, and a folder of projects for none of them", async () => {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "local-preview-project-")));
	try {
		mkdirSync(join(dir, "shop/.git"), { recursive: true });
		mkdirSync(join(dir, "shop/apps/web"), { recursive: true });
		mkdirSync(join(dir, "blog/.jj"), { recursive: true });
		assert.equal(await projectOf(join(dir, "shop/apps/web")), join(dir, "shop"));
		assert.equal(await projectOf(join(dir, "blog")), join(dir, "blog"));
		assert.equal(await projectOf(dir), dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

it("waits for a server that is starting, and gives up on none", async () => {
	const taken = createTcp();
	const port = await listen(taken);
	await new Promise((done) => taken.close(done));
	const url = `http://localhost:${port}/`;
	assert.equal(await answers(url, 0), false);
	const late = createHttp();
	const waiting = answers(url, 3000);
	setTimeout(() => late.listen(port, "127.0.0.1"), 300);
	try {
		assert.equal(await waiting, true);
	} finally {
		late.close();
	}
});

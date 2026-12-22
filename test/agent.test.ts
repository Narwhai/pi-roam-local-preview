// A session in a real server with a scripted model, watched in a browser: the picker lists the dev server running, and
// the agent's tool opens its page in the pane. PREVIEW_SHOT=<path> keeps pictures.

import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type FolderPath, SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { chromium } from "playwright";
import { OPEN_TOOL } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SITE = `
const http = require("node:http");
http.createServer((req, res) => {
	res.setHeader("content-type", "text/html");
	res.end("<h1>Page " + req.url + "</h1><p>load " + Date.now() + "</p>");
}).listen(Number(process.argv[1]), "127.0.0.1", () => console.log("up"));
`;

async function freePort(): Promise<number> {
	const server = createServer();
	await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
	const address = server.address();
	await new Promise((done) => server.close(done));
	assert.ok(address && typeof address !== "string");
	return address.port;
}

it("lists the dev servers running and opens the page an agent shows", { timeout: 110_000 }, async () => {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "local-preview-agent-")));
	const folder = join(dir, "example-shop");
	mkdirSync(join(folder, ".git"), { recursive: true });
	const [port, nothing] = [await freePort(), await freePort()];
	const call = (url: string) =>
		callAnswer("codemode", {
			code: `return await tools.${OPEN_TOOL}({ url: ${JSON.stringify(url)} }).catch((e) => String(e));`,
		});
	const page1 = `http://localhost:${port}/cart?items=2#total`;
	const script = [
		call(page1),
		"Shown.",
		call(page1),
		"Shown again.",
		call(`http://localhost:${nothing}/`),
		"Refused one.",
		call("https://example.com/"),
		"Refused two.",
	];
	let site: ChildProcess | undefined;
	const t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	const browser = await chromium.launch();
	try {
		site = spawn(process.execPath, ["-e", SITE, String(port)], { cwd: folder, stdio: ["ignore", "pipe", "inherit"] });
		await new Promise((up) => site?.stdout?.once("data", up));
		const owner = await machineOwner(t, context);
		const by = { kind: "person", person: owner.person } as const;
		const { pi, project, session, other, token } = await t.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
			const { workspace: project } = await makeWorkspace(
				things,
				Project,
				{ workspace: pi, name: "Shop", input: { folder: folder as FolderPath }, by },
				ctx,
			);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const { workspace: session } = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: project, name: "Work", input: { model }, by },
				ctx,
			);
			// A session in the folder above, as one working over many projects.
			const { workspace: above } = await makeWorkspace(
				things,
				Project,
				{ workspace: pi, name: "All projects", input: { folder: dir as FolderPath }, by },
				ctx,
			);
			const { workspace: elsewhere } = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: above, name: "Everything", input: { model }, by },
				ctx,
			);
			const other = `${above}/${elsewhere}`;
			const { token } = await (await ctx.get(SignIns, {})).issue(
				{
					person: owner.person,
					name: owner.name,
					provider: "test",
					subject: owner.person,
					label: "browser test",
					kind: "browser",
				},
				ctx,
			);
			return { pi, project, session, other, token };
		}, context);

		const page = await browser.newPage({
			colorScheme: "dark",
			locale: "en-US",
			viewport: { width: 1500, height: 900 },
		});
		page.setDefaultTimeout(15_000);
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		page.on("console", (said) => {
			if (said.type() === "error" && said.text().includes("Content Security Policy")) errors.push(said.text());
		});
		const shot = (name: string) =>
			process.env.PREVIEW_SHOT ? page.screenshot({ path: `${process.env.PREVIEW_SHOT}-${name}.png` }) : undefined;
		const origin = `http://127.0.0.1:${t.port}`;
		await page.goto(`${origin}/_pi-roam/signed-in`);
		await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SIGN_IN_STORAGE, token] as const);
		const site1 = page.frameLocator('iframe[title="Local Preview"]');
		const field = page.getByLabel("Preview URL", { exact: true });
		const say = async (text: string) => {
			const composer = page.locator('[contenteditable="true"]').first();
			await composer.click();
			await page.keyboard.type(text);
			await page.keyboard.press("Enter");
		};
		try {
			await page.goto(`${origin}/w/${pi}/${project}/${session}`);
			// The pane isn't open: the agent's call opens it, leaving the address (the focus) at the chat.
			await say("Show me the cart");
			await site1.getByRole("heading", { name: "Page /cart?items=2" }).waitFor();
			await page.getByText("Shown.", { exact: true }).waitFor();
			assert.equal(await field.inputValue(), page1);
			assert.ok(!page.url().includes("~side"), page.url());
			await shot("opened");

			// The same page again loads it again, also from another one.
			const first = await site1.getByText(/^load /).innerText();
			await say("Again");
			await page.getByText("Shown again.", { exact: true }).waitFor();
			await site1
				.getByText(/^load /)
				.filter({ hasNotText: first })
				.waitFor();

			// The picker names the folder the server runs in, and this Pi isn't offered.
			await page.getByRole("button", { name: "Running dev servers" }).click();
			const offer = page.locator(`[data-preview-server="http://localhost:${port}/"]`);
			await offer.getByText("example-shop · node", { exact: true }).waitFor();
			assert.equal(await page.locator(`[data-preview-server="http://localhost:${t.port}/"]`).count(), 0);
			await shot("picker");
			await offer.click();
			await site1.getByRole("heading", { name: "Page /", exact: true }).waitFor();
			await page.getByRole("button", { name: "Back", exact: true }).click();
			await site1.getByRole("heading", { name: "Page /cart?items=2" }).waitFor();

			// The card goes back to the page.
			await field.fill(`localhost:${port}/other`);
			await field.press("Enter");
			await site1.getByRole("heading", { name: "Page /other" }).waitFor();
			await page.locator("[data-preview-card]").first().getByRole("button").click();
			await site1.getByRole("heading", { name: "Page /cart?items=2" }).waitFor();

			await say("A port with nothing");
			await page.getByText("Refused one.", { exact: true }).waitFor();
			await say("Not local");
			await page.getByText("Refused two.", { exact: true }).waitFor();
			assert.equal(await field.inputValue(), page1);

			// The address outlives the page. The pane is opened by its own address: Pi sometimes loses which panes were open
			// as a page loads (its Files pane too).
			const pane = "/-/~side/roman.local-preview.pane";
			await page.goto("about:blank");
			await page.goto(`${origin}/w/${pi}/${project}/${session}${pane}`);
			await site1.getByRole("heading", { name: "Page /cart?items=2" }).waitFor();

			// A new pane in the project opens its one server; one in the folder above it offers the list.
			await page.evaluate(() => sessionStorage.clear());
			await page.goto("about:blank");
			await page.goto(`${origin}/w/${pi}/${project}/${session}${pane}`);
			await site1.getByRole("heading", { name: "Page /", exact: true }).waitFor();
			await page.goto(`${origin}/w/${pi}/${other}${pane}`);
			const choice = page.locator(`[data-preview-start-server="http://localhost:${port}/"]`);
			await choice.waitFor();
			await page.getByRole("button", { name: "Look again" }).waitFor();
			assert.equal(await page.locator('iframe[title="Local Preview"]').count(), 0);
			assert.equal(await field.inputValue(), "");
			await shot("start");
			await choice.click();
			await site1.getByRole("heading", { name: "Page /", exact: true }).waitFor();
			assert.deepEqual(errors, []);
			assert.deepEqual(t.errors, []);
		} catch (error) {
			await shot("failed");
			console.log(page.url(), (await page.locator("body").innerText()).slice(0, 2500), errors, t.errors);
			throw error;
		}
	} finally {
		site?.kill();
		await browser.close();
		await t.close(context);
		rmSync(dir, { recursive: true, force: true });
	}
});

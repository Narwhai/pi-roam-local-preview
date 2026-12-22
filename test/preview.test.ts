import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { chromium } from "playwright";
import { destination } from "../address.ts";

it("only embeds local dev URLs distinct from Pi", () => {
	const origin = "http://localhost:4555";
	for (const input of [
		"http://localhost:4555/a",
		"localhost:1313@example.com",
		"http://me:pass@localhost:1313/",
		"file:///etc/passwd",
		"javascript:alert(1)",
		"localhost.evil:3000",
		"https://localhost:1234",
		"localhost",
		"localhost:22",
		"localhost:65536",
	])
		assert.equal(destination(input, origin), undefined, input);
	assert.equal(destination("localhost:1313/p/test/?q=1#b", origin), "http://localhost:1313/p/test/?q=1#b");
	assert.equal(destination("127.0.0.1:3000", origin), "http://127.0.0.1:3000/");
});

it("loads the side entry under real Pi CSP, navigates and saves a local address", { timeout: 75000 }, async () => {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "local-preview-")));
	const pi = (...args: string[]) => execFileSync("pi-roam", ["--dir", join(dir, "pi"), ...args], { encoding: "utf8" });
	const browser = await chromium.launch();
	const server = createServer((req, res) => {
		res.setHeader("Content-Type", "text/html");
		res.end(req.url === "/start" ? '<a href="/end">Inside</a>' : "<p>End</p>");
	});
	try {
		await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
		const address = server.address();
		assert.ok(address && typeof address !== "string");
		const fixture = join(dir, "fixture");
		mkdirSync(fixture);
		writeFileSync(
			join(fixture, "plugin.json"),
			JSON.stringify({
				name: "test.preview",
				version: "0.1.0",
				title: "Test preview",
				description: "Test preview pane",
				requires: ["pi.transcript"],
			}),
		);
		writeFileSync(
			join(fixture, "plugin.ts"),
			`import {plugin} from '@earendil-works/pi-roam/v1';export const testPlugin=plugin('test.preview');`,
		);
		writeFileSync(join(fixture, "web.tsx"), readFileSync("test/pane.fixture"));
		const start = pi("start", "--port", "0");
		pi("plugin", "install", process.cwd(), "--yes");
		pi("plugin", "install", fixture, "--yes");
		const url = start.match(/https?:\/\/\S+/)?.[0];
		assert.ok(url);
		const p = await browser.newPage({ locale: "en-US" });
		p.setDefaultTimeout(8000);
		const errors: string[] = [];
		p.on("pageerror", (e) => errors.push(e.message));
		p.on("console", (msg) => {
			if (msg.type() === "error" && msg.text().includes("Content Security Policy")) errors.push(msg.text());
		});
		const hugo = process.env.TEST_HUGO === "1";
		if (!hugo)
			await p.route("http://localhost:1313/**", (route) =>
				route.fulfill({ contentType: "text/html", body: "Test" }),
			);
		await p.goto(url);
		await p.waitForFunction(() => !location.hash);
		await p.goto(new URL("/?app=test.preview.app", url).href);
		const frame = p.frameLocator('iframe[title="Local Preview"]');
		const field = p.getByLabel("Preview URL", { exact: true });
		await field.waitFor();
		await p.locator('[data-placement="beside"][data-opens="menu"]').waitFor();
		// No session behind the fixture: nothing to offer, and no address made up.
		await p.getByText("Or type an address above.").waitFor();
		assert.equal(await field.inputValue(), "");
		await field.fill("localhost:1313");
		await field.press("Enter");
		await p.locator('iframe[title="Local Preview"]').waitFor();
		for (const height of [1600, 500, 920]) {
			await p.setViewportSize({ width: 1440, height });
			const gap = await p.locator('[data-placement="beside"]').evaluate((host) => {
				const iframe = host.querySelector("iframe");
				if (!iframe) throw new Error("No preview");
				return host.getBoundingClientRect().bottom - iframe.getBoundingClientRect().bottom;
			});
			assert.ok(Math.abs(gap - 6) < 1, `Expected only 6px bottom padding, got ${gap}px`);
		}
		if (hugo) {
			await frame.locator('script[src*="livereload.js"]').waitFor({ state: "attached" });
			assert.equal(await frame.locator("title").textContent(), "Leftovers");
			assert.ok((await frame.locator("body").innerText()).length > 50);
			const outer = p.url();
			const back = p.getByRole("button", { name: "Back", exact: true });
			const forward = p.getByRole("button", { name: "Forward", exact: true });
			const waitAddress = (path: string) =>
				p.waitForFunction(
					(expected) =>
						document.querySelector<HTMLInputElement>('input[aria-label="Preview URL"]')?.value === expected,
					`http://localhost:1313${path}`,
				);
			assert.ok(await back.isDisabled());
			for (const path of ["/p/look-back-2024-review/", "/p/three-colours-trilogy-review/"]) {
				for (const selector of [".post-entry-title a", "a.post-thumb"]) {
					await frame.locator(`${selector}[href="${path}"]`).click();
					await frame.locator("article h1").first().waitFor();
					assert.equal(await frame.locator("body").evaluate(() => location.pathname), path);
					await waitAddress(path);
					await back.click();
					await waitAddress("/");
					await frame.locator(".post-entry-title").first().waitFor();
				}
			}
			// Simulate an old HTML response cached before the dev helper was installed.
			const lookBack = "/p/look-back-2024-review/";
			await p.route(
				`http://localhost:1313${lookBack}`,
				async (route) => {
					const response = await route.fetch();
					const body = (await response.text()).replace(
						/<script>[^<]*roman\.local-preview\.ready[^<]*<\/script>/,
						"",
					);
					assert.ok(!body.includes("roman.local-preview.ready"));
					await route.fulfill({ response, body });
				},
				{ times: 1 },
			);
			await field.fill("localhost:1313");
			await frame.locator(`.post-entry-title a[href="${lookBack}"]`).click();
			await frame.locator("article h1").first().waitFor();
			assert.equal(await frame.locator("body").evaluate(() => location.pathname), lookBack);
			await waitAddress(lookBack);
			await back.click();
			await waitAddress("/");
			await frame.locator('a[href="/about/"]').first().click();
			await waitAddress("/about/");
			await back.click();
			await waitAddress("/");
			await frame.locator(".post-entry-title").first().waitFor();
			await forward.click();
			await waitAddress("/about/");
			await frame.locator("body").evaluate(() => {
				if (location.pathname !== "/about/") throw new Error("Wrong page");
				history.pushState({}, "", "/about/?foo=bar");
			});
			await waitAddress("/about/?foo=bar");
			await frame.locator("body").evaluate(() => history.replaceState({}, "", "/about/?foo=test"));
			await waitAddress("/about/?foo=test");
			await back.click();
			await waitAddress("/about/");
			await frame.locator('a[href="/archives/"]').first().click();
			await waitAddress("/archives/");
			assert.ok(await forward.isDisabled());
			await p.getByRole("button", { name: "Reload preview" }).click();
			await frame.locator("body").evaluate(() => {
				if (location.pathname !== "/archives/") throw new Error("Wrong reload URL");
			});
			assert.equal(p.url(), outer);
		}
		await field.fill("https://example.com");
		await field.press("Enter");
		await p.getByRole("alert").waitFor();
		const next = `127.0.0.1:${address.port}/start`;
		await field.fill(next);
		await field.press("Enter");
		await frame.getByText("Inside").click();
		await frame.getByText("End").waitFor();
		await p.getByRole("button", { name: "Reload preview" }).click();
		await frame.getByText("Inside").waitFor();
		await p.reload();
		await frame.getByText("Inside").waitFor();
		assert.equal(await field.inputValue(), `http://${next}`);
		assert.deepEqual(errors, []);
	} finally {
		server.close();
		await browser.close();
		pi("stop");
		rmSync(dir, { recursive: true, force: true });
	}
});

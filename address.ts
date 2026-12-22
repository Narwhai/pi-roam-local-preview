const hosts = ["localhost", "127.0.0.1"];
export const frameSources = hosts.map((host) => `http://${host}:*`);

// Always pass the serialized URL (not the raw input) to the browser.
export function destination(input: string, piOrigin: string): string | undefined {
	const raw = input.trim();
	const url = URL.parse(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
	if (
		!url ||
		url.protocol !== "http:" ||
		!hosts.includes(url.hostname) ||
		url.username ||
		url.password ||
		Number(url.port) < 1024 ||
		url.origin === piOrigin
	)
		return undefined;
	return url.href;
}

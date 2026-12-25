import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";

// Private and reserved ranges the server must never fetch from.
const blocked = new BlockList();
for (const range of ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.0.0.0/24", "192.168.0.0/16", "198.18.0.0/15", "224.0.0.0/3"]) {
  const [ip, bits] = range.split("/");
  blocked.addSubnet(ip, Number(bits), "ipv4");
}
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

async function checkHost(url: URL) {
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Use an http or https image link.");
  const addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
  const safe = addresses.every(({ address, family }) =>
    family === 4 ? !blocked.check(address, "ipv4") : globalV6.check(address, "ipv6"));
  if (!safe) throw new Error("That image link isn't publicly accessible.");
}

export async function downloadImage(link: string, maxSize: number): Promise<File> {
  let url = new URL(link);

  for (let redirects = 0; redirects <= 3; redirects++) {
    await checkHost(url); // checked again after every redirect
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15000) });

    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }

    const type = res.headers.get("content-type")?.split(";")[0] ?? "";
    if (!res.ok || !res.body || !type.startsWith("image/")) throw new Error("That link didn't return an image. Use a direct image link.");

    // Count bytes as they arrive, so a huge file is stopped early.
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.byteLength;
      if (size > maxSize) throw new Error("The linked image must be under 4 MB.");
      chunks.push(new Uint8Array(chunk));
    }
    return new File(chunks, "linked-image", { type });
  }
  throw new Error("That link redirects too many times.");
}

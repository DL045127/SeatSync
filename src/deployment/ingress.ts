import { isIP } from "node:net";

type Env = Readonly<Record<string, string | undefined>>;

export function isVercelRuntime(env: Env = process.env): boolean {
  return env.VERCEL === "1" && (env.VERCEL_ENV === "preview" || env.VERCEL_ENV === "production");
}

export function trustedHostedAuthority(headers: Pick<Headers, "get">, env: Env = process.env): boolean {
  const origin = URL.parse(env.GROUPRIDE_AUTH_ORIGIN ?? "");
  return isVercelRuntime(env) && !!origin && origin.protocol === "https:"
    && headers.get("host") === origin.host && headers.get("x-forwarded-proto") === "https";
}

/** Use Vercel's overwritten header on the direct Vercel ingress only. */
export function vercelAuthSource(headers: Headers, env: Env = process.env): string | undefined {
  if (!trustedHostedAuthority(headers, env)) return undefined;
  const address = headers.get("x-forwarded-for");
  if (!address || !/^[\dA-Fa-f:.]+$/.test(address)) return undefined;
  const family = isIP(address);
  if (family === 4) return address;
  if (family !== 6) return undefined;

  // WHATWG URL parsing normalizes IPv6, including dotted IPv4 tails.
  const normalized = new URL(`http://[${address}]`).hostname.slice(1, -1);
  if (normalized.startsWith("::ffff:")) {
    return normalized.slice(7).split(":").flatMap(group => {
      const word = Number.parseInt(group, 16);
      return [word >> 8, word & 255];
    }).join(".");
  }
  const [left, right] = normalized.split("::");
  const leading = left ? left.split(":") : [];
  const trailing = right ? right.split(":") : [];
  const groups = right === undefined ? leading : [
    ...leading, ...Array<string>(8 - leading.length - trailing.length).fill("0"), ...trailing,
  ];
  return `${groups.slice(0, 4).join(":")}::/64`;
}

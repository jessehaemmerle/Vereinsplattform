import "server-only";
import { headers } from "next/headers";

/**
 * Address of the caller, for rate limits. X-Real-IP is set by Caddy from the TCP peer (clients cannot forge it);
 * the last X-Forwarded-For entry is the one our own proxy added. IPv6 callers are counted per /64 network,
 * because one household or server usually owns a whole /64 and could otherwise rotate through it.
 */
export async function clientIp() {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "local";
  return ipBucket(ip);
}

export function ipBucket(ip: string) {
  if (!ip.includes(":") || ip.includes(".")) return ip; // IPv4 (also IPv4-mapped)
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const groups = head.split(":").filter(Boolean);
  const missing = 8 - groups.length - tail.split(":").filter(Boolean).length;
  const full = [...groups, ...Array(Math.max(0, missing)).fill("0"), ...tail.split(":").filter(Boolean)];
  return `${full.slice(0, 4).join(":")}::/64`;
}

export type Registration = { role: "driver" | "passenger"; token: string };

function parseRegistration(value: string): Registration | null {
  const match = /^(driver|passenger)\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(value);
  if (!match) return null;
  return { role: match[1].toLowerCase() === "driver" ? "driver" : "passenger", token: match[2].toLowerCase() };
}

// A damaged private link must never be interpreted as a fresh invitation.
export function registrationFromFragment(hash: string): Registration | null | "invalid" {
  const params = new URLSearchParams(hash.slice(1));
  const leaves = params.getAll("leave");
  if (!leaves.length) {
    return [...params.keys()].some(key => key !== "invite") ? "invalid" : null;
  }
  return leaves.length === 1 ? parseRegistration(leaves[0]) ?? "invalid" : "invalid";
}

export function sameRegistration(a: Registration | null, b: Registration | null | "invalid"): boolean {
  return b !== "invalid" && a?.role === b?.role && a?.token === b?.token;
}

export const registrationKey = (inviteId: string) => "groupride.guest-registration.v1." + inviteId;

export function savedRegistration(inviteId: string): Registration | null {
  try {
    const value = localStorage.getItem(registrationKey(inviteId));
    return value ? parseRegistration(value) : null;
  } catch {
    return null;
  }
}

// Serialize cooperating tabs where Web Locks are available, and check that
// the displayed choice still matches storage before overwriting it.
export async function changeRegistration(
  inviteId: string, previous: Registration | null, next: Registration | null,
): Promise<boolean> {
  const key = registrationKey(inviteId);
  function change() {
    if (!sameRegistration(previous, savedRegistration(inviteId))) return false;
    if (next) localStorage.setItem(key, next.role + "." + next.token);
    else localStorage.removeItem(key);
    return sameRegistration(next, savedRegistration(inviteId));
  }
  try {
    return navigator.locks ? await navigator.locks.request(key, change) : change();
  } catch {
    return false;
  }
}

export interface GuestPassIdentity {
  secret: string;
  label: string;
}

export interface GuestPass extends GuestPassIdentity {
  expiresAt: number | null;
}

export const guestPassKey = "groupride.guest-place.v1";
const forgetPrefix = guestPassKey + ".forget.";
const passSecret = /^[a-f0-9]{64}$/;

export function passExpiry(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function readStoredChoice(): { revision: string | null; pass: GuestPass | null } {
  const raw = localStorage.getItem(guestPassKey);
  try {
    const record = JSON.parse(raw ?? "null");
    const revision = typeof record?.revision === "string" ? record.revision : null;
    if (typeof record?.label === "string" && typeof record.secret === "string" && passSecret.test(record.secret)) {
      // A legacy record's secret identifies that choice until its next change.
      return { revision: revision ?? record.secret, pass: {
        secret: record.secret, label: record.label, expiresAt: passExpiry(record.expiresAt),
      } };
    }
    return { revision, pass: null };
  } catch {
    return { revision: null, pass: null };
  }
}

export function readGuestPass(): GuestPass | null {
  try {
    const { pass } = readStoredChoice();
    return pass?.expiresAt != null && pass.expiresAt <= Date.now() ? null : pass;
  } catch {
    return null;
  }
}

export async function newGuestPass(label: string) {
  const previousRevision = readStoredChoice().revision;
  const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return { pass: { secret, label, previousRevision }, hash: hex(new Uint8Array(hash)) };
}

function withGuestPassLock<T>(change: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(guestPassKey, change) : Promise.resolve(change());
}

function queueGuestForget(secret: string): Storage | undefined {
  for (const getStorage of [() => localStorage, () => sessionStorage]) {
    try {
      const storage = getStorage();
      storage.setItem(forgetPrefix + secret, "1");
      return storage;
    } catch {
      // Quota and storage policy can affect the two stores independently.
    }
  }
}

export function rememberGuestPass(pass: GuestPass, previousRevision: string | null, ownsSlot: () => boolean): Promise<boolean> {
  return withGuestPassLock(() => {
    if (!ownsSlot()) return false;
    const { pass: previous, revision } = readStoredChoice();
    if (previous?.secret === pass.secret) return true;
    if (revision !== previousRevision || (pass.expiresAt !== null && pass.expiresAt <= Date.now())) {
      return false;
    }

    const queue = previous ? queueGuestForget(previous.secret) : undefined;
    if (previous && !queue) throw new Error("Couldn’t retain the earlier pickup for deletion.");
    try {
      localStorage.setItem(guestPassKey, JSON.stringify({ ...pass, revision: crypto.randomUUID() }));
    } catch (error) {
      if (previous) queue?.removeItem(forgetPrefix + previous.secret);
      throw error;
    }
    return true;
  });
}

export function renewGuestPass(pass: GuestPassIdentity, expiresAt: number): Promise<boolean> {
  return withGuestPassLock(() => {
    const { pass: current, revision } = readStoredChoice();
    if (current?.secret !== pass.secret) return false;
    if (current.expiresAt === null || expiresAt > current.expiresAt) {
      localStorage.setItem(guestPassKey, JSON.stringify({ ...pass, expiresAt, revision }));
    }
    return true;
  });
}

export function hideGuestPass(secret: string, forget: boolean): Promise<boolean> {
  return withGuestPassLock(() => {
    if (readStoredChoice().pass?.secret !== secret) return false;
    if (forget && !queueGuestForget(secret)) throw new Error("Couldn’t retain the pickup for deletion.");
    // Replace the pass and advance its revision in the same storage write.
    localStorage.setItem(guestPassKey, JSON.stringify({ revision: crypto.randomUUID() }));
    return true;
  });
}

async function deleteGuestPass(route: string, secret: string): Promise<boolean> {
  try {
    const response = await fetch(route + "/place", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "forget", secret }), cache: "no-store", signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Transfer the only cleanup credential before releasing the registration slot. */
export async function discardUninstalledPass(route: string, secret: string): Promise<boolean> {
  if (queueGuestForget(secret)) {
    void retryGuestForgets(route);
    return true;
  }
  return deleteGuestPass(route, secret);
}

export async function retryGuestForgets(route: string) {
  for (const getStorage of [() => localStorage, () => sessionStorage]) {
    try {
      const storage = getStorage();
      for (const key of Object.keys(storage)) {
        if (!key.startsWith(forgetPrefix)) continue;
        const secret = key.slice(forgetPrefix.length);
        if (!passSecret.test(secret) || readStoredChoice().pass?.secret === secret) continue;
        if (!await deleteGuestPass(route, secret)) break;
        storage.removeItem(key);
      }
    } catch {
      // Retry queued entries on another visit or reconnect.
    }
  }
}

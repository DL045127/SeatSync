import type { Pool } from "pg";
import { publishPreview } from "../../../src/trips/preview.ts";
import { createTrip, getTripSnapshot } from "../../../src/trips/service.ts";
import { bootstrapWorkspace, workspaceCookie } from "../../../src/workspaces/service.ts";

const tripSecrets = new Map<string, string>();
export const ownerSecret = (id: string) => tripSecrets.get(id);
export const ownerPreview = (pool: Pool, id: string) => publishPreview(pool, id, undefined, ownerSecret(id));
export const ownerSnapshot = (pool: Pool, id: string) => getTripSnapshot(pool, id, ownerSecret(id));

export async function createTripWithWorkspace(pool: Pool, key: string, body: unknown) {
  const { secret } = await bootstrapWorkspace(pool);
  const result = await createTrip(pool, key, body, secret);
  if (secret && !result.replayed && result.httpStatus === 201) tripSecrets.set((result.body as { id: string }).id, secret);
  return result;
}

export async function newWorkspaceCookie(pool: Pool) {
  const { secret } = await bootstrapWorkspace(pool);
  return `${workspaceCookie}=${secret}`;
}

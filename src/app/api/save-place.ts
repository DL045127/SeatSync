import { after } from "next/server";
import { saveAttachedPlace } from "../../locations/saved-places.ts";
import type { MutationResponse } from "../../trips/mutation.ts";
import { workspaceSecret } from "../../workspaces/service.ts";
import { appPool, runMutation } from "./http.ts";

export function runPlaceMutation(request: Request, key: string, op: () => Promise<MutationResponse>) {
  const secret = workspaceSecret(request);
  return runMutation(key, async () => {
    const result = await op();
    const attachment = result.savedPlace;
    if (secret && attachment?.location.provider === "fixture") {
      try {
        after(() => saveAttachedPlace(appPool(), secret, attachment));
      } catch {
        // Optional background work must leave the committed result intact.
      }
    }
    return result;
  });
}

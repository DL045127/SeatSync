import { randomUUID } from "node:crypto";

// Only fixed templates and numeric results cross this boundary. Never accept
// request data, URL paths, account identifiers or transport exceptions.
const routes = {
  "email/request": "/api/auth/email/request",
  "email/verify": "/api/auth/email/verify",
  "sign-out": "/api/auth/sign-out",
  "sign-out-all": "/api/auth/sign-out-all",
  delivery: "/api/auth/email/request",
  claim: "/api/trips/:tripId/claim",
  authorization: "/api/:resource",
  migration: "db:migrate",
} as const;

export function audit(event: keyof typeof routes, result: number, applied?: number) {
  console.info(JSON.stringify({
    timestamp: new Date().toISOString(), eventId: randomUUID(), event, route: routes[event], result,
    reason: result >= 500 ? "unavailable-or-uncertain" : result < 300 ? "confirmed" : "rejected",
    ...(event === "migration" && { applied }),
  }));
}

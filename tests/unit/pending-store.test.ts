import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { adoptPending, claimSlot, markGuestPassCleanup, readPending, samePending, storageWritable, type StoredOperation } from "../../src/app/trips/pendingStore.ts";
import type { PendingOperation } from "../../src/app/trips/reducer.ts";

const key = "groupride.pending.v1";
const trip = "11111111-1111-4111-8111-111111111111";
const participant = "22222222-2222-4222-8222-222222222222";
const requestKey = "33333333-3333-4333-8333-333333333333";
const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  const sessionStorage = {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => storage.set(name, value),
    removeItem: (name: string) => storage.delete(name),
  };
  vi.stubGlobal("sessionStorage", sessionStorage);
  vi.stubGlobal("window", { sessionStorage });
});
afterEach(() => vi.unstubAllGlobals());

const cases: { route: string; method: "POST" | "PATCH"; tripId: string | null; body: unknown; bad: unknown }[] = [
  { route: "/api/trips", method: "POST", tripId: null, body: { name:"Earlier trip",destinationLabel:"Union",departAt:"2028-01-01T12:00:00Z" }, bad:{} },
  { route: `/api/trips/${trip}`, method:"PATCH",tripId:trip, body:{baseDetailsVersion:0,name:"Trip",departAt:"2028-01-01T12:00:00Z"}, bad:{name:"Trip"} },
  { route: `/api/trips/${trip}/drivers`,method:"POST",tripId:trip,body:{name:"Driver",zoneId:"east",seatCapacity:1},bad:{name:"Driver",zoneId:"east",seatCapacity:9} },
  { route: `/api/trips/${trip}/requests`,method:"POST",tripId:trip,body:{name:"Rider",zoneId:"north"},bad:{name:"Rider",zoneId:"unknown"} },
  { route: `/api/trips/${trip}/drivers/${participant}`,method:"PATCH",tripId:trip,body:{baseVersion:1,seatCapacity:2},bad:{baseVersion:-1,seatCapacity:2} },
  { route: `/api/trips/${trip}/requests/${participant}`,method:"PATCH",tripId:trip,body:{baseVersion:1,active:false},bad:{baseVersion:1,active:true} },
  { route: `/api/trips/${trip}/expiry`,method:"POST",tripId:trip,body:{},bad:{days:1} },
  { route: `/api/trips/${trip}/match/commit`,method:"POST",tripId:trip,body:{previewId:participant},bad:{previewId:"invalid"} },
  { route: `/api/trips/${trip}/match/clear`,method:"POST",tripId:trip,body:{baseVersion:1},bad:{} },
  { route: `/api/invites/${trip}/drivers`,method:"POST",tripId:null,body:{name:"Driver",startSelectionToken:"opaque",seatCapacity:1,maxDetourMinutes:15},bad:{name:"Driver"} },
  { route: `/api/invites/${trip}/requests`,method:"POST",tripId:null,body:{name:"Rider",pickupSelectionToken:"opaque",passHash:"a".repeat(64)},bad:{name:"Rider",pickupSelectionToken:"opaque",passHash:"invalid"} },
  { route: `/api/invites/${trip}/leave`,method:"POST",tripId:null,body:{role:"passenger",token:participant},bad:{role:"passenger",token:"invalid"} },
];

test.each(cases)("ISSUE-201 validates $method $route in both storage formats", ({route,method,tripId,body,bad}) => {
  const operation: PendingOperation = { key:requestKey,method,canonicalRoute:route,tripId,normalizedBody:body };
  const scope = route.startsWith("/api/invites/") ? "guest" : "legacy-unbound";
  storage.set(key, JSON.stringify(operation));
  expect(readPending()).toMatchObject({...operation,scope});
  expect(JSON.parse(storage.get(key)!)).toEqual({version:2,scope,operation});
  const invalid = {...operation,normalizedBody:bad};
  for (const raw of [JSON.stringify(invalid), JSON.stringify({version:2,scope,operation:invalid})]) {
    storage.set(key,raw);
    expect(readPending()).toBeNull();
    expect(storageWritable()).toBe(false);
    expect(claimSlot(operation)).toEqual({ok:false,reason:"blocked"});
    expect(storage.get(key)).toBe(raw);
  }
});

test.each(["organizer", "legacy", "legacy-unbound"] as const)(
  "ISSUE-204: %s creation recovery rejects a body-only substitution", scope => {
    const expected: StoredOperation = {
      key:requestKey, method:"POST", tripId:null, canonicalRoute:"/api/trips", scope,
      normalizedBody:{name:"Original",destinationLabel:"Union",departAt:"2028-01-01T12:00:00Z"},
      ...(scope === "organizer" && {organizerId:participant}),
    };
    expect(claimSlot(expected)).toEqual({ok:true});
    const original = storage.get(key)!;
    const changed = original.replace("Original","Replacement");
    storage.set(key,changed);
    expect(readPending(false)).not.toBeNull();
    expect(samePending(readPending(false),expected)).toBe(false);
    expect(adoptPending(expected,participant)).toBeNull();
    expect(storage.get(key)).toBe(changed);
    storage.set(key,original);
    expect(samePending(readPending(false),expected)).toBe(true);
    if (scope !== "organizer") {
      expect(adoptPending(expected,participant)).toMatchObject({scope:"organizer",organizerId:participant,adopt:true});
    }
  },
);

test("ISSUE-201 validates the owner-bound claim body", () => {
  const operation: PendingOperation = {key:requestKey,method:"POST",canonicalRoute:`/api/trips/${trip}/claim`,tripId:trip,normalizedBody:{}};
  const organizerId = participant;
  const envelope = {version:2,scope:"organizer",organizerId,operation};
  storage.set(key,JSON.stringify(envelope));
  expect(readPending()).toMatchObject({...operation,scope:"organizer",organizerId});
  const raw = JSON.stringify({...envelope,operation:{...operation,normalizedBody:{unexpected:true}}});
  storage.set(key,raw);
  expect(readPending()).toBeNull();
  expect(storageWritable()).toBe(false);
  expect(storage.get(key)).toBe(raw);
});

test("ISSUE-203 permits cleanup only against the unchanged guest registration", () => {
  const operation: StoredOperation = {
    key:requestKey,method:"POST",canonicalRoute:`/api/invites/${trip}/requests`,tripId:null,scope:"guest",
    normalizedBody:{name:"Rider",pickupSelectionToken:"opaque",passHash:"a".repeat(64)},
    guestPass:{secret:"b".repeat(64),label:"Fictional pickup",previousRevision:null},
  };
  expect(claimSlot(operation)).toEqual({ok:true});
  const original = storage.get(key)!;
  const changed = {...operation,guestPass:{...operation.guestPass!,secret:"c".repeat(64)}};
  expect(samePending(readPending(),changed)).toBe(false);
  expect(claimSlot(changed)).toEqual({ok:false,reason:"occupied"});
  expect(markGuestPassCleanup(changed)).toBeNull();
  expect(storage.get(key)).toBe(original);
  const cleanup = markGuestPassCleanup(operation);
  expect(cleanup?.guestPass?.cleanupPending).toBe(true);
  expect(samePending(readPending(),cleanup!)).toBe(true);
  expect(samePending(readPending(),operation)).toBe(false);
  expect(markGuestPassCleanup(operation)).toBeNull();
});

test("pending deletion requires an organizer, exact trip path and empty body", () => {
  const op: StoredOperation = {
    key: requestKey, method: "DELETE", scope: "organizer", organizerId: participant,
    canonicalRoute: "/api/trips/" + trip, tripId: trip, normalizedBody: {},
  };
  expect(claimSlot({ ...op, scope: "legacy", organizerId: undefined }).ok).toBe(false);
  expect(claimSlot({ ...op, adopt: true }).ok).toBe(false);
  expect(claimSlot({ ...op, tripId: participant }).ok).toBe(false);
  expect(claimSlot({ ...op, canonicalRoute: op.canonicalRoute + "/expiry" }).ok).toBe(false);
  expect(claimSlot({ ...op, normalizedBody: { id: trip } }).ok).toBe(false);
  expect(claimSlot(op).ok).toBe(true);
  expect(samePending(readPending(false), op)).toBe(true);
});

// Exact shared-stop optimizer. This solver has no dependency on address lookup or persistence.
import type { Highs, ModelData } from "highs";
import { assertFeasible, minCostFlowMatch, type MatchInput } from "../index.ts";
import { asciiLess, edgeKey, type MatchDriver } from "../types.ts";

export interface SharedPickupInput {
  drivers: readonly MatchDriver[];
  stops: readonly { id: string; passengerIds: readonly string[] }[];
  edges: readonly { driverId: string; stopId: string; cost: number }[];
}

export interface SharedPickupPlan {
  matchedCount: number;
  totalCost: number;
  assignments: { passengerId: string; driverId: string }[];
  unassignedPassengerIds: string[];
  charges: { driverId: string; stopId: string; cost: number }[];
}

export const solverOptions = {
  output_flag: false, random_seed: 0,
  mip_rel_gap: 0, mip_abs_gap: 0, mip_feasibility_tolerance: 1e-7,
} as const;

export function solveSharedPickup(highs: Highs, input: SharedPickupInput, deadline: number, nativeTimeLimitSeconds = Infinity) {
  const drivers = [...input.drivers].sort((a, b) => asciiLess(a.id, b.id));
  const stops = [...input.stops].sort((a, b) => asciiLess(a.id, b.id))
    .map(stop => ({ ...stop, passengerIds: [...stop.passengerIds].sort(asciiLess) }));
  const driverIndex = new Map(drivers.map((driver, i) => [driver.id, i]));
  const stopIndex = new Map(stops.map((stop, i) => [stop.id, i]));
  if (stopIndex.size !== stops.length || stops.some(stop => !stop.passengerIds.length)) {
    throw new Error("Expected distinct, nonempty stops.");
  }

  const pairs = input.edges.map(edge => {
    const driver = driverIndex.get(edge.driverId);
    const stop = stopIndex.get(edge.stopId);
    if (driver === undefined || stop === undefined) throw new Error("Unknown driver or stop.");
    return { ...edge, driver, stop, capacity: Math.min(drivers[driver].seatCapacity, stops[stop].passengerIds.length) };
  }).sort((a, b) => a.driver - b.driver || a.stop - b.stop);
  const graph: MatchInput = {
    drivers,
    passengers: stops.flatMap(stop => stop.passengerIds.map(id => ({ id }))),
    edges: pairs.flatMap(pair => stops[pair.stop].passengerIds.map(passengerId =>
      ({ driverId: pair.driverId, passengerId, cost: pair.cost }))),
  };
  const flow = minCostFlowMatch(graph);
  const coverage = flow.matchedCount;
  const status = highs.constants.modelStatus;
  const milpPairs = pairs.filter(pair => pair.capacity > 0);

  function planFor(assignments: typeof flow.assignments): SharedPickupPlan {
    const active = new Map<string, SharedPickupPlan["charges"][number]>();
    const passengerStop = new Map(stops.flatMap(stop => stop.passengerIds.map(id => [id, stop.id] as const)));
    const assigned = new Set(assignments.map(assignment => assignment.passengerId));
    const unassignedPassengerIds = graph.passengers.map(passenger => passenger.id)
      .filter(id => !assigned.has(id)).sort(asciiLess);
    assertFeasible(graph, { assignments, unassignedPassengerIds, matchedCount: coverage,
      totalCost: assignments.reduce((sum, assignment) => sum + assignment.cost, 0) });
    for (const { passengerId, driverId, cost } of assignments) {
      const stopId = passengerStop.get(passengerId)!;
      active.set(edgeKey(driverId, stopId), { driverId, stopId, cost });
    }
    const charges = [...active.values()].sort((a, b) =>
      asciiLess(a.driverId, b.driverId) || asciiLess(a.stopId, b.stopId));
    return {
      assignments: assignments.map(({ passengerId, driverId }) => ({ passengerId, driverId })),
      unassignedPassengerIds, charges, matchedCount: coverage,
      totalCost: charges.reduce((sum, charge) => sum + charge.cost, 0),
    };
  }

  // With capacity <= 1 on every edge, each flow unit incurs its own stop charge.
  if (coverage === 0 || milpPairs.every(pair => pair.capacity === 1)) {
    return { kind: "optimal", method: "flow", plan: planFor(flow.assignments), lowerBound: flow.totalCost } as const;
  }

  const colCost: number[] = [];
  const colUpper: number[] = [];
  const rowLower: number[] = [];
  const rowUpper: number[] = [];
  const start = [0];
  const index: number[] = [];
  const value: number[] = [];
  function row(lower: number, upper: number, terms: readonly [number, number][]) {
    rowLower.push(lower);
    rowUpper.push(upper);
    for (const [column, coefficient] of terms) {
      index.push(column);
      value.push(coefficient);
    }
    start.push(index.length);
  }

  const columns = milpPairs.map(pair => {
    const seats = colCost.length;
    colUpper.push(pair.capacity);
    colCost.push(pair.capacity === 1 ? pair.cost : 0);
    // For capacity-one edges x and y coincide, so use a single variable.
    const used = pair.capacity === 1 ? seats : colCost.length;
    if (used !== seats) {
      colUpper.push(1);
      colCost.push(pair.cost);
      row(0, highs.infinity, [[seats, 1], [used, -1]]);
      row(-highs.infinity, 0, [[seats, 1], [used, -pair.capacity]]);
    }
    return { ...pair, seats, used };
  });
  const terms = (selected: typeof columns): [number, number][] => selected.map(pair => [pair.seats, 1]);
  const fillsAllSeats = coverage === drivers.reduce((sum, driver) => sum + driver.seatCapacity, 0);
  const servesAllRiders = coverage === graph.passengers.length;
  function requireActivations(demand: number, eligible: typeof columns) {
    if (!eligible.length) return;
    const largest = Math.max(...eligible.map(pair => pair.capacity));
    const minimum = Math.ceil(demand / largest);
    if (minimum > 1) row(minimum, highs.infinity, eligible.map(pair => [pair.used, 1]));
    // An activation can contribute at most its capacity. Rounding each
    // capacity up in units of k seats gives an integer cover inequality.
    for (let k = 2; k < demand; k++) {
      if (demand % k === 0 || largest <= k) continue;
      row(Math.ceil(demand / k), highs.infinity, eligible.map(pair => [pair.used, Math.ceil(pair.capacity / k)]));
    }
  }
  drivers.forEach((driver, i) => {
    const eligible = columns.filter(pair => pair.driver === i);
    row(fillsAllSeats ? driver.seatCapacity : 0, driver.seatCapacity, terms(eligible));
    if (fillsAllSeats) requireActivations(driver.seatCapacity, eligible);
  });
  stops.forEach((stop, i) => {
    const eligible = columns.filter(pair => pair.stop === i);
    row(servesAllRiders ? stop.passengerIds.length : 0, stop.passengerIds.length, terms(eligible));
    if (servesAllRiders) requireActivations(stop.passengerIds.length, eligible);
  });
  row(coverage, coverage, terms(columns));
  const numRows = rowLower.length;
  const numCols = colCost.length;
  const data: ModelData = {
    numRows, numCols, colCost, colUpper, colLower: Array(numCols).fill(0), rowLower, rowUpper,
    matrix: { format: "csr", numRows, numCols, starts: start, indices: index, values: value },
    integrality: Array(numCols).fill(highs.constants.variableType.integer),
  };

  const model = highs.createModel(data);
  try {
    // Warm start from a known maximum-coverage assignment.
    const stopOf = new Map(stops.flatMap(stop => stop.passengerIds.map(id => [id, stop.id] as const)));
    const counts = new Map<string, number>();
    for (const { driverId, passengerId } of flow.assignments) {
      const key = edgeKey(driverId, stopOf.get(passengerId)!);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const seed = Array(numCols).fill(0) as number[];
    for (const pair of columns) {
      const count = counts.get(edgeKey(pair.driverId, pair.stopId)) ?? 0;
      seed[pair.seats] = count;
      if (pair.used !== pair.seats) seed[pair.used] = Number(count > 0);
    }
    model.setSolution({ colValue: seed });
    const remaining = deadline - performance.now();
    if (remaining <= 0) return { kind: "timeout" } as const;
    model.options.set({ ...solverOptions, time_limit: Math.min(remaining / 1000, nativeTimeLimitSeconds) });
    model.run();
    const modelStatus = model.getModelStatus();
    if (modelStatus === status.timeLimit) return { kind: "timeout", modelStatus } as const;
    if (modelStatus !== status.optimal) return { kind: "unverified", modelStatus } as const;

    const { colValue } = model.getSolution();
    const objective = model.getObjectiveValue();
    const lowerBound = model.info.get("mip_dual_bound");
    const tolerance = 1e-7;
    const integer = (value: number) => {
      const rounded = Math.round(value);
      if (!Number.isSafeInteger(rounded) || Math.abs(value - rounded) > tolerance) {
        throw new Error("HiGHS returned a non-integer decision.");
      }
      return rounded;
    };
    const offsets = stops.map(() => 0);
    const assignments: typeof flow.assignments = [];
    for (const pair of columns) {
      const count = integer(colValue[pair.seats]);
      const used = integer(colValue[pair.used]);
      if (count < 0 || count > pair.capacity || used !== Number(count > 0)) {
        throw new Error("HiGHS returned inconsistent seats and stop activation.");
      }
      const passengers = stops[pair.stop].passengerIds;
      for (let n = 0; n < count; n++) {
        const passengerId = passengers[offsets[pair.stop]++];
        if (!passengerId) throw new Error("HiGHS exceeded stop demand.");
        assignments.push({ driverId: pair.driverId, passengerId, cost: pair.cost });
      }
    }
    assignments.sort((a, b) => asciiLess(a.passengerId, b.passengerId));
    const plan = planFor(assignments);
    if (!Number.isFinite(objective) || Math.abs(objective - plan.totalCost) > tolerance ||
        typeof lowerBound !== "number" || !Number.isFinite(lowerBound) ||
        lowerBound <= plan.totalCost - 1 + tolerance || lowerBound > plan.totalCost + tolerance) {
      return { kind: "unverified", modelStatus } as const;
    }
    return { kind: "optimal", method: "highs", modelStatus, plan, lowerBound } as const;
  } finally {
    model.dispose();
  }
}

export type SolveResult = ReturnType<typeof solveSharedPickup>;

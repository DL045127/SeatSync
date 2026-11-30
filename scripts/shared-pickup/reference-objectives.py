"""Generate test-only optimal objectives from the fictional seed stream.

Install ortools==9.14.6206 in an isolated Python environment. This script
does not load the application's matching implementation or benchmark results.
"""
import argparse
import concurrent.futures
import json
import sys

import ortools
from ortools.graph.python import linear_sum_assignment
from ortools.sat.python import cp_model

VERSION = "9.14.6206"


def distinct_objective(data, costs, penalty):
    """Give every rider a real seat slot or a private unmatched slot."""
    solver = linear_sum_assignment.SimpleLinearSumAssignment()
    seats = [d["id"] for d in data["drivers"] for _ in range(d["seatCapacity"])]
    stops = [stop["id"] for stop in data["stops"]]
    # The independent library requires a square assignment. Dummy riders
    # cover any leftover real or unmatched slots at zero cost.
    width = len(seats) + len(stops)
    for rider, stop in enumerate(stops):
        solver.add_arc_with_cost(rider, len(seats) + rider, penalty)
        for seat, driver in enumerate(seats):
            if (driver, stop) in costs:
                solver.add_arc_with_cost(rider, seat, costs[driver, stop])
    for dummy in range(len(stops), width):
        for seat in range(width):
            solver.add_arc_with_cost(dummy, seat, 0)
    if solver.solve() != solver.OPTIMAL:
        raise RuntimeError("Seat-slot assignment did not establish an optimum")
    matched = sum(solver.right_mate(rider) < len(seats) for rider in range(len(stops)))
    return matched, solver.optimal_cost() - (len(stops) - matched) * penalty


def shared_objective(data, costs, penalty):
    """Prove a single lexicographic objective using reified seat counts."""
    model = cp_model.CpModel()
    seats = {d["id"]: d["seatCapacity"] for d in data["drivers"]}
    demand = {s["id"]: len(s["passengerIds"]) for s in data["stops"]}
    by_car = {i: [] for i in seats}
    by_stop = {i: [] for i in demand}
    pairs = []
    for (driver, stop), cost in costs.items():
        capacity = min(seats[driver], demand[stop])
        if capacity == 0:
            continue
        assigned = model.new_int_var(0, capacity, "assigned")
        visited = model.new_bool_var("visited")
        model.add(assigned == 0).only_enforce_if(~visited)
        model.add(assigned >= 1).only_enforce_if(visited)
        by_car[driver].append(assigned)
        by_stop[stop].append(assigned)
        pairs.append((assigned, visited, cost))
    for driver, counts in by_car.items():
        model.add(sum(counts) <= seats[driver])
    for stop, counts in by_stop.items():
        model.add(sum(counts) <= demand[stop])
    matched = sum(assigned for assigned, _, _ in pairs)
    total = sum(visited * cost for _, visited, cost in pairs)
    model.maximize(matched * penalty - total)
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 2
    solver.parameters.max_time_in_seconds = 180
    if solver.solve(model) != cp_model.OPTIMAL:
        raise RuntimeError("CP-SAT did not establish an optimum")
    return solver.value(matched), solver.value(total)


def shared_origin_objective(data, costs):
    """Each three-seat car needs a singleton from a split pair."""
    drivers = data["drivers"]
    stops = data["stops"]
    if (sorted(d["seatCapacity"] for d in drivers) != [2] * 10 + [3] * 10
            or len(stops) != 25 or any(len(s["passengerIds"]) != 2 for s in stops)):
        raise RuntimeError("Shared-origin fixture must have ten two-seat and ten three-seat cars and 25 pairs")
    prices = []
    for stop in stops:
        options = {costs.get((d["id"], stop["id"])) for d in drivers}
        if len(options) != 1 or None in options:
            raise RuntimeError("Every car must have the same eligible price at each shared-origin stop")
        prices.append(options.pop())
    # Five split stops supply ten singletons. Give one whole pair to
    # every car and one singleton to every three-seat car.
    return 50, sum(prices) + sum(sorted(prices)[:5])


def solve(row):
    data = row["input"]
    costs = {(edge["driverId"], edge["stopId"]): edge["cost"] for edge in data["edges"]}
    # One more seat outweighs every possible combination of stop charges.
    penalty = sum(costs.values()) + 1
    try:
        if row["family"] == "shared-origin":
            matched, cost = shared_origin_objective(data, costs)
        elif all(len(stop["passengerIds"]) == 1 for stop in data["stops"]):
            matched, cost = distinct_objective(data, costs, penalty)
        else:
            matched, cost = shared_objective(data, costs, penalty)
    except RuntimeError as err:
        raise RuntimeError(f'{row["family"]} seed {row["seed"]}: {err}') from err
    return {**{k: row[k] for k in ("family", "seed", "digest")},
            "matchedCount": matched, "totalCost": cost}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()
    if ortools.__version__ != VERSION:
        raise RuntimeError(f"Use OR-Tools {VERSION}, found {ortools.__version__}")
    with concurrent.futures.ProcessPoolExecutor(max_workers=args.jobs) as executor:
        for objective in executor.map(solve, map(json.loads, sys.stdin)):
            print(json.dumps(objective, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    main()

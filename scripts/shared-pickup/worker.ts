import { parentPort } from "node:worker_threads";
import loadHighs from "highs";
import { solveSharedPickup, type SharedPickupInput } from "./solve.ts";

if (!parentPort) throw new Error("Expected a solver worker.");
const port = parentPort;
const highs = await loadHighs();
const version = highs.raw.version();
port.on("message", ({ input, deadline }: { input: SharedPickupInput; deadline: number }) => {
  port.postMessage({ result: solveSharedPickup(highs, input, deadline), version });
});

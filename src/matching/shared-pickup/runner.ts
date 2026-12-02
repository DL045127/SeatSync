import { Worker } from "node:worker_threads";
import { resolve } from "node:path";
import type { HighsVersion } from "highs";
import type { SharedPickupInput, SolveResult } from "./solve.ts";

type Reply = { result: SolveResult; version: HighsVersion };
type Attempt =
  | { admitted: false; reason: "same-trip" | "queue-full" | "deadline" }
  | { admitted: true; ms: number; worker: "cold" | "warm" | "queued";
      cancelled: boolean; reply: Reply | { result: { kind: "timeout" } | { kind: "error"; message: string } } };

interface Job {
  trip: string;
  input: SharedPickupInput;
  start: number;
  deadline: number;
  resolve: (attempt: Attempt) => void;
  timer: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  cancel: () => void;
}

export function matchingDeadline(start: number, previewDeadline: number): number {
  return Math.min(start + 3_000, previewDeadline - 1_000);
}

export class SharedPickupRunner {
  private worker?: Worker;
  private stopping?: Promise<number>;
  private active?: Job;
  private queue: Job[] = [];
  private closed = false;

  submit(trip: string, input: SharedPickupInput, previewDeadline: number, signal?: AbortSignal,
    matchingStartedAt = performance.now()): Promise<Attempt> {
    if (this.closed) throw new Error("Solver runner is closed.");
    const start = performance.now();
    const deadline = matchingDeadline(matchingStartedAt, previewDeadline);
    if (deadline - start < 1 || signal?.aborted) return Promise.resolve({ admitted: false, reason: "deadline" });
    if (this.active?.trip === trip || this.queue.some(job => job.trip === trip)) {
      return Promise.resolve({ admitted: false, reason: "same-trip" });
    }
    if (this.queue.length >= 2) return Promise.resolve({ admitted: false, reason: "queue-full" });

    return new Promise(resolve => {
      const job: Job = { trip, input, start, deadline, resolve, signal, cancel: () => this.timeout(job),
        timer: setTimeout(() => this.timeout(job), Math.ceil(deadline - start)) };
      signal?.addEventListener("abort", job.cancel, { once: true });
      this.queue.push(job);
      this.runNext();
    });
  }

  private finish(job: Job, reply: Extract<Attempt, { admitted: true }>["reply"],
    worker: Extract<Attempt, { admitted: true }>["worker"], cancelled: boolean) {
    clearTimeout(job.timer);
    job.signal?.removeEventListener("abort", job.cancel);
    job.resolve({ admitted: true, ms: performance.now() - job.start, worker, cancelled, reply });
  }

  private timeout(job: Job) {
    if (this.active === job) {
      this.stopWorker();
      this.active = undefined;
      this.finish(job, { result: { kind: "timeout" } }, this.activeWorker, true);
    } else {
      this.queue = this.queue.filter(item => item !== job);
      this.finish(job, { result: { kind: "timeout" } }, "queued", false);
    }
    this.runNext();
  }

  private stopWorker() {
    if (!this.worker) return;
    const worker = this.worker;
    this.worker = undefined;
    this.stopping = worker.terminate();
    void this.stopping.finally(() => {
      this.stopping = undefined;
      this.runNext();
    });
  }

  private activeWorker: "cold" | "warm" = "cold";

  private runNext() {
    if (this.closed || this.active || this.stopping) return;
    const job = this.queue.shift();
    if (!job) return;
    if (performance.now() >= job.deadline) {
      this.finish(job, { result: { kind: "timeout" } }, "queued", false);
      this.runNext();
      return;
    }
    this.active = job;
    this.activeWorker = this.worker ? "warm" : "cold";
    if (!this.worker) {
      let worker: Worker;
      try {
        worker = new Worker(resolve(process.cwd(), "src/matching/shared-pickup/worker.ts"), { execArgv: [] });
      } catch {
        this.active = undefined;
        this.finish(job, { result: { kind: "error", message: "Could not start the solver worker." } }, "cold", false);
        this.runNext();
        return;
      }
      this.worker = worker;
      worker.on("message", (reply: Reply) => {
        const active = this.active;
        if (this.worker !== worker || !active) return;
        this.active = undefined;
        this.finish(active, performance.now() >= active.deadline ? { result: { kind: "timeout" } } : reply,
          this.activeWorker, false);
        this.runNext();
      });
      worker.on("error", error => {
        const message = error instanceof Error ? error.message : "Solver worker failed.";
        this.workerFailed(worker, message);
      });
      worker.on("exit", code => this.workerFailed(worker, `Worker exited with code ${code}.`));
      worker.unref();
    }
    this.worker.postMessage({ input: job.input, deadline: job.deadline });
  }

  private workerFailed(worker: Worker, message: string) {
    if (this.worker !== worker) return;
    this.stopWorker();
    const job = this.active;
    this.active = undefined;
    if (job) this.finish(job, { result: { kind: "error", message } }, this.activeWorker, false);
  }

  async close() {
    this.closed = true;
    const active = this.active;
    if (active) this.timeout(active);
    for (const job of this.queue) this.finish(job, { result: { kind: "timeout" } }, "queued", false);
    this.queue = [];
    this.stopWorker();
    await this.stopping;
  }
}

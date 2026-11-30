import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type Waypoint = { location: [number, number] };
export interface MatrixRequest {
  sources: Waypoint[];
  targets: Waypoint[];
}

export async function startMatrixStub(respond: (res: ServerResponse, body: MatrixRequest) => void) {
  const calls: { method?: string; url?: string; type?: string; body: MatrixRequest }[] = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    calls.push({ method: req.method, url: req.url, type: req.headers["content-type"], body });
    respond(res, body);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/routematrix`,
    calls,
    respondWith(fn: typeof respond) { respond = fn; },
    async close() {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

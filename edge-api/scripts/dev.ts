import { serve } from "@hono/node-server";
import { Server } from "node:http";
import { parseArgs } from "node:util";
import { getPlatformProxy } from "wrangler";
import worker from "../src/index";

const { values } = parseArgs({ options: { port: { type: "string", default: "8787" } } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Set --port to an integer from 1 to 65535.");

// Use the native Node fetch for outbound TLS while keeping Wrangler's local D1 and dev variables.
const platform = await getPlatformProxy<Parameters<typeof worker.fetch>[1]>({ remoteBindings: false });
const server = serve({
  hostname: "127.0.0.1",
  port,
  fetch: request => worker.fetch(request, platform.env, platform.ctx),
}, address => console.log(`Kortexa Edge API listening at http://127.0.0.1:${address.port}`));

server.once("error", error => {
  console.error(error.message);
  process.exitCode = 1;
  void platform.dispose();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => { void platform.dispose(); });
    if (server instanceof Server) server.closeAllConnections();
  });
}

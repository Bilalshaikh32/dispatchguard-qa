import { test as base, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";

const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

type Ledger = {
  sku: string; capacity: number; available: number; held: number; dispatched: number;
  discrepancy: number; order_count: number; event_count: number;
};

export const test = base.extend<{
  warehouse: { url: string; reconcile: (label: string) => Promise<Ledger> };
}>({
  warehouse: async ({}, use, testInfo) => {
    const path = testInfo.outputPath("synthetic.sqlite");
    await mkdir(dirname(path), { recursive: true });
    const server = spawn(python, ["-u", "-m", "dispatchguard.server", "--port", "0", "--db", path]);
    let log = "";
    server.stdout.on("data", (chunk) => { log += chunk.toString(); });
    server.stderr.on("data", (chunk) => { log += chunk.toString(); });
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Warehouse did not start: " + log)), 8_000);
        function finish(error?: Error, value?: string) {
          clearTimeout(timer);
          server.stdout.off("data", ready);
          server.off("exit", exit);
          server.off("error", finish);
          if (error) reject(error);
          else resolve(value!);
        }
        function ready() {
          const match = log.match(/DispatchGuard at (http:\/\/127\.0\.0\.1:\d+)/);
          if (match) finish(undefined, match[1]);
        }
        function exit(code: number | null) { finish(new Error("Warehouse exited " + code + ": " + log)); }
        server.stdout.on("data", ready);
        server.once("exit", exit);
        server.once("error", finish);
      });
      await use({
        url,
        reconcile: async (label) => {
          const output = execFileSync(python, ["tests/inspect_db.py", path], { encoding: "utf8" });
          await testInfo.attach(label + "-sql.json", { body: output, contentType: "application/json" });
          const rows: Ledger[] = JSON.parse(output);
          expect(rows).toHaveLength(1);
          return rows[0];
        },
      });
    } finally {
      if (server.pid && server.exitCode === null && server.signalCode === null) {
        const exited = once(server, "exit");
        server.kill();
        await exited;
      }
      await testInfo.attach("warehouse-server.log", { body: log, contentType: "text/plain" });
      await rm(path, { force: true });
    }
  },
});
export { expect };

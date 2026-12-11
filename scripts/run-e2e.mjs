// Direct child processes (no shell) avoid platform-specific process-tree
// cleanup issues. Never use the developer's actual vision key in browser tests.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const url = "http://127.0.0.1:3100";
async function responding() {
  try { await fetch(url, { signal: AbortSignal.timeout(1000) }); return true; }
  catch { return false; }
}
if (await responding()) throw new Error("Port 3100 is already in use; stop the other service before running browser tests.");
const server = spawn(process.execPath, ["--import", "./scripts/e2e-sarvam.mjs", "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3100"], {
  env: { ...process.env, SARVAM_API_KEY: "playwright-mock-only" }, stdio: ["ignore", "inherit", "inherit"],
});
let runner;
function stop() { runner?.kill(); server.kill(); }
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
try {
  for (let i = 0; !(await responding()); i++) {
    if (server.exitCode !== null || i >= 60) throw new Error("Isolated test server failed to start");
    await delay(500);
  }
  runner = spawn(process.execPath, ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)], {
    stdio: "inherit", env: { ...process.env, SARVAM_API_KEY: "playwright-mock-only" },
  });
  const [code] = await once(runner, "exit");
  process.exitCode = code ?? 1;
} finally {
  if (server.exitCode === null) server.kill();
}

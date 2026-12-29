import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const rawArgs = process.argv.slice(2);
let defaultPort = "3000";
const forwardedArgs = [];

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === "--default-port" && rawArgs[i + 1]) {
    defaultPort = rawArgs[i + 1];
    i += 1;
    continue;
  }
  if (arg.startsWith("--default-port=")) {
    defaultPort = arg.slice("--default-port=".length);
    continue;
  }
  // pnpm forwards "--" literally to npm scripts, which causes `next start` to
  // treat subsequent flags like `-H` as a positional project directory.
  if (arg === "--") {
    continue;
  }
  forwardedArgs.push(arg);
}

const hasPortFlag = forwardedArgs.some(
  (arg) =>
    arg === "-p" ||
    arg === "--port" ||
    arg.startsWith("-p=") ||
    arg.startsWith("--port="),
);

if (!hasPortFlag) {
  forwardedArgs.push("--port", process.env.PORT || defaultPort);
}

const appRequire = createRequire(path.join(process.cwd(), "package.json"));
const nextBin = appRequire.resolve("next/dist/bin/next");

const child = spawn(process.execPath, [nextBin, "start", ...forwardedArgs], {
  stdio: "inherit",
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.killed) {
      child.kill(signal);
    }
  });
}

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});

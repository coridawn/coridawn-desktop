/**
 * Local scheduler for development: calls the runner every minute with the
 * shared secret. Production uses QStash instead (registerQstashSchedule).
 *
 * Usage: JOB_RUNNER_SECRET=... node apps/app/scripts/jobs-runner.mjs
 */
const url = process.env.JOB_RUNNER_URL ?? "http://localhost:3000/api/jobs/run";
const secret = process.env.JOB_RUNNER_SECRET;

if (!secret) {
  process.stderr.write(
    "JOB_RUNNER_SECRET is not set; the runner would refuse every call.\n",
  );
  process.exit(1);
}

async function tick() {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    });
    const body = await response.text();
    process.stdout.write(
      `${new Date().toISOString()} ${response.status} ${body}\n`,
    );
  } catch (error) {
    process.stderr.write(
      `${new Date().toISOString()} runner error: ${String(error)}\n`,
    );
  }
}

await tick();
setInterval(tick, 60_000);

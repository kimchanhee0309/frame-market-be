import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
process.chdir(projectRoot);

const resultsDir = join(projectRoot, "perf", "results");
mkdirSync(resultsDir, { recursive: true });

const session = new Date().toISOString().replace(/[:.]/g, "-");
const prefix = `baseline-${session}`;

const RATE = 20;
const WARMUP_SECONDS = 10;
const MEASUREMENT_SECONDS = 30;

const conditions = [
  { endpoint: "list", workload: "hot" },
  { endpoint: "detail", workload: "hot" },
  { endpoint: "list", workload: "mixed" },
  { endpoint: "detail", workload: "mixed" },
];

const environment = {
  recordedAt: new Date().toISOString(),
  commit: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  nodeVersion: process.version,
  k6Version: execFileSync("k6", ["version"], {
    encoding: "utf8",
  }).trim(),
  os: `${os.platform()} ${os.release()}`,
  cpu: os.cpus()[0]?.model,
  logicalCores: os.cpus().length,
  memoryGiB: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
  dataset: "frame-read-v1",
  target: "http://127.0.0.1:4100",
  rate: RATE,
  warmupSeconds: WARMUP_SECONDS,
  measurementSeconds: MEASUREMENT_SECONDS,
  conditions,
};

writeFileSync(
  join(resultsDir, `${prefix}-environment.json`),
  JSON.stringify(environment, null, 2),
);

function runK6(endpoint, workload, seconds, runName) {
  execFileSync(
    "k6",
    [
      "run",
      "-e",
      `ENDPOINT=${endpoint}`,
      "-e",
      `WORKLOAD=${workload}`,
      "-e",
      `RATE=${RATE}`,
      "-e",
      `SECONDS=${seconds}`,
      "-e",
      `RUN_NAME=${runName}`,
      "perf/frame-read.js",
    ],
    {
      stdio: "inherit",
    },
  );
}

const results = [];

for (let round = 1; round <= 3; round += 1) {
  for (const { endpoint, workload } of conditions) {
    console.log(`\n[${round}/3] ${endpoint}/${workload} 워밍업`);

    runK6(
      endpoint,
      workload,
      WARMUP_SECONDS,
      `${prefix}-${endpoint}-${workload}-warmup-${round}`,
    );

    const runName = `${prefix}-${endpoint}-${workload}-${round}`;

    console.log(`\n[${round}/3] ${endpoint}/${workload} 본측정`);

    runK6(endpoint, workload, MEASUREMENT_SECONDS, runName);

    const { report } = JSON.parse(
      readFileSync(join(resultsDir, `${runName}.json`), "utf8"),
    );

    if (
      report.httpFailureRate !== 0 ||
      report.checkPassRate !== 1 ||
      report.droppedIterations !== 0 ||
      report.requestCount <= 0 ||
      !Number.isFinite(report.p95Ms)
    ) {
      throw new Error(
        `${runName}: 결과를 확인해주세요. 기준선 수집을 중단합니다.`,
      );
    }

    results.push({
      ...report,
      round,
    });
  }
}

writeFileSync(
  join(resultsDir, `${prefix}-runs.json`),
  JSON.stringify({ environment, results }, null, 2),
);

console.table(
  results.map((result) => ({
    endpoint: result.endpoint,
    workload: result.workload,
    round: result.round,
    requests: result.requestCount,
    p50Ms: result.p50Ms.toFixed(3),
    p95Ms: result.p95Ms.toFixed(3),
    p99Ms: result.p99Ms.toFixed(3),
    rps: result.actualRps.toFixed(2),
    failureRate: result.httpFailureRate,
    dropped: result.droppedIterations,
  })),
);

console.log(`결과 파일: perf/results/${prefix}-runs.json`);

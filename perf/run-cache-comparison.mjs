import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
process.chdir(projectRoot);

const [mode, roundText] = process.argv.slice(2);
const round = Number(roundText);

if (
  !["off", "on"].includes(mode) ||
  !Number.isInteger(round) ||
  round < 1 ||
  round > 3
) {
  throw new Error("사용법: node perf/run-cache-comparison.mjs off|on 1|2|3");
}

const expectedEnabled = mode === "on";
const target = "http://127.0.0.1:4100";

const RATE = 20;
const WARMUP_SECONDS = 10;
const MEASUREMENT_SECONDS = 30;

const conditions = [
  { endpoint: "list", workload: "hot" },
  { endpoint: "detail", workload: "hot" },
  { endpoint: "list", workload: "mixed" },
  { endpoint: "detail", workload: "mixed" },
];

const counterNames = [
  "requests",
  "hits",
  "misses",
  "bypasses",
  "readErrors",
  "writeErrors",
  "invalidEntries",
  "dbLoads",
];

const resultsDir = join(projectRoot, "perf", "results");
mkdirSync(resultsDir, { recursive: true });

const session = new Date().toISOString().replace(/[:.]/g, "-");
const prefix = `cache-${mode}-r${round}-${session}`;

function jsFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) return jsFiles(path);

    return entry.isFile() && entry.name.endsWith(".js") ? [path] : [];
  });
}

function codeFingerprint() {
  const files = [
    ...jsFiles(join(projectRoot, "dist")),
    join(projectRoot, "perf", "frame-read.js"),
    fileURLToPath(import.meta.url),
    join(projectRoot, "package-lock.json"),
  ].sort();

  const hash = createHash("sha256");

  for (const file of files) {
    hash.update(relative(projectRoot, file));
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }

  return hash.digest("hex");
}

async function readStats() {
  const response = await fetch(`${target}/__perf/cache-stats`, {
    signal: AbortSignal.timeout(5_000),
  });

  if (!response.ok) {
    throw new Error(`캐시 통계 조회 실패: HTTP ${response.status}`);
  }

  const stats = await response.json();

  if (stats.enabled !== expectedEnabled) {
    throw new Error(
      `요청한 모드는 ${mode}인데 서버의 enabled는 ${stats.enabled}입니다. ` +
        ".env.perf 수정 후 성능 측정 서버를 재시작해주세요.",
    );
  }

  if (stats.ttlSeconds !== 60) {
    throw new Error("이번 비교에서는 CACHE_TTL_SECONDS=60을 유지해주세요.");
  }

  if (expectedEnabled && stats.redisReady !== true) {
    throw new Error("Redis가 준비되지 않았습니다. 연결 상태를 확인해주세요.");
  }

  for (const name of counterNames) {
    const value = stats.counters?.[name];

    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`캐시 통계 값이 올바르지 않습니다: ${name}`);
    }
  }

  return stats;
}

function counterDelta(before, after) {
  return Object.fromEntries(
    counterNames.map((name) => [
      name,
      after.counters[name] - before.counters[name],
    ]),
  );
}

function resetPerformanceCacheGeneration() {
  // 전용 성능 측정 Redis에서 frames 캐시의 버전 키만 제거합니다.
  // 이전 세대의 데이터 키는 TTL에 따라 만료됩니다.
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      "compose.perf.yaml",
      "exec",
      "-T",
      "redis-perf",
      "redis-cli",
      "DEL",
      "frame-market:perf:v1:frames:version",
    ],
    { stdio: "inherit" },
  );
}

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
    { stdio: "inherit" },
  );
}

// 잘못된 모드나 준비되지 않은 서버에서는 측정을 시작하지 않습니다.
await readStats();

const environment = {
  recordedAt: new Date().toISOString(),
  cacheMode: mode,
  round,
  codeFingerprint: codeFingerprint(),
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
  target,
  rate: RATE,
  warmupSeconds: WARMUP_SECONDS,
  measurementSeconds: MEASUREMENT_SECONDS,
  ttlSeconds: 60,
  conditions,
};

const results = [];
const aggregatePath = join(resultsDir, `${prefix}-runs.json`);

writeFileSync(aggregatePath, JSON.stringify({ environment, results }, null, 2));

for (const { endpoint, workload } of conditions) {
  // ON 측정은 조건마다 새 캐시 세대에서 워밍업합니다.
  if (expectedEnabled) {
    resetPerformanceCacheGeneration();
  }

  console.log(`\n[${mode}/회차 ${round}] ${endpoint}/${workload} 워밍업`);

  runK6(
    endpoint,
    workload,
    WARMUP_SECONDS,
    `${prefix}-${endpoint}-${workload}-warmup`,
  );

  const before = await readStats();
  const runName = `${prefix}-${endpoint}-${workload}`;

  console.log(`\n[${mode}/회차 ${round}] ${endpoint}/${workload} 본측정`);

  runK6(endpoint, workload, MEASUREMENT_SECONDS, runName);

  const after = await readStats();
  const delta = counterDelta(before, after);

  const resultPath = join(resultsDir, `${runName}.json`);
  const rawResult = JSON.parse(readFileSync(resultPath, "utf8"));
  const { report } = rawResult;

  const validReport =
    report.httpFailureRate === 0 &&
    report.checkPassRate === 1 &&
    report.droppedIterations === 0 &&
    report.requestCount > 0 &&
    [report.p50Ms, report.p95Ms, report.p99Ms].every(Number.isFinite);

  const validCounters =
    Object.values(delta).every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    ) &&
    delta.requests === report.requestCount &&
    delta.readErrors === 0 &&
    delta.writeErrors === 0 &&
    delta.invalidEntries === 0;

  const validMode = expectedEnabled
    ? delta.bypasses === 0
    : delta.hits === 0 &&
      delta.misses === 0 &&
      delta.bypasses === delta.requests &&
      delta.dbLoads === delta.requests;

  const measurement = {
    cacheMode: mode,
    round,
    valid: validReport && validCounters && validMode,
    before,
    after,
    delta,
    hitRate:
      expectedEnabled && delta.requests > 0
        ? delta.hits / delta.requests
        : null,
    dbLoadRate: delta.requests > 0 ? delta.dbLoads / delta.requests : null,
  };

  // 실패한 측정도 확인할 수 있도록 검증 결과와 통계를 먼저 저장합니다.
  writeFileSync(
    resultPath,
    JSON.stringify({ ...rawResult, measurement }, null, 2),
  );

  results.push({ ...report, measurement });

  writeFileSync(
    aggregatePath,
    JSON.stringify({ environment, results }, null, 2),
  );

  if (!measurement.valid) {
    throw new Error(
      `${runName}: 측정 조건을 만족하지 못했습니다. ` +
        "저장된 report와 measurement를 확인해주세요.",
    );
  }
}

console.table(
  results.map(({ measurement, ...report }) => ({
    mode,
    round,
    endpoint: report.endpoint,
    workload: report.workload,
    requests: report.requestCount,
    p50Ms: report.p50Ms.toFixed(3),
    p95Ms: report.p95Ms.toFixed(3),
    p99Ms: report.p99Ms.toFixed(3),
    hitPercent:
      measurement.hitRate === null
        ? "-"
        : (measurement.hitRate * 100).toFixed(2),
    dbLoads: measurement.delta.dbLoads,
    dbLoadPercent: (measurement.dbLoadRate * 100).toFixed(2),
  })),
);

console.log(`결과 파일: perf/results/${prefix}-runs.json`);

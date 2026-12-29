import http from "k6/http";
import { check } from "k6";
import exec from "k6/execution";

const endpoint = __ENV.ENDPOINT ?? "list";
const workload = __ENV.WORKLOAD ?? "hot";
const rate = Number(__ENV.RATE ?? "20");
const seconds = Number(__ENV.SECONDS ?? "30");

const runName = __ENV.RUN_NAME ?? `${endpoint}-${workload}-${Date.now()}`;

if (!["list", "detail"].includes(endpoint)) {
  throw new Error("ENDPOINT는 list 또는 detail이어야 합니다.");
}

if (!["hot", "mixed"].includes(workload)) {
  throw new Error("WORKLOAD는 hot 또는 mixed이어야 합니다.");
}

if (!Number.isInteger(rate) || rate < 1 || rate > 200) {
  throw new Error("RATE는 1~200 사이의 정수여야 합니다.");
}

if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) {
  throw new Error("SECONDS는 5~120 사이의 정수여야 합니다.");
}

if (!/^[a-zA-Z0-9_-]+$/.test(runName)) {
  throw new Error(
    "RUN_NAME에는 영문, 숫자, 밑줄, 하이픈만 사용할 수 있습니다.",
  );
}

export const options = {
  scenarios: {
    reads: {
      executor: "constant-arrival-rate",
      rate,
      timeUnit: "1s",
      duration: `${seconds}s`,
      preAllocatedVUs: 10,
      maxVUs: 10,
      gracefulStop: "10s",
    },
  },
  thresholds: {
    http_req_failed: ["rate==0"],
    checks: ["rate==1"],
    dropped_iterations: ["count==0"],
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
};

function frameId(index) {
  return `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

export default function () {
  const iteration = exec.scenario.iterationInTest;

  const page = workload === "hot" ? 1 : (iteration % 20) + 1;
  const detailIndex = workload === "hot" ? 1 : (iteration % 100) + 1;
  const detailId = frameId(detailIndex);

  const path =
    endpoint === "list"
      ? `/api/frames?page=${page}&limit=12`
      : `/api/frames/${detailId}`;

  const response = http.get(`http://127.0.0.1:4100${path}`, {
    timeout: "5s",
    redirects: 0,
    tags: {
      endpoint,
      workload,
    },
  });

  let body = null;

  try {
    body = response.json();
  } catch {
    body = null;
  }

  check(response, {
    "HTTP 200": (res) => res.status === 200,
    "expected payload": () => {
      if (endpoint === "detail") {
        return (
          body?.item?.id === detailId &&
          body.item.title ===
            `성능 측정 프레임 ${String(detailIndex).padStart(5, "0")}`
        );
      }

      const firstIndex = 10_000 - (page - 1) * 12;

      return (
        Array.isArray(body?.items) &&
        body.items.length === 12 &&
        body.items.every(
          (frame, index) => frame.id === frameId(firstIndex - index),
        ) &&
        body.pagination?.page === page &&
        body.pagination?.limit === 12 &&
        body.pagination?.hasNext === true
      );
    },
  });
}

export function handleSummary(data) {
  const metrics = data.metrics;
  const timings = metrics.http_req_duration?.values ?? {};

  const report = {
    runName,
    recordedAt: new Date().toISOString(),
    dataset: "frame-read-v1",
    endpoint,
    workload,
    configuredRps: rate,
    configuredSeconds: seconds,
    requestCount: metrics.http_reqs?.values.count ?? 0,
    actualRps: metrics.http_reqs?.values.rate ?? null,
    avgMs: timings.avg ?? null,
    p50Ms: timings.med ?? null,
    p95Ms: timings["p(95)"] ?? null,
    p99Ms: timings["p(99)"] ?? null,
    httpFailureRate: metrics.http_req_failed?.values.rate ?? null,
    checkPassRate: metrics.checks?.values.rate ?? null,
    droppedIterations: metrics.dropped_iterations?.values.count ?? 0,
  };

  return {
    stdout: `${JSON.stringify(report, null, 2)}\n`,
    [`perf/results/${runName}.json`]: JSON.stringify(
      { report, raw: data },
      null,
      2,
    ),
  };
}

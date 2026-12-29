import "./env.js";

const { default: app } = await import("../app.js");
const { env } = await import("../config/env.js");
const { getCacheStats } = await import("../lib/cache.js");
const { redisClient } = await import("../lib/redis.js");

app.get("/__perf/cache-stats", (req, res) => {
  const allowedAddresses = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

  if (!allowedAddresses.includes(req.socket.remoteAddress ?? "")) {
    res.sendStatus(403);
    return;
  }

  res.json({
    enabled: env.cacheEnabled,
    redisReady: redisClient?.isReady ?? false,
    ttlSeconds: env.cacheTtlSeconds,
    counters: getCacheStats(),
  });
});

await import("../server.js");

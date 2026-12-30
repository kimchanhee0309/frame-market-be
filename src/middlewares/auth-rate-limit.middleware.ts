import { createHmac } from "node:crypto";

import type { RequestHandler } from "express";

import ipaddr from "ipaddr.js";

import { authLimitSecret, authPrefix, authRedis } from "../lib/auth-redis.ts";

import { emailSchema } from "../schemas/auth.schema.ts";

const windowMs = 60_000;

const limits = {
  signupIp: 5,
  loginIp: 20,
  loginEmail: 5,
};

const script = `
  local window = tonumber(ARGV[1])

  for i, key in ipairs(KEYS) do
    local count = redis.call("INCR", key)
    local ttl = redis.call("PTTL", key)

    if ttl < 0 then
      redis.call("PEXPIRE", key, window)
      ttl = window
    end

    if count > tonumber(ARGV[i + 1]) then
      return math.max(1, math.ceil(ttl / 1000))
    end
  end

  return 0
`;

function keyFor(scope: string, value: string) {
  const hash = createHmac("sha256", authLimitSecret)
    .update(`${scope}:${value}`)
    .digest("hex");

  return `${authPrefix}:${scope}:${hash}`;
}

function ipGroup(ip: string) {
  const bytes = ipaddr.process(ip).toByteArray();

  return bytes.length === 4
    ? bytes.join(".")
    : Buffer.from(bytes.slice(0, 8)).toString("hex");
}

function limitAuth(action: "signup" | "login"): RequestHandler {
  return async (req, res, next) => {
    let wait: number;

    try {
      if (!authRedis.isReady || !req.ip) {
        throw new Error("NOT_READY");
      }

      const keys = [keyFor(`${action}:ip`, ipGroup(req.ip))];

      const max = action === "signup" ? limits.signupIp : limits.loginIp;

      const args = [String(windowMs), String(max)];

      if (action === "login") {
        const email = emailSchema.safeParse(req.body?.email);

        if (email.success) {
          keys.push(keyFor("login:email", email.data));

          args.push(String(limits.loginEmail));
        }
      }

      const result = await authRedis.eval(script, {
        keys,
        arguments: args,
      });

      if (
        typeof result !== "number" ||
        !Number.isSafeInteger(result) ||
        result < 0
      ) {
        throw new Error("INVALID_REPLY");
      }

      wait = result;
    } catch {
      res
        .set("Retry-After", "3")
        .status(503)
        .json({
          error: {
            code: "AUTH_RATE_LIMIT_UNAVAILABLE",
            message: "잠시 후 다시 시도해주세요.",
            retryAfterSeconds: 3,
          },
        });

      return;
    }

    if (wait > 0) {
      res
        .set("Retry-After", String(wait))
        .status(429)
        .json({
          error: {
            code: "AUTH_RATE_LIMITED",
            message: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.",
            retryAfterSeconds: wait,
          },
        });

      return;
    }

    next();
  };
}

export const limitSignup = limitAuth("signup");

export const limitLogin = limitAuth("login");

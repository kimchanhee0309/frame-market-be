import { resolve } from "node:path";
import { config } from "dotenv";

const result = config({
  path: resolve(process.cwd(), ".env.test"),
  override: true,
  quiet: true,
});

if (result.error) {
  throw new Error(".env.test 파일을 읽을 수 없습니다.");
}

if (result.parsed?.NODE_ENV !== "test") {
  throw new Error(".env.test의 NODE_ENV는 test여야 합니다.");
}

const databaseUrl = result.parsed?.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(".env.test에 DATABASE_URL이 필요합니다.");
}

const database = new URL(databaseUrl);

const isTestDatabase =
  ["postgresql:", "postgres:"].includes(database.protocol) &&
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
  database.port === "25432" &&
  database.pathname === "/frame_market_test" &&
  database.username === "frame_market_test";

if (!isTestDatabase) {
  throw new Error(
    "테스트 DB 연결 정보를 확인해주세요. " +
      "로컬 25432 포트의 frame_market_test DB만 허용합니다.",
  );
}

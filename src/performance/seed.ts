import "./env.js";

import { FrameStatus } from "../generated/prisma/enums.js";

const { prisma } = await import("../lib/prisma.js");

const CREATOR_COUNT = 100;
const PUBLISHED_COUNT = 10_000;
const DRAFT_COUNT = 1_000;
const TOTAL_COUNT = 12_000;
const BATCH_SIZE = 500;

function makeId(prefix: string, index: number): string {
  return `${prefix}-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

async function main() {
  await prisma.$transaction(
    async (tx) => {
      // 검증된 성능 측정용 DB의 데이터만 초기화합니다.
      await tx.frame.deleteMany();
      await tx.user.deleteMany();

      const fixedDate = new Date("2026-01-01T00:00:00.000Z");

      await tx.user.createMany({
        data: Array.from({ length: CREATOR_COUNT }, (_, offset) => {
          const index = offset + 1;

          return {
            id: makeId("20000000", index),
            email: `perf-creator-${index}@example.com`,
            displayName: `성능 측정 제작자 ${index}`,
            createdAt: fixedDate,
            updatedAt: fixedDate,
          };
        }),
      });

      for (let start = 1; start <= TOTAL_COUNT; start += BATCH_SIZE) {
        const batchLength = Math.min(BATCH_SIZE, TOTAL_COUNT - start + 1);

        const data = Array.from({ length: batchLength }, (_, offset) => {
          const index = start + offset;
          const creatorIndex = ((index - 1) % CREATOR_COUNT) + 1;
          const createdAt = new Date(fixedDate.getTime() + index * 1000);

          const status =
            index <= PUBLISHED_COUNT
              ? FrameStatus.PUBLISHED
              : index <= PUBLISHED_COUNT + DRAFT_COUNT
                ? FrameStatus.DRAFT
                : FrameStatus.ARCHIVED;

          return {
            id: makeId("10000000", index),
            title: `성능 측정 프레임 ${String(index).padStart(5, "0")}`,
            description: "네 컷 사진을 위한 성능 측정용 프레임입니다. ".repeat(
              10,
            ),
            price: 1000 + (index % 5) * 500,
            status,
            backgroundColor: "#ffffff",
            previewImageUrl: null,
            creatorId: makeId("20000000", creatorIndex),
            createdAt,
            updatedAt: createdAt,
          };
        });

        await tx.frame.createMany({ data });
      }
    },
    {
      timeout: 120_000,
    },
  );

  const counts = await prisma.frame.groupBy({
    by: ["status"],
    _count: {
      _all: true,
    },
  });

  console.log("데이터 세트: frame-read-v1");
  console.log("제작자 수:", await prisma.user.count());

  console.table(
    counts.map((row) => ({
      status: row.status,
      count: row._count._all,
    })),
  );
}

main()
  .catch((error) => {
    console.error("성능 측정 데이터 생성 실패:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

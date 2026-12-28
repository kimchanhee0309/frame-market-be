import { FrameStatus } from "../generated/prisma/enums.js";
import { prisma } from "../lib/prisma.js";

async function main() {
  const creator = await prisma.user.upsert({
    where: {
      email: "creator@example.com",
    },
    update: {},
    create: {
      email: "creator@example.com",
      displayName: "Frame Market",
    },
  });

  const frames = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      title: "클래식 화이트",
      description: "흰 배경으로 사진을 돋보이게 하는 세로 네 컷 프레임입니다.",
      price: 1000,
      backgroundColor: "#ffffff",
      status: FrameStatus.PUBLISHED,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "소프트 크림",
      description: "따뜻한 크림색 배경의 세로 네 컷 프레임입니다.",
      price: 1500,
      backgroundColor: "#fff4df",
      status: FrameStatus.PUBLISHED,
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      title: "공개 전 테스트 상품",
      description: "비공개 상품 조회 차단을 확인하기 위한 데이터입니다.",
      price: 2000,
      backgroundColor: "#eeeeee",
      status: FrameStatus.DRAFT,
    },
  ];

  for (const frame of frames) {
    await prisma.frame.upsert({
      where: {
        id: frame.id,
      },
      update: {},
      create: {
        ...frame,
        creatorId: creator.id,
      },
    });
  }

  console.log("샘플 데이터 준비 완료: 공개 상품 2개, 비공개 상품 1개");
}

main()
  .catch((error) => {
    console.error("샘플 데이터 생성 실패:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

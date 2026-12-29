# Frame Market Backend

사용자가 만든 프레임을 다른 사용자가 선택하고 구매하는 마켓플레이스의 백엔드입니다.
현재 공개 상품 목록·상세 조회 API와 Redis 캐싱을 구현했습니다.

## 기술 스택

- Node.js / TypeScript / Express
- PostgreSQL / Prisma
- Redis
- Jest / Supertest
- k6 / Docker Compose

## 상품 조회 API

| Method | 경로 | 설명 |
|---|---|---|
| GET | `/api/frames?page=1&limit=12` | 공개 상품 목록과 페이지네이션 조회 |
| GET | `/api/frames/:id` | 공개 상품 상세 조회 |

작성 중이거나 판매 종료된 상품은 공개 조회 대상에서 제외합니다.
잘못된 입력은 400, 조회할 수 없는 상품 상세는 404를 반환합니다.

## Redis 캐싱

### 도입 목적

반복되는 상품 목록·상세 조회에서 DB 로드를 줄이고,
캐시 적용 효과를 응답 시간과 DB 로더 호출 횟수로 확인하기 위해 도입했습니다.

### 조회 흐름

1. 캐시가 활성화되고 Redis 연결이 준비되어 있으면 캐시를 조회합니다.
2. 저장된 JSON을 파싱하고 Zod로 응답 구조를 검증합니다.
3. 유효한 캐시는 즉시 반환합니다.
4. 캐시가 없거나 유효하지 않으면 DB에서 조회하고 TTL을 적용해 저장합니다.

캐시가 비활성화됐거나 Redis 연결이 준비되지 않은 경우 DB로 조회합니다.
Redis 읽기 오류가 발생하면 DB 조회로 전환하고,
쓰기 오류가 발생해도 이미 조회한 DB 결과를 반환합니다.
DB 조회 자체의 오류는 캐시 오류로 처리하지 않습니다.

### 캐시 키와 무효화

| 대상 | 키 구조 |
|---|---|
| 상품 캐시 버전 | `{prefix}:frames:version` |
| 목록 | `{prefix}:frames:{version}:list:{page}:{limit}` |
| 상세 | `{prefix}:frames:{version}:detail:{id}` |

- 환경별 prefix로 개발·테스트·성능 측정 데이터를 구분합니다.
- 목록은 page와 limit, 상세는 상품 ID별로 캐시를 구분합니다.
- 기본 데이터 TTL은 60초입니다.
- 조회할 수 없는 상품의 404 결과는 캐시하지 않습니다.
- `invalidateCacheScope("frames")`는 버전 키를 제거하여 기존 목록·상세 캐시를 논리적으로 무효화합니다.
- 이전 버전의 데이터 키는 TTL에 따라 만료됩니다.

현재 상품 변경 API는 구현 전입니다.
상품 등록·수정·공개 상태 변경 API를 추가할 때는 DB 변경 성공 후
무효화 함수를 호출하도록 연결해야 합니다.
제작자 표시명처럼 응답에 포함되는 연관 데이터가 변경되는 경우도 고려해야 합니다.

### 환경 변수

개발 환경의 예시입니다. 전체 설정은 `.env.example`을 참고합니다.

```dotenv
REDIS_URL=redis://127.0.0.1:16379
CACHE_ENABLED=true
CACHE_TTL_SECONDS=60
CACHE_KEY_PREFIX=frame-market:dev:v1
```

`CACHE_ENABLED=false`로 캐시를 비활성화할 수 있습니다.
환경 변수 변경 후에는 API 서버를 재시작해야 합니다.

## 로컬 실행

최초 설정 시 `.env.example`을 `.env`로 복사합니다.
기존 `.env`가 있다면 필요한 설정만 반영합니다.

```bash
npm.cmd ci
docker compose up -d --wait
npm.cmd run db:migrate
npm.cmd run dev
```

## 테스트

기본 API 테스트와 캐시 활성화 테스트를 별도 환경에서 실행합니다.

| 구분 | 환경 파일 | PostgreSQL 포트 | Redis 포트 | 테스트 수 |
|---|---|---:|---:|---:|
| 기본 API | `.env.test` | 25432 | 사용하지 않음 | 28개 |
| 캐시 활성화 | `.env.test.cache` | 25432 | 26379 | 12개 |

최초 설정 시 각 `.example` 파일을 대응하는 환경 파일로 복사합니다.

```bash
npm.cmd run db:test:up
npm.cmd run db:test:migrate
npm.cmd run test:all
```

두 테스트 묶음은 같은 테스트 DB를 사용하므로 순차 실행합니다.
캐시 테스트는 실행별 Redis 키 공간을 사용하며 해당 키만 정리합니다.

캐시 테스트에서는 다음 동작을 검증합니다.

- 목록·상세 반복 조회의 캐시 적중과 응답 일치
- page·limit별 캐시 구분
- 데이터 키의 TTL 설정
- 작성 중·판매 종료·없는 상품의 404 결과 미저장
- 깨진 JSON·잘못된 응답 구조의 DB 재조회 및 캐시 복구
- 상품 변경 후 명시적 무효화에 따른 목록·상세 갱신
- Redis 클라이언트 연결 종료 및 읽기 명령 오류 시 DB 조회

## 성능 검증

동일 빌드에서 캐시 OFF/ON을 비교한 로컬 20 RPS 실험에서,
조건별 p95 응답 시간의 3회 중앙값이 약 24~26% 감소했습니다.

워밍업 이후 본측정에서는 7,208건이 모두 캐시에 적중하여
Service의 DB 로더 호출이 발생하지 않았습니다.

측정 조건·재현 방법·결과의 적용 범위는
[성능 측정 문서](./perf/README.md)를 참고합니다.

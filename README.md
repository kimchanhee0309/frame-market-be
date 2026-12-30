# Frame Market Backend

사용자가 직접 제작한 프레임을 등록하고, 다른 사용자가 원하는 프레임을 선택해 구매할 수 있는 마켓플레이스의 백엔드입니다.

현재 공개 상품 목록·상세 조회, Redis 기반 상품 캐싱,
회원가입·로그인 및 세션 기반 인증 기능을 구현했습니다.

## 기술 스택

| 구분 | 기술 |
|---|---|
| Language | TypeScript |
| Runtime | Node.js |
| Framework | Express |
| Database | PostgreSQL |
| ORM | Prisma |
| Cache & Rate Limiting | Redis, Lua Script |
| Authentication | express-session, connect-pg-simple, Argon2id |
| Validation | Zod |
| Testing | Jest, Supertest |
| Performance Testing | k6 |
| Infrastructure | Docker Compose |

## 상품 조회 API

| Method | 경로 | 설명 |
|---|---|---|
| GET | `/api/frames?page=1&limit=12` | 공개 상품 목록과 페이지네이션 조회 |
| GET | `/api/frames/:id` | 공개 상품 상세 조회 |

작성 중이거나 판매 종료된 상품은 공개 조회 대상에서 제외합니다.
잘못된 입력은 400, 조회할 수 없는 상품 상세는 404를 반환합니다.

## 인증 API

| Method | 경로 | 설명 | 성공 응답 |
|---|---|---|---|
| POST | `/api/auth/signup` | 회원가입 | 201 |
| POST | `/api/auth/login` | 로그인 및 세션 발급 | 200 |
| GET | `/api/auth/me` | 현재 로그인한 사용자 조회 | 200 |
| POST | `/api/auth/logout` | 현재 세션 폐기 및 로그아웃 | 204 |

회원가입 성공 후에는 별도의 로그인이 필요합니다.
로그인과 로그아웃 요청은 허용된 Origin에서만 처리합니다.

### 회원가입 요청

```json
{
  "email": "user@example.com",
  "password": "my frame market password",
  "displayName": "프레임제작자"
}
```

### 로그인 요청

```json
{
  "email": "user@example.com",
  "password": "my frame market password"
}
```

### 입력 검증

| 필드 | 검증 조건 |
|---|---|
| email | 앞뒤 공백 제거, 소문자 변환, 이메일 형식 검증, 최대 254자 |
| password | 회원가입 시 15~128자, 공백만으로 구성된 비밀번호 거부 |
| displayName | 앞뒤 공백 제거, 2~20자, 제어 문자 제한 |

Zod를 사용해 요청 데이터를 검증하며, 정의되지 않은 추가 필드는 거부합니다.
비밀번호는 NFC 형식으로 정규화하고 앞뒤 공백은 유지합니다.

### 주요 오류 응답

| HTTP Status | Error Code | 설명 |
|---|---|---|
| 400 | INVALID_SIGNUP_INPUT | 회원가입 입력값 오류 |
| 400 | INVALID_LOGIN_INPUT | 로그인 입력값 오류 |
| 400 | INVALID_JSON | 잘못된 JSON 형식 |
| 401 | INVALID_CREDENTIALS | 로그인 정보 불일치 |
| 401 | UNAUTHENTICATED | 유효한 로그인 세션 없음 |
| 403 | INVALID_ORIGIN | 허용되지 않은 요청 출처 |
| 403 | HTTPS_REQUIRED | 운영 환경에서 HTTPS 연결 필요 |
| 409 | EMAIL_ALREADY_EXISTS | 중복 이메일 |
| 429 | AUTH_RATE_LIMITED | 인증 요청 횟수 초과 |
| 503 | AUTH_RATE_LIMIT_UNAVAILABLE | 인증 요청 제한 기능 사용 불가 |

## 인증 및 세션 관리

### 동시 회원가입 요청에 대한 중복 계정 생성 방지

회원가입 요청이 동시에 들어올 경우 애플리케이션에서 이메일 중복 여부를
사전에 조회하는 방식만으로는 중복 계정 생성을 방지하기 어렵습니다.

이를 해결하기 위해 다음과 같이 구현했습니다.

- 이메일의 앞뒤 공백을 제거하고 소문자로 정규화합니다.
- PostgreSQL의 이메일 UNIQUE 제약조건으로 중복 저장을 차단합니다.
- Prisma의 P2002 오류 발생 시 동일 이메일의 존재 여부를 확인하고 409를 반환합니다.
- 동일 이메일로 동시에 회원가입을 요청하는 통합 테스트를 통해 계정이 하나만 생성되는지 검증합니다.

### 비밀번호 관리

- Argon2id 알고리즘으로 비밀번호를 해싱하여 저장합니다.
- 로그인 시 저장된 해시와 입력한 비밀번호를 검증합니다.
- 사용자 응답 데이터에서 비밀번호 해시를 제외합니다.
- 존재하지 않는 계정과 비밀번호가 일치하지 않는 계정에 동일한 401 응답을 반환합니다.
- 존재하지 않거나 비밀번호가 설정되지 않은 계정에도 해시 연산을 수행하여 인증 처리 시간 차이를 줄이도록 설계했습니다.

기존 상품 데이터의 제작자 계정을 유지하기 위해 passwordHash 필드는
nullable로 구성했습니다. 비밀번호가 설정되지 않은 계정은 로그인할 수 없습니다.

### PostgreSQL 기반 세션 관리

서버 재시작 이후에도 로그인 상태를 유지하고,
로그아웃 시 서버에서 해당 세션을 직접 폐기할 수 있도록
PostgreSQL 기반 세션 저장 방식을 적용했습니다.

express-session과 connect-pg-simple을 사용해 세션을 관리합니다.

| 항목 | 설정 |
|---|---|
| 세션 저장소 | PostgreSQL |
| 세션 테이블 | sessions |
| 쿠키 이름 | fm.sid |
| 세션 유효 시간 | 8시간 |
| HttpOnly | true |
| SameSite | lax |
| Secure | 운영 환경에서 활성화 |
| Cookie Path | /api |

### 인증 처리 흐름

1. 로그인 요청의 Origin과 요청 횟수를 확인합니다.
2. 이메일과 비밀번호를 검증합니다.
3. 로그인 성공 시 세션 ID를 재발급합니다.
4. 사용자 ID를 세션에 저장하고 PostgreSQL에 반영합니다.
5. 클라이언트에 세션 쿠키와 사용자 정보를 반환합니다.
6. 인증이 필요한 요청에서는 세션의 사용자 ID를 기반으로 실제 사용자 정보를 조회합니다.

공통 인증 미들웨어 `requireAuth`를 통해 인증 처리 로직을 재사용합니다.

만료된 세션이나 삭제된 사용자의 세션은 인증을 거부합니다.
로그아웃 시 현재 접속한 세션만 폐기하고 쿠키를 만료시킵니다.
반복적인 로그아웃 요청도 204를 반환합니다.

### 프론트엔드 연동

브라우저에서 세션 쿠키를 포함하여 API를 호출하려면
credentials 옵션을 설정해야 합니다.

```ts
const response = await fetch(
  "http://localhost:4000/api/auth/me",
  {
    credentials: "include",
  },
);
```

## 인증 요청 횟수 제한

### 도입 목적

반복적인 회원가입 및 로그인 요청으로 인한 비밀번호 해싱 연산과
불필요한 DB 접근을 줄이기 위해 Redis 기반 요청 횟수 제한을 적용했습니다.

인증 Controller와 Service 실행 전에 미들웨어에서 요청 횟수를 확인합니다.

### 요청 제한 정책

| 대상 | 제한 기준 | 허용 횟수 | 집계 시간 |
|---|---|---:|---:|
| 회원가입 | IP | 5회 | 60초 |
| 로그인 | IP | 20회 | 60초 |
| 로그인 | 정규화된 이메일 | 5회 | 60초 |

- 첫 요청부터 60초 동안 횟수를 집계하는 Fixed Window 방식을 사용합니다.
- 로그인 성공 여부와 관계없이 요청 횟수를 집계합니다.
- IPv4는 개별 주소, IPv6는 /64 네트워크 단위로 집계합니다.
- 이메일과 IP는 HMAC-SHA256으로 변환하여 Redis 키에 사용합니다.
- 요청 제한을 초과하면 429와 Retry-After 헤더를 반환합니다.
- 제한 중 재시도하더라도 기존 만료 시간을 연장하지 않습니다.

### 동시 요청 처리와 Lua Script 적용

요청 횟수 증가와 만료 시간 설정을 개별 Redis 명령으로 실행하면
두 명령 사이에 오류가 발생했을 때 만료 시간이 설정되지 않은 키가 남을 수 있습니다.

Redis Lua Script를 사용해 다음 작업을 원자적으로 실행하도록 구성했습니다.

1. INCR로 요청 횟수 증가
2. PTTL로 남은 만료 시간 확인
3. 만료 시간이 설정되지 않은 경우 PEXPIRE 적용
4. 요청 허용 횟수 초과 여부 판단
5. 제한 초과 시 남은 대기 시간 반환

동시 요청 테스트를 통해 8개의 회원가입 요청 중
5개만 입력 검증 단계에 도달하고 나머지 3개는 429를 반환하는지 확인했습니다.

### 상품 캐시와 인증 Redis 분리

상품 캐시와 인증 요청 카운터는 데이터 유실 및 장애 발생 시
서비스에 미치는 영향이 다르므로 별도의 Redis 인스턴스로 구성했습니다.

| 구분 | 상품 캐시 Redis | 인증 Redis |
|---|---|---|
| 주요 역할 | 상품 조회 성능 개선 | 인증 요청 횟수 제한 |
| 메모리 제한 | 128MB | 64MB |
| 메모리 정책 | allkeys-lru | noeviction |
| 개발 포트 | 16379 | 16380 |
| 테스트 포트 | 26379 | 26380 |
| 성능 측정 포트 | 36379 | 36380 |
| 장애 발생 시 | PostgreSQL 직접 조회 | 회원가입·로그인 503 반환 |

상품 캐시는 Redis 장애 시 DB 조회로 전환하여 조회 기능을 유지합니다.

인증 Redis는 요청 횟수를 확인할 수 없는 경우 회원가입과 로그인을 일시적으로 제한합니다.
기존 사용자의 세션 조회와 로그아웃은 PostgreSQL 세션 저장소를 통해 계속 처리할 수 있습니다.

상품 캐시 활성화 여부와 관계없이 인증 요청 제한은 독립적으로 동작합니다.

### 요청 제한 응답 예시

```json
{
  "error": {
    "code": "AUTH_RATE_LIMITED",
    "message": "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.",
    "retryAfterSeconds": 43
  }
}
```

### 현재 구현의 한계 및 개선 방향

- Fixed Window 방식은 집계 구간 경계에서 요청이 집중될 수 있습니다.
- 이메일 단위 제한으로 정상 사용자의 로그인이 일시적으로 제한될 수 있습니다.
- 현재 Docker Compose 구성에서는 Redis 재시작 시 요청 횟수가 초기화됩니다.
- 운영 환경에서는 실제 트래픽과 사용자 행동을 바탕으로 요청 제한 정책을 조정할 예정입니다.
- 프록시 또는 로드 밸런서 도입 시 네트워크 구성에 맞는 클라이언트 IP 식별 설정이 필요합니다.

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

### 환경 변수 설정

최초 설정 시 `.env.example`을 `.env`로 복사합니다.
기존 `.env`가 있다면 필요한 설정만 반영합니다.

인증 기능에 필요한 환경 변수는 다음과 같습니다.

```dotenv
FRONTEND_ORIGIN=http://localhost:3000

SESSION_SECRET=

AUTH_REDIS_URL=redis://127.0.0.1:16380
AUTH_RATE_LIMIT_SECRET=
```

SESSION_SECRET과 AUTH_RATE_LIMIT_SECRET은 각각 독립적으로 생성한
64자리 16진수 문자열을 사용합니다.

다음 명령어를 두 번 실행하여 서로 다른 비밀키를 생성합니다.

```bash
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

실제 비밀키가 포함된 환경 변수 파일은 Git에 커밋하지 않습니다.

### 서버 실행

```bash
npm.cmd ci

docker compose up -d --wait

npm.cmd run db:generate

npm.cmd run db:migrate

npm.cmd run dev
```

### 로컬 개발 환경

| 서비스 | 주소 |
|---|---|
| Frontend | http://localhost:3000 |
| Backend | http://localhost:4000 |
| PostgreSQL | 127.0.0.1:15432 |
| 상품 캐시 Redis | 127.0.0.1:16379 |
| 인증 Redis | 127.0.0.1:16380 |

### Redis 연결 확인

```bash
docker compose exec redis redis-cli ping

docker compose exec auth-redis redis-cli ping
```

두 Redis 인스턴스 모두 PONG을 반환하면 정상적으로 연결된 상태입니다.

## 테스트

Jest와 Supertest를 사용해 입력 검증 및 비밀번호 처리에 대한 단위 테스트와
실제 PostgreSQL, Redis를 사용하는 API 통합 테스트를 구성했습니다.

### 테스트 현황

| 구분 | 테스트 수 |
|---|---:|
| 상품 목록·상세 조회 및 페이지네이션 | 28개 |
| 상품 조회 Redis 캐싱 | 12개 |
| 회원가입 입력 검증 및 비밀번호 해싱 | 18개 |
| 회원가입 API 및 요청 제한 | 9개 |
| 로그인·로그아웃·세션 인증 및 요청 제한 | 18개 |
| **전체** | **85개** |

### 테스트 환경

| 구분 | 환경 파일 | PostgreSQL | 상품 Redis | 인증 Redis |
|---|---|---:|---:|---:|
| 기본 테스트 | `.env.test` | 25432 | 사용하지 않음 | 26380 |
| 상품 캐시 테스트 | `.env.test.cache` | 25432 | 26379 | 사용하지 않음 |

개발 데이터에 영향을 주지 않도록 테스트 전용 PostgreSQL과 Redis를 사용합니다.

인증 테스트는 테스트 파일별로 독립적인 Redis 키 접두사를 생성하고,
각 테스트 실행 전에 해당 키만 초기화합니다.

### 테스트 실행

최초 설정 시 각 `.example` 파일을 대응하는 환경 파일로 복사합니다.

```bash
npm.cmd run db:test:up

npm.cmd run db:test:migrate

npm.cmd run typecheck:test

npm.cmd run test:all
```

기본 테스트와 상품 캐시 테스트는 동일한 테스트 DB를 사용하므로
순차적으로 실행합니다.

### 주요 검증 항목

#### 상품 조회

- 공개 상태의 상품만 목록 및 상세 조회 허용
- 비공개·판매 종료·존재하지 않는 상품의 404 응답
- 잘못된 ID 및 페이지네이션 입력값 검증
- 페이지별 조회 결과와 hasNext 계산 검증

#### 상품 캐싱

- 목록·상세 반복 조회의 캐시 적중과 응답 일치
- page·limit별 캐시 구분
- 데이터 키의 TTL 설정
- 조회할 수 없는 상품의 404 결과 미저장
- 잘못된 캐시 데이터의 DB 재조회 및 캐시 복구
- 캐시 무효화 이후 최신 데이터 조회
- Redis 연결 종료 및 명령 오류 발생 시 DB 조회

#### 회원가입 및 비밀번호

- 이메일 정규화 및 입력값 경계 조건 검증
- Argon2id 비밀번호 해싱 및 검증
- 동일 비밀번호에 대한 서로 다른 해시 생성
- 이메일 중복 가입 차단
- 동시 회원가입 요청 시 계정이 하나만 생성되는지 검증
- 비밀번호가 설정되지 않은 기존 제작자 계정 보호

#### 로그인 및 세션

- 로그인 성공 시 PostgreSQL 세션 저장
- 잘못된 인증 정보에 대한 동일한 오류 응답
- 재로그인 시 기존 세션 폐기 및 신규 세션 발급
- 로그아웃 시 DB 세션 삭제 및 쿠키 만료
- 현재 접속한 세션만 선택적으로 폐기
- 만료된 세션 및 삭제된 사용자의 접근 거부
- 허용되지 않은 Origin 요청 거부

#### 인증 요청 횟수 제한

- 동시 요청 발생 시 설정된 허용 횟수 검증
- 요청 제한 중 재시도 시 TTL 유지
- 제한 시간 만료 후 재요청 허용
- 이메일 정규화 및 IP 기준 요청 제한
- 인증 Redis 장애 시 회원가입·로그인 503 응답
- 인증 Redis 장애 중 기존 세션 조회 및 로그아웃 정상 처리

## 성능 검증

동일 빌드에서 캐시 OFF/ON을 비교한 로컬 20 RPS 실험에서,
조건별 p95 응답 시간의 3회 중앙값이 약 24~26% 감소했습니다.

워밍업 이후 본측정에서는 7,208건이 모두 캐시에 적중하여
Service의 DB 로더 호출이 발생하지 않았습니다.

측정 조건·재현 방법·결과의 적용 범위는
[성능 측정 문서](./perf.README.md)를 참고합니다.

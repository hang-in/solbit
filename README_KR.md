# SOLBIT

[English (README.md)](./README.md)

SOLBIT은 Three.js(WebGPU) 기반의 태양계 시뮬레이션 프로젝트입니다.  
실시간 렌더링 클라이언트, 시간 동기 서버, 공용 천문 수학 레이어를 분리한 모노레포 구조로 구성되어 있습니다.

![SOLBIT 스크린샷](./docs/screenshot.png)

## 프로젝트 성격

SOLBIT은 다음을 결합합니다.
- 궤도요소 기반 시뮬레이션
- WebGPU 중심의 시각화 파이프라인
- 서버 기준 시간 동기

목표는 "보기에 좋은 시네마틱 품질"과 "개발 확장성"의 균형입니다.

## 주요 기능

- 태양/행성/위성 실시간 시뮬레이션
- 시네마틱/갤럭틱 프레임 모드
- 행성 포커스 + 포커스 자동 저속
- 포커스 유휴 시 관람 오토 오빗(자전 반대 방향)
- Bloom + Exposure 기반 후처리
- 행성 day/night 조명 유니폼 파이프라인
- 1인칭 착륙 모드(실험적)

## 기능 상태 (현재)

- 기본 사용 경로: 행성 포커스 및 관람
- 착륙 기능: **실험적(Experimental)**
  - 현재 **UI 버튼 없이 단축키로만** 진입 가능
  - 진입 키: `1,2,3,4,0` (수성/금성/지구/화성/달)
  - 갤럭틱 모드에서는 진입 불가

## 저장소 구조

```text
solbit/
├─ packages/
│  ├─ client/    # Vite + Three.js(WebGPU), 카메라/입력/UI/시뮬레이션
│  └─ server/    # Fastify + Socket.IO (시간 pulse + planet API)
├─ shared/       # 천문 상수/궤도 수학
├─ docs/         # 개발자/AI 실무 문서
├─ tests/        # 루트 테스트
└─ scripts/      # 텍스처/에셋 보조 스크립트
```

## 기술 스택

- TypeScript
- pnpm workspaces
- Three.js (`three/webgpu`, `three/tsl`)
- Fastify + Socket.IO
- Redis (서버 선택 옵션)

## 빠른 실행

### 1) 설치

```bash
pnpm install
```

### 2) 텍스처 다운로드 (전체 비주얼에 필요)

레포를 가볍게 유지하고 GitHub 업로드 제한을 피하기 위해 텍스처는 Git 히스토리에서 제외합니다.

다음 스크립트를 실행하세요:

```bash
./scripts/fetch_planet_textures.sh
node ./scripts/fetch_usgs_landing_assets.mjs
```

참고:
- `fetch_planet_textures.sh`는 `curl`이 필요하며, 4K 리사이즈 단계에는 ImageMagick(`magick` 또는 `convert`)이 필요합니다.
- 이 단계를 건너뛰면 앱은 실행되지만 다수 행성 텍스처가 누락되거나 디테일이 제한됩니다.

### 3) 서버/클라이언트 실행

```bash
pnpm dev:server
pnpm dev:client
```

기본 주소:
- Server: `http://localhost:3001`
- Client: `http://localhost:5173`

## 빌드/검증

```bash
pnpm build
pnpm typecheck
pnpm test
```

참고:
- 클라이언트만 타입체크: `pnpm --filter @solbit/client typecheck`
- 루트 테스트 실패 시, 변경 영향과 기존 baseline 이슈를 분리해서 확인하세요.

## 런타임 아키텍처

### Client 부트 흐름

1. `packages/client/src/main.ts` -> `App.ts`
2. `Engine`가 renderer/controls/postprocessing 초기화
3. Sun 및 장면 시스템 구성
4. `/api/planets` 로드(+shared fallback) 후 행성/위성 생성
5. `SolarSync` 시작
6. 메인 시뮬레이션 틱(`registerSimulationTick`) 등록
7. focus/landing/보조 ticker 및 입력 연결

### Server 역할

- `GET /api/planets`
- `GET /api/system-start`
- Socket 이벤트:
  - `solar-pulse`
  - `client-ping` / `client-pong`

### Shared 역할

- 궤도 데이터/단위 제공
- `getOrbitPosition` 계산

## 카메라/포커스/모드

- 포커스 진입 시 대상 중심 카메라 프레이밍 애니메이션
- 포커스 유지/관람 동작은 보조 focus ticker가 담당
- 모드별 속도 제한:
  - cinematic: `UL/L/M/H`
  - galactic: `M/H/UH`

## 조작 (현재)

- 마우스 클릭: 천체 포커스
- HUD Speed: 속도 프리셋 순환
- HUD Mode: cinematic/galactic 전환
- 키보드:
  - `1..4`: 실험적 착륙 진입(수/금/지/화)
  - `5..9`: 외행성 포커스
  - `0`: 실험적 착륙 진입(달)
  - `Esc`: 착륙 종료

## 환경 변수

### Server

- `HOST` (기본 `0.0.0.0`)
- `PORT` (기본 `3001`)
- `REDIS_URL` (기본 `redis://127.0.0.1:6379`)
- `USE_REDIS` (`false`면 Redis 비활성)

### Client

- `VITE_SOLAR_SERVER` (개발 기본값 `http://localhost:3001`)

## 디버그 플래그

브라우저 콘솔:
- `window.__DEBUG_FOCUS__`
- `window.__DEBUG_PLANET_LIGHT__`
- `window.__DEBUG_PLANET_NDOTL__`
- `window.__DEBUG_SPACE_BG__`
- `window.__DEBUG_BINARY_BARYCENTER__`
- `window.__SOLBIT_RENDER_BACKEND__`

## 문서

- `docs/DOCS_INDEX.md`
- `docs/BASIC.md`
- `docs/PROJECT_TECHNICAL_HANDOFF.md`
- `docs/AI_REFACTOR_GUIDE.md`
- `docs/GALACTIC_MODE_MODEL.md`

## 기여 시 권장 확인

1. client typecheck
2. focus 동작 검증
3. cinematic/galactic 전환 검증
4. mode/speed 전환 시 trail 연속성 확인

# Solbit AI 리팩토링 가이드

## 목적
- 태양계 시뮬레이션 클라이언트/서버/공유 레이어의 전체 구조와 데이터 흐름을 AI가 빠르게 이해하고 안전하게 리팩토링할 수 있도록 설계 의도, 단위, 제약, 진단 포인트를 문서화합니다.

## 기술 스택 요약
- Monorepo: pnpm workspaces
  - packages/server: Fastify + Socket.IO (시간 동기 신호 및 행성 궤도 데이터 제공)
  - packages/client: Vite + Three.js r170 (WebGPURenderer, TSL), Tweakpane UI
  - shared: 공용 천문 상수/함수 (켑러 궤도, 단위 변환)
- 언어: TypeScript (엄격 설정)
- 렌더러: Three.js WebGPU 경로 사용

## 실행 및 타입 검사
- 설치: `pnpm i`
- 서버 개발: `pnpm --filter @solbit/server dev` (기본 포트 3001)
- 클라이언트 개발: `pnpm --filter @solbit/client dev` (기본 포트 5173)
- 전체 타입 체크: `pnpm run -w typecheck`
- 환경 변수
  - 클라이언트: `VITE_SOLAR_SERVER` 로 서버 주소 지정 (기본 `http://localhost:3001`)
  - 서버: `PORT`, `HOST` 등 민감 값은 환경 변수로 주입. 저장소에 비밀정보를 기록하지 않음.

## 리포지터리 레이아웃
```
solbit/
├─ packages/
│  ├─ client/
│  │  ├─ src/
│  │  │  ├─ core/Engine.ts        # 렌더러/카메라/컨트롤/틱 루프
│  │  │  ├─ entities/Sun.ts       # 태양 노드 재질/자전/은하 드리프트
│  │  │  ├─ entities/Planet.ts    # 행성: 켑러 궤도→비선형 스케일→루트/메시
│  │  │  ├─ hooks/useSolarSync.ts # 소켓기반 시간 동기
│  │  │  ├─ shaders/*             # TSL 유틸(선택)
│  │  │  ├─ render/*              # 후처리, 씬 헬퍼(미니멀)
│  │  │  └─ main.ts               # UI, 로딩, 포커스, 루프
│  │  ├─ vite.config.ts           # three 단일 인스턴스 강제(dedupe/alias)
│  ├─ server/
│  │  └─ src/index.ts             # /api/planets, socket.io pulse
├─ shared/
│  └─ src/astronomy.ts            # AU, 궤도요소, getOrbitPosition
└─ docs/
   └─ ai-refactor-guide.md        # 본 문서
```

## 데이터 계약 및 단위
- `/api/planets` 응답: 각 행성의 궤도요소 PlanetElements
  - a(반장축, AU), e(이심률), i(경사, rad), L(평균 경도, rad), w(근일점 경도, rad), period(궤도 주기, 초)
- `shared/src/astronomy.ts`
  - `AU = 149,597,870,700(m)`
  - `getOrbitPosition(elements, epochMs)`
    - 기준시각 `t0 = UTC 2025-01-01` 대비 `dt = (epochMs - t0)/1000`
    - 평균운동 `n = 2π/period`, 평균근점이각 `M` 계산
    - 켑러 방정식 반복으로 편심근점이각 `E` 근사
    - 궤도면 좌표→공간 좌표 변환 후 AU→미터 환산

## 렌더링/스케일링 설계
- Sun
  - `MeshStandardNodeMaterial` + TSL 로 그라디언트/펄스 표현
  - 은하 드리프트: `GALACTIC_VELOCITY`(≈220 km/s, +X) × `sceneScale` × 시뮬레이션 시간
  - 자전: 내부 누적(초 단위) 기반 각도 갱신
- Planet
  - 궤도 좌표(미터) → 방향 보존 + 거리 비선형 스케일
    - 거리: `rScaled = logScale * ln(1 + r)`
  - 반지름(시각화용): `renderRadius = sqrt(realRadiusMeters) * sizeMultiplier`
  - 자전: `angle = (epochMs * 2π) / (rotationPeriodH * 3600 * 1000) * rotationMult`
  - 계층: `root(Object3D)` 아래에 `mesh` 배치. 레이캐스트와 포커스는 `root` 기준.
  - 궤도 트레일(Line): WebGPU 호환을 위해 비인덱스 + DynamicDrawUsage + drawRange 업데이트
- Scene Scale(Time Scale)
  - `Engine.timeScale`: 시뮬레이션 시간 배율
  - `Engine.sceneScale`: 월드 좌표계에서 1유닛당 미터 수. Sun 드리프트에 적용됨.
  - Planet의 비선형 스케일은 별도 파라미터(cinematic: logScale/sizeMult)로 제어

## 클라이언트 흐름(main.ts)
1. `Engine.get(container)`로 초기화 후 `WebGPURenderer` 구성
2. Sun 생성, 씬 추가, 초기 포커스
3. Tweakpane UI
   - Monitor: fps, synced time(UTC), latency
   - Camera/Scale: scene/time scale 표시/변경
   - Cinematic Scales: log distance, planet size, orbit trail 토글
   - Time Control: orbit speed(x), rotation(x)
   - Focus: Fit Solar System(태양 중심 최대 반지름 구해 FOV 기반 거리 산정)
4. `/api/planets` 로 궤도요소 로드 → Planet 인스턴스 생성 → `engine.add(planet.root)`
5. Raycasting으로 태양/행성 클릭 시 포커스/팔로우
6. `SolarSync` 시작 → 주기적 서버 pulse/핑-퐁으로 `syncedTime`과 지연 보정
7. 매 프레임:
   - `deltaSimSeconds` 계산 → `sun.update(...)`
   - Planet들 `updateAtTime(syncedTime, sunPos, { logScale, sizeMult, orbitSpeedX, rotationMult })`

## 엔진(Engine.ts) 핵심 API
- `setTimeScale(x: number)` / `getTimeScale()`
- `setSceneScale(x: number)` / `getSceneScale()`
- `add/remove(object)` 씬에 오브젝트 추가/제거
- `onTick(fn)` 매 프레임 콜백 등록
- `setFollowTarget(obj|null)` OrbitControls 타깃 설정
- `focusOnSphereAnimated(center: Vec3, radius: number, fillFraction=0.6, durationMs=800)`
  - FOV, 채움비율을 이용해 카메라 거리 산출 후 부드럽게 이동
  - 최소 초점 거리 가드로 피사체 클리핑 방지

## 서버(index.ts) 개요
- `/api/planets`: 행성 궤도요소 JSON 반환(단위/필드 계약 위 섹션 참조)
- Socket.IO
  - `solar-pulse`: 서버 시간 `t` 방송 → 클라이언트는 EMA로 오프셋 보정
  - `client-ping`/`client-pong`: 왕복시간 측정으로 지연(latency) 추정

## 진단/제약/주의사항
- Three.js 다중 인스턴스 경고
  - `vite.config.ts`에서 `resolve.dedupe: ['three', 'three/webgpu', 'three/tsl', 'three/examples/jsm', 'three/addons']` 및 `optimizeDeps.exclude`로 단일 인스턴스 유지
  - 경고 자체는 무해할 수 있으나 WebGPU 경로와 혼재 시 크래시를 유발할 수 있음
- WebGPU + Line 업데이트
  - `BufferGeometry.setIndex(null)` + `DynamicDrawUsage` + `setDrawRange` 사용
  - 인덱스 버퍼 미사용 시 `setIndexBuffer` 바인딩 오류 방지
- Sprite/라벨
  - WebGPU 노드 재질과 혼용 시 변환 충돌 가능. Billboard는 Plane+NodeMaterial로 대체 권장
- 단위 혼합
  - 공유 레이어는 SI 단위(미터, 초)와 AU, rad를 엄격 유지
  - 클라이언트의 비선형 스케일 파라미터와 sceneScale의 적용 범위를 명확히 분리

## 리팩토링 가이드라인
1. 경계 나누기
   - 렌더(Engine, Post, SceneManager) vs 도메인(Planet, Sun, astronomy) vs UI(main/UI) 분리 강화
2. 스케일 일관성
   - Sun 드리프트, Planet 비선형 스케일, sceneScale의 적용 지점을 명시적 함수로 추상화
3. 재질/노드
   - Sun TSL 노드 그래프를 pure node로 유지(사용자 정의 Fn 최소화)
   - 라벨/효과는 NodeMaterial 기반으로 통일
4. 라인/트레일
   - 현재 방식 유지 or GPUStorageBuffer 기반의 순환버퍼로 전환(선택)
5. 성능/안정성
   - OrbitControls 업데이트, 포커스 애니메이션의 최소 거리 가드 유지
   - Vite dedupe/alias 검증을 빌드 스크립트에 포함
6. 테스트
   - 공유 수학(getOrbitPosition) 단위 테스트 추가
   - 포커스 거리/채움비율 계산 유닛 테스트
7. 보안
   - 서버 주소/자격정보는 환경 변수로만 주입, 로깅 금지
8. Docker(선택)
   - multi-stage build, node:alpine 기반, pnpm 캐시 최적화

## 체크리스트(요약)
- [ ] `/api/planets` 계약 준수(a,e,i,L,w,period 단위 확인)
- [ ] WebGPU 경로에서 setIndexBuffer 오류 미발생(Line 비인덱스)
- [ ] Vite three 단일 인스턴스 보장(dedupe/exclude)
- [ ] 포커스/팔로우 시 최소 거리 가드로 피사체 미소실
- [ ] SolarSync 오프셋/지연 계산 EMA 동작 확인
- [ ] sceneScale/logScale/sizeMult UI 반영 및 상태 표기

## 참고: 핵심 파일 링크
- `shared/src/astronomy.ts` – 궤도 수학, 상수
- `packages/client/src/core/Engine.ts` – 렌더/카메라/포커스
- `packages/client/src/entities/Sun.ts` – 태양(노드 재질, 드리프트, 자전)
- `packages/client/src/entities/Planet.ts` – 행성(비선형 스케일, 자전, 트레일)
- `packages/client/src/hooks/useSolarSync.ts` – 시간 동기
- `packages/client/src/main.ts` – 부팅/로딩/UI/포커스/루프

## 코드 스타일
- 변수: camelCase, 명확한 의도
- 주석/문서: 한국어
- 민감정보: 환경 변수 사용(하드코딩 금지)


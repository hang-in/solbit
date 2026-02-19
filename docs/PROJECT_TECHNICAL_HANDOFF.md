# SOLBIT 프로젝트 기술 인수인계 문서 (AI/개발자 공용)

이 문서는 **코드 전체 재분석 없이도** 다음 작업을 바로 진행할 수 있도록 작성한 기준 문서다.

- 기능 추가/수정
- 셰이더 점검/교체
- 렌더링/시뮬레이션 파라미터 튜닝
- 버그 디버깅

기준 코드베이스: `/mnt/d/Project/solbit` (현재 `main` 기준)

---

## 0. 최근 반영 사항 (v0.1.8)

- Pluto-Charon 이중계(바리센터) 공전/회전 표현 보강
- Focus 카메라 전환 스무딩(줌아웃 탈출 시 점프 최소화)
- Focus hover/라벨 정책 정리
  - 논포커스: 이름 라벨 단기 표시
  - 포커스: 물리 정보 라벨, 포커스 대상 외 hover 비활성
- Moon 포커스 이스터에그 오디오 플레이어 추가
  - 경로: `packages/client/public/mp3/moon.mp3`
  - 재생 UI: 하단 고정 패널, 재생/정지, 진행시간, 볼륨
  - 포커스 이탈 시 페이드아웃 정지
- 카메라 depth precision/clip 운용 보정으로 행성 겹침/깊이 이슈 완화

---

## 1. 프로젝트 개요

`solbit`은 Three.js(WebGPU 우선) 기반의 태양계 시네마틱 시뮬레이션이다.

- 모노레포 구성(pnpm workspace)
  - `packages/client`: 렌더링, 입력, UI, 셰이더, 시뮬레이션 루프
  - `packages/server`: 궤도요소 API + 시간 동기 Socket
  - `shared`: 궤도 수학/상수

핵심 포인트:

1. **실제 천문 데이터(공전주기/궤도요소)**를 기반으로 계산
2. 렌더 단위는 시네마틱 연출에 맞춘 **비선형 스케일링**
3. 태양/행성/트레일/고리/대기 등을 레이어로 분리
4. 최근 흐름은 “복잡한 Focus 카메라”보다 **자유 탐험 + 물리 조명 표현** 쪽

---

## 2. 실행/검증 명령

루트 기준:

```bash
pnpm i
pnpm run typecheck
pnpm --filter @solbit/server dev
pnpm --filter @solbit/client dev
```

주요 포트:

- 서버 기본 `3001`
- 클라이언트(Vite) 기본 `5173`

---

## 3. 핵심 파일 맵 (실제 사용 경로 중심)

### 3.1 엔트리/조립

- `packages/client/src/main.ts`
  - `import './app/App.js';`만 수행
- `packages/client/src/app/App.ts`
  - 실질적인 앱 부트스트랩/의존 조립 중심 파일
  - Engine, Sun, Planets, HUD, Gizmo, Input, Sync, Tick 연결

### 3.2 시뮬레이션/시간/좌표

- `packages/client/src/app/registerSimulationTick.ts`
  - 프레임마다 태양/행성 위치 업데이트
  - Moon의 Earth 상대 공전/조석고정 처리
  - Sun/Planet 월드좌표 전달(조명 유니폼)
  - Eclipse(지구 그림자에 의한 달 감광) 근사 계산

- `shared/src/astronomy.ts`
  - `ORBITAL_DATA`, `AU`, `EPOCH_MS`, `getOrbitPosition()`

### 3.3 렌더 엔진/후처리

- `packages/client/src/core/Engine.ts`
  - `WebGPURenderer` 생성
  - OrbitControls
  - Bloom + ExposureController 연결
  - 카메라 애니메이션/팔로우 타깃 처리

- `packages/client/src/render/ExposureController.ts`
  - metering pipeline: `['mask','percentile','clamp(optional)']`
  - EV/보정/적응 로직 관리

### 3.4 엔티티/셰이더

- `packages/client/src/entities/Sun.ts`
  - 태양 본체(NodeMaterial) + 코로나 레이어
  - Sun trail
  - galactic motion 파라미터

- `packages/client/src/entities/Planet.ts`
  - Planet 루트 구조(tiltPivot/spinPivot/mesh)
  - 행성 공전/자전
  - EarthLayers, SaturnRings 연결
  - trail 연결

- `packages/client/src/entities/planet/EarthLayers.ts`
  - Earth 전용 cloud shell + atmosphere rim shell

- `packages/client/src/entities/planet/SaturnRings.ts`
  - Saturn ring
  - WebGL: ShaderMaterial 경로
  - WebGPU: CanvasTexture 기반 fallback 경로

- `packages/client/src/shaders/planets/createPlanetMaterial.ts`
  - 행성 공통 day/night 조명(NodeMaterial 기반)

### 3.5 UI/입력

- `packages/client/src/app/HudOverlay.ts`
  - 좌상단 로고, 우상단 렌더러 라벨, 우하단 속도/모드 버튼
- `packages/client/src/app/CornerGizmo.ts`
  - 좌하단 큐브 gizmo (WebGLRenderer 오버레이)
- `packages/client/src/input/InputController.ts`
  - pointerdown/wheel 입력 전달
- `packages/client/src/input/Picking.ts`
  - raycast로 sun/planet 식별

### 3.6 데이터 로드/세팅

- `packages/client/src/app/SceneSetup.ts`
  - sun/planet 생성
  - moon 합성 추가
- `scripts/fetch_planet_textures.sh`
  - 행성 텍스처 다운로드/리사이즈 스크립트

---

## 4. 현재 런타임 데이터 흐름

1. `App.ts`가 `Engine.get(app)` 호출
2. Engine이 WebGPU 렌더러/카메라/controls/post 생성
3. `createSun()` + `loadPlanets()`로 엔티티 생성
4. `SolarSync`가 서버 시간 pulse 수신
5. `registerSimulationTick()`에서 매 프레임:
   - 시뮬레이션 시각 `visualEpochMs` 갱신
   - sun update
   - planets update (Pass 1)
   - Moon earth-relative update + tidal lock (Pass 2)
   - Phobos/Deimos mars-relative update + tidal lock (Pass 3)
   - Io/Europa/Ganymede/Callisto jupiter-relative update + tidal lock (Pass 4)
   - 조명용 sun/camera 좌표를 각 행성에 전달
   - trail 업데이트
6. Engine 루프가 exposure 업데이트 후 postprocessing render

---

## 5. 좌표계/스케일 정리 (중요)

### 5.1 공통

- `shared` 궤도 계산은 물리 단위(미터/AU/초)
- 렌더에선 `scaleOrbitPositionLog` + 기타 배율로 압축/연출

### 5.2 Sun

- galactic enabled면 Sun이 큰 반경 궤도에서 이동
- frame mode에 따라 `App.ts`에서 Sun render 위치 블렌딩

### 5.3 Planets

- 각 행성 위치는 `Planet.updateAtTime()`에서 계산
- Moon은 일반 행성 경로 제외 후 Earth anchor 기준 별도 계산

### 5.4 실무 팁

- 거리/크기/속도를 건드릴 때는 아래 3개를 같이 확인:
  - `visualMath.ts` (비율/렌더궤도/trail 보정)
  - `registerSimulationTick.ts` (공전/자전 통합 배율)
  - `config/cinematic.ts` (기본값)

---

## 6. 공전/자전 시스템 (현재 기준)

핵심 위치: `packages/client/src/app/registerSimulationTick.ts`

- 기본 스핀 감속 상수:
  - `PLANET_ROTATION_SCALE = 0.03`
- 일반 행성의 실제 전달식(요약):
  - `rotationMult = orbitVisibilityBoost * spinOrbitBoost * PLANET_ROTATION_SCALE * rotationSpeedBoost`
  - `spinOrbitBoost`는 `getPlanetOrbitBoost(name, orbitSpeedBoost)` 기반이며, 고속 프리셋에서 외행성은 추가 압축

즉:

- 공전 가속 체인을 자전에도 연결하되, 가독성을 위해 별도 압축(특히 외행성/H 이상) 적용
- 기존 문서 기준보다 자전 표현은 더 느리게(0.03 계수) 유지

Moon 예외:

- Moon은 `rotationMult: 0`으로 period 기반 자전 끄고
- `moonBody.setTidalLockTarget(earthRaw)`로 조석고정 수행

---

## 7. 조명/재질 구조

### 7.1 행성 공통 조명

파일: `packages/client/src/shaders/planets/createPlanetMaterial.ts`

- Node 기반 계산:
  - `L = normalize(uSunWorldPos - positionWorld)`
  - `ndotl = max(dot(normalWorld, L), 0)`
  - `lit = albedo * (ndotl + nightAmbient) * shadowAtten`
- `MeshBasicNodeMaterial` 사용
  - 외부 Light가 없어도 day/night가 보이게 설계

주요 유니폼(userData helper):

- `setSunWorldPos(pos)`
- `setDebugNdotl(bool)`
- `setBaseColorScale(v)`
- `setNightAmbient(v)`
- `setShadowAttenuation(v)`

### 7.2 Earth 전용 레이어

파일: `packages/client/src/entities/planet/EarthLayers.ts`

- Cloud shell
  - 반경 `base * 1.018`
  - `clouds.png` 있으면 사용 (없으면 fallback 색)
- Atmosphere shell
  - 반경 `base * 1.045`
  - rim + sun term 기반 가벼운 산란

### 7.3 Saturn ring

파일: `packages/client/src/entities/planet/SaturnRings.ts`

- Backend 분기:
  - `__SOLBIT_RENDER_BACKEND__ === 'webgpu'` -> fallback material/texture
  - 아니면 ShaderMaterial path

현재 WebGPU fallback 특징:

- 반경/각도 기반 절차적 band 텍스처(CanvasTexture)
- Cassini-like gap 표현
- edge fade
- warm-neutral 팔레트
- 최근 조정:
  - 밝기 하향
  - 폭 축소 (`inner=1.28R`, `outer=2.10R`)

---

## 8. Eclipse(달 그림자) 처리

파일: `registerSimulationTick.ts`

- `computeUmbraAttenuation()`에서 Sun->Target ray와 지구 구체 교차 근사
- 결과를 Moon `setShadowAttenuation()`으로 전달

효과:

- 달이 지구 뒤로 가면 어두워짐(기하 기반 근사)

---

## 9. 트레일 시스템

### 9.1 Sun trail

- `Sun.ts` 내부 trail buffer
- additive 계열 line

### 9.2 Planet trail

- `PlanetTrailController.ts`
- body별 length는 `visualMath.ts`/`createSceneVisualHandlers.ts` 보정

frame mode 영향:

- `galactic` 전환 시 trail hard reset
- galactic에서 외행성 trail scale override 사용

### 9.3 Galactic 모드 길이 계산식 (현재 코드 기준)

핵심 파일:

- `packages/client/src/app/trailController.ts`
- `packages/client/src/app/visualMath.ts`

입력 상수:

- `cineParams.trailLength = 320`
- speed preset: `M=0.8`, `H=3.0`

Sun 길이:

- `sunLen = max(64, floor(320 * getGalacticTrailLengthFactor(speed) * sunModeMult * 2))`
- `sunModeMult`: `M(0.35~1)=5`, 그 외 `1` (trailController runtime 기준)

행성 길이:

- `getAdaptiveTrailLength(name, ..., speed, { trailScaleOverride })`
- `arcLen = 2π * orbitRadius * orbitCoverage * modeScale`
- `points = floor(arcLen * pointsPerUnit)`
- 최종 clamp: `max(256, min(6000, points))`
- `modeScale = baseModeScale * speedCompensation`
- `speedCompensation = min(1, max(0.15, 0.8 / speed))`
- galactic override:
  - 기본: `Saturn/Uranus/Neptune = 12`
  - 추가(M 전용): `Mercury/Venus/Earth/Mars = 4`

Galactic 모드 계산 결과:

- M (speed=0.8)
  - Sun: `96`
  - Mercury: `1710`
  - Venus: `2623`
  - Earth: `3524`
  - Mars: `4976`
  - Jupiter: `1653`
  - Saturn: `6000` (상한)
  - Uranus: `6000` (상한)
  - Neptune: `6000` (상한)
- H (speed=3.0)
  - Sun: `64` (하한)
  - Mercury: `256` (하한)
  - Venus: `256` (하한)
  - Earth: `256` (하한)
  - Mars: `331`
  - Jupiter: `440`
  - Saturn: `6000` (상한)
  - Uranus: `6000` (상한)
  - Neptune: `6000` (상한)

---

## 10. UI/UX 상태 (현재)

### 10.1 HUD (DOM)

파일: `HudOverlay.ts`

- 좌상단: 회전하는 `O` 로고 (클릭 시 fit)
- 우상단: `WebGPU`/`WebGL`
- 우하단:
  - 속도 토글 `L/M/H`
  - 프레임 토글 `C/G`

### 10.2 Corner Gizmo

파일: `CornerGizmo.ts`

- 좌하단 큐브 gizmo
- 클릭 축 정렬 + 드래그로 카메라 회전
- WebGL 오버레이 불가 시 DOM fallback

### 10.3 숨김/비활성

- Tweakpane 고급 UI는 `App.ts`에서 `display:none`
- 포커스 카메라 런타임은 현재 기본 비활성:
  - `registerSimulationTick.ts` 내부 `focusCameraEnabled = false`
  - 관련 코드가 남아 있지만 동작 경로에서 꺼져있음

---

## 11. 디버그 플래그

전역 플래그(브라우저 콘솔):

- `window.__DEBUG_FOCUS__`
  - focus 관련 로그
- `window.__DEBUG_PLANET_LIGHT__`
  - 1초 샘플 planet lighting uniform 로그
- `window.__DEBUG_PLANET_NDOTL__`
  - ndotl 디버그 뷰
- `window.__SOLBIT_RENDER_BACKEND__`
  - `'webgpu' | 'webgl'` (App에서 자동 설정)

주의:

- 로그 스팸 줄이기용 레이트 리밋이 이미 일부 적용되어 있음

---

## 12. 텍스처 현황

경로: `packages/client/public/textures/planets/*`

현재 로드 매핑(`Planet.ts`):

- Moon, Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune

Earth 추가 레이어 텍스처:

- `/textures/planets/earth/clouds.png` (있으면 사용, 없어도 fallback)

다운로드/갱신:

- `scripts/fetch_planet_textures.sh`

---

## 13. 서버 계약

파일: `packages/server/src/index.ts`

엔드포인트:

- `GET /api/planets` -> `ORBITAL_DATA`
- `GET /api/system-start` -> systemStartTime

Socket:

- `solar-pulse` (1초 주기)
- `client-ping`/`client-pong` RTT

Redis:

- `USE_REDIS !== 'false'`면 systemStartTime 유지용 연결 시도
- 실패해도 인메모리 fallback

---

## 14. 자주 수정하는 포인트 빠른 가이드

### 14.1 행성 속도/비율 조정

1. `registerSimulationTick.ts`
2. `visualMath.ts`의 `PLANET_ORBIT_SPEED_SCALE`, `ORBIT_SPEED_RATIO`
3. `config/cinematic.ts` 기본값

### 14.2 카메라 포즈/fit/모드 전환

1. `App.ts` `applyFrameModeCameraPose()`
2. `Engine.ts` `focusOnSphereAnimated()`
3. `CornerGizmo.ts` 축 정렬/드래그

### 14.3 행성 셰이더/야간 밝기/검정 이슈

1. `createPlanetMaterial.ts`
2. `Planet.setSunWorldPosition()`
3. `registerSimulationTick.ts`에서 sunWorldPos 전달 경로

### 14.4 Saturn ring 고도화

1. `SaturnRings.ts` fallback 텍스처 생성식
2. backend 분기(WebGPU/WebGL)
3. `Planet.ts`의 tiltPivot 부착 구조 확인

---

## 15. 알려진 리스크/주의사항

1. **Three 다중 인스턴스 경고**
   - 번들/의존 중복 시 WebGPU 호환 이슈 가능
2. **WebGPU + ShaderMaterial 비호환**
   - 일부 메시는 NodeMaterial/Basic fallback 필요
3. **Legacy 코드 공존**
   - focus 관련 경로 일부 남아 있으나 기본 비활성
4. **SceneManager는 현재 메인 경로 아님**
   - 실제 실행은 `App.ts + Engine.ts`

---

## 16. 권장 리팩토링 우선순위

1. `registerSimulationTick.ts` 분리
   - sun update / planets / moon / lighting / camera follow / debug 로 분리
2. `Planet.ts` 분리
   - geometry-scale / orbital update / spin / lighting bridge / ring-earthlayers bridge
3. focus 레거시 정리
   - 비활성 코드 제거 혹은 feature flag 기반 모듈화
4. 링 셰이더 경로 통합
   - WebGPU Node 기반으로 점진적 이전

---

## 17. 빠른 문제해결 체크리스트

### 행성이 검게 보일 때

1. `__DEBUG_PLANET_LIGHT__` 켜서 `uSunWorldPos` 업데이트 확인
2. `__DEBUG_PLANET_NDOTL__` 켜서 ndotl 시각 확인
3. `createPlanetMaterial.ts`의 `uNightAmbient`/`uShadowAtten` 확인

### 토성 고리가 검정/깨질 때

1. backend 확인 (`__SOLBIT_RENDER_BACKEND__`)
2. WebGPU면 fallback material path인지 확인
3. `SaturnRings.updateRadius()`에서 material/map 재생성 확인

### 모드 전환 시 트레일 꼬임

1. `App.ts`의 `hardResetTrails()` 호출 타이밍 확인
2. galactic/classic trail length 배율 확인

---

## 18. 최소 온보딩 절차 (새 AI/개발자용)

1. `App.ts`만 먼저 읽고 실행 흐름 파악
2. `registerSimulationTick.ts`에서 시간/좌표 업데이트 파악
3. `Planet.ts`, `Sun.ts`로 엔티티 내부 로직 파악
4. `createPlanetMaterial.ts`, `EarthLayers.ts`, `SaturnRings.ts`로 셰이더 경로 파악
5. 변경 후 `pnpm run typecheck`

---

## 19. 부록: 현재 핵심 상수/정책 요약

- 기본 frame mode: cinematic
- 기본 속도 프리셋: `0.2` (L)
- 자전 감속: `PLANET_ROTATION_SCALE = 0.03`
- Moon:
  - Earth-relative orbit
  - tidal lock 강제
- Saturn ring:
  - inner `1.28R`
  - outer `2.10R` (최근 축소 반영)
  - 밝기 하향 조정 반영

---

필요하면 다음 단계로, 이 문서를 기반으로 **“작업 템플릿(예: 새 행성 셰이더 추가 절차, 링 파라미터 튜닝 표준, 디버그 로그 표준)”**까지 추가 작성할 수 있다.

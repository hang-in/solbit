# SOLBIT 문서

## 개요
solbit(“Solar + Orbit”)는 WebGPU 기반의 포토리얼리스틱 셰이더 아트와 실시간 백엔드 동기화를 활용한 지속형 태양계 시뮬레이터입니다. 모듈화된 구조로 공유 천문 데이터, 서버 마스터 클록, 클라이언트 렌더러를 분리하여 확장성을 확보합니다.

## 최신 업데이트 (v0.1.8, 2026-02-19)
- Pluto-Charon 이중계(바리센터) 공전/회전 표현 및 트레일 안정화
- 포커스 카메라 동작 개선
  - 줌아웃 탈출 시 단일 스무스 전환
  - 포커스 중 자동 추적/유휴 오토 오빗 튜닝
- 포커스 UI 개선
  - 포커스/논포커스 hover 라벨 동작 분리
  - 포커스 상태에서 비대상 천체 hover 정보 차단
- Moon 포커스 이스터에그 추가
  - `/mp3/moon.mp3` 재생 플레이어(UI/볼륨/시간 표시)
  - 포커스 이탈 시 오디오 페이드아웃 정지
- 렌더 안정화
  - 카메라 depth precision/near-far 운용 보정
  - 행성 겹침/깊이 깨짐 이슈 완화

## 핵심 구성 변경
- 엔진 싱글톤 도입: `client/src/core/Engine.ts`
- TSL 모듈 폴더 추가: `client/src/shaders`
- Sun 엔티티 추가: `client/src/entities/Sun.ts`
- SolarSync 클래스화: `client/src/hooks/useSolarSync.ts`
- React 미사용, 순수 TypeScript 클래스 아키텍처

## 모노레포 구조
```
.
├─ packages
│  ├─ server     # Fastify + Socket.io, Solar Pulse(1초) 브로드캐스트
│  └─ client     # Vite + TypeScript + Three.js(WebGPU/TSL, 순수 TS)
└─ shared        # 행성 궤도 요소 및 케플러 해석기
```

## 설치 & 실행
```bash
# 설치
pnpm install

# 타입 체크(모든 워크스페이스)
pnpm run -w typecheck

# 서버 실행 (기본: 0.0.0.0:3001)
pnpm dev:server

# 클라이언트 실행 (기본: http://localhost:5173)
pnpm dev:client
```

## 서버(마스터 클록)
- Fastify + Socket.io + Redis 기반으로 매초 `solar-pulse` 이벤트를 방송합니다.
- Redis에 `systemStartTime`을 저장합니다.
- `GET /api/planets`로 ORBITAL_DATA(8행성)를 제공합니다.
- `client-ping`/`client-pong` 이벤트로 네트워크 지연을 추정합니다.
- 환경변수: `HOST`, `PORT`, `REDIS_URL`

## 클라이언트(WebGPU/TSL)
- WebGPURenderer(logarithmicDepthBuffer: true), Engine 싱글톤이 초기화/루프/리사이즈를 담당합니다.
- OrbitControls 동적 로딩, Tweakpane으로 노출/글로우 등 유니폼 조정이 가능합니다.
- Sun은 `MeshStandardNodeMaterial` + TSL 노드(FBM 예제)로 발광을 구성합니다.

## 공유 모듈(천문)
- `shared/src/astronomy.ts`에 Mercury~Neptune의 케플러 궤도 요소가 정의됩니다.
- `positionAt(name, epochMs)`로 주어진 시간의 (x,y,z) 위치를 얻습니다.

## 환경변수
```
SERVER:
  - HOST: 바인드 호스트 (기본 0.0.0.0)
  - PORT: 포트 (기본 3001)
CLIENT:
  - VITE_SOLAR_SERVER: 서버 URL (기본 http://localhost:3001)
```

## 보안/운영 노트
- 민감한 값은 `.env` 등의 환경변수로 관리하고 저장소에 커밋하지 않습니다.
- Docker 도입 시 멀티 스테이지 빌드를 활용해 이미지를 최적화하세요.

## 다음 단계
- WebGPU 호환 PostProcessing 체인(Bloom, ToneMapping) 노드 그래프화
- 행성별 전용 머티리얼/TSL 셰이더 모듈 추가
- 스케일 관리(천문단위→렌더 스케일) 및 카메라 동작 개선

## 추가 문서
- [basic.md](./basic.md)

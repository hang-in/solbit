# solbit 기본 가이드

## 변경 사항 개요
- 클라이언트 아키텍처를 순수 TypeScript 기반 클래스로 재구성했습니다.
- `Engine` 싱글톤을 도입하여 WebGPURenderer/Scene/Camera 초기화와 루프, 리사이즈를 관리합니다.
- TSL 모듈 폴더(`/src/shaders`)를 추가하고 간단한 FBM 형태의 노드 함수를 제공합니다.
- `Sun` 엔티티는 MeshStandardNodeMaterial과 TSL 노드를 사용해 발광을 구성합니다.
- 시간 동기화 로직은 `hooks/useSolarSync.ts`에서 클래스로 제공됩니다.
- 서버는 Redis를 도입하여 `systemStartTime`을 저장하고, `/api/planets`로 궤도 상수를 제공합니다.

## 디렉터리
```
packages/client/src
├─ core/Engine.ts          # 싱글톤 엔진
├─ entities/Sun.ts         # 태양 엔티티
├─ entities/Planet.ts      # 행성 엔티티(공유 궤도로 위치 갱신)
├─ shaders/fbm.ts          # TSL FBM 유틸
├─ hooks/useSolarSync.ts   # 서버 타임 동기화 클래스
└─ main.ts                 # 엔트리: Engine/Sun/SolarSync 연결
```

## 사용
```bash
pnpm dev:server
pnpm dev:client
```

## 참고
- Three.js r170+ WebGPURenderer 및 TSL을 사용합니다.
- React 등 프레임워크 의존성 없이 순수 TS 클래스 구조를 유지합니다.
- 서버는 Socket.io로 1초 Solar Pulse를 브로드캐스트하고, REST로 행성 상수를 제공합니다.

## UI/조작 추가
- 행성 클릭 포커스: 캔버스에서 행성을 클릭하면 해당 행성에 부드럽게 포커스합니다.
- 카메라 포커스 애니메이션: 목표 구체가 화면 높이의 비율만큼 차도록 거리 자동 계산 후 애니메이션 이동합니다.
- Follow Target 개선: 타겟 이동 시 카메라가 상대 오프셋을 유지하며 따라갑니다.
- 라벨: 각 행성 상단에 스프라이트 라벨이 표시됩니다.
- Scene Scale: 천문 단위(미터)를 렌더 스케일로 정규화합니다. Tweakpane에서 실시간 조정 가능합니다.
- Fit Solar System: 버튼으로 태양계를 한 화면에 맞춰 봅니다.


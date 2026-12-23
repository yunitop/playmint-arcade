# Poki · CrazyGames 제출 안내 (PlayMint)

PlayMint는 순수 HTML5 정적 게임 5종이라 **Poki / CrazyGames 같은 웹게임 포털**에 제출하기 좋은 구조입니다.
이 문서는 포털 제출용으로 무엇을 바꾸고 준비해야 하는지 정리한 체크리스트입니다. (각 포털의 최신 규정·수익 배분 조건은 제출 시점에 포털 개발자 센터에서 반드시 다시 확인하세요 — 수치는 변동될 수 있어 적지 않았습니다.)

## 0. 포털 제출용 빌드 만들기 (공통)

현재 사이트(`playmint-arcade`)는 자체 AdSense 자리와 5개 게임 허브 구조입니다. 포털에는 보통 **게임 1개 단위**로 제출하므로 아래처럼 "포털 빌드" 복사본을 만듭니다.

1. 폴더 복사: `playmint-arcade/` → `playmint-poki-rally60/` (게임별 1개씩)
2. `config.js`에서 `adsense.enabled = false` 로 (포털이 광고를 관리하므로 자체 광고 금지)
3. 외부 이동 링크 제거: 헤더/푸터의 `GitHub`, `privacy`·`terms` 링크는 포털 정책에 따라 제거하거나 `게임 정보` 버튼 안으로 숨김. 다른 PlayMint 게임 링크(`More games`)도 제거.
4. Google Fonts `<link>` 제거(또는 폰트 파일 self-host) — 포털은 외부 네트워크 요청을 제한하는 경우가 많습니다. 제거해도 `styles.css`의 시스템 폰트 fallback으로 정상 동작합니다.
5. 시작 페이지 변경: 해당 게임 HTML(예: `games/rally60.html`)을 루트 `index.html`로 복사하고 리소스 경로를 상대경로로 정리 (`/styles.css` → `styles.css` 등).
6. QA 훅(`window.__playmint*`)은 그대로 두거나 제거 가능 — 동작에는 영향 없음.

## 1. Poki 제출 체크리스트

- [ ] **Poki for Developers** 계정 생성 (developers.poki.com) → 새 게임 제출
- [ ] SDK 연동 — `<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>`
  - `PokiSDK.init()` 을 첫 로딩 시 호출하고 완료 후 `PokiSDK.gameLoadingFinished()`
  - 게임 시작/재개 → `PokiSDK.gameplayStart()`, 일시정지/게임오버/탭 이탈 → `PokiSDK.gameplayStop()`
  - **광고 지점**: 게임 오버 화면의 "Play again" 직전에 `PokiSDK.commercialBreak()` (플레이 도중에는 절대 금지)
  - 리워드가 필요 없다면 `rewardedBreak`는 생략 가능
- [ ] 게임 밖으로 나가는 외부 링크·로그인·결제 없음 (현재 구조: 로그인·결제 없음 ✅)
- [ ] 모바일 + 데스크톱 모두 플레이 가능 (현재 5종 모두 터치·키보드 지원 ✅)
- [ ] 게임 설명·조작법·아이콘/스크린샷·(있다면) 영상 준비 — `og-image.png`, `downloads/playmint-*.png` 재활용 가능
- [ ] 파일 크기·로딩 시간 기준 확인 (포털 최신 기준 확인). 현재 전체 정적 자산은 수 MB 이하로 가볍습니다.
- [ ] 제출 전 포털의 테스트 모드/QA 툴로 로딩→플레이→게임오버→재시작 흐름 확인

### 코드에 넣을 SDK 훅 위치 (예: `js/games/rally60.js`)

| 시점 | 호출 |
|------|------|
| 페이지 로드 | `PokiSDK.init().then(() => PokiSDK.gameLoadingFinished())` |
| `startGame()` | `PokiSDK.gameplayStart()` |
| `togglePause(true)` / `endGame()` | `PokiSDK.gameplayStop()` |
| "Play again" 버튼 | `PokiSDK.commercialBreak().then(startGame)` |

(다른 게임도 동일: Merge는 `startGame`/`checkState`의 오버레이 시점, WordMint는 `submitGuess` 완료·`showResult` 시점, Holo는 `startTimer`/`finishGame` 시점이 기준입니다.)

## 2. CrazyGames 제출 체크리스트

- [ ] **CrazyGames Developer** 계정 생성 (developer.crazygames.com) → HTML5 게임 업로드(zip) 또는 외부 호스팅 URL 제출
- [ ] SDK 연동 — `<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>`
  - `await CrazyGames.SDK.init()`
  - 로딩 시작/끝: `CrazyGames.SDK.game.loadingStart()` · `loadingStop()`
  - 플레이 시작/끝: `CrazyGames.SDK.game.gameplayStart()` · `gameplayStop()`
  - 광고: `CrazyGames.SDK.ad.requestAd('midgame', { adFinished, adError, adStarted })` — 게임 오버 → 재시작 사이에만
  - 좋은 순간: `CrazyGames.SDK.game.happytime()` (신기록 달성 시 — 예: `state.newBest` 브랜치)
- [ ] 자체 광고(AdSense)·외부 네트워크(Google Fonts) 제거, 외부 이동 링크 제거
- [ ] 게임은 100% 클라이언트에서 동작(서버 없음) — 요건 충족 ✅
- [ ] zip 업로드 시 `index.html`이 zip 루트에 있도록
- [ ] 커버 이미지·스크린샷·설명 준비 (Daily 카테고리에는 WordMint Daily가 특히 잘 맞고, 캐주얼 카테고리에는 Merge Pulse·Holo Match, 아케이드에는 Rally 60)

## 3. 제출 우선순위 제안

1. **WordMint Daily** — "매일 1문제 + 그리드 공유"는 포털에서 재방문 유도가 가장 강한 포맷 (일일 콘텐츠 카테고리).
2. **Merge Pulse** — 2048 계열은 검색·플레이 수요가 꾸준한 캐주얼 퍼즐.
3. **Rally 60** — 1분 아케이드 액션으로 차별화.
4. **Holo Match** — 짧은 세션용 기억력 게임.
5. **BlockMint** — 클래식 낙하 블록 퍼즐(7-bag·SRS·홀드·고스트·콤보/QUAD)로 퍼즐 카테고리 수요가 탄탄합니다.

## 4. 대안 유통 채널 (같은 빌드 재활용 가능)

- **GameDistribution**, **Y8 Games**, **Newgrounds**, **itch.io(HTML5)**, **CrazyGames** — 모두 HTML5 zip/정적 파일을 받는 곳입니다. 각 사이트의 SDK·광고 정책만 확인해 포털 빌드에 적용하면 됩니다.
- 자체 호스팅(`playmint-arcade.vercel.app`)의 AdSense는 포털 제출과 별개로 유지합니다 (포털 빌드에만 자체 광고를 끕니다).

## 5. 남은 확인 사항 (제출 전 포털에서 직접 확인)

- 포털별 수익 배분율·최소 지급액·독점 여부 조항
- 포털 심사 기준의 최소 콘텐츠/로딩 시간/해상도 요구치
- SDK 버전·함수명 업데이트 여부 (이 문서의 SDK 이름은 각 포털의 공개 문서 기준 예시)

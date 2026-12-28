# ⚽ 승부예측 일정 자동 갱신 가이드 (v8.1 · ESPN 키리스 공개 API + GitHub Actions)

승부예측은 루트의 **`matches.json`** 파일을 읽어 경기 카드를 보여 줍니다.
v8.1부터는 **API 키가 전혀 필요 없습니다** — ESPN 공개 API에서 2026-27 EPL(`eng.1`) · 라리가(`esp.1`)의
**실제 순위표(1~20위)와 예정/최근 종료 경기**를 바로 받아 `matches.json`(`"source": "espn"`)에 채워 두었고,
화면에는 **`실시간 일정 (ESPN)`** 배지가 표시됩니다. (샘플 `"source": "sample"` 이면 `샘플 일정` 배지)

> GitHub Actions(서버)가 2시간마다 `node scripts/fetch-matches.mjs` 를 실행해 `matches.json` 을 자동 갱신·커밋합니다.
> **Secret 등록은 필요 없습니다!**

---

## 1단계: 저장소 파일 배치 확인
zip(`campsite-3d-v8.1.zip`)을 풀어 나온 파일을 저장소 루트에 올리면 아래 구조가 됩니다.

```
index.html · style.css · app.js · arcade.js · predictions.js · lotto.js · multiplayer.js · config.js
three.min.js · matches.json · schema.sql · schema-v8.sql
scripts/fetch-matches.mjs
.github/workflows/update-matches.yml
```

- `.github` 폴더는 숨김 폴더라 파일 탐색기에서 안 보일 수 있습니다.
  GitHub 웹에서 **Add file → Upload files** 로 올릴 때는 `.github/workflows/update-matches.yml` 경로가 유지되도록
  `scripts`·`.github` 폴더째 끌어다 놓으면 됩니다.
- `scripts/fetch-matches.mjs` 와 `.github/workflows/update-matches.yml` 이 있어야 자동 갱신이 동작합니다.
  (웹사이트 실행 자체에는 필요 없고, 자동 갱신에만 필요합니다.)

## 2단계: 첫 실행하기 (선택 — 이미 실제 일정이 들어 있어요)
1. 저장소 상단 **Actions** 탭 클릭
2. 왼쪽 목록에서 **Update matches.json (EPL · LaLiga · ESPN keyless)** 선택
3. 오른쪽 **Run workflow** 버튼 → **Run workflow** 한 번 더 클릭 (수동 실행)
4. 1~2분 뒤 초록색 체크가 뜨면 성공! 저장소의 `matches.json` 이 최신 실제 일정으로 바뀝니다.
5. 이후로는 **2시간마다 자동 실행**되고, 내용이 바뀐 경우에만 자동 커밋·푸시됩니다.
   (`git push` 권한 오류가 나면 Settings → Actions → General → Workflow permissions 에서
   **Read and write permissions** 를 선택하세요. 워크플로 파일에 `permissions: contents: write` 도 들어 있습니다.)

## ESPN 공개 API (키 불필요)
- EPL 순위: `https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings`
- 라리가 순위: `https://site.api.espn.com/apis/v2/sports/soccer/esp.1/standings`
- EPL 경기: `https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=YYYYMMDD`
- 라리가 경기: `https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=YYYYMMDD`
- 오늘(KST) 기준 **-7일 ~ +14일**을 하루씩 조회합니다.
  (ESPN scoreboard 는 `dates=YYYYMMDD-YYYYMMDD` 범위 질의를 HTTP 400 으로 거부해서, 하루씩 요청해 합칩니다.)
- 리그마다 **다가오는 4경기(가까운 순 · `SCHEDULED`/`IN_PLAY`) + 최근 종료 4경기(`FINISHED`, 최신순)** 를 `matches.json` 에 담습니다.
- 팀 한글명은 스크립트 안 `TEAM_KO` 표(2026-27 EPL·라리가 20팀씩 — 승격팀 Ipswich·Coventry·Hull City·Málaga·Racing Santander·Deportivo 포함)로 바꾸고,
  표에 없는 팀은 ESPN `displayName`/`shortDisplayName` 그대로 표시합니다.

---

## 로컬에서 직접 실행 / 문제 해결
```bash
# Node.js 18 이상 필요 · API 키 없이 바로 실행!
node scripts/fetch-matches.mjs
# → 루트의 matches.json 갱신 (순위·일정이 그대로면 updatedAt 유지 = "변경 없음")

# 다른 경로에 저장
node scripts/fetch-matches.mjs --out /tmp/matches.json

# 기준 시각 고정 (테스트용)
node scripts/fetch-matches.mjs --now 2026-12-28T12:00:00Z --quiet
```
- `matches.json` 이 바뀌지 않음 : 순위·일정이 그대로면 정상입니다. (다음 경기까지 기다리면 됩니다)
- ESPN 응답 실패(HTTP 4xx/5xx · 네트워크 차단) : 잠시 뒤 다시 실행하세요. 스크립트는 일부 날짜가 비어도 나머지로 계속 진행합니다.
- API 키 없이도 친구들과 놀고 싶다면: 앱 안 **⚽ 승부예측 → 🛠️ 관리** 탭에서
  경기를 직접 추가하고 결과(`홈 승`/`무`/`원정 승`)를 수동 입력할 수 있습니다(로컬 + `camp_state.manual_matches` 연동).

## (선택) 레거시 보조 — football-data.org 무료 API
ESPN 대신 예전처럼 football-data.org v4 를 쓰고 싶을 때만:
1. https://www.football-data.org/ 에서 무료 API Token 발급
2. GitHub 저장소 **Settings → Secrets and variables → Actions → New repository secret** 에
   이름 **`FOOTBALL_DATA_API_KEY`** 로 값 등록
3. 워크플로 실행 명령을 `node scripts/fetch-matches.mjs --source football-data` 로 바꾸고 실행
   (로컬: `FOOTBALL_DATA_API_KEY=키 node scripts/fetch-matches.mjs --source football-data`)
- 기본 소스는 언제나 ESPN(키리스)이며, `--source football-data` + 키를 명시한 경우에만 football-data.org 응답을 변환합니다.

## 배당 규칙 (순위 기반 차등 — v8.0과 100% 동일)
`gap = awayRank - homeRank` (양수면 홈팀이 더 높은 순위 = 강팀), 순위가 없으면 기본 10위.

| 상황 | 홈 승 | 무 | 원정 승 |
|---|---|---|---|
| 비슷한 전력 `abs(gap) <= 2` | 1.5x | 1.9x | 1.5x |
| 강팀(정배) | `1.4 - (abs(gap)-2)*0.04` → **최소 1.0x** | `1.7 + min(0.5, abs(gap)*0.03)` | `1.8 + (abs(gap)-2)*0.12` → **최대 3.0x** |
| 약팀(역배) | 위 정배/역배 대칭 | 위와 동일 | 위 정배/역배 대칭 |

모든 배당은 소수점 1자리 반올림(`Math.round(x * 10) / 10`)입니다. (예: `abs(gap)=10` → 정배 1.1x · 무 2.0x · 역배 2.8x)

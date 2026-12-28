# ⚽ 승부예측 일정 자동 갱신 가이드 (v8.0 · football-data.org 무료 API + GitHub Actions)

승부예측은 루트의 **`matches.json`** 파일을 읽어 경기 카드를 보여 줍니다.
배포 직후에는 기본 **샘플 일정**(`"source": "sample"` — 화면에 `샘플 일정` 배지 표시)이 들어 있어서
API 키 없이도 예측·배당·정산을 바로 체험할 수 있어요.

실제 EPL · 라리가 순위와 일정으로 자동 갱신하려면 아래 4단계만 따라 하면 됩니다.
(모두 무료 · CORS 걱정 없음 — GitHub Actions 서버에서 스크립트가 대신 받아 `matches.json`에 커밋합니다.)

---

## 1단계: football-data.org 무료 가입 & API 키 발급
1. https://www.football-data.org/ 접속 → **Get a free API token** 클릭
2. 이메일 주소만 입력하면 가입 완료(무료 티어: EPL(PL) · 라리가(PD) 포함 12개 리그 · 분당 10회 제한)
3. 받은 메일함에서 확인 링크를 누르면 **API Token** 이 발급됩니다 (예: `a1b2c3d4e5f6...` 32자리)
4. 키는 비밀번호처럼 보관하세요. (코드·저장소에 직접 적지 않고 아래 Secret에만 넣습니다)

> 무료 티어는 분당 10회 / 하루 100회 정도의 요청 한도가 있습니다.
> 이 워크플로는 2시간마다 4회 요청(PL·PD 각각 순위+경기)만 사용하므로 한도 안에서 충분합니다.

## 2단계: GitHub 저장소에 Secret 등록
1. 코드를 올린 GitHub 저장소 페이지로 이동
2. 상단 **Settings** → 왼쪽 **Secrets and variables** → **Actions** 클릭
3. **New repository secret** 버튼 클릭
4. 이름(Name): **`FOOTBALL_DATA_API_KEY`** (정확히 이 이름!)
5. 값(Secret): 1단계에서 받은 API Token 붙여넣기 → **Add secret**

## 3단계: 저장소 파일 배치 확인
zip(`campsite-3d-v8.zip`)을 풀어 나온 파일을 저장소 루트에 올리면 아래 구조가 됩니다.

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

## 4단계: 첫 실행하기
1. 저장소 상단 **Actions** 탭 클릭
2. 왼쪽 목록에서 **Update matches.json (EPL · LaLiga)** 선택
3. 오른쪽 **Run workflow** 버튼 → **Run workflow** 한 번 더 클릭 (수동 실행)
4. 1~2분 뒤 초록색 체크가 뜨면 성공! 저장소의 `matches.json`이 실제 일정으로 바뀌고,
   `source`가 `"football-data.org"`로, 화면의 `샘플 일정` 배지가 사라집니다.
5. 이후로는 **2시간마다 자동 실행**되고, 내용이 바뀐 경우에만 자동 커밋·푸시됩니다.
   (`git push` 권한 오류가 나면 Settings → Actions → General → Workflow permissions 에서
   **Read and write permissions** 를 선택하세요. 워크플로 파일에 `permissions: contents: write` 도 들어 있습니다.)

---

## 로컬에서 직접 실행 / 문제 해결
```bash
# Node.js 18 이상 필요
FOOTBALL_DATA_API_KEY=발급받은키 node scripts/fetch-matches.mjs
# → 루트의 matches.json 갱신 (변경 없으면 그대로)

# 다른 경로에 저장
FOOTBALL_DATA_API_KEY=발급받은키 node scripts/fetch-matches.mjs --out /tmp/matches.json
```
- `HTTP 403` / `401` : Secret 이름이 `FOOTBALL_DATA_API_KEY` 인지, 키 앞뒤 공백이 없는지 확인하세요.
- `HTTP 429` : 무료 한도(분당 10회) 초과 — 잠시 뒤 수동 실행하세요.
- `matches.json` 이 바뀌지 않음 : 주말/주중에 경기가 없거나 이미 최신이면 정상입니다.
- API 키 없이도 친구들과 놀고 싶다면: 앱 안 **⚽ 승부예측 → 🛠️ 관리** 탭에서
  경기를 직접 추가하고 결과(`홈 승`/`무`/`원정 승`)를 수동 입력할 수 있습니다(로컬 + `camp_state.manual_matches` 연동).

## 배당 규칙 (순위 기반 차등)
`gap = awayRank - homeRank` (양수면 홈팀이 더 높은 순위 = 강팀), 순위가 없으면 기본 10위.

| 상황 | 홈 승 | 무 | 원정 승 |
|---|---|---|---|
| 비슷한 전력 `abs(gap) <= 2` | 1.5x | 1.9x | 1.5x |
| 강팀(정배) | `1.4 - (abs(gap)-2)*0.04` → **최소 1.0x** | `1.7 + min(0.5, abs(gap)*0.03)` | `1.8 + (abs(gap)-2)*0.12` → **최대 3.0x** |
| 약팀(역배) | 위 정배/역배 대칭 | 위와 동일 | 위 정배/역배 대칭 |

모든 배당은 소수점 1자리 반올림(`Math.round(x * 10) / 10`)입니다. (예: `abs(gap)=10` → 정배 1.1x · 무 2.0x · 역배 2.8x)

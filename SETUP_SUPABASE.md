# Supabase 무료 실시간 연동 가이드 (v5 · 이미 연결 완료)

> **v8.0 추가 SQL 안내** — ⚽ 승부예측 · 🎟️ 미니로또는 새 테이블 3개(`camp_match_picks`, `camp_lotto_tickets`, `camp_lotto_draws`)와 `camp_state.manual_matches` 컬럼을 사용합니다.
> Supabase 대시보드 → **SQL Editor** → **New query** → 이 폴더의 **`schema-v8.sql`** 내용 전체를 붙여넣고 **Run** 하세요. (또는 `schema.sql` 전체 — 재실행해도 안전한 `if not exists` · `do $$ ... exception when duplicate_object` 구문)
> SQL을 아직 실행하지 않아도 앱은 깨지지 않고, 각 모달에 **`DB 테이블 미적용 · 로컬 체험 모드`** 배지를 띄우고 이 기기(localStorage)에서 동작합니다.
> ⚠️ 신규 테이블에는 **`grant all on table ... to anon, authenticated`** 권한 부여가 반드시 포함되어야 합니다(최신 Supabase는 grant 없이는 anon 요청이 거부됨). `schema-v8.sql`에 이미 들어 있으니 그대로 실행하면 됩니다.

> v3에서 이미 Supabase 연결을 마쳤다면 **아무것도 다시 할 필요 없어요!** `config.js`에 실제 주소·anon 키·입장 코드(`camp2027`)가 들어 있고, v5는 기존 테이블·정책·데이터를 그대로 사용합니다. 아래는 처음부터 새로 만들 때의 참고용 순서입니다.

이 파일을 따라 하시면 친구 5명이 **같은 3D 캠핑장에서 실시간으로 만나고, 채팅하고, 텐트·마당 소품·게시판·랭킹을 공유**할 수 있어요! (무료 티어로 충분합니다.)

## 1단계: 무료 프로젝트 만들기
1. https://supabase.com 접속 → GitHub 등으로 무료 로그인
2. **New project** 클릭
   - Name: `our-camp-2027` (자유롭게)
   - Database Password: 아무거나 안전하게 설정
   - Region: **Northeast Asia (Seoul)** 추천 (속도 빠름!)
3. 프로젝트 생성 완료까지 1분 대기

## 2단계: DB 테이블 만들기 (복사·붙여넣기 1번)
1. 왼쪽 메뉴 **SQL Editor** → **New query**
2. 이 폴더의 `schema.sql` 파일 내용을 전부 복사해 붙여넣고 **Run** 클릭
3. 성공 메시지(`Success`)가 뜨면 끝!

> **v3에서 이미 만든 DB가 있다면 이 단계는 건너뜁니다.** v5는 새 컬럼·새 테이블이 없어서 추가 SQL 없이 그대로 동작합니다.

## 3단계: `config.js`에 주소와 키 넣기
1. Supabase 왼쪽 아래 **Settings** → **API** 이동
2. **Project URL** 복사 → `config.js`의 `SUPABASE_URL`에 붙여넣기
3. **anon public** 키 복사 → `config.js`의 `SUPABASE_ANON_KEY`에 붙여넣기
4. 원하면 `ROOM_CODE`를 친구들만 아는 비밀번호로 변경 (기본: `camp2027`)

> **보안 팁**: `service_role` 키는 절대 넣지 마세요! 반드시 **`anon` / `public`** 키만 사용합니다.

## 4단계: 무료 웹 배포 & 친구 5명 초대
1. `campsite-3d-v5.zip`을 풀어 나온 파일 전부(`index.html`, `style.css`, `app.js`, `multiplayer.js`, `config.js`, `three.min.js`)를 **GitHub Pages** / **Cloudflare Pages** / **Vercel**에 업로드 (기존 배포가 있으면 덮어쓰기)
2. 생성된 주소를 단톡방에 공유 + 입장 코드(`ROOM_CODE`) 알려 주기!
3. 앞으로 기능·미니게임·캐릭터 파츠를 추가해 다시 올려도 **Supabase DB의 게시판 글·랭킹·텐트 등급·플레이어 기록은 그대로 유지**됩니다.

## v8.0에서 추가로 실행할 것
1. **`schema-v8.sql`** 을 SQL Editor에서 실행 → `camp_match_picks` · `camp_lotto_tickets` · `camp_lotto_draws` 테이블 + `camp_state.manual_matches` 컬럼 생성, RLS 공용 정책, `grant all ... to anon, authenticated`, `supabase_realtime` publication 등록.
2. 실행 후 승부예측 · 미니로또 모달의 `DB 테이블 미적용 · 로컬 체험 모드` 배지가 사라지고 `🟢 실시간 연동` 배지로 바뀝니다. (미니로또는 20:35 추첨 결과가 `camp_lotto_draws`에 1회만 저장되어 친구 모두 같은 번호를 봅니다)
3. 승부예측 실제 일정 자동 갱신은 `SETUP_MATCHES.md` 참고(football-data.org 무료 키 + GitHub Actions). API 키 없이도 `matches.json` 샘플 일정과 🛠️ 관리 탭 수동 경기/결과로 바로 놀 수 있습니다.

## v5에서 실시간으로 공유되는 것
- 친구의 🐑 양 캐릭터(양털·모자·안경·목장식 등 실시간 반영)와 이동·달리기·2단 점프·인사·공격 모션
- 친구의 **텐트 레벨**(텐트 위 `OO의 텐트 · Lv.N` 라벨과 오라·파티클까지)과 **마당 소품** 배치
- 친구의 **마지막 채팅** (화면 상단 `💬 마지막 대화` 고정 바 + 머리 위 말풍선)
- 친구의 **축구 팀 컬러**(A팀 빨강 / B팀 파랑 — 포인트 색 + 닉네임 색), **A팀 vs B팀 스코어**, **골 연출(GOAL! 배너·폭죽)**
- 친구의 **불멍 앉기** 상태, **물고기 도감 자랑하기** 채팅·게시판 공유
- 게시판 쪽지, 5인 랭킹(점수·텐트 레벨), 모닥불 장작 수
- v5의 새 기록(장작 최고 기록, 도감 수집, 초성 퀴즈 정답 수)은 기존 `profile.__v4`(jsonb) 안에 함께 저장됩니다.

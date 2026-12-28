-- =========================================================
-- 우리만의 3D 캠핑장 아지트 v8.0 · 승부예측 ⚽ + 미니로또 🎟️ 추가 SQL
--   Supabase 대시보드 → SQL Editor → New query → 전체 붙여넣기 → Run
--   (여러 번 실행해도 안전: if not exists · drop policy if exists · do $$ exception 처리)
--
-- ※ 이 SQL을 아직 실행하지 않아도 앱은 절대 깨지지 않습니다.
--    앱이 테이블 없음(404/42P01)을 감지하면 모달 안에
--    "DB 테이블 미적용 · 로컬 체험 모드" 배지를 띄우고 이 기기(localStorage)에서 안전하게 동작합니다.
-- =========================================================

-- 1. ⚽ 승부예측: 경기·유저별 1개 예측 (match_id + player_id 복합 PK)
create table if not exists camp_match_picks (
  match_id text not null,
  player_id text not null,
  name text,
  pick text not null check (pick in ('HOME_TEAM', 'DRAW', 'AWAY_TEAM')),
  bet integer not null default 0,
  all_in boolean not null default false,
  odds numeric(4, 1) not null default 1.5,
  settled boolean not null default false,
  won boolean,
  payout integer not null default 0,
  xp integer not null default 0,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  primary key (match_id, player_id)
);

-- 2. 🎟️ 미니로또: 회차별 티켓 (1~15 중 4개 · 회차당 1인 최대 10장 · 20:30 KST 마감)
create table if not exists camp_lotto_tickets (
  id text primary key,
  round_date text not null,
  player_id text not null,
  name text,
  numbers jsonb not null,
  ticket_no integer not null default 1,
  price integer not null default 20,
  claimed boolean not null default false,
  prize integer not null default 0,
  rank integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists camp_lotto_tickets_round_idx on camp_lotto_tickets (round_date);

-- 3. 🎟️ 미니로또: 회차별 당첨번호 (20:35 KST 이후 최초 1회 공정 추첨 → round_date PK로 충돌 무시)
create table if not exists camp_lotto_draws (
  round_date text primary key,
  numbers jsonb not null,
  bonus integer not null,
  jackpot integer not null default 300,
  winner_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- 4. 🛠️ 승부예측 관리 탭: 방장 수동 경기·결과 (camp_state 행 id=1의 jsonb 컬럼)
alter table camp_state add column if not exists manual_matches jsonb not null default '{}'::jsonb;

-- ---- RLS 활성화 + 5인 아지트 공용 정책 (기존 camp_* 테이블과 동일하게 anon 공용) ----
alter table camp_match_picks enable row level security;
alter table camp_lotto_tickets enable row level security;
alter table camp_lotto_draws enable row level security;

drop policy if exists "camp_match_picks_all" on camp_match_picks;
create policy "camp_match_picks_all" on camp_match_picks for all using (true) with check (true);

drop policy if exists "camp_lotto_tickets_all" on camp_lotto_tickets;
create policy "camp_lotto_tickets_all" on camp_lotto_tickets for all using (true) with check (true);

drop policy if exists "camp_lotto_draws_all" on camp_lotto_draws;
create policy "camp_lotto_draws_all" on camp_lotto_draws for all using (true) with check (true);

-- ---- anon / authenticated 권한 부여 (최신 Supabase 필수!) ----
grant usage on schema public to anon, authenticated;
grant all on table public.camp_match_picks to anon, authenticated;
grant all on table public.camp_lotto_tickets to anon, authenticated;
grant all on table public.camp_lotto_draws to anon, authenticated;

-- ---- 실시간 구독(Realtime) publication 안전 등록 (이미 등록돼 있어도 오류 없음) ----
do $$ begin
  alter publication supabase_realtime add table camp_match_picks;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table camp_lotto_tickets;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table camp_lotto_draws;
exception when duplicate_object then null; end $$;

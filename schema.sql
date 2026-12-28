-- 우리만의 3D 캠핑장 아지트 v5 · Supabase DB 스키마 (v3와 동일 — v5는 추가 SQL이 필요 없습니다)
-- v5의 새 데이터(무한 텐트 레벨, 마당 소품, 장작 최고 기록, 낚시 도감 수집, 초성 퀴즈 정답, 팀 컬러)는
-- 기존 camp_players.profile(jsonb) 안의 __v4 키와 tent_lv 컬럼, 실시간 broadcast로 저장·동기화됩니다.
-- 팀 스코어/골/채팅/도감 자랑은 broadcast와 camp_notes(게시판)만으로 동작합니다.
-- v3 DB를 이미 만든 경우 이 파일을 다시 실행하지 않아도 됩니다. (다시 실행해도 if not exists 라 무해)
-- Supabase 대시보드 → SQL Editor → New query → 전체 붙여넣기 → Run

-- 1. 캠퍼(친구) 프로필 & 랭킹 테이블
create table if not exists camp_players (
  player_id text primary key,
  name text not null,
  profile jsonb not null default '{}'::jsonb,
  score integer not null default 0,
  tent_lv integer not null default 1,
  goals integer not null default 0,
  fish_best integer not null default 0,
  streak integer not null default 1,
  updated_at timestamptz not null default now()
);

-- 2. 공용 게시판 쪽지 테이블
create table if not exists camp_notes (
  id bigint generated always as identity primary key,
  author text not null,
  text text not null,
  likes integer not null default 0,
  created_at timestamptz not null default now()
);

-- 3. 공용 캠핑장 상태(모닥불 장작 등) 테이블
create table if not exists camp_state (
  id integer primary key default 1,
  fire_logs integer not null default 3,
  updated_at timestamptz not null default now()
);

insert into camp_state (id, fire_logs)
values (1, 3)
on conflict (id) do nothing;

-- RLS 활성화 및 5인 아지트 공용 정책 (간편 운영용)
alter table camp_players enable row level security;
alter table camp_notes enable row level security;
alter table camp_state enable row level security;

drop policy if exists "camp_players_all" on camp_players;
create policy "camp_players_all" on camp_players for all using (true) with check (true);

drop policy if exists "camp_notes_all" on camp_notes;
create policy "camp_notes_all" on camp_notes for all using (true) with check (true);

drop policy if exists "camp_state_all" on camp_state;
create policy "camp_state_all" on camp_state for all using (true) with check (true);

-- 실시간 구독(Realtime) 활성화
alter publication supabase_realtime add table camp_notes;
alter publication supabase_realtime add table camp_state;
alter publication supabase_realtime add table camp_players;

-- anon / authenticated 권한 부여 (최신 Supabase 필수)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.camp_players, public.camp_notes, public.camp_state to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

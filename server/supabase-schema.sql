-- Run this in your Supabase Dashboard -> SQL Editor to enable saved watchlists
create table if not exists public.library_entries (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text not null,
  source text not null check (source in ('tmdb', 'anilist', 'curated')),
  type text not null check (type in ('movie', 'series', 'anime')),
  status text not null check (status in ('watching', 'completed', 'plan_to_watch', 'favourite', 'dropped', 'on_hold')),
  title text not null,
  poster_path text default '',
  user_rating numeric,
  notes text default '',
  watched_episodes integer[] default '{}',
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(user_id, external_id, source)
);

alter table public.library_entries enable row level security;

-- User requests, content updates, and issue reports
create table if not exists public.user_requests (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null,
  user_name text not null,
  user_email text not null,
  category text not null check (category in ('movie', 'series', 'anime', 'issue', 'other')),
  subject text not null,
  language_or_platform text default '',
  details text not null,
  status text not null default 'open' check (status in ('open', 'reviewed', 'resolved')),
  owner_reply text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.user_requests enable row level security;

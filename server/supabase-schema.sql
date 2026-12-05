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

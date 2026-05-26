## Create the empty Supabase DB tables

Your app is configured for Supabase REST at:
`https://pywjkmbxbvybduqhywxr.supabase.co/rest/v1/`

There should be a `schema.sql` file beside this README.

If you don’t see it, you can paste the SQL below directly into the Supabase SQL Editor and run it.

```sql
begin;

create table if not exists public.pqa_sops (
  id text primary key,
  name text not null,
  category text not null,
  file_name text,
  content text not null,
  uploaded_by text not null,
  uploaded_at timestamptz not null default now(),
  version text
);

create table if not exists public.pqa_reports (
  id text primary key,
  name text not null,
  doc_type text not null,
  report_date text,
  created_at timestamptz not null default now(),
  uploaded_by text not null,
  content text not null,
  ai_result jsonb
);

create table if not exists public.pqa_flags (
  id text primary key,
  report_id text not null references public.pqa_reports(id) on delete cascade,
  report_name text,
  severity text not null,
  category text,
  issue text not null,
  recommendation text,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  created_by text,
  resolution text,
  resolved_by text,
  resolved_at timestamptz
);

create table if not exists public.pqa_log (
  id text primary key,
  type text not null,
  action text not null,
  timestamp timestamptz not null default now(),
  user_id text
);

create index if not exists pqa_reports_report_date_idx on public.pqa_reports (report_date);
create index if not exists pqa_reports_uploaded_by_idx on public.pqa_reports (uploaded_by);
create index if not exists pqa_sops_category_idx on public.pqa_sops (category);
create index if not exists pqa_flags_status_idx on public.pqa_flags (status);
create index if not exists pqa_flags_severity_idx on public.pqa_flags (severity);
create index if not exists pqa_flags_report_id_idx on public.pqa_flags (report_id);
create index if not exists pqa_log_user_id_idx on public.pqa_log (user_id);

alter table public.pqa_sops disable row level security;
alter table public.pqa_reports disable row level security;
alter table public.pqa_flags disable row level security;
alter table public.pqa_log disable row level security;

grant all on table public.pqa_sops to anon;
grant all on table public.pqa_reports to anon;
grant all on table public.pqa_flags to anon;
grant all on table public.pqa_log to anon;

grant all on table public.pqa_sops to authenticated;
grant all on table public.pqa_reports to authenticated;
grant all on table public.pqa_flags to authenticated;
grant all on table public.pqa_log to authenticated;

commit;
```



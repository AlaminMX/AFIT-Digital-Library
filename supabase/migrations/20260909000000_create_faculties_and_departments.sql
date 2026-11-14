-- Faculty and department catalogue used by the public landing page.
create table if not exists public.faculties (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  is_visible boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  name text not null,
  slug text not null unique,
  description text,
  is_visible boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists departments_faculty_id_display_order_idx
  on public.departments (faculty_id, display_order);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists faculties_set_updated_at on public.faculties;
create trigger faculties_set_updated_at
before update on public.faculties
for each row execute function public.set_updated_at();

drop trigger if exists departments_set_updated_at on public.departments;
create trigger departments_set_updated_at
before update on public.departments
for each row execute function public.set_updated_at();

alter table public.faculties enable row level security;
alter table public.departments enable row level security;

drop policy if exists "Anonymous users can read visible faculties" on public.faculties;
create policy "Anonymous users can read visible faculties"
on public.faculties
for select
to anon
using (is_visible = true);

drop policy if exists "Anonymous users can read visible departments" on public.departments;
create policy "Anonymous users can read visible departments"
on public.departments
for select
to anon
using (is_visible = true);

-- Placeholder only: AFIT must replace this structure with real institutional data before launch.
insert into public.faculties (name, slug, description, display_order)
select v.name, v.slug, v.description, v.display_order
from (
  values
    ('Faculty of Engineering', 'engineering', 'Placeholder faculty for engineering programmes.', 1),
    ('Faculty of Computing and Informatics', 'computing-and-informatics', 'Placeholder faculty for computing programmes.', 2),
    ('Faculty of Science', 'science', 'Placeholder faculty for science programmes.', 3),
    ('Faculty of Business and Management', 'business-and-management', 'Placeholder faculty for management programmes.', 4),
    ('Faculty of Social Sciences', 'social-sciences', 'Placeholder faculty for social science programmes.', 5)
) as v(name, slug, description, display_order)
where not exists (
  select 1 from public.faculties f where f.slug = v.slug
)
on conflict (slug) do nothing;

insert into public.departments (faculty_id, name, slug, description, display_order)
select
  f.id,
  d.name,
  d.slug,
  d.description,
  d.display_order
from (
  values
    ('engineering', 'Department of Civil Engineering', 'civil-engineering', 'Placeholder department.', 1),
    ('engineering', 'Department of Electrical Engineering', 'electrical-engineering', 'Placeholder department.', 2),
    ('computing-and-informatics', 'Department of Computer Science', 'computer-science', 'Placeholder department.', 1),
    ('computing-and-informatics', 'Department of Information Systems', 'information-systems', 'Placeholder department.', 2),
    ('science', 'Department of Mathematics', 'mathematics', 'Placeholder department.', 1),
    ('science', 'Department of Biological Sciences', 'biological-sciences', 'Placeholder department.', 2),
    ('business-and-management', 'Department of Accounting', 'accounting', 'Placeholder department.', 1),
    ('business-and-management', 'Department of Business Administration', 'business-administration', 'Placeholder department.', 2),
    ('social-sciences', 'Department of Economics', 'economics', 'Placeholder department.', 1),
    ('social-sciences', 'Department of Sociology', 'sociology', 'Placeholder department.', 2)
) as d(faculty_slug, name, slug, description, display_order)
join public.faculties f on f.slug = d.faculty_slug
where not exists (
  select 1 from public.departments existing where existing.slug = d.slug
)
on conflict (slug) do nothing;

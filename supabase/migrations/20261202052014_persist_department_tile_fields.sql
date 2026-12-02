alter table public.departments
  add column if not exists color text,
  add column if not exists icon text,
  add column if not exists background_image_url text;

-- The current admin form creates departments without a faculty assignment.
-- Keep the foreign key for departments that do have a faculty.
alter table public.departments
  add column if not exists faculty_id uuid references public.faculties (id) on delete cascade,
  alter column faculty_id drop not null;

-- Create a profiles table
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text unique,
  elo integer default 1200 not null,
  peak_elo integer default 1200 not null,
  wins integer default 0 not null,
  losses integer default 0 not null,
  draws integer default 0 not null,
  games_played integer default 0 not null
);

-- Enable Row Level Security (RLS)
alter table public.profiles enable row level security;

-- Create policies
create policy "Allow public read access to profiles"
  on public.profiles for select
  using (true);

create policy "Allow users to update their own profiles"
  on public.profiles for update
  using (auth.uid() = id);

-- Automatically create profile on user signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, elo)
  values (new.id, new.email, 1200);
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

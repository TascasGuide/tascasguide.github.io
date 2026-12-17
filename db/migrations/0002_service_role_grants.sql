-- Allow Supabase's server-side service_role key (sb_secret_...) to read and moderate
-- reviews and suggestions via PostgREST. Public "anon" permissions remain untouched.
do $$
begin
  if exists (select from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update, delete on table public.reviews, public.suggestions to service_role;
    grant usage, select on all sequences in schema public to service_role;
  end if;
end
$$;

notify pgrst, 'reload schema';

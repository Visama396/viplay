-- Allow English ('en') as a UI language. Mirrors src/lib/language.ts.
create or replace function public.set_account_language(p_language text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_language text := lower(btrim(p_language));
begin
  if v_language not in ('es', 'en', 'de', 'gl', 'uk', 'ja') then
    raise exception 'unsupported language: %', p_language;
  end if;

  update public.accounts
  set language = v_language
  where auth_id = auth.uid();

  if not found then
    raise exception 'account not found';
  end if;

  return v_language;
end;
$$;

revoke all on function public.set_account_language(text) from public, anon;
grant execute on function public.set_account_language(text) to authenticated;

alter table public.leads drop constraint leads_stage_check,
  add constraint leads_stage_check check (stage in ('pending_contact','contacted_1','contacted_2','called','not_interested','no_response','not_qualified','on_hold','interested','onboarding_sent','converted'));

-- Never claim the same address twice, even on concurrent webhook retries.
alter table public.lead_enrichments add column intro_recipient text unique;
create function public.record_meta_contact() returns trigger language plpgsql
security invoker set search_path = '' as $$
begin
  update public.leads set stage='contacted_1', last_contacted=new.sent_at, updated_at=now()
  where id=new.lead_id and stage='pending_contact' and last_contacted is null;
  return new;
end $$;
create trigger meta_contact_sent after update of status on public.lead_enrichments
for each row when (new.status='sent' and new.sent_at is not null and new.gmail_message_id is not null)
execute function public.record_meta_contact();

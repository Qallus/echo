-- Lead status "Existing": someone you already know or already work with
-- (an existing contact or client), not a new lead to chase.
alter table public.crm_contacts drop constraint crm_contacts_lead_status_check;
alter table public.crm_contacts add constraint crm_contacts_lead_status_check
  check (lead_status in ('new', 'attempting', 'contacted', 'nurture', 'qualified', 'disqualified', 'in_pipeline', 'existing'));

BEGIN;

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_status_check;
ALTER TABLE public.leads ADD CONSTRAINT leads_status_check CHECK (status IN (
  'Not contacted', 'RNR/Not Reachable', 'In progress', 'Call me later',
  'Bad timing', 'Junk lead', 'Network coverage', 'Converted', 'Not interested',
  'Language barrier', 'New', 'Contacted', 'Demo scheduled', 'Interested',
  'Ready to pay', 'Enrolled', 'Lost'
)) NOT VALID;

COMMIT;

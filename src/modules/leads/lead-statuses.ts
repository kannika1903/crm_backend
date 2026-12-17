export const LEAD_STATUSES = [
  'Not contacted', 'RNR/Not Reachable', 'In progress', 'Call me later',
  'Bad timing', 'Junk lead', 'Network coverage', 'Converted',
  'Not interested', 'Interested', 'Ready to pay', 'Language barrier',
];
export const EDITABLE_LEAD_STATUSES = LEAD_STATUSES.filter(status => status !== 'Converted');
export const CLOSED_LEAD_STATUSES = ['Converted', 'Junk lead', 'Not interested', 'Enrolled', 'Lost'];

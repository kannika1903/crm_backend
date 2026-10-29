// Ordered columns shared by lead validation and persistence.
export const LEAD_METADATA_COLUMNS = ['company','designation','website','industry','current_address','permanent_address','mobile','secondary_email','rating','employee_count','annual_revenue','street','city','state','postal_code','country','description'] as const;
export const LEAD_RATINGS = ['', 'Hot', 'Warm', 'Cold'];

export function leadMetadata(body:Record<string,unknown>, previous:Record<string,unknown> = {}) {
  const limits:Record<string,number> = {designation:100,industry:100,current_address:500,permanent_address:500,mobile:25,secondary_email:200,rating:10,street:250,city:100,state:100,postal_code:20,country:100,description:2000};
  return LEAD_METADATA_COLUMNS.map(key => {
    const value = body[key] === undefined ? previous[key] ?? (['annual_revenue','employee_count'].includes(key) ? null : '') : body[key];
    const label = key.replaceAll('_',' ');
    if (key === 'employee_count' || key === 'annual_revenue') {
      if (value === null || value === '') return null;
      if (!['string','number'].includes(typeof value) || (typeof value === 'string' && !/^\d+(?:\.\d{1,2})?$/.test(value.trim()))) throw new Error(`Enter a valid ${label}.`);
      const n = Number(value), max = key === 'employee_count' ? 100000000 : 1000000000000;
      if (!Number.isFinite(n) || n < 0 || n > max || (key === 'employee_count' && !Number.isInteger(n)) || (key === 'annual_revenue' && Math.abs(n*100-Math.round(n*100))>0.001)) throw new Error(`${label} must be between 0 and ${max}${key==='employee_count'?' (whole numbers only)':' (up to 2 decimal places)'}.`);
      return n;
    }
    if (typeof value !== 'string' || value.length > (limits[key] ?? 200)) throw new Error(`Invalid ${label} (maximum ${limits[key] ?? 200} characters).`);
    const result = value.trim();
    if (key === 'rating' && !LEAD_RATINGS.includes(result)) throw new Error('Choose Hot, Warm, or Cold for the lead rating.');
    if (key === 'secondary_email' && result && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw new Error('Enter a valid secondary email.');
    if (key === 'mobile' && result && (!/^\+?[\d\s().-]{7,25}$/.test(result) || result.replace(/\D/g,'').length < 7 || result.replace(/\D/g,'').length > 15)) throw new Error('Enter a valid mobile number.');
    if (key === 'website' && result) {
      try { const url = new URL(result); if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw new Error(); }
      catch { throw new Error('Website must be an HTTP or HTTPS URL.'); }
    }
    return key === 'secondary_email' ? result.toLowerCase() : result;
  });
}

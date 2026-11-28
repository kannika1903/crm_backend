# GST-inclusive course fees and payment receipts

Course fees are final payable totals. The catalogue defaults to 18% GST included;
staff may choose No GST breakdown (rate 0). No tax is added on top of the price.
An enrolment copies the course's rate when created, including admission from a
Closed won deal and course transfers. Later catalogue edits do not change it.

The migration preserves all pre-existing enrolments at rate 0, so historical
receipts are not retrospectively labelled taxable. Only new enrolments inherit
the configured course rate. No existing fees, payments or balances are changed.

For a new Full Stack Development enrolment at INR 45,000 including 18% GST,
payments of 10,000, 15,000 and 20,000 settle the balance. The final receipt shows:

| Item | INR |
| --- | ---: |
| Current payment before GST | 16,949.15 |
| GST included in current payment | 3,050.85 |
| Current payment received | 20,000.00 |
| Previously paid | 25,000.00 |
| Total paid | 45,000.00 |
| Balance | 0.00 |

Calculations use integer paise. Current GST is the difference between rounded
cumulative cash GST after and before that payment. Instalments therefore add up
to GST of 6,864.41 and base fees of 38,135.59. Transfer credit is not a new cash
receipt and is excluded from the cash-tax calculation. Credits and cash remain
separately labelled in the receipt summary.

New GST receipts are payment acknowledgements, not tax invoices; they do not
invent a GST tax-invoice number. GSTIN, place of supply, CGST/SGST vs IGST and
statutory tax-invoice issuance remain a separate accounting workflow.

## Deployment

1. Back up the target database using the normal backup process.
2. From backend, run `npm run prisma:deploy` against the intended database.
3. Run `npm run prisma:generate` and `npm run build`, then restart the backend.
4. Build/deploy the frontend too. Confirm a course has 18% GST included before
   creating a new enrolment and recording its payments.

For Render, apply migrations before starting the new backend code. The migration
is additive, runs in a transaction and does not require reseeding or a reset.

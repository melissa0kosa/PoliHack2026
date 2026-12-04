# Demo receipts

Real store receipt photos for testing `parse-receipt` (#4) and for the live demo (#13).

**Needed:** at least 5 photos, ideally from different stores (Lidl, Kaufland, Mega Image,
Carrefour, Profi) and with a mix of short and long receipts.

Before adding a photo:

- **Blur personal data:** card number digits, name, loyalty card number, fiscal codes
  (CIF/CNP) and anything else that identifies a person.
- Keep product lines, store name and date readable.
- JPEG or PNG under 10 MB (the `receipts` storage bucket limit), named
  `<store>-<yyyy-mm-dd>.jpg`, e.g. `lidl-2026-12-03.jpg`.

The seeded demo user (`demo@smartfridge.local`, see `supabase/seed.sql`) already has
3 weeks of purchase history, so on stage only the new receipt needs scanning.

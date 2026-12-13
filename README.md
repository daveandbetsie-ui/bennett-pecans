# Bennett pecans

Orchard app for P1 and P2: tree map with GPS, field log with photos, leaf sap and soil results, sprays and fertiliser, rainfall, documents and irrigation blocks.

- App: https://daveandbetsie-ui.github.io/bennett-pecans/
- Data and photos are stored in Supabase behind sign-in. `supabase/setup.sql` creates the tables.

## Private section
A 🔒 Private tab appears only for the emails listed in `supabase/private.sql`. Supabase refuses the private documents and files to every other login. On each phone the tab also needs a PIN, with an optional fingerprint/face unlock. It locks after 5 minutes or when the app is left. Run `supabase/private.sql` once in the SQL Editor. To change who has access, edit the emails there and run it again (removing someone: `delete from private_members where email = '...';`).

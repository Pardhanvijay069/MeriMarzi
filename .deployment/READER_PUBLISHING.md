# Reader publishing: rollout checklist
Google signup and first sign-in share the same button. Published reader stories
are separate from editorial/admin posts and appear immediately in Reader
Stories. Readers use a public pen name, not their Google email. The Google
subject is stored only as the reader-account identifier. An authenticated
admin can open a public reader story and use **Hide story (admin)**.

1. In a test copy of the PHP/MySQL deployment, apply 13_reader_publishing.sql
   as a migration administrator. It adds isolated tables and routines, and
   does not reset existing data. Grant the web principal EXECUTE for only the
   routines referenced by reader-publishing.php. If the web CALL database
   differs from the core schema, use the existing procedure-gateway pattern.
2. In the private PHP directory outside the web root, install the official
   Google PHP client with Composer (google/apiclient:^2). Confirm PHP 8.2+,
   mbstring, PDO MySQL, Composer dependencies and HTTPS cookies. Upload
   reader-publishing.php and the small api.php routing change to that
   directory. Run PHP lint and apply/test migrations before enabling.
3. In the site owner's Google Auth Platform project, create a Web OAuth
   Client. Add https://merimarzii.vercel.app to Authorized JavaScript origins
   (not a redirect URI). Configure branding and consent for external readers.
   In the PRIVATE PHP config add reader_google_web_client_id with the Web
   Client ID and keep reader_publishing_enabled false initially. No client
   secret is required for this Google Identity Services button flow.
4. In a controlled HTTPS test environment with an authorized origin, enable
   the feature and verify first-time signup, returning login, logout, expiry,
   token audience and nonce, non-admin rejection on editorial routes, one
   immediate reader post, share link, retry deduplication, and admin hide.
   Check that no Google email is in browser or public API results. Verify that
   the privacy page explains Google sign-in and public posting.
5. Release the frontend to Vercel and enable reader_publishing_enabled on
   production after the above checks. Confirm both deployment halves and
   test on a new mobile session. Do not submit an actual story under an
   unsuspecting Google account for testing. A temporarily disabled or missing
   backend leaves the Home link hidden. To pause registration and publishing,
   disable the private config flag; do not drop the new tables.

References: https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid
https://developers.google.com/identity/gsi/web/guides/verify-google-id-token

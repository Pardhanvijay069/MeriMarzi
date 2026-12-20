# Deploy Meri Marzi

The frontend runs on Vercel. The PHP API and server-rendered story pages run on the existing cPanel host; MySQL is accessed locally on that host. All active PHP database operations, including connection initialization, use stored procedures.

## Preserve the existing cPanel website

Do not upload this repository over an existing website root. Do not replace its homepage, root `.htaccess`, database configuration, or database users. The split package adds only these isolated paths:

```text
account/
  merimarzi_service/             # outside the public document root
    entry.php
    merimarzi_private/           # PHP implementation and private config
    public_html/post.php        # server-rendered story template
  public_html/
    merimarzi-api/               # only the new public PHP entrypoint and its own .htaccess
      index.php
      .htaccess
```

## Build packages

Python 3 is required; there are no third-party build dependencies. Run from the repository root, using the intended environment names (never passwords):

```text
python .deployment/build-split.py --database CPANEL_DATABASE --web-user CPANEL_WEB_USER --auth-user CPANEL_AUTH_USER --site-origin https://YOUR-PRODUCTION-DOMAIN --backend-origin https://YOUR-CPANEL-DOMAIN
```

Outputs are ignored by Git under `.deployment/out/`: a cPanel home archive, a static frontend directory, and a scoped procedure-grants SQL script. The builder refuses to overwrite existing output. The archive never includes a `secrets.php` file, local setup scripts, database dumps, or model caches.

Extract the archive into the cPanel account home, after confirming that the two new MeriMarzi paths do not contain unrelated files. Create `merimarzi_service/merimarzi_private/secrets.php` privately on the same host, returning an array with `db_user`, `db_pass`, `auth_db_user`, and `auth_db_pass`. Never upload that file to Vercel or commit it. The generated config selects localhost MySQL, HTTPS production origin, and secure cookies.

Create separate local web and authentication database users. Apply the generated `routine-grants.sql` with an account authorized to grant EXECUTE on individual procedures. Do not substitute ALL PRIVILEGES or schema-wide EXECUTE: authentication/session issuance and trusted-worker procedures must remain unavailable to the web principal. Shared cPanel phpMyAdmin sessions may reject these grants with error 1370; in that case use the isolated gateway option below, or ask the hosting administrator to apply the scoped grants. Creating database users alone does not finish database setup.

## Procedure gateway option for shared cPanel

When cPanel supports database-level EXECUTE but not individual procedure grants, create two **new, empty databases** dedicated to MeriMarzi procedure wrappers. Keep the core database and its tables unchanged. Add `--web-database CPANEL_WEB_GATEWAY --auth-database CPANEL_AUTH_GATEWAY` to the builder command. All three database names and both application users must be distinct.

Review the generated `procedure-gateways.sql` and run it as a stable, authorized database owner after creating the empty gateways through cPanel. It sets the new schemas to `utf8mb4_unicode_ci` and creates 13 web and 5 authentication wrappers with fixed, fully qualified calls into the core schema. It contains no DROP, table writes, dynamic SQL, or user credentials. Do not rerun over existing routines; inspect definitions before any replacement.

Check `CURRENT_USER()` and the resulting `information_schema.ROUTINES.DEFINER`. A temporary cPanel session account is not a suitable durable definer. The stable definer must retain EXECUTE on the referenced core procedures. Do not publish until this ownership and actual calls are verified.

In cPanel assign the web user **only EXECUTE on the web gateway** and the authentication user **only EXECUTE on the authentication gateway**. Grant neither user access to the core database, the opposite gateway, tables, nor routine creation/alteration. The generated grants script states these exact assignments. Schema EXECUTE is safe here only because these schemas contain the reviewed fixed allowlist and application users cannot add routines.

The private PHP configuration selects `db_name` for web calls and `auth_db_name` for login calls. Omitting `auth_db_name` preserves the existing single-schema configuration. Application PHP still executes prepared CALL statements only; metadata and privilege SQL belongs to operator setup/checks.

Before release verify both principals can perform their intended calls and cannot access core tables, core session issuance from the web connection, the opposite gateway, or add procedures. Preserve the original host configuration and deploy only the isolated MeriMarzi paths. Keep support informed that the earlier request for direct core grants is superseded so those permissions are not subsequently added.

## Vercel

Deploy only the generated frontend directory, or use the root `vercel.json` with `.vercelignore`. Check the API hostname in the root configuration before deploying to a different environment. PHP, `.deployment`, credentials and operator files are excluded from Vercel uploads. No PHP runtime, React migration, or remote MySQL connection from Vercel is required.

External rewrites forward `/api/*`, `/post/<slug>`, and legacy `/post.html` requests to the isolated cPanel path. Public URLs keep the Vercel hostname. Query strings remain available for legacy links. The PHP adapter strips only its fixed hosting prefix and preserves the encoded slug and query. Cookies use the public origin through the proxy; authentication responses remain private and uncached.

## Story community upgrade

Use the [Genius Host client area](https://portal.geniushost.net/clientarea.php) for the correct hosting service. Back up the posts table and the isolated PHP files before migration. Confirm that the three existing comments routines exist, the guest comments setting is enabled and PHP GD supports WebP. In the **core** schema add narrationtext using the single ADD COLUMN IF NOT EXISTS statement from narration.sql if needed, then install the missing routines from 11_admin_narration.sql and 12_community.sql exactly once. Do not run the sample import. The original 13 web gateways now have 10 additional entries, including the three existing comments routines. Keep all 5 auth gateways unchanged. In phpMyAdmin select the **web gateway** explicitly before importing only its missing wrapper definitions. Verify stable routine owners after a new login, then confirm calls as the web principal.

For an existing private installation deploy community.php and narration.php first, then the isolated story template and api.php. Keep the original credentials and configuration. The PHP worker must be able to create its private illustrations directory. Reader likes use a random first-party browser cookie. Guest email is for moderation and abuse control. Comments stay pending until approved.

For a private test, clone the local schema into disposable schemas with their own gateways, point a local test server on localhost port 8097 at that copy and run `node tests/community.mjs <local-test-credentials-file>`. This writes synthetic data. Never target a shared database. Check all read-only paths and the signed-in editor in production. Build the static Git release with `node build.mjs` on Node 22 or newer. Only dist is public.

## Release checks

Before production publication, verify schema/routine compatibility, both database principals and their grants, the isolated API, and the PHP version/extensions (PHP 8.2+, PDO MySQL). Then test through Vercel: posts, missing/real story paths, legacy redirects, authentication status and cookie handling, origin rejection, login rate limits behind the proxy, and image/static asset delivery. Verify the existing cPanel homepage still returns the same content. Do not copy local admin accounts or sample stories into production without an intentional content/account setup step.

An empty database may return an empty post list successfully; that does not verify a real published story or administrator login. A 503 API response means the deployment is not ready. Keep deployment protection on previews and publish production only after the backend checks pass.

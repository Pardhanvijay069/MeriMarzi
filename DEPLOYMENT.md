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

Create separate local web and authentication database users. Apply the generated `routine-grants.sql` with an account authorized to grant EXECUTE on individual procedures. Do not substitute ALL PRIVILEGES or schema-wide EXECUTE: authentication/session issuance and trusted-worker procedures must remain unavailable to the web principal. Shared cPanel phpMyAdmin sessions may reject these grants with error 1370; in that case the hosting administrator must apply the script. Creating database users alone does not finish database setup.

## Vercel

Deploy only the generated frontend directory, or use the root `vercel.json` with `.vercelignore`. Check the API hostname in the root configuration before deploying to a different environment. PHP, `.deployment`, credentials and operator files are excluded from Vercel uploads. No PHP runtime, React migration, or remote MySQL connection from Vercel is required.

External rewrites forward `/api/*`, `/post/<slug>`, and legacy `/post.html` requests to the isolated cPanel path. Public URLs keep the Vercel hostname. Query strings remain available for legacy links. The PHP adapter strips only its fixed hosting prefix and preserves the encoded slug and query. Cookies use the public origin through the proxy; authentication responses remain private and uncached.

## Release checks

Before production publication, verify schema/routine compatibility, both database principals and their grants, the isolated API, and the PHP version/extensions (PHP 8.2+, PDO MySQL). Then test through Vercel: posts, missing/real story paths, legacy redirects, authentication status and cookie handling, origin rejection, login rate limits behind the proxy, and image/static asset delivery. Verify the existing cPanel homepage still returns the same content. Do not copy local admin accounts or sample stories into production without an intentional content/account setup step.

An empty database may return an empty post list successfully; that does not verify a real published story or administrator login. A 503 API response means the deployment is not ready. Keep deployment protection on previews and publish production only after the backend checks pass.

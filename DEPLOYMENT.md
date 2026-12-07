# Deploy Meri Marzi

The repository root contains the public site. Deploy its public files to `public_html`. Copy the PHP files from `.deployment/merimarzi_private/` to a separate `merimarzi_private/` directory alongside `public_html`. Leave the `.deployment` directory out of the web upload.

```text
account/
  merimarzi_private/
    api.php
    config.php
    db.php
    posts.php
    router.php
    slug.php
  public_html/
    .htaccess
    api/
    index.html
    admin.html
    post.php
    src/
```

Keep the environment's existing private configuration and database outside the repository. The public API and story pages use PHP with PDO MySQL and the stored procedures in the provisioned Meri Marzi database. On Apache, enable rewrites for the public directory. For local PHP testing, use `php -S localhost:8080 -t public_html merimarzi_private/router.php` from the parent directory.

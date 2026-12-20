from pathlib import Path
import shutil, json, zipfile, re, argparse
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description='Build isolated cPanel PHP and Vercel static packages; no deployment or database changes.')
parser.add_argument('--database', required=True)
parser.add_argument('--web-database', help='Optional empty database for the web procedure gateway.')
parser.add_argument('--auth-database', help='Optional empty database for the authentication procedure gateway.')
parser.add_argument('--web-user', required=True)
parser.add_argument('--auth-user', required=True)
parser.add_argument('--site-origin', required=True)
parser.add_argument('--backend-origin', required=True, help='HTTPS hostname only; /merimarzi-api is added automatically.')
args = parser.parse_args()
for value in filter(None, (args.database, args.web_database, args.auth_database, args.web_user, args.auth_user)):
    if not re.fullmatch(r'[A-Za-z0-9_]+', value):
        parser.error('Database and user names must contain only letters, numbers and underscores.')
if bool(args.web_database) != bool(args.auth_database):
    parser.error('Both gateway database names are required together.')
if args.web_database and len({args.database, args.web_database, args.auth_database}) != 3:
    parser.error('Core, web gateway and authentication gateway databases must be distinct.')
if args.web_user == args.auth_user:
    parser.error('Web and authentication database users must be separate.')
for value in (args.site_origin, args.backend_origin):
    parts = urlsplit(value)
    if parts.scheme != 'https' or not parts.hostname or parts.username or parts.password or parts.path or parts.query or parts.fragment or "'" in value:
        parser.error('Origins must be HTTPS origins without paths, credentials, queries or trailing slashes.')
root = Path(__file__).resolve().parents[1]
stage = root / '.deployment' / 'out'
if stage.exists():
    parser.error('Output already exists. Move it aside before rebuilding to preserve configuration and prevent stale files.')
front = stage / 'frontend'
home = stage / 'cpanel-home'
service = home / 'merimarzi_service'
private = service / 'merimarzi_private'
entry = home / 'public_html' / 'merimarzi-api'
for folder in (front, private, service / 'public_html', entry):
    folder.mkdir(parents=True, exist_ok=True)
for name in ('index.html', 'admin.html'):
    shutil.copy2(root / name, front / name)
shutil.copytree(root / 'src', front / 'src', dirs_exist_ok=True)
shutil.copytree(root / 'src/images', service / 'public_html/src/images', dirs_exist_ok=True)
shutil.copy2(root / 'post.php', service / 'public_html/post.php')
for name in ('api.php', 'db.php', 'posts.php', 'slug.php','community.php','narration.php'):
    shutil.copy2(root / '.deployment/merimarzi_private' / name, private / name)

(private / 'config.php').write_text('''<?php
declare(strict_types=1);
// This entire directory is outside the hosted public document root.
$secrets = __DIR__ . '/secrets.php';
if (!is_file($secrets)) throw new RuntimeException('Private database configuration is missing.');
return array_replace([
    'environment' => 'production',
    'db_host' => 'localhost',
    'db_port' => 3306,
    'db_name' => 'gkdreamz_merimarzi',
    'site_origin' => 'https://merimarzi-seven.vercel.app',
    'cookie_secure' => true,
    'session_minutes' => 10080,
], require $secrets);
''', encoding='utf-8')
(service / 'entry.php').write_text('''<?php
declare(strict_types=1);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
header('Cache-Control: no-store, private');
$uri = (string) ($_SERVER['REQUEST_URI'] ?? '');
$path = (string) parse_url($uri, PHP_URL_PATH);
$prefix = '/merimarzi-api';
if (!str_starts_with($path, $prefix . '/')) {
    http_response_code(404);
    exit;
}
// Remove only our isolated hosting prefix; preserve the encoded slug and query.
$_SERVER['REQUEST_URI'] = substr($uri, strlen($prefix));
$path = substr($path, strlen($prefix));
if (str_starts_with($path, '/api/')) {
    require __DIR__ . '/merimarzi_private/api.php';
} elseif ($path === '/post.html' || preg_match('~^/post/[^/]+/?$~D', $path)) {
    require __DIR__ . '/public_html/post.php';
} else {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo '{"error":"Not found."}';
}
''', encoding='utf-8')
(entry / 'index.php').write_text('''<?php
declare(strict_types=1);
// /home/account/public_html/merimarzi-api -> private sibling of public_html.
$entry = dirname(__DIR__, 2) . '/merimarzi_service/entry.php';
if (!is_file($entry)) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo '{"error":"Backend is not configured."}';
    exit;
}
require $entry;
''', encoding='utf-8')
(entry / '.htaccess').write_text('''Options -Indexes
DirectoryIndex index.php
RewriteEngine On
RewriteRule ^ index.php [END]
<IfModule mod_headers.c>
    Header always set X-Content-Type-Options "nosniff"
    Header always set X-Frame-Options "DENY"
    Header always set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>
''', encoding='utf-8')
rewrites = [
    {'source': '/api/:path*', 'destination': 'https://gkdreamz.com/merimarzi-api/api/:path*'},
    {'source': '/post/:slug', 'destination': 'https://gkdreamz.com/merimarzi-api/post/:slug'},
    {'source': '/post.html', 'destination': 'https://gkdreamz.com/merimarzi-api/post.html'},
]
(front / 'vercel.json').write_text(json.dumps({
    '$schema': 'https://openapi.vercel.sh/vercel.json',
    'framework': None, 'buildCommand': '', 'installCommand': '',
    'rewrites': rewrites,
    'headers': [{'source':'/(.*)', 'headers':[
        {'key':'X-Content-Type-Options','value':'nosniff'},
        {'key':'X-Frame-Options','value':'DENY'},
        {'key':'Referrer-Policy','value':'strict-origin-when-cross-origin'}]}]
}, indent=2), encoding='utf-8')
grants = {
    args.web_user: ['sp_mm_connection_init','sp_categories_list','sp_auth_resolve_session',
        'sp_auth_revoke_session','sp_posts_submit_for_review','sp_posts_review_first_publication',
        'sp_posts_get_mine','sp_posts_archive_own','sp_site_media_list','sp_site_posts_update_published',
        'sp_site_posts_read_v2','sp_site_posts_by_slug','sp_site_posts_create_draft',
        'sp_site_author_narration','sp_site_rate','sp_site_totals','sp_site_heart','sp_site_queue','sp_site_illustration','sp_site_draft_art','sp_comments_list_public','sp_comments_submit','sp_comments_moderate'],
    args.auth_user: ['sp_mm_connection_init','sp_auth_lookup_email','sp_auth_issue_session',
        'sp_auth_record_login_attempt','sp_site_login_locked'],
}
if args.web_database:
    template = (root / '.deployment/procedure-gateways.sql.template').read_text(encoding='utf-8')
    sql = template.replace('{{CORE}}', args.database).replace('{{WEB}}', args.web_database).replace('{{AUTH}}', args.auth_database)
    # Check that the fixed wrapper surface still agrees with the application grant allowlist.
    web_sql, auth_sql = sql.split(f'ALTER DATABASE `{args.auth_database}`', 1)
    for section, expected in ((web_sql, grants[args.web_user]), (auth_sql, grants[args.auth_user])):
        actual = re.findall(r'CREATE PROCEDURE `([^`]+)`', section)
        if actual != expected:
            raise RuntimeError('Gateway procedures differ from the reviewed grant allowlist.')
    (stage / 'procedure-gateways.sql').write_text(sql, encoding='utf-8')
    sql = '-- Only these EMPTY, procedure-only gateway schemas receive schema EXECUTE. Never the core schema.\n'
    for schema, user in ((args.web_database, args.web_user), (args.auth_database, args.auth_user)):
        sql += f"GRANT EXECUTE ON `{schema}`.* TO '{user}'@'localhost';\n"
else:
    sql = '-- Run only after creating these two dedicated localhost database users.\n'
    for user, procedures in grants.items():
        for proc in procedures:
            sql += f"GRANT EXECUTE ON PROCEDURE `{args.database}`.`{proc}` TO '{user}'@'localhost';\n"
(stage / 'routine-grants.sql').write_text(sql, encoding='utf-8')
config_path = private / 'config.php'
config = config_path.read_text(encoding='utf-8').replace('gkdreamz_merimarzi', args.web_database or args.database).replace('https://merimarzi-seven.vercel.app', args.site_origin)
if args.auth_database:
    config = config.replace("    'site_origin'", f"    'auth_db_name' => '{args.auth_database}',\n    'site_origin'")
config_path.write_text(config, encoding='utf-8')
vercel_path = front / 'vercel.json'
vercel_path.write_text(vercel_path.read_text(encoding='utf-8').replace('https://gkdreamz.com', args.backend_origin), encoding='utf-8')
# Rebuild the archive after applying the reviewed, non-secret environment names.
with zipfile.ZipFile(stage / 'cpanel-home.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
    for file in sorted(home.rglob('*')):
        if file.is_file() and file.name != 'secrets.php':
            member = zipfile.ZipInfo(file.relative_to(home).as_posix())
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            member.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(member, file.read_bytes())
print('Prepared isolated cPanel package and static Vercel frontend. No credentials included.')
print('PHP files:', len(list(home.rglob('*.php'))))
print('Public PHP entrypoints:', len(list((home / 'public_html').rglob('*.php'))))
print('Frontend PHP files:', len(list(front.rglob('*.php'))))

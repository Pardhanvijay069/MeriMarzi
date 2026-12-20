<?php
declare(strict_types=1);

// Meri Marzi: PHP 8.2+ / PDO MySQL API. Not accessible directly from the web.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');

define('MM_MAX_BODY', 1024 * 1024);
define('MM_SESSION_TTL', 7 * 24 * 60 * 60);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/slug.php';
require_once __DIR__ . '/posts.php';

function respond(int $status, array $data): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
function fetchJson(): array {
    $type = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    if (!str_starts_with($type, 'application/json')) {
        respond(415, ['error' => 'Content-Type must be application/json.']);
    }
    if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > MM_MAX_BODY) {
        respond(413, ['error' => 'Request too large.']);
    }
    $raw = file_get_contents('php://input', false, null, 0, MM_MAX_BODY + 1);
    if ($raw === false || strlen($raw) > MM_MAX_BODY) {
        respond(413, ['error' => 'Request too large.']);
    }
    try { $value = json_decode($raw, true, 512, JSON_THROW_ON_ERROR); }
    catch (JsonException $e) { respond(400, ['error' => 'Invalid JSON.']); }
    if (!is_array($value) || array_is_list($value)) {
        respond(400, ['error' => 'A JSON object is required.']);
    }
    return $value;
}
function safeWriteRequest(array $config): void {
    if (($_SERVER['HTTP_X_MERIMARZI_ACTION'] ?? '') !== '1') {
        respond(403, ['error' => 'Forbidden request.']);
    }
    $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
    if (is_string($origin) && rtrim($origin, '/') !== rtrim($config['site_origin'], '/')) {
        respond(403, ['error' => 'Invalid request origin.']);
    }
    $fetchSite = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
    if ($fetchSite !== '' && $fetchSite !== 'same-origin' && $fetchSite !== 'none') {
        respond(403, ['error' => 'Cross-site requests are not allowed.']);
    }
    if ($origin === null && isset($_SERVER['HTTP_REFERER'])) {
        $ref = $_SERVER['HTTP_REFERER'];
        if (!str_starts_with($ref, rtrim($config['site_origin'], '/') . '/')) {
            respond(403, ['error' => 'Invalid request referrer.']);
        }
    }
}
function hashSession(string $token): string { return mm_session_hash($token); }
function sessionUser(PDO $db): ?array {
    $token = (string) ($_COOKIE['mm_session'] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/D', $token)) return null;
    return mm_call_one($db, 'sp_auth_resolve_session', [hashSession($token)], [PDO::PARAM_LOB]);
}
function authorized(PDO $db): bool {
    return (sessionUser($db)['role'] ?? '') === 'admin';
}
function cookie(string $token, int $maxAge, bool $secure): void {
    setcookie('mm_session', $token, [
        'expires' => $maxAge ? time() + $maxAge : time() - 3600,
        'path' => '/',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}
function ipKey(): string { return hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), true); }
function loginLocked(PDO $db, string $ipHash): bool {
    return (bool) (mm_call_one($db, 'sp_site_login_locked', [$ipHash], [PDO::PARAM_LOB])['locked'] ?? false);
}
function recordFailedLogin(PDO $db, string $ipHash): void {
    mm_call($db, 'sp_auth_record_login_attempt',
        [random_bytes(32), null, null, $ipHash, 'email', 'failed', 'invalid_credentials'],
        [0 => PDO::PARAM_LOB, 3 => PDO::PARAM_LOB]);
}
function ensureValidPost(array $payload): array {
    foreach (['title','category','excerpt','body'] as $field) {
        if (!isset($payload[$field]) || !is_string($payload[$field])) {
            respond(400, ['error' => 'Missing or invalid ' . $field . '.']);
        }
    }
    $title = trim($payload['title']);
    $excerpt = trim($payload['excerpt']);
    $body = trim($payload['body']);
    $category = $payload['category'];
    $length = static fn(string $str): int => function_exists('mb_strlen') ? mb_strlen($str, 'UTF-8') : strlen($str);
    if (!$title || $length($title) > 120) respond(400, ['error' => 'Title must be 1–120 characters.']);
    if (!in_array($category, ['EARLY WEB', 'PIXEL ART', 'NOTEBOOK', 'PERSONAL'], true)) respond(400, ['error' => 'Invalid category.']);
    if (!$excerpt || $length($excerpt) > 400) respond(400, ['error' => 'Excerpt must be 1–400 characters.']);
    if (!$body || $length($body) > 100000) respond(400, ['error' => 'Body must be 1–100000 characters.']);
    return [$title, $category, $excerpt, $body];
}

try {
    $config = require __DIR__ . '/config.php';
    foreach (['db_host','db_name','db_user','db_pass','site_origin'] as $field) {
        if (!is_array($config) || !isset($config[$field]) || !is_string($config[$field]) || $config[$field] === '' || str_contains($config[$field], 'REPLACE_WITH_') || str_contains($config[$field], 'CPANELUSERNAME') || str_contains($config[$field], 'your-domain.example')) {
            respond(503, ['error' => 'Server configuration is incomplete.']);
        }
    }
    $local = ($config['environment'] ?? '') === 'local'
        && in_array(parse_url($config['site_origin'], PHP_URL_HOST), ['localhost', '127.0.0.1', '::1'], true)
        && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
    if (!filter_var($config['site_origin'], FILTER_VALIDATE_URL) || (!$local && (!str_starts_with($config['site_origin'], 'https://') || ($config['cookie_secure'] ?? false) !== true))) {
        respond(503, ['error' => 'Production HTTPS settings are incomplete.']);
    }
    $db = mm_connect($config);
    date_default_timezone_set('Asia/Kolkata');

    $method = (string) ($_SERVER['REQUEST_METHOD'] ?? 'GET');
    $path = (string) (parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '');
    if ($method === 'GET' && $path === '/api/posts') {
        respond(200, ['posts' => mm_read_posts($db, summary: ($_GET['view'] ?? '') === 'summary')]);
    }
    if ($method === 'GET' && preg_match('#^/api/posts/slug/([^/]+)$#D', $path, $matches)) {
        $slug = rawurldecode($matches[1]);
        if (!mm_is_public_slug($slug)) respond(400, ['error' => 'Invalid story link.']);
        $found = mm_read_post_by_slug($db, $slug);
        if (!$found) respond(404, ['error' => 'Post not found.']);
        respond(200, ['post' => $found]);
    }

    if ($method === 'GET' && $path === '/api/auth/status') respond(200, ['authenticated' => authorized($db)]);
    if ($method === 'GET' && preg_match('#^/api/posts/([0-9]{1,20})$#D', $path, $matches)) {
        $found = mm_read_posts($db, $matches[1]);
        if (!$found) respond(404, ['error' => 'Post not found.']);
        respond(200, ['post' => $found[0]]);
    }
    if ($method === 'GET' && $path === '/api/media') {
        if (!authorized($db)) respond(401, ['error' => 'Admin login required.']);
        respond(200, ['media' => mm_call($db, 'sp_site_media_list', [hashSession((string) $_COOKIE['mm_session'])], [PDO::PARAM_LOB])]);
    }


    if (in_array($method, ['POST', 'PUT', 'DELETE'], true)) safeWriteRequest($config);
    if (str_starts_with($path, '/api/reader-publishing/')) {
        require_once __DIR__ . '/reader-publishing.php';
        mmReaderPublishing($db, $config, $method, $path);
    }
    require_once __DIR__ . '/community.php';
    community($db, $config, $method, $path);
    if ($method === 'POST' && $path === '/api/narration') {
        if (($_SERVER['HTTP_ORIGIN'] ?? '') !== rtrim($config['site_origin'], '/')) respond(403, ['error'=>'Site origin required.']);
        if (!authorized($db)) respond(401, ['error'=>'Admin login required.']);
        require_once __DIR__ . '/narration.php';
        narrationRequest($db, fetchJson(), $local);
    }

    if ($method === 'POST' && $path === '/api/auth/login') {
        $input = fetchJson();
        $email = is_string($input['email'] ?? null) ? strtolower(trim($input['email'])) : '';
        $password = $input['password'] ?? '';
        if (!is_string($password)) $password = '';
        // Authentication has a separate, narrowly granted database principal.
        $auth = mm_connect(array_replace($config, [
            'db_name' => $config['auth_db_name'] ?? $config['db_name'],
            'db_user' => $config['auth_db_user'], 'db_pass' => $config['auth_db_pass'],
        ]));
        $ipHash = ipKey();
        if (loginLocked($auth, $ipHash)) {
            header('Retry-After: 900');
            respond(429, ['error' => 'Too many login attempts. Try again in 15 minutes.']);
        }
        $user = mm_call_one($auth, 'sp_auth_lookup_email', [$email]);
        $validPassword = password_verify($password, $user['passwordhash'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.');
        if (!$validPassword || ($user['role'] ?? '') !== 'admin' || ($user['status'] ?? '') !== 'active' || $user['deleteon'] !== null) {
            recordFailedLogin($auth, $ipHash);
            respond(401, ['error' => 'Incorrect email or password.']);
        }
        $token = bin2hex(random_bytes(32));
        mm_call($auth, 'sp_auth_issue_session', [$user['id'], hashSession($token), 10080, 'email'], [0 => PDO::PARAM_INT, 1 => PDO::PARAM_LOB, 2 => PDO::PARAM_INT]);
        cookie($token, MM_SESSION_TTL, (bool) $config['cookie_secure']);
        respond(200, ['authenticated' => true]);
    }
    if ($method === 'POST' && $path === '/api/auth/logout') {
        $token = (string) ($_COOKIE['mm_session'] ?? '');
        if (preg_match('/^[a-f0-9]{64}$/D', $token)) {
            mm_call($db, 'sp_auth_revoke_session', [hashSession($token)], [PDO::PARAM_LOB]);
        }
        cookie('', 0, (bool) $config['cookie_secure']);
        respond(200, ['authenticated' => false]);
    }
    if ($method === 'POST' && $path === '/api/posts') {
        if (!authorized($db)) respond(401, ['error' => 'Admin login required.']);
        $input = fetchJson();
        [$title, $category, $excerpt, $body] = ensureValidPost($input);
        $art = $input['mediaId'] ?? null;
        if ($art !== null && (!is_string($art) || !in_array($art, array_column(mm_call($db, 'sp_site_media_list',
            [hashSession($_COOKIE['mm_session'])], [PDO::PARAM_LOB]), 'id'),true))) respond(400,['error'=>'Unknown illustration.']);
        $categoryId = null;
        foreach (mm_call($db, 'sp_categories_list') as $item) {
            if (strtoupper($item['name']) === $category) $categoryId = (int) $item['id'];
        }
        if ($categoryId === null) respond(409, ['error' => 'This category has not been configured.']);
        $tokenHash = hashSession((string) $_COOKIE['mm_session']);
        // Unicode-safe readable names; retries preserve collision protection in the procedure.
        $safeBody = htmlspecialchars($body, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        for ($attempt = 0; $attempt < 3; $attempt++) {
            $slug = mm_new_post_slug($title);
            try {
                $draft = mm_call_one($db, 'sp_site_posts_create_draft', [$tokenHash, $title, $slug, $safeBody, $excerpt, $categoryId], [0 => PDO::PARAM_LOB, 5 => PDO::PARAM_INT]);
                break;
            } catch (PDOException $e) {
                if (!str_contains($e->errorInfo[2] ?? '', 'Slug already reserved') || $attempt === 2) throw $e;
            }
        }
        if ($art !== null) mm_call($db,'sp_site_draft_art',[$tokenHash,$draft['postid'],$art],[PDO::PARAM_LOB]);
        $revision = mm_call_one($db, 'sp_posts_submit_for_review', [$tokenHash, $draft['postid'], $draft['version']], [0 => PDO::PARAM_LOB, 1 => PDO::PARAM_INT, 2 => PDO::PARAM_INT]);
        mm_call($db, 'sp_posts_review_first_publication', [$tokenHash, $revision['revisionid'], 'approve', 'Published through the admin editor.'], [0 => PDO::PARAM_LOB, 1 => PDO::PARAM_INT]);
        $result = ['posts' => mm_read_posts($db)];
        $result['createdId'] = (string) $draft['postid'];
        respond(201, $result);
    }
    if ($method === 'PUT' && preg_match('#^/api/posts/([0-9]{1,20})$#D', $path, $matches)) {
        if (!authorized($db)) respond(401, ['error' => 'Admin login required.']);
        $payload = fetchJson();
        [$title, $category, $excerpt, $body] = ensureValidPost($payload);
        if (!is_int($payload['version'] ?? null) || $payload['version'] < 1) respond(400, ['error' => 'A valid story version is required.']);
        $mediaId = $payload['mediaId'] ?? null;
        if ($mediaId !== null && (!is_string($mediaId) || !preg_match('/^[1-9][0-9]{0,19}$/D', $mediaId))) respond(400, ['error' => 'Invalid illustration.']);
        $categoryId = null;
        foreach (mm_call($db, 'sp_categories_list') as $item) {
            if (strtoupper($item['name']) === $category) $categoryId = (int) $item['id'];
        }
        if ($categoryId === null) respond(409, ['error' => 'Category unavailable.']);
        try {
            mm_call($db, 'sp_site_posts_update_published', [hashSession((string) $_COOKIE['mm_session']), $matches[1], $payload['version'],
                $title, $excerpt, htmlspecialchars($body, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'), $categoryId, $mediaId],
                [0 => PDO::PARAM_LOB, 2 => PDO::PARAM_INT, 6 => PDO::PARAM_INT]);
        } catch (PDOException $e) {
            $message = $e->errorInfo[2] ?? '';
            if (str_contains($message, 'Version conflict')) respond(409, ['error' => 'This story changed. Reload it before saving.']);
            if (str_contains($message, 'Image unavailable') || str_contains($message, 'Category not available')) respond(400, ['error' => 'Selected illustration or category is unavailable.']);
            if (str_contains($message, 'unavailable or unauthorized')) respond(403, ['error' => 'You can edit only your own published stories.']);
            throw $e;
        }
        respond(200, ['post' => mm_read_posts($db, $matches[1])[0], 'posts' => mm_read_posts($db)]);
    }
    if ($method === 'DELETE' && preg_match('#^/api/posts/([0-9]{1,20})$#D', $path, $matches)) {
        if (!authorized($db)) respond(401, ['error' => 'Admin login required.']);
        $tokenHash = hashSession((string) $_COOKIE['mm_session']);
        $post = mm_call_one($db, 'sp_posts_get_mine', [$tokenHash, $matches[1]], [PDO::PARAM_LOB, PDO::PARAM_INT]);
        if (!$post) respond(404, ['error' => 'Post not found.']);
        mm_call($db, 'sp_posts_archive_own', [$tokenHash, $matches[1]], [PDO::PARAM_LOB, PDO::PARAM_INT]);
        respond(200, ['posts' => mm_read_posts($db)]);
    }
    respond(404, ['error' => 'API route not found.']);
} catch (Throwable $e) {
    error_log('[MeriMarzi] ' . $e->getMessage());
    respond(503, ['error' => 'Service unavailable. Check the server error log.']);
}

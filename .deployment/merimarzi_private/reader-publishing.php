<?php
declare(strict_types=1);

const MM_READER_COOKIE = '__Host-mm_writer';
const MM_READER_NONCE = '__Host-mm_writer_nonce';
function mmWriterCookie(string $name, string $value, int $ttl): void {
    setcookie($name, $value, [
        'path'=>'/', 'httponly'=>true, 'secure'=>true, 'samesite'=>'Strict',
        'expires'=>time()+($ttl ?: -3600),
    ]);
}
function mmWriterToken(string $name): ?string {
    $t = $_COOKIE[$name] ?? null;
    return is_string($t) && preg_match('/\A[a-f0-9]{64}\z/', $t) ? hash('sha256', $t, true) : null;
}
function mmWriterField(array $input, string $field, int $max): string {
    $v = $input[$field] ?? null;
    if (!is_string($v) || !preg_match('//u',$v) || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$v))
        respond(422,['error'=>'Check '.$field.'.']);
    $v = trim($v);
    if ($v === '' || mb_strlen($v,'UTF-8') > $max) respond(422,['error'=>'Check '.$field.' length.']);
    return $v;
}
function mmReaderPublishing(PDO $db, array $config, string $method, string $path): never {
    $clientId = $config['reader_google_web_client_id'] ?? '';
    $autoload = __DIR__ . '/vendor/autoload.php';
    if (($config['reader_publishing_enabled'] ?? false) !== true || ($config['cookie_secure'] ?? false) !== true
        || !is_string($clientId) || !preg_match('/\A[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com\z/', $clientId)
        || !is_file($autoload)) respond(503,['error'=>'Reader publishing is not available yet.']);
    // All mutations also pass the existing safeWriteRequest guard in api.php.
    if ($method === 'POST' && ($_SERVER['HTTP_ORIGIN'] ?? '') !== rtrim($config['site_origin'], '/'))
        respond(403,['error'=>'This request must come from Meri Marzii.']);
    $cookie = mmWriterToken(MM_READER_COOKIE);
    $account = $cookie ? mm_call_one($db,'sp_mm_writer_resolve',[$cookie],[PDO::PARAM_LOB]) : null;

    if ($method === 'GET' && $path === '/api/reader-publishing/status')
        respond(200,['signedIn'=>!!$account]);
    if ($method === 'POST' && $path === '/api/reader-publishing/challenge') {
        rateCheck($db,'writer-challenge',ipKey(),300,40);
        $nonce = bin2hex(random_bytes(32));
        mm_call($db,'sp_mm_writer_challenge',[hash('sha256',$nonce,true)],[PDO::PARAM_LOB]);
        mmWriterCookie(MM_READER_NONCE,$nonce,300);
        respond(200,['clientId'=>$clientId,'nonce'=>$nonce]);
    }
    if ($method === 'POST' && $path === '/api/reader-publishing/google') {
        rateCheck($db,'writer-login',ipKey(),300,40);
        $in = fetchJson();
        $token = $in['credential'] ?? null;
        $nonce = $_COOKIE[MM_READER_NONCE] ?? '';
        $nonceHash = mmWriterToken(MM_READER_NONCE);
        if (!is_string($token) || strlen($token)>8192 || !$nonceHash)
            respond(401,['error'=>'Sign-in expired. Please try again.']);
        require_once $autoload;
        if (!class_exists(\Google\Client::class)) respond(503,['error'=>'Reader sign-in is unavailable.']);
        try {
            $client = new \Google\Client(['client_id'=>$clientId]);
            $claims = $client->verifyIdToken($token);
        } catch (Throwable $e) { $claims = false; }
        $sub = $claims['sub'] ?? null;
        if (!is_string($sub) || !preg_match('/\A[\x21-\x7e]{1,255}\z/', $sub)
            || !in_array($claims['iss'] ?? '', ['accounts.google.com','https://accounts.google.com'],true)
            || ($claims['aud'] ?? null) !== $clientId
            || (isset($claims['azp']) && $claims['azp'] !== $clientId)
            || (int)($claims['exp'] ?? 0) <= time()
            || ($claims['email_verified'] ?? false) !== true
            || !is_string($claims['nonce'] ?? null) || !hash_equals($nonce,$claims['nonce']))
            respond(401,['error'=>'Google sign-in could not be verified.']);
        $raw = bin2hex(random_bytes(32));
        $created = mm_call_one($db,'sp_mm_writer_sign_in',[
            $nonceHash,$sub,hash('sha256',$raw,true),$cookie,
        ],[0=>PDO::PARAM_LOB,2=>PDO::PARAM_LOB,3=>PDO::PARAM_LOB]);
        if (!$created || !(int)$created['signed_in']) respond(401,['error'=>'Sign-in expired. Please try again.']);
        mmWriterCookie(MM_READER_NONCE,'',0);
        mmWriterCookie(MM_READER_COOKIE,$raw,604800);
        respond(200,['signedIn'=>true]);
    }
    if ($method === 'POST' && $path === '/api/reader-publishing/logout') {
        if ($cookie) mm_call($db,'sp_mm_writer_logout',[$cookie],[PDO::PARAM_LOB]);
        mmWriterCookie(MM_READER_COOKIE,'',0);
        mmWriterCookie(MM_READER_NONCE,'',0);
        respond(200,['signedIn'=>false]);
    }
    if ($method === 'GET' && $path === '/api/reader-publishing/stories') {
        $before = $_GET['before'] ?? null;
        if ($before !== null && (!is_string($before) || !preg_match('/\A[1-9][0-9]{0,17}\z/',$before))) respond(400,['error'=>'Invalid page.']);
        $rows = mm_call($db,'sp_mm_writer_feed',[$before]);
        $more = count($rows)>20;
        $rows = array_slice($rows,0,20);
        respond(200,['stories'=>$rows,'next'=>$more ? (string)$rows[19]['id'] : null]);
    }
    if (preg_match('~\A/api/reader-publishing/stories/([a-f0-9]{32})\z~',$path,$m)) {
        if ($method === 'GET') {
            $story = mm_call_one($db,'sp_mm_writer_story',[$m[1]]);
            if (!$story) respond(404,['error'=>'This story is not available.']);
            respond(200,['story'=>$story]);
        }
        if ($method === 'DELETE') {
            if (!authorized($db)) respond(403,['error'=>'Admin access is required.']);
            $row=mm_call_one($db,'sp_mm_writer_hide',[$m[1]]);
            if (!(int)($row['hidden']??0)) respond(404,['error'=>'This story is not available.']);
            respond(200,['hidden'=>true]);
        }
    }
    if ($method === 'POST' && $path === '/api/reader-publishing/stories') {
        if (!$account || !$cookie) respond(401,['error'=>'Sign in with Google to publish.']);
        rateCheck($db,'writer-publish',(string)$account['id'],3600,5);
        rateCheck($db,'writer-publish-network',ipKey(),3600,60);
        $in = fetchJson();
        $key = $in['requestId'] ?? null;
        if (($in['consent'] ?? null) !== true || !is_string($key) || !preg_match('/\A[a-f0-9]{32}\z/',$key))
            respond(422,['error'=>'Confirm that you have permission to publish this story.']);
        $title=mmWriterField($in,'title',120);
        $byline=mmWriterField($in,'byline',80);
        $excerpt=mmWriterField($in,'excerpt',350);
        $body=mmWriterField($in,'body',24000);
        $row=mm_call_one($db,'sp_mm_writer_publish',[
            $cookie,$key,bin2hex(random_bytes(16)),$title,$byline,$excerpt,$body,
        ],[PDO::PARAM_LOB]);
        if (!preg_match('/\A[a-f0-9]{32}\z/', (string)($row['slug']??''))) respond(409,['error'=>'Story could not be published. Please try again.']);
        respond(201,['slug'=>$row['slug']]);
    }
    respond(404,['error'=>'Not found.']);
}

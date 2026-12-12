<?php
declare(strict_types=1);
// Private operator CLI only. Never put these credentials into the web application.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/merimarzi_private/db.php';
function stopNarration(string $message): never {
    fwrite(STDERR, $message . PHP_EOL);
    exit(1);
}
$slug = $argv[1] ?? '';
$mode = $argv[2] ?? '--preview';
if (!preg_match('/\A[\p{L}\p{N}\p{M}]+(?:-[\p{L}\p{N}\p{M}]+)*\z/u', $slug)
    || !in_array($mode, ['--preview','--send-free'], true) || $argc > 3) {
    stopNarration('Usage: php fish-narration.php STORY-SLUG [--preview|--send-free]');
}
$db = getenv('MM_OPERATOR_DATABASE') ?: '';
$user = getenv('MM_OPERATOR_USER') ?: '';
if (!preg_match('/\A[A-Za-z0-9_]+\z/', $db) || !$user) stopNarration('Set the operator database and username.');
try {
    $pdo = mm_connect(['db_host'=>'127.0.0.1', 'db_name'=>$db, 'db_user'=>$user,
        'db_pass'=>getenv('MM_OPERATOR_PASSWORD') ?: '']);
    $row = mm_call_one($pdo, 'sp_mm_narration_v1', [$slug, null, null]);
} catch (Throwable $error) {
    stopNarration('Check operator access, publication status and narration freshness.');
}
if (!$row || $row['model'] !== 's3-pro-free' || !hash_equals($row['digest'], hash('sha256', $row['text']))) {
    stopNarration('Invalid narration result.');
}
$payload = ['text'=>$row['text'], 'format'=>'mp3'];
$voice = getenv('FISH_REFERENCE_ID') ?: '';
if ($voice !== '') {
    if (!preg_match('/\A[A-Za-z0-9_-]{1,128}\z/', $voice)) stopNarration('Invalid voice ID.');
    $payload['reference_id'] = $voice;
}
$headers = ['Content-Type: application/json', 'model: s3-pro-free'];
if ($mode === '--preview') {
    echo json_encode(['headers'=>$headers,'body'=>$payload], JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT|JSON_THROW_ON_ERROR), PHP_EOL;
    exit;
}
$key = getenv('FISH_API_KEY') ?: '';
if (!$voice || !preg_match('/\A[!-~]+\z/', $key) || !extension_loaded('curl')) {
    stopNarration('A private API key, approved voice ID and PHP cURL are required.');
}
if (stream_isatty(STDOUT)) stopNarration('Pipe stdout to an audio player.');
$ch = curl_init('https://api.fish.audio/v1/tts');
curl_setopt_array($ch, [
    CURLOPT_POST=>true, CURLOPT_HTTPHEADER=>[...$headers, 'Authorization: Bearer '.$key],
    CURLOPT_POSTFIELDS=>json_encode($payload, JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),
    CURLOPT_RETURNTRANSFER=>true, CURLOPT_FOLLOWLOCATION=>false,
    CURLOPT_CONNECTTIMEOUT=>10, CURLOPT_TIMEOUT=>120, CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,
]);
$audio = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$type = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
if (!$audio || $status !== 200 || !str_starts_with($type, 'audio/')) {
    stopNarration("Fish request failed (HTTP $status). No retry or paid fallback.");
}
fwrite(STDOUT, $audio);

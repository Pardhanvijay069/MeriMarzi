<?php
declare(strict_types=1);
// Expected layout: ~/public_html/api/index.php and ~/merimarzi_private/api.php.
$backend = dirname(__DIR__, 2) . '/merimarzi_private/api.php';
if (!is_file($backend)) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['error' => 'Backend is not configured.']);
    exit;
}
require $backend;

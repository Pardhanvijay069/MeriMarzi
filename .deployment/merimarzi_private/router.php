<?php
declare(strict_types=1);

// Router for XAMPP PHP's local development server. Serve public_html only.
$root = realpath(__DIR__ . '/../public_html');
$requestPath = (string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$path = rawurldecode($requestPath);
if ($path === '/api' || str_starts_with($path, '/api/')) {
    require $root . '/api/index.php';
    return true;
}
if ($path === '/post.html' || preg_match('~^/post/[^/]+/?$~D', $requestPath)) {
    require $root . '/post.php';
    return true;
}
$file = realpath($root . ($path === '/' ? '/index.html' : $path));
if ($file !== false && str_starts_with($file, $root . DIRECTORY_SEPARATOR) && is_file($file)
    && !preg_match('~(?:^|[/\\\\])\.~', $path)) {
    return false;
}
http_response_code(404);
echo 'Not found';
return true;

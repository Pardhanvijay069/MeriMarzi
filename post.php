<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$backend = dirname(__DIR__) . '/merimarzi_private/posts.php';
$path = (string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$slug = preg_match('~^/post/([^/]+)/?$~D', $path, $matches) ? rawurldecode($matches[1]) : '';
$legacyId = $path === '/post.html' ? ($_GET['id'] ?? '') : '';
$post = null;
$canonical = null;
$socialImage = null;
$status = 404;

if (is_file($backend)) {
    require_once $backend;

    $isSlug = mm_is_public_slug($slug);
    $isLegacy = is_string($legacyId) && preg_match('/\A[1-9][0-9]{0,19}\z/', $legacyId);
    if ($isSlug || $isLegacy) {
        try {
            $config = require dirname($backend) . '/config.php';
            $db = mm_connect($config);
            $post = $isSlug ? mm_read_post_by_slug($db, $slug) : (mm_read_posts($db, $legacyId)[0] ?? null);
            if ($post) {
                $status = 200;
                $canonicalPath = '/post/' . rawurlencode($post['slug']);
                if ($path !== $canonicalPath) {
                    header('Location: ' . $canonicalPath, true, 301);
                    exit;
                }

                $origin = parse_url($config['site_origin']);
                if (isset($origin['scheme'], $origin['host']) && in_array($origin['scheme'], ['http', 'https'], true)) {
                    $base = $origin['scheme'] . '://' . $origin['host'] . (isset($origin['port']) ? ':' . $origin['port'] : '');
                    $canonical = $base . $canonicalPath;
                    if (preg_match('~^/(?:src/images/[^/].*|api/art/[a-f0-9]{32}\.webp)$~D', $post['image'] ?? '')) {
                        $socialImage = $base . $post['image'];
                    }
                }
            }
        } catch (Throwable $error) {
            error_log('[MeriMarzi] ' . $error->getMessage());
            $post = null;
            $status = 503;
        }
    }
} else {
    $status = 503;
}

http_response_code($status);
if ($status !== 200) header('Cache-Control: no-store');

function story_html(string $text): string {
    return htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

$heading = $post['title'] ?? ($status === 404 ? 'Story nahi mili' : 'Story abhi load nahi hui');
$description = $post['excerpt'] ?? ($status === 404 ? 'Yeh story link ab available nahi hai.' : 'Thodi der baad dobara try karein.');
$painting = $post['image'] ?? null;
$imageAlt = ($post['imageAlt'] ?? '') ?: $heading;
$imageCaption = $post['imageCaption'] ?? '';
$sources = [];
if ($painting && preg_match('~^/src/images/posts/[a-z0-9-]+\.webp$~D', $painting)) {
    foreach ([640, 960] as $width) {
        $variant = substr($painting, 0, -5) . "-$width.webp";
        if (is_file(__DIR__ . $variant)) $sources[] = "$variant {$width}w";
    }
    if ($sources) $sources[] = "$painting 1536w";
}
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title><?= story_html($heading) ?> · Meri Marzi</title>
    <meta name="description" content="<?= story_html($description) ?>">
<?php if ($canonical): ?>
    <link rel="canonical" href="<?= story_html($canonical) ?>">
    <meta property="og:type" content="article">
    <meta property="og:title" content="<?= story_html($heading) ?>">
    <meta property="og:description" content="<?= story_html($description) ?>">
    <meta property="og:url" content="<?= story_html($canonical) ?>">
<?php if ($socialImage): ?>
    <meta property="og:image" content="<?= story_html($socialImage) ?>">
    <meta property="og:image:alt" content="<?= story_html($imageAlt) ?>">
<?php endif; ?>
<?php endif; ?>
    <link rel="icon" href="/src/favicon/favicon.ico">
    <link rel="stylesheet" href="/src/site.css">
</head>
<body><div class="shell">
    <div class="bar"><span>मेरी मर्ज़ी</span><span>EK CHHOTI SI ENTRY</span></div>
    <nav aria-label="Main navigation"><a href="/">← All stories</a><a href="/#archive">Archive</a><a href="/admin.html">Write</a></nav>
    <main class="story-wrap">
<?php if ($post): ?>
        <article id="story" data-id="<?= story_html((string)$post['id']) ?>">
            <small><?= story_html($post['date'] . ' / ' . $post['category']) ?></small>
            <h1><?= story_html($heading) ?></h1>
            <p class="story-intro"><?= story_html($description) ?></p>
            <div id="read-aloud-slot"></div>
<?php if ($painting): ?>
            <figure class="story-painting">
                <img src="<?= story_html($painting) ?>" alt="<?= story_html($imageAlt) ?>" width="1536" height="1024"
<?php if ($sources): ?>
                    srcset="<?= story_html(implode(', ', $sources)) ?>" sizes="(min-width: 980px) 920px, calc(100vw - 32px)"
<?php endif; ?>
                >
<?php if ($imageCaption): ?>
                <figcaption><?= story_html($imageCaption) ?></figcaption>
<?php endif; ?>
            </figure>
<?php endif; ?>
            <div class="story-body">
<?php foreach (preg_split('/\n\s*\n/', $post['body']) as $paragraph): ?>
                <p><?= story_html($paragraph) ?></p>
<?php endforeach; ?>
            </div>
        </article>
<?php else: ?>
        <h1><?= story_html($heading) ?></h1>
        <p><?= story_html($description) ?></p>
<?php endif; ?>
    </main>
    <footer>Meri Marzi · <a href="/">Wapas blog par</a></footer>
</div>
<?php if ($post): ?>
    <script type="module" src="/src/detail.js"></script>
<?php endif; ?>
</body>
</html>

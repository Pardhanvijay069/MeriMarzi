<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

function mm_format_posts(array $rows, bool $summary = false): array {
    return array_map(static function (array $post) use ($summary): array {
        if ($summary) {
            $post = array_intersect_key($post, array_flip([
                'id', 'slug', 'date', 'category', 'title', 'excerpt', 'image', 'imageAlt', 'imageCaption',
            ]));
        } else {
            $post['body'] = html_entity_decode(strip_tags($post['body']), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        if (is_string($post['image'] ?? null) && preg_match('~^/src/images/posts/[a-z0-9-]+\.webp$~D', $post['image'])) {
            $thumb = substr($post['image'], 0, -5) . '-thumb.webp';
            if (is_file(dirname(__DIR__) . '/public_html' . $thumb)) $post['imageThumb'] = $thumb;
        }
        return $post;
    }, $rows);
}

function mm_read_posts(PDO $db, ?string $postId = null, bool $summary = false): array {
    return mm_format_posts(mm_call($db, 'sp_site_posts_read_v2', [$postId]), $summary);
}

function mm_read_post_by_slug(PDO $db, string $slug): ?array {
    return mm_format_posts(mm_call($db, 'sp_site_posts_by_slug', [$slug]))[0] ?? null;
}

function mm_is_public_slug(string $slug): bool {
    return strlen($slug) <= 764 && preg_match('/\A[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*\z/u', $slug) === 1;
}

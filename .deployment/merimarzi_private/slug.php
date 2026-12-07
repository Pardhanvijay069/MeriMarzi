<?php
declare(strict_types=1);

function mm_slug_base(string $title): string {
    if (class_exists('Normalizer')) $title = Normalizer::normalize($title, Normalizer::FORM_C) ?: $title;
    $title = function_exists('mb_strtolower') ? mb_strtolower($title, 'UTF-8') : strtolower($title);
    $base = trim(preg_replace('/[^\p{L}\p{M}\p{N}]+/u', '-', $title) ?? '', '-');
    // Leave room for a collision-resistant suffix in the 191-character column.
    preg_match('/^.{0,140}/us', $base, $match);
    return rtrim($match[0] ?? '', '-') ?: 'story';
}
function mm_new_post_slug(string $title): string {
    return mm_slug_base($title) . '-' . bin2hex(random_bytes(6));
}

<?php
declare(strict_types=1);
$settings = require dirname(__DIR__) . '/config.local.php';
if (($settings['environment'] ?? '') !== 'local') {
    throw new RuntimeException('Local development config required.');
}
$settings['site_origin'] = 'http://localhost:8086';
$settings['allowed_origins'] = [$settings['site_origin']];
return $settings;

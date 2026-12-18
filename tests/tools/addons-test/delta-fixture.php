<?php
// SPDX-License-Identifier: Apache-2.0
// Test only (tools/addons-test/delta-fixture.mjs): run the server's package forms on a package handed over on stdin. No database, no key.
// stdin {files: {path: base64}, signature?} → {json} ; stdin {json, format, files?} → {type, body (base64)} | {refused: true}
declare(strict_types=1);
require dirname(__DIR__, 2) . '/public_html/core/classes/AddonPackages.php';
$in = json_decode((string)stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
if (!isset($in['json'])) {
    echo json_encode(['json' => AddonPackages::packageJson(array_map('base64_decode', $in['files']), $in['signature'] ?? null)]);
    exit;
}
$w = AddonPackages::wire($in['json'], (string)$in['format'], $in['files'] ?? null);
echo json_encode($w === null ? ['refused' => true] : ['type' => $w['type'], 'body' => base64_encode($w['body'])]);

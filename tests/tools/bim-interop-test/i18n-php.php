<?php
// SPDX-License-Identifier: Apache-2.0
// For test-library-i18n.mjs: reads [{label, doc, partial}] as JSON on stdin, prints [{label, ok, errors, hash}] (LibraryItemFormat).
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/public_html/core/bootstrap.php';
$in = json_decode((string)stream_get_contents(STDIN), true);
$out = [];
foreach ($in as $c) {
    $v = LibraryItemFormat::validate($c['doc'], (bool)($c['partial'] ?? false));
    $out[] = ['label' => $c['label'], 'ok' => $v['ok'], 'errors' => $v['errors'] ?? [], 'hash' => is_array($c['doc']) ? LibraryItemFormat::hash($c['doc']) : null];
}
echo json_encode($out), "\n";

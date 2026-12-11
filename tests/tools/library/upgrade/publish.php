<?php
/**
 * publish.php — publish a family's gate-passed staged items as new Library versions (docs/LIBRARY-UPGRADE.md).
 *
 *   sudo -u www-data php tools/library/upgrade/publish.php <family> [--dry-run]
 *
 * The gate is run again here, against the live items read through the service layer, so a gate.json lying in the staging folder is never
 * trusted. Only items that pass are published, the same way as seed_symbols in bin/library-seed.php: LibrarySubmissions::upload with
 * target_item → commit (kind "item", change_kind geometry, CC0, system author). Idempotent: an item that already has a version made from that
 * exact file (source_sha256) is skipped. Published versions are never rewritten. After publishing, the browse-card front views are redrawn
 * and the published items' staged files are deleted (disk space): manifest.json, gate.json, brief.json, published.json, the renders and the
 * contact sheet stay, and generate.mjs can make the items again from the builder. Nothing is copied into tools/library/seed.
 */

declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);
require_once dirname(__DIR__, 3) . '/public_html/core/bootstrap.php';

$dry = in_array('--dry-run', $argv, true);
$family = (string)($argv[1] ?? '');
if (!preg_match('/^[a-z0-9]+(-+[a-z0-9]+)*$/', $family)) { fwrite(STDERR, "usage: publish.php <family> [--dry-run]\n"); exit(2); }
$store = getenv('LIBUP_STORE') ?: CC_ROOT . '/storage/library-upgrade';
$dir = "$store/staging/$family";
$manifest = is_file("$dir/manifest.json") ? json_decode((string)file_get_contents("$dir/manifest.json"), true) : null;
if (!is_array($manifest) || !$manifest) { fwrite(STDERR, "publish: nothing staged for $family\n"); exit(1); }

$author = LibraryAuthors::systemAuthor();
$live = [];
$items = [];
foreach ($manifest as $m) {
    $item = LibraryItems::byId((int)($m['id'] ?? 0));
    if (!$item || (int)$item['owner_user_id'] !== (int)$author['id'] || $item['status'] !== 'published' || $item['visibility'] !== 'public') continue;
    $v = LibraryVersions::byId((int)$item['current_version_id']);
    $json = $v ? json_decode((string)LibraryFiles::read(LibraryFiles::byId((int)$v['item_file_id'])), true) : null;
    if (!is_array($json)) continue;
    $items[(int)$item['id']] = $item;
    $live[(int)$item['id']] = ['id' => (int)$item['id'], 'slug' => $item['slug'], 'name' => $item['name'], 'kind' => $item['kind'], 'category' => $item['category'],
                              // objects stay objects for the gate's field-by-field comparison
                              'item' => json_decode((string)LibraryFiles::read(LibraryFiles::byId((int)$v['item_file_id'])))];
}
$liveFile = tempnam(sys_get_temp_dir(), 'libup');
file_put_contents($liveFile, json_encode((object)$live, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION));
$cmd = 'timeout 600 node ' . escapeshellarg(__DIR__ . '/gate.mjs') . ' ' . escapeshellarg($family) . ' ' . escapeshellarg("--live=$liveFile") . ' --json';
$out = (string)shell_exec('LIBUP_STORE=' . escapeshellarg($store) . ' ' . $cmd);
unlink($liveFile);
$gate = json_decode($out, true);
if (!is_array($gate) || !isset($gate['items'])) { fwrite(STDERR, "publish: the gate did not run\n"); exit(1); }

$ledger = is_file("$dir/published.json") ? (json_decode((string)file_get_contents("$dir/published.json"), true) ?: []) : [];
$done = 0; $skipped = 0; $failed = 0; $slugs = []; $clean = [];
foreach ($gate['items'] as $i => $g) {
    $name = (string)$g['name'];
    // published earlier and cleaned up: the version made from that exact file proves it
    $was = $ledger[(string)$g['id']] ?? null;
    if ($was && !is_file("$dir/" . basename((string)$g['file']))
        && array_filter(LibraryVersions::forItem((int)$g['id']), static fn($v) => $v['source_sha256'] === $was)) {
        echo "  = $name (already published; staged file removed)\n"; $skipped++; continue;
    }
    if (!$g['ok']) { echo "  x $name: gate failed: " . implode('; ', $g['errors']) . "\n"; $failed++; continue; }
    $item = $items[(int)$g['id']];
    $file = "$dir/" . basename((string)$g['file']);
    $sha = hash_file('sha256', $file);
    if ($sha !== $g['sha256']) { echo "  x $name: the file changed after the gate\n"; $failed++; continue; }
    $have = array_filter(LibraryVersions::forItem((int)$item['id']), static fn($v) => $v['source_sha256'] === $sha);
    if ($have) { echo "  = $name (already published as version " . (int)reset($have)['version_no'] . ")\n"; $skipped++; $slugs[] = $item['slug']; $clean[$item['slug']] = [(string)$item['id'], $sha]; continue; }
    if ($dry) { echo "  ~ $name: would publish as a new version\n"; $done++; continue; }
    $copy = LibraryFiles::tmpDir() . '/' . basename($file);
    copy($file, $copy);
    $r = LibrarySubmissions::upload($author, ['name' => basename($file), 'tmp_name' => $copy, 'size' => filesize($copy), 'error' => UPLOAD_ERR_OK],
                                    ['trusted_path' => true, 'target_item' => (string)$item['id']]);
    LibraryFiles::removeTree(dirname($copy));
    if (!$r['ok']) { echo "  x $name: upload failed: {$r['message']}\n"; $failed++; continue; }
    $sub = LibrarySubmissions::view($r['submission']);
    $cand = $sub['candidates'][0] ?? null;
    if (!$cand || $cand['errors']) { echo "  x $name: " . json_encode($cand['errors'] ?? 'no candidate') . "\n"; $failed++; continue; }
    $meta = ['license_id' => 'CC0-1.0', 'license_holder' => LibraryAuthors::SYSTEM_NAME, 'source_kind' => 'own', 'attest' => '1',
             'maker' => '', 'model' => '', 'name' => $item['name'], 'kind' => $item['kind'], 'category' => $item['category'],
             'change_kind' => 'geometry', 'changelog' => (string)$manifest[$i]['changelog']];
    $c = LibrarySubmissions::commit($author, $sub, [['n' => $cand['n']]], $meta);
    if (!$c['ok']) { echo "  x $name: commit failed: {$c['message']}\n"; $failed++; continue; }
    echo "  drew $name → version " . (int)$c['versions'][0]['version_no'] . ' (' . $c['statuses'][0] . ")\n";
    $done++;
    $slugs[] = $item['slug'];
    if ($c['statuses'][0] === 'published') $clean[$item['slug']] = [(string)$item['id'], $sha];
}

if (!$dry && $done && $slugs) {
    // the staged files are named by item slug, which is what front.mjs writes
    $only = tempnam(sys_get_temp_dir(), 'libup');
    file_put_contents($only, implode("\n", $slugs) . "\n");
    passthru('timeout 600 node ' . escapeshellarg(CC_ROOT . '/tools/library/detail/front.mjs') . ' ' . escapeshellarg($dir) . ' '
             . escapeshellarg(CC_ROOT . '/public_html/assets/library-front') . ' --only ' . escapeshellarg($only));
    unlink($only);
}
if (!$dry && $clean) {
    foreach ($clean as [$id, $sha]) $ledger[$id] = $sha;
    if (file_put_contents("$dir/published.json", json_encode($ledger)) !== false) {
        foreach (array_keys($clean) as $slug) {
            foreach (["$dir/$slug.item.json", "$dir/current/$slug.item.json", "$dir/parts/$slug.json"] as $f) if (is_file($f)) unlink($f);
        }
    }
}
echo "publish $family: " . ($dry ? "$done would be published" : "$done published") . ", $skipped already there, $failed not published" . ($dry ? ' (dry run)' : '') . "\n";
exit($failed ? 1 : 0);

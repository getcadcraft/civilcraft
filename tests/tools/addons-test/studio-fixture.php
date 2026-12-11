<?php
// Fixture control for studio/test/browser-addons.mjs (0.14 SZ.5): setup | unpin | sources | teardown
require '/var/www/CADCRAFT/getcadcraft.com/public_html/core/bootstrap.php';
$op = $argv[1] ?? '';
$e = 'addstudio-member+cadcraft@projectz.xyz';
$U = Auth::byEmail($e);
if (!$U) { db()->prepare("INSERT INTO users (email, name, password_hash, email_verified_at, role, status, lab_access) VALUES (?, 'Addon studio member', ?, UTC_TIMESTAMP(), 'member', 'active', 0)")->execute([$e, password_hash('Addon-studio-test-2026!', PASSWORD_DEFAULT)]); $U = Auth::byEmail($e); }
$wipe = function () use ($U) { db()->prepare('UPDATE account_addons SET removed_at = UTC_TIMESTAMP() WHERE user_id = ? AND removed_at IS NULL')->execute([$U['id']]); db()->prepare('DELETE FROM account_default_addons WHERE user_id = ?')->execute([$U['id']]); AddonLibrary::forget(); };
if ($op === 'setup') {
    $wipe();
    db()->prepare("UPDATE api_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND name = 'lane-d headless' AND revoked_at IS NULL")->execute([$U['id']]);
    AccountAddons::add($U, 'hvac', 'you');
    $r = AccountAddons::pin($U, 'hvac', '0.9.0');
    $t = ApiTokens::create((int)$U['id'], 'device', 'lane-d headless', null);
    echo json_encode(['token' => $t['token'], 'pin' => $r['ok']]), "\n";
} elseif ($op === 'unpin') {
    echo json_encode(AccountAddons::pin($U, 'hvac', null)), "\n";
} elseif ($op === 'sources') {
    $o = []; foreach (AccountAddons::listFor($U) as $id => $x) $o[$id] = $x['source'] . ($x['pin'] ? ' pin ' . $x['pin'] : '');
    echo json_encode($o), "\n";
} elseif ($op === 'teardown') {
    $wipe();
    db()->prepare("UPDATE api_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND name = 'lane-d headless' AND revoked_at IS NULL")->execute([$U['id']]);
    echo "ok\n";
}

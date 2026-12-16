<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * Fixture for tools/workspace-test/browser-drafting-addon.mjs (owner 2026-12-14: Drafting is an add-on, not a built-in style). A lab tester
 * draftaddon-<run>+cadcraft@projectz.xyz (a fresh one each run: each page load connects the app, 30 an hour per person), through the service layer.
 *   sudo -u www-data php tools/workspace-test/drafting-addon-fixture.php up       → {"cookie": "cc_session=…", "email": …}  (layout.drafting on the list; a session minted in-process)
 *   sudo -u www-data php tools/workspace-test/drafting-addon-fixture.php remove <email> → layout.drafting taken off the list (AccountAddons::remove)
 *   sudo -u www-data php tools/workspace-test/drafting-addon-fixture.php down <email>   → list entries soft-removed, account disabled (sessions stop working)
 */
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/public_html/core/bootstrap.php';

$cmd = $argv[1] ?? '';
$given = (string)($argv[2] ?? '');
if ($given !== '' && !preg_match('/^draftaddon-[0-9a-z]+\+cadcraft@projectz\.xyz$/D', $given)) { fwrite(STDERR, "not a fixture account\n"); exit(2); }
define('DA_FX', $cmd === 'up' ? 'draftaddon-' . base_convert((string)time(), 10, 36) . bin2hex(random_bytes(2)) . '+cadcraft@projectz.xyz' : $given);
if ($cmd === 'up') {
    if (!Auth::byEmail(DA_FX)) db()->prepare("INSERT INTO users (email, name, password_hash, email_verified_at, role, status, lab_access) VALUES (?, 'Drafting add-on browser test', ?, UTC_TIMESTAMP(), 'member', 'active', 1)")
        ->execute([DA_FX, password_hash(bin2hex(random_bytes(12)), PASSWORD_DEFAULT)]);
    $u = Auth::byEmail(DA_FX);
    if ($u['status'] !== 'active') Auth::setStatus((int)$u['id'], 'active');
    db()->prepare('UPDATE users SET lab_access = 1 WHERE id = ?')->execute([$u['id']]);
    $u = Auth::byEmail(DA_FX);
    $r = AccountAddons::add($u, 'layout.drafting', 'site');
    $path = CC_ROOT . '/sessions';
    if (is_dir($path)) session_save_path($path);
    session_name((string)env('SESSION_NAME', 'cc_session'));
    session_id(bin2hex(random_bytes(16)));
    session_start();
    $_SESSION['user_id'] = (int)$u['id'];
    $_SESSION['epoch'] = (int)($u['session_epoch'] ?? 0);
    $id = session_id();
    session_write_close();
    echo json_encode(['email' => DA_FX, 'cookie' => session_name() . '=' . $id, 'added' => $r['ok'] ?? false, 'message' => $r['message'] ?? '']), "\n";
} elseif ($cmd === 'remove') {
    $u = Auth::byEmail(DA_FX);
    $r = $u ? AccountAddons::remove($u, 'layout.drafting') : ['ok' => false];
    echo json_encode(['removed' => $r['ok'] ?? false]), "\n";
} elseif ($cmd === 'down') {
    $u = Auth::byEmail(DA_FX);
    if ($u) {
        db()->prepare('UPDATE account_addons SET removed_at = UTC_TIMESTAMP() WHERE user_id = ? AND removed_at IS NULL')->execute([$u['id']]);
        Auth::setStatus((int)$u['id'], 'disabled');
    }
    echo json_encode(['down' => (bool)$u]), "\n";
} else {
    fwrite(STDERR, "usage: drafting-addon-fixture.php up|remove|down\n");
    exit(2);
}

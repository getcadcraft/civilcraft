<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * Test accounts for the White Label browser check (tools/cadcraft-test/browser-white-label-1213.mjs; FX.1150). Throwaway members @projectz.xyz, never deleted, disabled at the end.
 *   sudo -u www-data php tools/cadcraft-test/white-label-accounts.php up <tag>             → {paid, free, lapsed} emails; paid holds an owned license, lapsed held one that was refunded
 *   sudo -u www-data php tools/cadcraft-test/white-label-accounts.php session <tag> <kind>  → {name, value} cookie of a minted session for kind paid|free|lapsed
 *   sudo -u www-data php tools/cadcraft-test/white-label-accounts.php token <tag> <kind>  → {token}: a one-hour bearer token for that account (the apps' sign-in token, minted without the connect throttle)
 *   sudo -u www-data php tools/cadcraft-test/white-label-accounts.php set <tag> 1|0 <name>  → WhiteLabel::save for the paid account (the same service the account page uses)
 *   sudo -u www-data php tools/cadcraft-test/white-label-accounts.php lapse <tag>           → refund paid's license (it becomes "lapsed" like), to test a lapse in the middle of a run
 *   sudo -u www-data php tools/cadcraft-test/white-label-accounts.php restore <tag>         → paid's license back in force
 *   sudo -u www-data php tools/cadcraft-test/white-label-accounts.php down <tag>            → accounts disabled, licenses refunded
 */
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/public_html/core/bootstrap.php';
$cmd = $argv[1] ?? ''; $tag = preg_replace('/[^a-z0-9]/', '', strtolower($argv[2] ?? 'co')) ?: 'co';
$em = fn (string $k) => "wltest+{$k}-{$tag}@projectz.xyz";
$user = function (string $k) use ($em): array {
    $u = Auth::byEmail($em($k));
    if (!$u) { Auth::createVerifiedMember($em($k), ucfirst($k) . ' WL'); $u = Auth::byEmail($em($k)); }
    if (($u['status'] ?? '') !== 'active') { Auth::setStatus((int)$u['id'], 'active'); $u = Auth::byEmail($em($k)); }
    Auth::setLabAccess((int)$u['id'], true);   // the lab pages (/lab/<app>) open only for lab accounts; paid or not is decided by the licenses
    return $u;
};
$staff = function () use ($tag): array {
    Auth::upsertAdmin("wltest+staff-{$tag}@projectz.xyz", bin2hex(random_bytes(12)));
    return Auth::byEmail("wltest+staff-{$tag}@projectz.xyz");
};
$licenseOf = function (int $uid): array { $st = db()->prepare('SELECT id FROM owned_licenses WHERE user_id = ? ORDER BY id'); $st->execute([$uid]); return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)); };
$give = function (array $u) use ($staff, $licenseOf): int {
    $ids = $licenseOf((int)$u['id']);
    if ($ids) { db()->prepare('UPDATE owned_licenses SET status = "active", refunded_at = NULL WHERE id = ?')->execute([$ids[0]]); return $ids[0]; }
    $r = OwnedLicenses::record((int)$staff()['id'], (int)$u['id'], ['cadcraft'], 2500, null, 'white-label test');
    return (int)$r['owned_license_id'];
};
$take = fn (array $u) => db()->prepare('UPDATE owned_licenses SET status = "refunded", refunded_at = UTC_TIMESTAMP() WHERE user_id = ?')->execute([(int)$u['id']]);
if ($cmd === 'up') {
    $p = $user('paid'); $f = $user('free'); $l = $user('lapsed'); $give($p); $give($l); $take($l);
    echo json_encode(['paid' => $em('paid'), 'free' => $em('free'), 'lapsed' => $em('lapsed'), 'allowed' => ['paid' => WhiteLabel::allowed($p), 'free' => WhiteLabel::allowed($f), 'lapsed' => WhiteLabel::allowed(Auth::byEmail($em('lapsed')))]]), "\n";
} elseif ($cmd === 'session') {
    $u = $user($argv[3] ?? 'free');
    if (is_dir(CC_ROOT . '/sessions')) session_save_path(CC_ROOT . '/sessions');
    session_name((string)env('SESSION_NAME', 'cc_session')); session_id(bin2hex(random_bytes(16))); session_start();
    $_SESSION['user_id'] = (int)$u['id']; $_SESSION['epoch'] = (int)($u['session_epoch'] ?? 0);
    $id = session_id(); session_write_close();
    echo json_encode(['name' => session_name(), 'value' => $id]), "\n";
} elseif ($cmd === 'token') { $u = $user($argv[3] ?? 'paid'); $t = ApiTokens::create((int)$u['id'], 'personal', 'white-label test', gmdate('Y-m-d H:i:s', time() + 3600)); echo json_encode(['token' => $t['token']]), "\n"; }   // a bearer token without the 30-an-hour connect throttle
elseif ($cmd === 'set') { $r = WhiteLabel::save($user('paid'), ($argv[3] ?? '1') === '1', $argv[4] ?? ''); echo json_encode($r, JSON_UNESCAPED_UNICODE), "\n"; }
elseif ($cmd === 'lapse') { $take($user('paid')); echo "lapsed\n"; }
elseif ($cmd === 'restore') { $give($user('paid')); echo "restored\n"; }
elseif ($cmd === 'down') {
    foreach (['paid', 'free', 'lapsed'] as $k) { $u = Auth::byEmail($em($k)); if ($u) { $take($u); Auth::setStatus((int)$u['id'], 'disabled'); } }
    $s = Auth::byEmail("wltest+staff-{$tag}@projectz.xyz"); if ($s) Auth::setStatus((int)$s['id'], 'disabled');
    echo "down\n";
} else { fwrite(STDERR, "usage: white-label-accounts.php up|session|lapse|restore|down <tag> [kind]\n"); exit(2); }

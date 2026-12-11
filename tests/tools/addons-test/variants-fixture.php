<?php
// SPDX-License-Identifier: Apache-2.0
// Fixture control for studio/test/browser-variants.mjs (0.14 Studio size, Lane F): setup | teardown. Run as www-data.
// A fixture add-on "zz-variants-fx" (hidden listing, fixture account only) whose copies differ between apps: the default package is CadCraft's, BimCraft has its own copy,
// ModelCraft and PartCraft share one. Signed with a THROWAWAY key (never the real key, never /secrets); setup prints its public key so the test can trust it in its scratch suite.
// The add-on's code records which copy runs and fetches an engine by its absolute /assets/vendor/kiri-moto/current/ address (Part 2).
require '/var/www/CADCRAFT/getcadcraft.com/public_html/core/bootstrap.php';
const FXID = 'zz-variants-fx';
$op = $argv[1] ?? '';
$keyFile = sys_get_temp_dir() . '/zz-variants-browser.key';
$e = 'addvariants-member+cadcraft@projectz.xyz';
$mf = fn(string $ver, array $apps) => json_encode(['id' => FXID, 'name' => 'Variants fixture', 'version' => $ver, 'apps' => $apps, 'api' => '1.0', 'license' => 'Apache-2.0', 'entry' => './main.js', 'permissions' => ['network'], 'description' => 'Test fixture: one add-on, a package per app.'], JSON_UNESCAPED_SLASHES);
$code = fn(string $tag) => "// fixture: the copy for $tag\nexport async function activate(api) {\n  globalThis.__zzVariant = { copy: '$tag', app: api.app || null };\n  try { const r = await fetch('/assets/vendor/kiri-moto/current/LICENSE'); globalThis.__zzEngine = { status: r.status, bytes: (await r.text()).length }; } catch (e) { globalThis.__zzEngine = { error: String(e) }; }\n}\n";
$files = fn(string $app, array $apps, string $tag) => ['addon.json' => $mf('0.1.0', $apps), 'LICENSE' => "Apache License, Version 2.0 (test fixture)\n", 'main.js' => $code($tag)];
function wipe(): void
{
    $pdo = db();
    foreach ($pdo->query("SELECT id FROM addons WHERE addon_id = '" . FXID . "'")->fetchAll(PDO::FETCH_COLUMN) as $id) {
        foreach ($pdo->query('SELECT storage_path FROM addon_package_variants WHERE addon_pk = ' . (int)$id)->fetchAll(PDO::FETCH_COLUMN) as $p) @unlink(AddonPackages::root() . '/' . $p);
        foreach ($pdo->query('SELECT storage_path FROM addon_versions WHERE addon_pk = ' . (int)$id)->fetchAll(PDO::FETCH_COLUMN) as $p) @unlink(AddonPackages::root() . '/' . $p);
        $pdo->exec('DELETE FROM addon_package_variants WHERE addon_pk = ' . (int)$id);
        $pdo->exec('DELETE FROM addon_package_vendor WHERE addon_pk = ' . (int)$id);
    }
    $pdo->exec("DELETE aa FROM account_addons aa JOIN addon_listings l ON l.id = aa.listing_pk WHERE l.listing_id = '" . FXID . "'");
    $pdo->exec("DELETE n FROM addon_needs n JOIN addon_listing_versions v ON v.id = n.version_pk JOIN addon_listings l ON l.id = v.listing_pk WHERE l.listing_id = '" . FXID . "'");
    $pdo->exec("DELETE v FROM addon_listing_versions v JOIN addon_listings l ON l.id = v.listing_pk WHERE l.listing_id = '" . FXID . "'");
    $pdo->exec("DELETE FROM addon_listings WHERE listing_id = '" . FXID . "'");
    $pdo->exec("DELETE v FROM addon_versions v JOIN addons a ON a.id = v.addon_pk WHERE a.addon_id = '" . FXID . "'");
    $pdo->exec("DELETE FROM addons WHERE addon_id = '" . FXID . "'");
    AddonLibrary::forget(); AddonVersions::forget(); AddonVariants::forget();
}
$U = Auth::byEmail($e);
if (!$U) { db()->prepare("INSERT INTO users (email, name, password_hash, email_verified_at, role, status, lab_access) VALUES (?, 'Addon variants member', ?, UTC_TIMESTAMP(), 'member', 'active', 0)")->execute([$e, password_hash('Addon-variants-test-2026!', PASSWORD_DEFAULT)]); $U = Auth::byEmail($e); }
if ($op === 'setup') {
    wipe();
    file_put_contents($keyFile, base64_encode(sodium_crypto_sign_keypair())); chmod($keyFile, 0600);
    AddonSigning::$keyFile = $keyFile; AddonSigning::$keyIdOverride = 'zz-variants-test';
    $admin = Auth::byId(1);
    db()->prepare("INSERT INTO addon_listings (listing_id, name, class, kind, summary, apps, status, source, maker_name) VALUES (?, 'Variants fixture', 'code', 'addon', 'test', 'cad bim model part', 'built', 'staff', 'CadCraft')")->execute([FXID]);
    AddonLibrary::forget();
    $sub = Addons::submitFiles($admin, $files('cadcraft', ['cadcraft'], 'cadcraft'), ['first_party' => true]);
    $rev = $sub['ok'] ? Addons::review($admin, (int)$sub['version_id'], 'approve', 'variants browser test') : $sub;
    $r1 = AddonVariants::publish($admin, FXID, '0.1.0', 'bimcraft', $files('bimcraft', ['bimcraft'], 'bimcraft'));
    $mp = $files('modelcraft', ['modelcraft', 'partcraft'], 'model+part');
    $r2 = AddonVariants::publish($admin, FXID, '0.1.0', 'modelcraft', $mp);
    $r3 = AddonVariants::publish($admin, FXID, '0.1.0', 'partcraft', $mp);
    $def = db()->query("SELECT id FROM addons WHERE addon_id = '" . FXID . "'")->fetchColumn();
    AddonVendor::record((int)$def, '0.1.0', '', AddonVendor::scan($files('cadcraft', ['cadcraft'], 'cadcraft')));
    db()->prepare('UPDATE account_addons SET removed_at = UTC_TIMESTAMP() WHERE user_id = ? AND removed_at IS NULL')->execute([$U['id']]);
    db()->prepare("UPDATE api_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND name = 'lane-f headless' AND revoked_at IS NULL")->execute([$U['id']]);
    $ad = AccountAddons::add($U, FXID, 'you');
    $t = ApiTokens::create((int)$U['id'], 'device', 'lane-f headless', null);
    echo json_encode(['ok' => $sub['ok'] && $rev['ok'] && $r1['ok'] && $r2['ok'] && $r3['ok'] && $ad['ok'], 'token' => $t['token'], 'pub' => AddonSigning::publicKey(), 'keyId' => 'zz-variants-test',
        'msg' => [$sub['message'] ?? '', $rev['message'] ?? '', $r1['message'] ?? '', $ad['message'] ?? '']]), "\n";
} elseif ($op === 'teardown') {
    wipe();
    db()->prepare("UPDATE api_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND name = 'lane-f headless' AND revoked_at IS NULL")->execute([$U['id']]);
    @unlink($keyFile);
    echo "ok\n";
}

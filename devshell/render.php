<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * render.php — the standalone dev shell's page (docs/DEVSHELL.md): one app's ui.inc inside a small app bar, with the
 * shared settings dialog, the help panel and the language catalog, as plain HTML. No site, no database.
 *
 *   php devshell/render.php                    print the page (serve.mjs runs this on every load when php exists)
 *   php devshell/render.php --out index.html   write it (pack.php ships a pre-rendered devshell/index.html, so a
 *                                              clone without PHP still runs; re-render after editing ui.inc)
 *   … --lang es-MX                             choose the language (default: English; ?lang= when serve.mjs runs it)
 *   … --edition <version>                      the browser edition's page instead (pack.php --edition browser, 0.4
 *                                              part 2 D.1): every URL relative (the edition mirrors the site's
 *                                              assets/… layout and runs from any folder), no version menu, the
 *                                              build in assets/apps/<slug>/<version>/, libraries pinned, the edition
 *                                              flags in #cc-edition (no library, cloud or handoff; D.4)
 *
 * Layout (a packed app repo):  app/ (the build)  devshell/ (this; site/ = the shell files from getcadcraft.com,
 * app.json = the app's catalog entry and pinned libraries). URLs mirror the site, so the build runs unchanged:
 * /assets/apps/<slug>/dev/… = app/, /assets/vendor/<lib>/<version>/… = pinned libraries, other /assets/… = site/.
 */

declare(strict_types=1);

$args = array_slice($argv ?? [], 1);
$out = null;
$lang = getenv('CC_LANG') ?: null;
$edition = null;
for ($i = 0; $i < count($args); $i++) {
    if ($args[$i] === '--out') $out = $args[++$i] ?? null;
    elseif ($args[$i] === '--lang') $lang = $args[++$i] ?? null;
    elseif ($args[$i] === '--edition') $edition = (string)($args[++$i] ?? '');
}
if ($edition !== null && !preg_match('/^(\d{1,3}\.\d{1,3}(\.\d{1,3})?|dev)$/', $edition)) { fwrite(STDERR, "devshell: --edition needs a version (x.y or dev)\n"); exit(1); }
/** URL root: '/' for the dev shell (serve.mjs mirrors the site), './' for the edition (relative to index.html; import
 *  map values must look like URLs, so never a bare 'assets/…'). */
$R = $edition === null ? '/' : './';

require __DIR__ . '/stubs.php';
require_once __DIR__ . '/site/core/classes/Lang.php';
Lang::$shellDir = __DIR__ . '/site/assets/lang/shell';

$__dev = devshell_app();
$app = $__dev['app'];
$__appDir = realpath(__DIR__ . '/../app') ?: (__DIR__ . '/../app');

/** /assets/vendor/<lib>/current/ → the version this app was packed with (app.json "vendor"); relative in the edition. */
function devshell_pin(mixed $v): mixed
{
    global $R;
    if (is_array($v)) return array_map('devshell_pin', $v);
    if (!is_string($v)) return $v;
    $pins = devshell_app()['vendor'] ?? [];
    $v = preg_replace_callback('#/assets/vendor/([a-z0-9._-]+)/current/#', static fn($m) =>
        '/assets/vendor/' . $m[1] . '/' . ($pins[$m[1]] ?? 'current') . '/', $v);
    return $R === './' ? preg_replace('#^/assets/#', './assets/', $v) : $v;
}

$__manifest = devshell_pin(json_decode((string)@file_get_contents("$__appDir/manifest.json"), true) ?: []);
$__area = $edition === null
    ? ['key' => 'lab', 'name' => 'Dev shell', 'label' => 'Dev shell', 'path' => '/', 'public' => false]
    : ['key' => 'edition', 'name' => 'Browser edition', 'label' => 'Browser edition', 'path' => '', 'public' => true];
$__ver = $edition ?? 'dev';
$__build = [
    'slug' => $app['slug'], 'version' => $__ver, 'label' => $__ver, 'dir' => $__appDir,
    'url' => $R . 'assets/apps/' . $app['slug'] . '/' . $__ver . '/', 'is_dev' => $__ver === 'dev', 'is_current' => $edition !== null, 'current' => $edition,
    'manifest' => $__manifest, 'release' => null,
];
Lang::use($__build, $lang !== null && Lang::validLocale($lang) ? $lang : 'en');
if ($edition !== null) Lang::record();   // app-lang-boot.js swaps the English by the key that printed it (#cc-lang-printed)

$imports = [];
foreach ($__manifest['imports'] ?? [] as $spec => $path) $imports[$spec] = $path;
if (is_file("$__appDir/help/help.js")) $imports['app-help'] = $__build['url'] . 'help/help.js';
if (is_file("$__appDir/help/help.en.js")) $imports['app-help-en'] = $__build['url'] . 'help/help.en.js';   // 0.13 PERF.60: the lean English index (assets/js/help-panel.js reads it first)
$__panels = AppBuilds::panels($__build);
// workspace layouts (0.7 WS.6): the engine is imported as 'cc-workspace'; its modules import each other relatively
$__wsCfg = AppBuilds::hasWorkspaces($__build) ? AppBuilds::workspaceConfig($__build, $app) : null;
// Owner 2026-11-29 ("make [PRO-cad1 Ribbon] the default with the splash, rebuild"): the site's app-shell.inc / app-splash.inc follow .env APP_WS_DEFAULT /
// APP_SPLASH = 0.12 (frozen builds of 0.12 or later). A packed page has no .env, so the same rule is the version here: an edition (browser zip, Studio,
// SuperCad) of 0.12 or later opens on PRO-cad1 when nothing is stored (never under automation) and shows the start-up splash; the dev shell does not.
$__relDefaults = $edition !== null && preg_match('/^\d+\.\d+(\.\d+)?$/', $edition) === 1 && version_compare($edition, '0.12', '>=');
$__wsDefault = ($__relDefaults && $__wsCfg && in_array('pro-cad1', $__wsCfg['layouts'], true)) ? 'pro-cad1' : '';
if ($__wsDefault !== '') $__wsCfg['default'] = $__wsDefault;
// menus, keys and mouse: as the site's import map (AppBuilds::headTags), a module may import the engine by its absolute path
if (AppBuilds::input($__build)) foreach ([AppBuilds::INPUT_ENGINE, AppBuilds::INPUT_SCRIPT] as $__m) $imports[$__m] = $R . ltrim($__m, '/');
// FX.43: as AppBuilds::headTags: Problems' modules by their absolute names; the node editor's adapter imports '/assets/js/app-nodes.js' on first use, so that name must map to the edition's own copy
if (AppBuilds::problems($__build)) foreach (AppBuilds::PROBLEMS_MODULES as $__m) $imports[$__m] = $R . ltrim($__m, '/');
if (AppBuilds::nodes($__build)) $imports[AppBuilds::NODES_SCRIPT] = $R . ltrim(AppBuilds::NODES_SCRIPT, '/');
if ($__wsCfg) { $imports['cc-workspace'] = $R . 'assets/js/app-workspace.js'; foreach ([...AppBuilds::WORKSPACE_MODULES, ...AppBuilds::WORKSPACE_BLOCK_MODULES] as $__m) if ($__m !== '/assets/js/app-launch.js' || is_file(__DIR__ . '/site/assets/js/app-launch.js') || $edition === null || $edition === 'dev') $imports[$__m] = $R . ltrim($__m, '/'); }
$__site = 'https://getcadcraft.com';
// The edition's own facts for the apps and the shell (0.4 part 2 D.4): features that live only on getcadcraft.com are off.
$__editionData = $edition === null ? null : [
    'edition' => 'browser', 'app' => $app['slug'], 'version' => $edition, 'site' => $__site,
    'library' => false, 'cloud' => false, 'accounts' => false, 'handoff' => false,
    'lang' => is_file("$__appDir/lang/locales.json") ? 'fetch' : 'bundled',   // 0.14: English only, the language is fetched once (app-lang-boot.js); older: the build's own files
];
$__offlineData = $edition === null ? null : [
    'key' => 'edition/' . $app['slug'], 'page' => './', 'sw' => 'sw.js', 'scope' => './',
    'urls' => json_decode((string)@file_get_contents(dirname($__appDir) . '/offline.json'), true) ?: [],   // pack.php stages it beside app/
];

/** The shell's stylesheets (the edition keeps Bootstrap and its icons in assets/vendor/<lib>/<version>/). */
function devshell_shell_css(): array
{
    global $R, $edition;
    $v = devshell_app()['shell'] ?? [];
    return $edition === null
        ? ['/assets/js/bootstrap/current/bootstrap.min.css', '/assets/vendor/bootstrap-icons/current/bootstrap-icons.min.css',
           '/assets/css/tokens.css', '/assets/css/site.css', '/assets/css/app-shell.css']
        : ['./assets/vendor/bootstrap/' . $v['bootstrap'] . '/bootstrap.min.css', './assets/vendor/bootstrap-icons/' . $v['bootstrap-icons'] . '/bootstrap-icons.min.css',
           './assets/css/tokens.css', './assets/css/site.css', './assets/css/app-shell.css'];   // help.css comes last, after the app's own (as on the site)
}
/** app-shell.inc's version gates: a dev build, or a release from $min on. The page here must carry the same ones as the site's. */
function devshell_from(string $ver, string $min): bool
{
    return $ver === 'dev' || version_compare($ver, $min, '>=');
}
/** The shell's classic scripts, in order. */
function devshell_shell_js(array $panels, bool $offline): array
{
    global $R, $edition;
    $v = devshell_app()['shell'] ?? [];
    $out = [$edition === null ? '/assets/js/bootstrap/current/bootstrap.bundle.min.js' : './assets/vendor/bootstrap/' . $v['bootstrap'] . '/bootstrap.bundle.min.js',
        $R . 'assets/js/site.js', $R . 'assets/js/app-shell.js'];
    // MW.1211, as app-shell.inc (dev, and releases from 0.16): the Automatic interface size rule, before app-settings.js.
    if (devshell_from($edition ?? 'dev', '0.16')) $out[] = $R . 'assets/js/app-ui-auto.js';
    $out[] = $R . 'assets/js/app-settings.js';
    // The Settings search box, as app-shell.inc loads it (dev, and releases from 0.13).
    if (devshell_from($edition ?? 'dev', '0.13')) $out[] = $R . 'assets/js/app-settings-search.js';
    if ($panels) $out[] = $R . ltrim(AppBuilds::PANELS_SCRIPT, '/');
    if ($offline) $out[] = $R . 'assets/js/app-offline.js';
    $out[] = $R . 'assets/js/app-palette.js';   // FX.43: the command palette, in every build of the site's page
    // 0.12: the site's app-shell.inc loads these in every build (not dev-only); the desktop and browser editions rendered here missed them, so the app had
    // no Bootstrap tooltips, no About (its Help link did nothing), no tour, and its start card had no small buttons, no close x and no "Don't show this again". Same order as app-shell.inc.
    // MW.1212, as app-shell.inc (dev, and releases from 0.16): the report kind, activity log and file copy, before app-about.js.
    if (devshell_from($edition ?? 'dev', '0.16')) $out[] = $R . 'assets/js/app-about-log.js';
    // As app-shell.inc (dev, and releases from 0.16.1): Settings > Global > Color theme's editor (the store is in app-settings.js).
    if (devshell_from($edition ?? 'dev', '0.16.1')) $out[] = $R . 'assets/js/app-theme-editor.js';
    // 0.17, as app-shell.inc: the log store, Help > Activity log, the dropdown tint and the one title bar.
    if (devshell_from($edition ?? 'dev', '0.17')) foreach (['app-about-log-store', 'app-activity-log', 'app-select', 'app-wco'] as $__j) $out[] = $R . 'assets/js/' . $__j . '.js';
    foreach (['app-about', 'app-newhere', 'app-popfit', 'app-white-label', 'app-tooltips', 'app-start-tip', 'app-tabs-scroll', 'app-doc-title'] as $__j) $out[] = $R . 'assets/js/' . $__j . '.js';
    // About's picture with a report, as app-shell.inc (dev, and releases from 0.13).
    if (devshell_from($edition ?? 'dev', '0.13')) $out[] = $R . 'assets/js/app-about-capture.js';
    return $out;
}

ob_start();
?>
<!doctype html>
<html lang="<?= e(Lang::locale()) ?>"<?= $edition !== null ? ' data-edition="browser"' : '' ?>>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
<?php if ($__editionData !== null && ($__editionData['lang'] ?? '') === 'fetch'): ?>
  <script>/* 0.14: a language kept on this device holds the first paint until app-lang-boot.js has read it (never longer than 2.5 s) */
    try { var __m = JSON.parse(localStorage.getItem('cc-lang-kept:<?= e($app['slug']) ?>') || 'null'); if (__m && __m.ver === <?= json_embed((string)$edition) ?>) { document.documentElement.setAttribute('data-lang-hold', ''); document.documentElement.style.visibility = 'hidden'; setTimeout(function () { document.documentElement.style.visibility = ''; }, 2500); } } catch (e) { /* no storage: no hold */ }
  </script>
<?php endif; ?>
  <script>
    (function () {
      var d = document.documentElement, s = null;
      d.classList.add('js');
      try {
        var q = new URLSearchParams(location.search).get('space');
        if (q === 'paper' || q === 'model') { s = q; localStorage.setItem('cc-space', q); }
        else { s = localStorage.getItem('cc-space'); }
      } catch (e) {}
      if (s !== 'paper' && s !== 'model') s = (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'model' : 'paper';
      d.setAttribute('data-space', s);
    })();
  </script>
<?php $__themeJs = is_file(__DIR__ . '/site/assets/js/app-theme-apply.js') ? __DIR__ . '/site/assets/js/app-theme-apply.js' : __DIR__ . '/../public_html/assets/scripts/app-theme-apply.js';
if (devshell_from($__ver, '0.16.1') && is_file($__themeJs)): /* as app-shell.inc: the person's color theme before the first paint */ ?>
  <script><?= str_ireplace('</script', '<\/script', (string)file_get_contents($__themeJs)) ?></script>
<?php endif; ?>
<?php /* MW.1685: the host file (host.json beside index.html), asked for first of all, as app-shell.inc (ModelCraft and PartCraft) */
$__hostJs = is_file(__DIR__ . '/site/assets/js/host-file.js') ? __DIR__ . '/site/assets/js/host-file.js' : __DIR__ . '/../public_html/assets/scripts/host-file.js';
if (($__build['is_dev'] || version_compare((string)$__ver, '0.16.1', '>=')) && in_array($app['slug'], ['modelcraft', 'partcraft'], true) && is_file($__hostJs)): ?>
  <script>window.ccHostApp=<?= json_embed($app['slug']) ?>;<?= str_ireplace('</script', '<\/script', file_get_contents($__hostJs)) ?></script>
<?php endif; ?>
<?php if ($edition === null): ?>
  <title><?= e($app['name']) ?> — dev shell</title>
<?php else: ?>
  <title><?= e($app['name'] . ' ' . $edition) ?></title>
  <meta name="description" content="<?= e($app['short'] ?? '') ?>">
  <meta name="generator" content="CadCraft browser edition">
<?php endif; ?>
  <link rel="icon" type="image/svg+xml" href="<?= $R ?>favicon.svg">
<?php foreach (devshell_shell_css() as $__c): ?>
  <link rel="stylesheet" href="<?= e($__c) ?>">
<?php endforeach; ?>
<?php if (AppBuilds::input($__build)): /* menus, keys and mouse (0.5 track IP) */ ?>
  <link rel="stylesheet" href="<?= $R ?>assets/css/app-input.css">
<?php endif; ?>
<?php if ($__wsCfg): /* workspace layouts (0.7 WS.6) */ ?>
  <link rel="stylesheet" href="<?= $R ?>assets/css/app-workspace.css">
  <script>(function(){try{if(window.matchMedia&&matchMedia('(max-width: 760px)').matches)return;var w=new URLSearchParams(location.search).get('workspace')||localStorage.getItem('cc-workspace')<?= $__wsDefault !== '' ? '||(navigator.webdriver?null:' . json_encode($__wsDefault) . ')' : '' ?>;if(w==='live')w='docked';var ok=<?= json_encode($__wsCfg['layouts']) ?>.indexOf(w)>=0||/^addon:/.test(w||'');if(!ok&&/^file:[a-z][a-z0-9-]{1,39}$/.test(w||'')){var f=JSON.parse(localStorage.getItem('cc-workspace-files')||'{}');ok=!!f&&typeof f[w.slice(5)]==='string';}if(ok)document.documentElement.setAttribute('data-cc-ws-boot',w)}catch(e){}})()</script>
<?php endif; ?>
<?php if (AppBuilds::propgrid($__build)): /* shared property grid (0.7 PANEL-COMPACT item 4) */ ?>
  <link rel="stylesheet" href="<?= $R ?>assets/css/app-propgrid.css">
<?php endif; ?>
<?php if (AppBuilds::problems($__build)): /* FX.43: Problems' stylesheet, as the site's headTags */ ?>
  <link rel="stylesheet" href="<?= $R ?>assets/css/app-problems.css">
<?php endif; ?>
<?php if (AppBuilds::extras($__build)): ?>  <link rel="stylesheet" href="<?= $R ?>assets/css/app-tools.css">
<?php endif; ?>
<?php foreach ($__manifest['css'] ?? [] as $c): ?>
  <link rel="stylesheet" href="<?= e($__build['url'] . $c) ?>">
<?php endforeach; ?>
  <link rel="stylesheet" href="<?= $R ?>assets/css/help.css">
  <script type="importmap"><?= json_embed(['imports' => (object)$imports]) ?></script>
<?php if (!empty($__manifest['module'])): ?>
  <script type="module" src="<?= e($__build['url'] . $__manifest['module']) ?>"></script>
<?php endif; ?>
</head>
<body class="app-shell layer-<?= e($app['layer'] ?? 'red') ?><?= devshell_from((string)$__ver, '0.12.1') ? ' shell-lab' : '' /* FX.692 */ ?><?= devshell_from((string)$__ver, '0.10.1') ? ' shell-bar-next' : '' ?><?= devshell_from((string)$__ver, '0.13.12') ? ' shell-icons-final' : '' ?><?= devshell_from((string)$__ver, '0.13') ? ' shell-dlg-compact' : '' /* as app-shell.inc: without it every dialog in the desktop app keeps the old, large type */ ?>">
<?php if ($__relDefaults && is_file(__DIR__ . '/site/core/components/app-splash.inc')) {   /* the start-up splash (owner 2026-11-27 / 2026-11-29), first in <body> as on the site */
    if (!function_exists('env')) { function env(string $k, mixed $d = null): mixed { return $k === 'APP_SPLASH' ? '1' : $d; } }
    require __DIR__ . '/site/core/components/app-splash.inc';
} elseif ($__relDefaults) fwrite(STDERR, "devshell: warning: devshell/site/core/components/app-splash.inc is missing: the page starts without its splash\n"); ?>
<header class="app-bar">
  <span class="app-bar-mark" aria-hidden="true"><i class="bi bi-bounding-box"></i></span>
  <div class="app-bar-name">
    <span class="layer-swatch" aria-hidden="true"></span>
    <span><?= e($app['name']) ?></span>
<?php if ($edition === null): ?>
    <span class="app-bar-area">Dev shell</span>
<?php else: ?>
    <span class="app-bar-area"><?= Lang::e('shell.bar.edition') ?></span>
    <span class="app-bar-area app-bar-version"><?= e($edition) ?></span>
<?php endif; ?>
  </div>
<?php if ($__relDefaults): /* FX.86 boot chip: app-boot.js names each file and takes the splash away when the app has settled (as app-bar.inc) */
    $__bootWords = []; foreach (['lang', 'engine', 'view3d', 'layout', 'addons', 'library', 'input', 'devices', 'help', 'menus', 'account', 'app', 'draw', 'file', 'mount', 'page'] as $__bk) $__bootWords['shell.boot.' . $__bk] = Lang::t('shell.boot.' . $__bk); ?>
  <span class="app-bar-boot" data-boot data-boot-words="<?= e((string)json_encode($__bootWords, JSON_UNESCAPED_UNICODE)) ?>" role="status" aria-live="polite"><svg class="app-bar-boot-clock" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4v4l2.6 1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="app-bar-boot-label"><?= Lang::e('shell.bar.starting') ?></span><small class="app-bar-boot-step" data-boot-step><?= Lang::e('shell.boot.page') ?></small></span>
  <script src="<?= $R ?>assets/js/app-boot.js"></script>
<?php endif; ?>
  <nav class="app-bar-links" aria-label="<?= e($app['name']) ?>">
    <a href="<?= e($__site) ?>/apps/<?= e($app['slug']) ?>"<?= $edition !== null ? ' target="_blank" rel="noopener"' : '' ?>><?= Lang::e('shell.bar.about', ['app' => $app['name']]) ?></a>
  </nav>
  <button type="button" class="app-bar-btn app-bar-help" data-help-open aria-expanded="false" title="Help (F1)" hidden><i class="bi bi-question-circle" aria-hidden="true"></i><span class="app-bar-btn-label">Help</span></button>
<?php if ($__offlineData !== null): ?>
  <button type="button" class="app-bar-btn app-bar-offline" data-offline aria-live="polite" hidden><i class="bi bi-cloud-arrow-down" aria-hidden="true"></i><span class="app-bar-btn-label" data-offline-label><?= Lang::e('shell.offline.save') ?></span></button>
<?php endif; ?>
  <button type="button" class="app-bar-btn app-bar-settings" data-settings-open aria-haspopup="dialog" aria-expanded="false" title="Settings (Ctrl+,)" hidden><i class="bi bi-gear" aria-hidden="true"></i><span class="app-bar-btn-label">Settings</span></button>
  <button type="button" class="app-bar-fs" data-fs-cycle aria-pressed="false" hidden><i class="bi bi-fullscreen" aria-hidden="true"></i><span class="app-bar-fs-label">Full screen</span></button>
<?php if (!devshell_from((string)$__ver, '0.10.1')): /* as app-bar.inc: from 0.10.1 the theme is in Settings only */ ?>
  <form class="space-toggle" method="get" action="<?= $edition === null ? '/' : '' ?>" role="group" aria-label="<?= Lang::e('shell.bar.space') ?>">
    <button type="submit" name="space" value="paper" aria-pressed="false" title="<?= Lang::e('shell.bar.paper.title') ?>"><?= Lang::e('shell.bar.paper') ?></button>
    <button type="submit" name="space" value="model" aria-pressed="false" title="<?= Lang::e('shell.bar.model.title') ?>"><?= Lang::e('shell.bar.model') ?></button>
  </form>
<?php endif; ?>
</header>
<?php require "$__appDir/ui.inc"; ?>
<?php require __DIR__ . '/site/core/components/app-settings.inc'; ?>
<?php /* FX.901: the About dialog and the first-time tour card, as app-shell.inc draws them (About in every build; the tour in a dev build and releases from 0.12.1). Without the file the page still draws, and this says what it lacks. */
$__member = null; $__stamp = null;
foreach (['app-about.inc' => 'the About dialog ("About" and "Report a problem" open nothing)', 'app-newhere.inc' => 'the first-time tour card'] as $__part => $__what) {
    if (!is_file(__DIR__ . "/site/core/components/$__part")) fwrite(STDERR, "devshell: warning: devshell/site/core/components/$__part is missing: the page has no $__what\n");
}
if (is_file(__DIR__ . '/site/core/components/app-about.inc')) {
    ob_start(); require __DIR__ . '/site/core/components/app-about.inc'; $__aboutHtml = (string)ob_get_clean();
    // An edition runs from any folder: its site links (home, support, suggest, the report form) name the website in full, as app-about.js does for [data-about-site].
    echo $edition !== null ? preg_replace('#\b(href|action)="/(?!/)#', '$1="' . $__site . '/', $__aboutHtml) : $__aboutHtml;
}
if (devshell_from((string)$__ver, '0.12.1') && is_file(__DIR__ . '/site/core/components/app-newhere.inc')) require __DIR__ . '/site/core/components/app-newhere.inc'; ?>
<aside class="help-panel" data-help-panel role="complementary" aria-label="Help" data-os-default="windows" data-app="<?= e($app['slug']) ?>" data-version="<?= e((string)$__ver) ?>"<?= $edition !== null ? ' data-site="' . e($__site) . '"' : '' ?> hidden></aside>
<?= Lang::bootTag() ?>
<?php if ($__editionData !== null): ?>
<script type="application/json" id="cc-edition"><?= json_embed($__editionData) ?></script>
<script type="application/json" id="cc-offline"><?= json_embed($__offlineData) ?></script>
<?= Lang::printedTag() ?>
<script src="<?= $R ?>assets/js/app-lang-boot.js"></script>
<?php endif; ?>
<?php foreach (devshell_shell_js($__panels, $__offlineData !== null) as $__s): ?>
<script src="<?= e($__s) ?>" defer></script>
<?php endforeach; ?>
<?php if (($__phone = AppBuilds::phone($__build)) !== null): /* phones and fold phones (0.5 track PH) */ ?>
<script type="application/json" id="cc-phone"><?= json_embed(['app' => $app['slug'], 'phone' => (object)$__phone]) ?></script>
<script src="<?= $R ?>assets/js/app-phone.js" defer></script>
<?php endif; ?>
<?php if ($__build['is_dev'] || version_compare((string)$__ver, '0.12.1', '>=')): /* FX.43 + FX.689: as app-shell.inc, lab builds and releases from 0.12.1: the full-screen crosshair, the toolbars torn into their own window, the "menus don't fit" question, units on import */ ?>
<script src="<?= $R ?>assets/js/app-crosshair.js" defer></script>
<script type="module" src="<?= $R ?>assets/js/app-toolbar-tear.js"></script>
<script type="module" src="<?= $R ?>assets/js/app-fit.js"></script>
<script type="module" src="<?= $R ?>assets/js/app-import-units.js"></script>
<?php endif; ?>
<script type="module" src="<?= $R ?>assets/js/help-panel.js"></script>
<?php if ($__wsCfg): ?>
<script type="application/json" id="cc-workspace"><?= json_embed($__wsCfg) ?></script>
<?php endif; ?>
<?php if (AppBuilds::propgrid($__build)): ?>
<script src="<?= $R ?>assets/js/app-propgrid.js" defer></script>
<?php endif; ?>
<?php if ($__input = AppBuilds::input($__build)): ?>
<script type="application/json" id="cc-input"><?= json_embed(['app' => $app['slug'], 'appName' => $app['name'], 'registry' => $__input, 'lab' => ($__build['is_dev'] || version_compare((string)$__ver, '0.12.1', '>='))]) ?></script>
<script type="module" src="<?= $R ?>assets/js/app-input-ui.js"></script>
<?php endif; ?>
<?php if (AppBuilds::hardware($__build)): /* hardware specs (0.7 HW.2): same report and switch as the site; desktop opt-in */ ?>
<script type="application/json" id="cc-hardware"><?= json_embed(['app' => $app['slug'], 'build' => (string)$__ver]) ?></script>
<script type="module" src="<?= $R ?>assets/js/app-hardware.js"></script>
<?php endif; ?>
<?php if (AppBuilds::problems($__build)): /* FX.43: Problems, as app-shell.inc prints it (panel 1 = frozen releases, 2 = dev builds) */ ?>
<script type="application/json" id="cc-problems"><?= json_embed(['app' => $app['slug'], 'appName' => $app['name'], 'panel' => ($__build['is_dev'] || version_compare((string)$__ver, '0.12.1', '>=')) ? 2 : 1]) ?></script>
<script type="module" src="<?= $R ?>assets/js/app-problems.js"></script>
<?php endif; ?>
<?php if (AppBuilds::devices($__build)): /* input devices (0.8 Track ID): same module and settings as the site */ ?>
<script type="application/json" id="cc-devices"><?= json_embed(['app' => $app['slug'], 'appName' => $app['name']]) ?></script>
<script type="module" src="<?= $R ?>assets/js/app-devices-ui.js"></script>
<?php endif; ?>
<?php if (is_file($__appDir . '/addons.js') && ($__manifest['addons'] ?? null) !== 'own'): /* FX.43: the shell's add-on boot for builds with the loader and no loader start of their own, as app-shell.inc. It works offline: bundled add-ons and packages added from a file; its licence files make no call (a paid item needs the entitlement a signed-in site gives, and says so). */ ?>
<script type="application/json" id="cc-addons"><?= json_embed(['app' => $app['slug'], 'appName' => $app['name'], 'build' => $__build['url'], 'bundled' => is_file($__appDir . '/addons/index.json'),
    'apiVersion' => call_user_func(array('AppBuilds', 'problems'), $__build) ? (($__build['is_dev'] || version_compare((string)$__ver, '0.12.1', '>=')) ? (version_compare((string)$__ver, '0.16.0', '>=') ? '1.6' : '1.5') : (version_compare((string)$__ver, '0.9', '>=') ? '1.4' : '1.3'))   /* FX.693 (owner 2026-11-30): 1.5 from 0.12.1, as app-shell.inc */ : '1.0']) ?></script>
<?php if ($app['slug'] === 'civilcraft'): /* ТЗ-004.01: plugin ABI and host config */ ?>
<script type="application/json" id="cc-plugin-host"><?= json_embed(['abi' => 1, 'apiVersion' => '1.6', 'hostVersion' => '0.16']) ?></script>
<?php endif; ?>
<script type="module" src="<?= $R ?>assets/js/app-addons.js"></script>
<?php endif; ?>
<?php if ($edition !== null && is_file($__appDir . '/addons.js')): /* AK.1: the account's add-ons in a packed page; idle until Studio sets window.ccEdition = 'desktop' (app-addons-account-mount.js) */ ?>
<script type="application/json" id="cc-addons-account"><?= json_embed(['app' => $app['slug'], 'build' => $__build['url'], 'site' => $__site, 'edition' => 'custom', 'paid' => []]) ?></script>
<script type="module" src="<?= $R ?>assets/js/app-addons-account-mount.js"></script>
<?php endif; ?>
<?php if ($__build['is_dev'] || version_compare((string)$__ver, '0.14.2', '>=')): /* owner 2026-12-12 (0.14.2 delta: "Everywhere"): Account sync in Studio and the packed editions too, as app-shell.inc loads it on /use (app-account-sync.js; Settings › Global › Account sync; rules are the server's: /api/v1/sets) */ ?>
<script type="module" src="<?= $R ?>assets/js/app-account-sync.js"></script>
<?php endif; ?>
<?php foreach (AppBuilds::extras($__build) as $__x): /* round 2 shell_PART_2: calc sheets, design reasons, running totals, lessons: same modules as the site */ ?>
<script type="application/json" id="cc-<?= $__x ?>"><?= json_embed(['app' => $app['slug'], 'appName' => $app['name']]) ?></script>
<script type="module" src="<?= $R ?>assets/js/app-<?= $__x ?>.js"></script>
<?php endforeach; ?>
</body>
</html>
<?php
$html = (string)ob_get_clean();
if ($out !== null) {
    if (file_put_contents($out, $html) === false) { fwrite(STDERR, "devshell: cannot write $out\n"); exit(1); }
    fwrite(STDERR, "devshell: wrote $out (" . strlen($html) . " bytes, " . Lang::locale() . ")\n");
} else {
    echo $html;
}

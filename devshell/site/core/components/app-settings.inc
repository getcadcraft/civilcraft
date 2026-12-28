<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * app-settings.inc — the Settings dialog every app's browser UI carries (app-shell.inc includes it;
 * the app bar's gear button and Ctrl+, open it). assets/js/app-settings.js wires it up and keeps the
 * choices in this browser: the theme is site-wide (the same cc-space / cc_space the Paper/Model toggle
 * uses); everything else is per app (localStorage "cc-app-settings:<slug>").
 *
 * Settings: theme (paper / model / match the system), screen mode on open, toolbar buttons (icons and
 * labels / icons only / labels only, group names, arrange by dragging), panel text size, left and right
 * panel widths (also dragged at the panel edges), full names in tooltips when text is cut off, reset.
 * App-specific settings: a build may bring settings.inc (one or more <fieldset data-sec-group="language" class="shell-set">). It gets a panel
 * of its own — the first tab, named after the app — beside "General" (the shared settings below). They exist only
 * here, inside the app. The app's own JS reads and stores its fields, and listens for "cc-settings-reset" on the
 * dialog to reset them. app-settings.js switches the tabs (without it both panels show, one after the other).
 * Builds with manifest "panels" (AppBuilds::panels) get data-panels on the dialog and, under Panels, "Reset layout"
 * and "Move panels to a new window" (wired by assets/js/app-panels.js).
 * Language (0.4 item 0.2): the locales the build has a language file for (+ the pseudo-locale en-XA in dev builds) and
 * "Automatic"; app-settings.js writes the cc_lang cookie (as i18n.js setLocale) and offers a reload. Shown only when
 * there is more than one to pick. Every word here is a shell string (assets/lang/shell, shell.settings.*).
 * Add-ons (0.4 item A.2): [data-addons-set] stays hidden until the app's add-on loader (assets/js/addons.js, the build's
 * copy) fills it with one row per add-on found.
 * Units (0.7 UNITS): [data-units-set], only for builds that carry lib/units (dev/unit-settings.js, tools/units/sync.mjs);
 * app-settings.js imports that copy and it fills [data-units-list]: one list per kind, a switch and a star per unit.
 * Sections (0.7, data-shell-07): the tabs are <App> | Global; app-settings.js lists the picked tab's fieldsets on the left
 * and shows the one picked on the right.
 * Reads $app (Catalog app) and $__build (AppBuilds::resolve()); app-shell.inc has called Lang::use().
 */
$__own_settings = !empty($__build['dir']) && is_file($__build['dir'] . '/settings.inc') ? $__build['dir'] . '/settings.inc' : null;
$__panels = AppBuilds::panels($__build);   // [] for builds without manifest "panels": nothing below changes for them
$__an = ['app' => $app['name']];
// The interface size and the layout density are set once for every app (the owner, 2026-12-08), so their hints name "every app", not this one.
// They reuse the existing words ("Every app", the layout's scope label) until the hints get texts of their own with the next language round.
$__every = Lang::t('shell.ws.scope.all');
$__anAll = ['app' => str_starts_with(Lang::locale(), 'en') ? mb_strtolower($__every) : $__every];
// Languages to pick: each locale's own name ("@name" in its file: the build's, else the shell's).
$__langs = [];
foreach (Lang::available((string)($__build['dir'] ?? '')) as $__l) {   // the build's files + language packs (docs/LANG-PACKS.md)
    $__name = $__l;
    foreach ([rtrim((string)($__build['dir'] ?? ''), '/') . "/lang/$__l.json", Lang::shellDir() . "/$__l.json"] as $__f) {
        $__n = Lang::nameOf($__f);   // the file's head only (0.9 FX.141): decoding every locale in full cost 150 ms per app page
        if ($__n !== null) { $__name = $__n; break; }
    }
    if ($__name === $__l && isset(($__listed ??= Lang::listed((string)($__build['dir'] ?? '')))[$__l])) $__name = $__listed[$__l]['name'];   // 0.14: a packed edition lists languages it does not carry (lang/locales.json)
    if ($__name === $__l && class_exists('LangPacks') && ($__pi = LangPacks::index())) $__name = (string)($__pi['locales'][$__l]['name'] ?? $__l);   // a pack-only locale: the pack's name
    $__langs[$__l] = $__name;
}
if (!empty($__build['is_dev'])) $__langs[Lang::PSEUDO] = Lang::t('shell.settings.lang.pseudo');
$__lang_cookie = isset($_COOKIE[Lang::COOKIE]) ? (string)$_COOKIE[Lang::COOKIE] : '';
$__lang_pick = isset($__langs[$__lang_cookie]) ? $__lang_cookie : '';
// 0.6 layout tools (session shell-ui: DF.8 Reset the layout + Show bars, DF.27 toolbar menu + lock + ribbon pin, DF.28 Interface
// size): dev builds and releases from 0.6 on. Worked out here, not in AppBuilds, so the browser edition / Studio page
// (devshell/render.php and its AppBuilds stub) agrees; the 0.5 releases in /use load the same shell files and see none of it.
$__ver = (string)($__build['version'] ?? '');
/* Version (owner 2026-10-28): always in Settings, because a workspace layout (its own title bar) and a too-full app bar (the "More"
   layout) can take the version chip off the screen. Reuses app-bar.inc's builds list and lab stamp when it ran (app-shell.inc). */
/* Owner 2026-11-01 "no version selector" on released apps: the other-versions list is the lab's only (it leaked into Settings on /use until 2026-11-22) */
$__vs = ['builds' => (($__area['key'] ?? '') === 'lab') ? ($__builds ?? []) : [],'stamp' => $__stamp ?? null, 'stampTitle' => $__stampTitle ?? '', 'area' => $__area ?? null, 'older' => !empty($__older)];
$__versionSet = static function () use ($app, $__build, $__an, $__vs): void {
    $label = (string)($__build['label'] ?? $__build['version'] ?? '');
    $__shotV = shot_mode();   // ?shot=1: the release number, no "dev", no stamp, no area, no other builds
    if ($__shotV) { $label = shot_version(); $__vs['stamp'] = null; $__vs['area'] = null; $__vs['builds'] = []; }
    $note = $__shotV ? '' : (!empty($__build['is_dev']) ? Lang::t('shell.bar.ver.dev')
        : (($__build['current'] ?? '') === ($__build['version'] ?? null) ? Lang::t('shell.bar.ver.current') : ($__vs['older'] ? Lang::t('shell.settings.version.older') : '')));
    $stamp = $__vs['stamp'];
    $area = $__vs['area'];
    $builds = array_values(array_filter($__vs['builds'], static fn ($b) => $b['v'] !== ($__build['version'] ?? '') && !($b['v'] === 'dev' && !empty($__build['is_dev']))));
    /* 0.11 (owner 2026-11-22): no longer a section in the list; the version sits at the right of the tab row, other versions behind a
       small disclosure (caret on the right: open = down). Owner, same day: no "Running in" row, just " – Browser|Desktop|Mobile" after
       the version. The server always prints Browser (lab and editions run in a browser too); app-settings.js swaps in Desktop or
       Mobile when Studio's bridge (window.cadcraftDesktop.info().platform: android / ios = Mobile) is there. */
    ?>
    <div class="shell-dlg-ver" data-version-set>
      <dl class="shell-version">
        <div><dt><?= Lang::e('shell.settings.version.version') ?></dt>
        <dd><span data-version-label><?= e($app['name'] . ' ' . $label) ?><?= $note !== '' ? ' (' . e($note) . ')' : '' ?></span><?php if (!$__shotV): ?> <span data-version-where data-where-desktop="<?= Lang::e('shell.settings.version.where.desktop') ?>" data-where-mobile="<?= Lang::e('shell.settings.version.where.mobile') ?>">– <?= Lang::e('shell.settings.version.where.browser') ?></span><?php endif; ?></dd></div>
      </dl>
      <?php $__devStamp = !empty($__build['is_dev']) && $stamp; ?>
      <?php if ($builds || $__devStamp): ?>
      <details class="shell-ver-more">
        <summary><?= Lang::e($builds ? 'shell.settings.version.others' : 'shell.settings.version.build') ?> <i class="bi bi-chevron-down" aria-hidden="true"></i></summary>
        <div class="shell-ver-pop">
          <?php if ($__devStamp): ?>
          <p class="shell-hint-text"><?= Lang::e('shell.settings.version.build') ?>: <code><?= e($stamp['hash']) ?></code> <?= e(fmt_date($stamp['time'], 'M j, Y H:i T')) ?></p>
          <?php endif; ?>
          <?php if ($builds): ?>
          <ul class="shell-version-list"><?php foreach ($builds as $b): ?><li><a href="<?= e($b['href']) ?>"><?= e($b['v']) ?></a><?= $b['note'] !== '' ? ' <span class="shell-hint-text">' . e($b['note']) . '</span>' : '' ?></li><?php endforeach; ?></ul>
          <?php endif; ?>
        </div>
      </details>
      <?php endif; ?>
    </div>
<?php };
/* An app's own tab may put the shared "Menus, keys and mouse" section into one of its groups: manifest "inputGroup": "<group id>". FX.714: the section also
   names the group (the app's own set.group.<id> words) so it can be the only section in it; it is first in the pane, so its group comes first. */
$__input_group = (string)($__build['manifest']['inputGroup'] ?? '');
if (!preg_match('/^[a-z][a-z0-9-]{0,30}$/', $__input_group)) $__input_group = '';
$__shell_07 = !empty($__build['is_dev']) || (preg_match('/^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/', (string)($__build['version'] ?? '')) === 1 && version_compare((string)$__build['version'], '0.7', '>='));   // 0.7 PANEL-COMPACT (session shell-07): layout density, panel title bars
$__shell_ui = !empty($__build['is_dev']) || (preg_match('/^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/', $__ver) === 1 && version_compare($__ver, '0.6', '>='));
// 2026-11-28 (owner): Appearance reads Theme, Interface style, Icons, Toolbar, Sizes and panels, Screen, Full-screen crosshair (lab builds only:
// released builds share this file and keep page order). app-settings.js sorts a group's sections by data-sec-order.
// FX.692 (owner 2026-11-30): what was lab-only in this dialog ships from 0.12.1 (the new section order, This app / Every app, the hardware report preview,
// the view cube's place, the "Don't show this again" list, Toolbar rows Automatic).
$__setShip = (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.12.1', '>='));
$__secOrd = static fn(int $n): string => $__setShip ? ' data-sec-order="' . $n . '"' : '';
?>
<?php /* The app's base size follows the SCREEN's width, not the window's (tokens.css --cc-vw; the owner, 2026-12-09): set before first paint.
         Not inside a frame (an app shown in a panel of another page sizes itself by its frame, as before). */ ?>
<script>(function () { try { if (window === window.top && window.screen && screen.width > 0) document.documentElement.style.setProperty('--cc-vw', (screen.width / 100) + 'px'); } catch (e) {} })();</script>
<?php if (class_exists('AppBuilds') && method_exists('AppBuilds', 'onTree') && AppBuilds::onTree($__build) && isset($_GET['sizes'])): /* ?sizes=1 on a lab or stage page: a box with every number that decides how big the page draws, for ONE picture when a size looks wrong (the owner, 2026-12-09: three rounds of guessing from pictures). Lab and stage only; reads, changes nothing. */ ?>
<script>(function () { function show() { try { var d = document.documentElement, cs = getComputedStyle(d), vv = window.visualViewport || {}, g = {}, st = function (k) { try { return localStorage.getItem(k); } catch (e) { return '?'; } };
  try { g = JSON.parse(st('cc-settings-global') || '{}') || {}; } catch (e) {}
  var mq = function (q) { return window.matchMedia && matchMedia(q).matches ? 'yes' : 'no'; }, main = document.querySelector('main'), wide = [];
  [].forEach.call(document.querySelectorAll('body > *, main > *, .ws-top, .ws-bottom, .ws-stage'), function (e) { var r = e.getBoundingClientRect(); if (r.width && (r.right > d.clientWidth + 2 || r.left < -2)) wide.push((e.className || e.tagName).toString().split(' ')[0] + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); });
  var rows = [['window (layout)', d.clientWidth + ' x ' + d.clientHeight + ', inner ' + innerWidth + ' x ' + innerHeight], ['view', Math.round(vv.width || 0) + ' x ' + Math.round(vv.height || 0) + ', scale ' + (vv.scale || 1) + ', moved ' + Math.round(vv.pageLeft || 0) + ',' + Math.round(vv.pageTop || 0) + ', page scrolled ' + Math.round(scrollX) + ',' + Math.round(scrollY)], ['page width', d.scrollWidth + ' (body ' + document.body.scrollWidth + ')'], ['screen', screen.width + ' x ' + screen.height + ', pixel ratio ' + devicePixelRatio], ['base size', cs.fontSize + ' = ' + Math.round(d.clientWidth / parseFloat(cs.fontSize)) + 'rem wide'], ['--cc-vw', d.style.getPropertyValue('--cc-vw') || 'not set'], ['interface size', (d.style.getPropertyValue('--shell-ui') || '1') + (d.classList.contains('shell-ui-sized') ? '' : ' (off)')], ['global settings', 'ui ' + g.ui + ', panel text ' + g.zoom + ', density ' + g.density + ', left ' + g.left + ', right ' + g.right + ', screen ' + g.screen], ['touch', 'coarse pointer ' + mq('(pointer: coarse)') + ', hover ' + mq('(hover: hover)') + ', touch points ' + (navigator.maxTouchPoints || 0)], ['layout', (document.body.className.match(/ws-layout-[\w-]+/) || ['classic'])[0] + ', stored ' + st('cc-workspace') + ', html: ' + d.className], ['main', main ? Math.round(main.getBoundingClientRect().left) + '..' + Math.round(main.getBoundingClientRect().right) + ', columns ' + getComputedStyle(main).gridTemplateColumns.slice(0, 60) : 'none'], ['past the window', wide.slice(0, 5).join(' | ') || 'nothing']];
  var b = document.getElementById('cc-sizes') || document.createElement('pre'); b.id = 'cc-sizes'; b.setAttribute('data-helper', '');
  b.style.cssText = 'position:fixed;z-index:2147483000;left:50%;top:50%;transform:translate(-50%,-50%);margin:0;padding:10px 12px;max-width:94vw;white-space:pre-wrap;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;color:#fff;background:#10202e;border:2px solid #fff;box-shadow:0 0 0 2px #10202e';
  b.textContent = 'Sizes (' + location.pathname + ')\n' + rows.map(function (r) { return (r[0] + ':').padEnd(18) + r[1]; }).join('\n'); if (!b.parentNode) document.body.appendChild(b); } catch (e) {} }
  window.addEventListener('load', function () { setTimeout(show, 2500); }); window.addEventListener('resize', function () { setTimeout(show, 300); }); })();</script>
<?php endif; ?>
<?php if ($__shell_ui): /* 0.6 DF.28: the interface size before the app's own scripts measure anything (app-settings.js keeps it after) */ ?>
<script>(function () { try { var g = JSON.parse(localStorage.getItem('cc-settings-global') || 'null'), v = g && typeof g.ui === 'number' ? g.ui : JSON.parse(localStorage.getItem(<?= json_embed('cc-app-settings:' . $app['slug']) ?>) || '{}').ui; if (typeof v === 'number' && v >= 0.8 && v <= 1.4 && v !== 1) { document.documentElement.style.setProperty('--shell-ui', String(v)); document.documentElement.classList.add('shell-ui-sized'); } } catch (e) {} })();</script>
<?php endif; ?>
<?php if ($__shell_07): /* 0.7 PANEL-COMPACT: the layout density before first paint (html[data-cc-density]; Comfortable sets nothing) */ ?>
<script>(function () { try { var g = JSON.parse(localStorage.getItem('cc-settings-global') || 'null'), v = g && (g.density === 'compact' || g.density === 'comfortable') ? g.density : JSON.parse(localStorage.getItem(<?= json_embed('cc-app-settings:' . $app['slug']) ?>) || '{}').density; if (v === 'compact') document.documentElement.setAttribute('data-cc-density', 'compact'); } catch (e) {} })();</script>
<?php endif; ?>
<dialog class="shell-settings<?= method_exists('AppBuilds', 'wideSettings') && AppBuilds::wideSettings($__build) ? ' shell-settings-wide' : '' ?>" data-app-settings data-app="<?= e($app['slug']) ?>" data-app-name="<?= e($app['name']) ?>"<?= $__panels ? ' data-panels="' . e(implode(' ', $__panels)) . '"' : '' ?><?= $__shell_ui ? ' data-shell-ui' : '' ?><?= $__shell_07 ? ' data-shell-07' : '' ?><?= (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.13', '>=')) ? ' data-shell-search' : '' ?><?= $__setShip && (($__build['manifest']['toolbarRows'] ?? null) === 'auto') ? ' data-tb-rows-default="auto"' : '' ?> aria-labelledby="shell-settings-h" aria-modal="true">
  <form method="dialog" class="shell-dlg">
    <div class="shell-dlg-head">
      <h2 id="shell-settings-h"><?= Lang::e('shell.settings.title', $__an) ?></h2>
      <button type="submit" class="shell-x" aria-label="<?= Lang::e('shell.settings.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
    </div>
    <div class="shell-tabrow">
    <?php if ($__own_settings): ?>
      <div class="shell-tabs" role="tablist" aria-label="<?= Lang::e('shell.bar.settings') ?>" data-settings-tabs hidden>
        <button type="button" role="tab" id="shell-tab-app" aria-controls="shell-pane-app" aria-selected="true" data-settings-tab="app"><?= e($app['name']) ?></button>
        <button type="button" role="tab" id="shell-tab-general" aria-controls="shell-pane-general" aria-selected="false" tabindex="-1" data-settings-tab="general"><?= Lang::e($__shell_07 ? 'shell.settings.global' : 'shell.settings.general') ?></button>
      </div>
    <?php endif; ?>
      <?php $__versionSet(); ?>
    </div>
    <div class="shell-dlg-body">
      <?php if ($__own_settings): ?>
        <section class="shell-pane" id="shell-pane-app" role="tabpanel" aria-labelledby="shell-tab-app" data-settings-pane="app">
          <p class="shell-hint-text shell-pane-lede"><?= Lang::e('shell.settings.app_only', $__an) ?></p>
          <?php if (AppBuilds::input($__build)): /* menus, keys and mouse (0.5 track IP): assets/js/app-input-ui.js fills it */ ?>
          <fieldset class="shell-set shell-set-wide" data-input-set<?= $__input_group !== '' ? ' data-sec-group="' . e($__input_group) . '"' . (Lang::has('set.group.' . $__input_group) ? ' data-sec-group-label="' . Lang::e('set.group.' . $__input_group) . '"' : '') : '' ?>>
            <legend><?= Lang::e('shell.input.legend') ?></legend>
            <div data-input-settings><p class="shell-hint-text"><?= Lang::e('shell.input.loading') ?></p></div>
          </fieldset>
          <?php endif; ?>
          <?php require $__own_settings; ?>
        </section>
      <?php endif; ?>
      <section class="shell-pane" id="shell-pane-general"<?= $__own_settings ? ' role="tabpanel" aria-labelledby="shell-tab-general"' : '' ?> data-settings-pane="general">
<?php if ($__shell_ui): /* 0.6 DF.8: the way back when a bar, a menu or a panel went missing */ ?>
      <fieldset data-sec-group="interface" class="shell-set" data-layout-set<?= $__secOrd(2) ?>>
        <legend><?= Lang::e('shell.layout') ?></legend>
        <?php /* 0.7 workspace layouts (owner 2026-10-24): one choice for every app (localStorage cc-workspace, app-settings.js); an app that
           has no such layout yet keeps its standard one. Names say how the workspace works, never which program it resembles. */
        $__ws = AppBuilds::workspaces($__build); ?>
        <section class="shell-group" aria-labelledby="shell-grp-pick"><h3 class="shell-group-h" id="shell-grp-pick"><?= Lang::e('shell.group.pick') ?></h3>
        <p class="shell-hint-text" id="shell-ws-h"><?= Lang::e('shell.ws.label') ?></p>
        <?php /* 0.9 FX.83: the layouts are a drop-down of two-line choices (the radios stay in the pop-up; app-settings.js shows/hides it) */ ?>
        <div class="shell-ws-pick" data-ws-pick>
        <button type="button" class="shell-ws-trigger field-cc" data-ws-trigger aria-haspopup="true" aria-expanded="false" aria-controls="shell-ws-pop" aria-labelledby="shell-ws-h shell-ws-cur"><span class="shell-ws-cur" id="shell-ws-cur" data-ws-cur></span><i class="bi bi-caret-down-fill" aria-hidden="true"></i></button>
        <div class="shell-ws-pop" id="shell-ws-pop" data-ws-pop>
        <div class="shell-seg shell-seg-col" role="radiogroup" aria-labelledby="shell-ws-h" data-ws-set>
          <label class="shell-ws-opt"><input type="radio" name="workspace" value="standard"> <i class="bi bi-layout-text-window" aria-hidden="true"></i> <span><span class="shell-ws-name"><?= Lang::e('shell.ws.standard') ?></span> <span class="shell-hint-text shell-ws-hint"><?= Lang::e('shell.ws.standard.hint') ?></span></span></label>
          <?php foreach (['docked' => 'bi-layout-sidebar-inset', 'toolbox' => 'bi-tools', 'autorev' => 'bi-layout-sidebar', 'duncan' => 'bi-layout-three-columns', 'vector' => 'bi-window-desktop', 'sketch' => 'bi-box', 'rhino' => 'bi-bounding-box', 'pro-cad1' => 'bi-layout-text-window-reverse', 'pro-cad2' => 'bi-diagram-3', 'pro-cad3' => 'bi-pencil-square', 'pro-cad4' => 'bi-columns-gap', 'simple' => 'bi-person-check', 'rail' => 'bi-layout-sidebar-inset-reverse', 'focus' => 'bi-record-circle', 'three-d' => 'bi-box'] as $__wk => $__wi): $__won = in_array($__wk, $__ws, true); if ($__wk === 'three-d' && !$__won) continue;   /* only the app that has 3D tools lists it */ $__wkw = $__wk === 'rail' ? 'toolrail' : str_replace('-', '', $__wk);   /* shell.ws.rail is the icon column's own name */ ?>
          <label class="shell-ws-opt<?= $__won ? '' : ' is-off' ?>"><input type="radio" name="workspace" value="<?= $__wk ?>"<?= $__won ? '' : ' disabled' ?>> <i class="bi <?= $__wi ?>" aria-hidden="true"></i> <span><span class="shell-ws-name"><?= $__wk === 'three-d' ? '3D' : Lang::e('shell.ws.' . $__wkw) ?><?php if (!$__won): ?> <span class="shell-hint-text">(<?= Lang::e($__wk === 'toolbox' ? 'shell.ws.notbuilt' : 'shell.ws.notyet', $__an) ?>)</span><?php endif; ?></span> <span class="shell-hint-text shell-ws-hint"><?= $__wk === 'three-d' && Lang::t('shell.ws.threed.hint') === 'shell.ws.threed.hint' ? e('The screen for 3D work: the 3D tools in front, Properties, Layers and the view tools.') : Lang::e('shell.ws.' . $__wkw . '.hint', $__an) ?></span></span></label>
          <?php endforeach; ?>
        </div>
        <?php /* 0.7 WS.17: layouts from add-ons and imported files (app-settings.js fills these from the engine, assets/js/app-workspace.js;
           a page without the engine leaves them hidden) */ ?>
        <div class="shell-ws-extra" data-ws-extra hidden>
          <p class="shell-hint-text"><?= Lang::e('shell.ws.extra') ?></p>
          <div class="shell-seg shell-seg-col" role="radiogroup" aria-label="<?= Lang::e('shell.ws.extra') ?>" data-ws-extra-list></div>
        </div>
        </div>
        </div>
        <?php if ($__setShip): /* 0.11 UI.7 (1), lab (dev) builds only (rule 62): the pick is this app's by default; "This app" / "Every app" says where it goes
           (app-settings.js wsScope: cc-workspace-app for this app, cc-workspace for every app, cc-workspace-every = the apps that follow every app) */ ?>
        <p class="shell-hint-text" id="shell-ws-scope-h"><?= Lang::e('shell.ws.scope') ?></p>
        <div class="shell-seg" role="radiogroup" aria-labelledby="shell-ws-scope-h" data-ws-scope-set>
          <label><input type="radio" name="ws-scope" value="app" data-ws-scope> <i class="bi bi-app" aria-hidden="true"></i> <?= Lang::e('shell.ws.scope.app') ?> <strong data-ws-perapp-name></strong></label>
          <label><input type="radio" name="ws-scope" value="all" data-ws-scope> <i class="bi bi-grid-3x3-gap" aria-hidden="true"></i> <?= Lang::e('shell.ws.scope.all') ?></label>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.ws.scope.hint') ?></p>
        <?php else: /* 0.9 FX.82: a layout for this app alone (cc-workspace-app); off = follows the choice above for every app */ ?>
        <label class="shell-ws-perapp"><input type="checkbox" data-ws-perapp> <span><?= Lang::e('shell.ws.perapp') ?> <strong data-ws-perapp-name></strong></span></label>
        <p class="shell-hint-text"><?= Lang::e('shell.ws.perapp.hint') ?></p>
<?php endif; ?>
        <p class="shell-hint-text"><?= Lang::e('shell.ws.hint') ?></p>
        <?php /* 0.11 FX.304: what the chosen style leaves out in this app (app-settings.js fills it in the lab; hidden otherwise) */ ?>
        <p class="shell-hint-text" data-ws-cannot role="status" hidden></p>
        </section>
        <section class="shell-group" aria-labelledby="shell-grp-files"><h3 class="shell-group-h" id="shell-grp-files"><?= Lang::e('shell.group.files') ?></h3>
        <?php /* 0.7 WS.25 (Discord 2026-10-24): build a layout of your own from the blocks; the engine's dialog (app-workspace-arrange.js) */ ?>
        <div class="shell-btns" data-ws-arrange-row hidden>
          <button type="button" class="btn-line btn-sm-cc" data-ws-arrange><i class="bi bi-grid-1x2" aria-hidden="true"></i> <?= Lang::e('shell.ws.arrange') ?></button>
        </div>
        <div class="shell-btns" data-ws-io hidden>
          <button type="button" class="btn-line btn-sm-cc" data-ws-import><i class="bi bi-box-arrow-in-down" aria-hidden="true"></i> <?= Lang::e('shell.ws.import') ?></button>
          <button type="button" class="btn-line btn-sm-cc" data-ws-export><i class="bi bi-box-arrow-up" aria-hidden="true"></i> <?= Lang::e('shell.ws.export') ?></button>
          <input type="file" accept=".json,application/json" data-ws-file hidden>
        </div>
        <p class="shell-hint-text" data-ws-io-hint hidden><?= Lang::e('shell.ws.io.hint') ?> <?= Lang::e('shell.ws.drop') ?></p>
        <p class="shell-hint-text" data-ws-io-msg role="status" aria-live="polite"></p>
        </section>
        <?php /* 0.7 WS.24 (Discord 2026-10-24): work environments — the whole setup (layout, menu style and keys, toolbar, panels, My tools)
           for every app, saved under a name, switched, exported and imported (app-settings.js § Work environments) */ ?>
        <section class="shell-group" aria-labelledby="shell-grp-env"><h3 class="shell-group-h" id="shell-grp-env"><?= Lang::e('shell.group.env') ?></h3>
        <div class="shell-env" data-env-set>
          <p class="shell-hint-text" id="shell-env-h"><strong><?= Lang::e('shell.env.label') ?></strong> <?= Lang::e('shell.env.hint') ?></p>
          <div class="shell-env-row">
            <select class="select-cc" data-env-list aria-labelledby="shell-env-h"><option value="" class="select-placeholder"><?= Lang::e('shell.env.none') ?></option></select>
            <button type="button" class="btn-line btn-sm-cc" data-env-use disabled><i class="bi bi-check2-circle" aria-hidden="true"></i> <?= Lang::e('shell.env.use') ?></button>
            <button type="button" class="btn-line btn-sm-cc btn-danger" data-env-remove disabled><i class="bi bi-x-lg" aria-hidden="true"></i> <?= Lang::e('shell.env.remove') ?></button>
          </div>
          <div class="shell-env-row">
            <input type="text" class="shell-env-name field-cc" maxlength="40" data-env-name aria-label="<?= Lang::e('shell.env.name') ?>" placeholder="<?= Lang::e('shell.env.name') ?>">
            <button type="button" class="btn-line btn-sm-cc" data-env-save><i class="bi bi-save" aria-hidden="true"></i> <?= Lang::e('shell.env.save') ?></button>
          </div>
          <div class="shell-btns">
            <button type="button" class="btn-line btn-sm-cc" data-env-import><i class="bi bi-box-arrow-in-down" aria-hidden="true"></i> <?= Lang::e('shell.env.import') ?></button>
            <button type="button" class="btn-line btn-sm-cc" data-env-export disabled><i class="bi bi-box-arrow-up" aria-hidden="true"></i> <?= Lang::e('shell.env.export') ?></button>
            <input type="file" accept=".json,application/json" data-env-file hidden>
          </div>
          <p class="shell-hint-text" data-env-msg role="status" aria-live="polite"></p>
        </div>
        </section>
        <section class="shell-group" aria-labelledby="shell-grp-lost"><h3 class="shell-group-h" id="shell-grp-lost"><?= Lang::e('shell.group.lost') ?></h3>
        <p class="shell-hint-text"><?= Lang::e('shell.layout.lost') ?></p>
        <div class="shell-btns">
          <button type="button" class="btn-line btn-sm-cc" data-layout-reset><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> <?= Lang::e('shell.layout.reset') ?></button>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.layout.hint', $__an) ?></p>
        </section>
      </fieldset>
      <?php /* 0.9 DU.1 (owner 2026-11-05): the tool icons of layouts that use the CadCraft icon set (Duncan): full colour, or outline in a colour
         the person picks, or each app's own drawings. localStorage cc-icons {style, color}; app-settings.js; the set is assets/js/app-workspace-icons.js */ ?>
<?php /* 0.11 UI.15 (icons-11 -> shell-start-11): Theme colour style, its colour select, the contrast line and the labels switch. app-settings.js already handles them
   (cc-icons {style, themeColor, labels}); .env SHELL_ICON_THEME=1 (`lab` = dev builds only) prints the markup, unset = nothing changes (rule 62, shared with released builds). */
$__icTheme = strtolower(trim((string)(function_exists('env') ? env('SHELL_ICON_THEME', '') : '')));
$__icTheme = $__icTheme === '1' || $__icTheme === 'true' || $__icTheme === 'on' || $__icTheme === 'yes' || ($__icTheme === 'lab' && !empty($__build['is_dev'])); ?>
      <fieldset data-sec-group="interface" class="shell-set" data-icons-set<?= $__secOrd(3) ?>>
        <legend><?= Lang::e('shell.icons') ?></legend>
        <section class="shell-group" aria-labelledby="shell-grp-icstyle"><h3 class="shell-group-h" id="shell-grp-icstyle"><?= Lang::e('shell.group.ic.style') ?></h3>
        <p class="shell-hint-text" id="shell-ic-h"><?= Lang::e('shell.icons.label') ?></p>
        <div class="shell-seg shell-seg-col" role="radiogroup" aria-labelledby="shell-ic-h">
          <label class="shell-ws-opt"><input type="radio" name="icons" value="full"> <i class="bi bi-palette" aria-hidden="true"></i> <span><span class="shell-ws-name"><?= Lang::e('shell.icons.full') ?></span> <span class="shell-hint-text shell-ws-hint"><?= Lang::e('shell.icons.full.hint') ?></span></span></label>
          <label class="shell-ws-opt"><input type="radio" name="icons" value="outline"> <i class="bi bi-pencil" aria-hidden="true"></i> <span><span class="shell-ws-name"><?= Lang::e('shell.icons.outline') ?></span> <span class="shell-hint-text shell-ws-hint"><?= Lang::e('shell.icons.outline.hint') ?></span></span></label>
          <?php if ($__icTheme): ?><label class="shell-ws-opt"><input type="radio" name="icons" value="theme"> <i class="bi bi-palette2" aria-hidden="true"></i> <span><span class="shell-ws-name"><?= Lang::e('shell.icons.theme') ?></span> <span class="shell-hint-text shell-ws-hint"><?= Lang::e('shell.icons.theme.hint') ?></span></span></label><?php endif; ?>
          <label class="shell-ws-opt"><input type="radio" name="icons" value="app"> <i class="bi bi-grid-3x3-gap" aria-hidden="true"></i> <span><span class="shell-ws-name"><?= Lang::e('shell.icons.app') ?></span> <span class="shell-hint-text shell-ws-hint"><?= Lang::e('shell.icons.app.hint') ?></span></span></label>
        </div>
        </section>
        <section class="shell-group" aria-labelledby="shell-grp-iccolor"><h3 class="shell-group-h" id="shell-grp-iccolor"><?= Lang::e('shell.group.ic.color') ?></h3>
        <div class="shell-row" data-icons-color-row>
          <label for="shell-ic-color"><?= Lang::e('shell.icons.color') ?></label>
          <input type="color" id="shell-ic-color" data-icons-color value="#1b7fb5">
          <button type="button" class="btn-line btn-sm-cc" data-icons-reset><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> <?= Lang::e('shell.icons.reset') ?></button>
        </div>
        <div class="shell-icons-preview" aria-hidden="true" data-icons-preview></div>
        <?php if ($__icTheme): ?>
        <div class="shell-row" data-icons-theme-row>
          <label for="shell-ic-theme"><?= Lang::e('shell.icons.themecolor') ?></label>
          <select id="shell-ic-theme" class="field-cc" data-icons-theme>
            <option value=""><?= Lang::e('shell.icons.themecolor.app') ?></option>
            <?php foreach (['red', 'blue', 'orange', 'magenta', 'ochre', 'green', 'violet', 'cyan'] as $__l): ?><option value="<?= $__l ?>"><?= Lang::e('shell.icons.layer.' . $__l) ?></option><?php endforeach; ?>
            <option value="custom"><?= Lang::e('shell.icons.themecolor.custom') ?></option>
          </select>
          <input type="color" data-icons-theme-hex value="#1b7fb5" aria-label="<?= Lang::e('shell.icons.themecolor.custom') ?>">
        </div>
        <p class="shell-hint-text" data-icons-check hidden></p><?php /* the contrast of the picked colour on both sheets; data-ok="0" = below 3 : 1 */ ?>
        <label class="shell-row"><input type="checkbox" data-icons-labels> <span><?= Lang::e('shell.icons.labels') ?></span></label>
        <?php endif; ?>
        <p class="shell-hint-text"><?= Lang::e('shell.icons.hint') ?></p>
        </section>
      </fieldset>
<?php endif; ?>
      <fieldset data-sec-group="interface" class="shell-set"<?= $__secOrd(1) ?>>
        <legend><?= Lang::e('shell.settings.theme') ?></legend>
        <?php /* 0.11 UI.20: with the owner's .env SHELL_THEME_TOGGLE on (as app-bar.inc reads it) the radios say Light / Dark like the sun and moon
           in the bar; off they keep Paper (light) / Model (dark). The values stay paper / model. */
        $__thv = strtolower(trim((string)(function_exists('env') ? env('SHELL_THEME_TOGGLE', '') : '')));
        $__thIcons = in_array($__thv, ['1', 'true', 'yes', 'on'], true) || ($__thv === 'lab' && !empty($__build['is_dev'])); ?>
        <div class="shell-seg" role="radiogroup" aria-label="<?= Lang::e('shell.settings.theme') ?>">
          <label><input type="radio" name="theme" value="paper"> <i class="bi bi-sun" aria-hidden="true"></i> <?= Lang::e($__thIcons ? 'shell.bar.light' : 'shell.settings.theme.paper') ?></label>
          <label><input type="radio" name="theme" value="model"> <i class="bi bi-moon" aria-hidden="true"></i> <?= Lang::e($__thIcons ? 'shell.bar.dark' : 'shell.settings.theme.model') ?></label>
          <label><input type="radio" name="theme" value="system"> <i class="bi bi-circle-half" aria-hidden="true"></i> <?= Lang::e($__thIcons ? 'shell.bar.system' : 'shell.settings.theme.system') ?></label>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.theme.hint') ?></p>
      </fieldset>
<?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.16.1', '>=')): /* lab, and releases from 0.16.1 (s-3273: the 0.16 news announced it while the switch was still lab only): a theme of one's own and the ready themes (app-theme-editor.js fills it; kept in cc-settings-global).
         English words stand in until the tree is released (no new key in lang/shell/en.json for a lab-only change). */ ?>
      <fieldset data-sec-group="interface" class="shell-set" data-theme-editor<?= $__secOrd(1) ?>>
        <!-- i18n-ignore: lab-only English stand-in (owner rule: no new key in lang/shell/en.json for a lab-only change) -->
        <legend>Color theme</legend>
        <div data-theme-box></div>
      </fieldset>
<?php endif; ?>
<?php if (count($__langs) > 1): ?>

      <fieldset data-sec-group="language" class="shell-set" data-lang-set>
        <legend><?= Lang::e('shell.settings.lang') ?></legend>
        <div class="shell-row">
          <label for="shell-lang"><?= Lang::e('shell.settings.lang.label') ?></label>
          <select id="shell-lang" class="select-cc" name="lang" data-lang-now="<?= e(Lang::locale()) ?>">
            <option value=""<?= $__lang_pick === '' ? ' selected' : '' ?>><?= Lang::e('shell.settings.lang.auto') ?></option>
            <?php foreach ($__langs as $__l => $__name): ?>
              <option value="<?= e($__l) ?>" lang="<?= e($__l === Lang::PSEUDO ? 'en' : $__l) ?>"<?= $__lang_pick === $__l ? ' selected' : '' ?>><?= e($__name) ?></option>
            <?php endforeach; ?>
          </select>
        </div>
        <p class="shell-hint-text" data-lang-hint><?= Lang::e('shell.settings.lang.hint') ?></p>
        <p class="shell-hint-text" data-lang-neednet hidden><?= Lang::e('shell.settings.lang.neednet') ?></p><p class="shell-hint-text" data-lang-unavailable hidden><?= Lang::e('shell.settings.lang.unavailable') ?></p><?php /* 0.14: shown by app-lang-boot.js in a packed edition when the language is not on the device and there is no connection */ ?>
        <div class="shell-btns" data-lang-reload-row hidden>
          <button type="button" class="btn-plot btn-sm-cc" data-lang-reload><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> <?= Lang::e('shell.settings.lang.reload') ?></button>
        </div>
      </fieldset>
<?php endif; ?>
<?php if (!empty($__build['dir']) && is_file($__build['dir'] . '/unit-settings.js')): /* 0.7 UNITS: the build's copy of lib/units fills it (app-settings.js) */ ?>

      <fieldset data-sec-group="language" class="shell-set shell-set-wide" data-units-set data-units-src="<?= e(($__build['url'] ?? '') . 'unit-settings.js') ?>">
        <legend><?= Lang::e('shell.units.legend') ?></legend>
        <p class="shell-units-global"><i class="bi bi-globe2" aria-hidden="true"></i> <?= Lang::e('shell.units.global') ?></p>
        <p class="shell-hint-text"><?= Lang::e('shell.units.hint') ?></p>
        <div data-units-list><p class="shell-hint-text"><?= Lang::e('shell.units.loading') ?></p></div>
        <p class="shell-hint-text"><?= Lang::e('shell.units.files') ?></p>
      </fieldset>
<?php endif; ?>

<?php if ($__shell_07): /* 0.7: one switch for every app's first-time tour (localStorage cc-tours, site-wide like the theme); each app's own tab keeps its own */ ?>
      <?php /* Hardware specs (owner 2026-10-24): one switch for every app (localStorage cc-hw-share; app-settings.js). On the web the
         specs are shared unless this is ticked; in the desktop app they are not, unless it is unticked. The apps' compute/report.js asks. */ ?>
      <fieldset data-sec-group="other" class="shell-set" data-hw-set>
        <legend><?= Lang::e('shell.hw.legend') ?></legend>
        <label class="shell-check"><input type="checkbox" name="hwNoShare" data-hw-noshare> <span data-hw-label><?= Lang::e('shell.hw.noshare') ?></span></label>
        <p class="shell-hint-text"><?= Lang::e('shell.hw.why') ?></p>
        <p class="shell-hint-text" data-hw-default></p>
<?php if ($__setShip): /* NET.1 (Lucas, Discord 2026-11-12): the desktop box is a plain opt-in ("Share …", ticked = sent), and anyone can
         read the exact report this app would send (compute/report.js keeps it in window.ccHardwarePreview; nothing is sent to show it). */ ?>
        <details class="shell-hint-text" data-hw-preview>
          <summary><?= Lang::e('shell.hw.preview') ?></summary>
          <p data-hw-preview-none><?= Lang::e('shell.hw.preview.none') ?></p>
          <pre data-hw-json hidden style="white-space:pre-wrap;max-height:16rem;overflow:auto;font-size:.75rem"></pre>
        </details>
<?php endif; ?>
      </fieldset>
<?php if ($__setShip): /* owner 2026-11-28: the view cube sits in the same spot in every app; top or bottom is chosen here (localStorage cc-viewcube-at; viewcube.js) */ ?>
      <fieldset data-sec-group="interface" class="shell-set" data-viewcube-set<?= $__secOrd(8) ?>>
        <legend><?= Lang::e('shell.viewcube.legend') ?></legend>
        <div class="shell-seg" role="radiogroup" aria-label="<?= Lang::e('shell.viewcube.legend') ?>">
          <label><input type="radio" name="viewcubeAt" value="top" data-viewcube-at> <i class="bi bi-arrow-up-right-square" aria-hidden="true"></i> <?= Lang::e('shell.viewcube.top') ?></label>
          <label><input type="radio" name="viewcubeAt" value="bottom" data-viewcube-at> <i class="bi bi-arrow-down-right-square" aria-hidden="true"></i> <?= Lang::e('shell.viewcube.bottom') ?></label>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.viewcube.hint') ?></p>
<?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.16', '>=')): /* lab, and releases from 0.16 (owner 2026-12-21: lab-first ships): the cube's edges in the axis colors of the 3D view (viewcube.js axesSetting; kept in cc-settings-global as vcAxes, app-settings.js). English words stand in until the tree is released (no new key in lang/shell/en.json for a lab-only change). */ ?>
        <!-- i18n-ignore: lab-only English stand-in (owner rule: no new key in lang/shell/en.json for a lab-only change) -->
        <h3 class="shell-group-h">View cube edge colors</h3>
        <div class="shell-seg" role="radiogroup" aria-label="View cube edge colors">
          <!-- i18n-ignore: lab-only English stand-in, see above -->
          <label><input type="radio" name="vcAxes" value="off"> Off</label>
          <!-- i18n-ignore: lab-only English stand-in, see above -->
          <label><input type="radio" name="vcAxes" value="soft"> Soft</label>
          <!-- i18n-ignore: lab-only English stand-in, see above -->
          <label><input type="radio" name="vcAxes" value="bold"> Bold</label>
        </div>
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <p class="shell-hint-text">Draws the cube's edges in the axis colors of the 3D view: red along X, green along Y, blue along Z. Soft is half strength until you point at the cube. The same in every app.</p>
<?php endif; ?>
      </fieldset>
<?php endif; ?>
<?php if ($__setShip): /* 0.8 D8.14: one switch for every app's full-screen crosshair (localStorage cc-crosshair; app-crosshair.js); releases from 0.12.1 (FX.689) */ ?>
      <fieldset data-sec-group="interface" class="shell-set" data-crosshair-set<?= $__secOrd(7) ?>>
        <legend><?= Lang::e('shell.crosshair.legend') ?></legend>
        <label class="shell-check"><input type="checkbox" name="crosshairAll" data-crosshair-all> <?= Lang::e('shell.crosshair.all') ?></label>
        <p class="shell-hint-text"><?= Lang::e('shell.crosshair.hint') ?></p>
      </fieldset>
<?php endif; ?>
      <fieldset data-sec-group="other" class="shell-set" data-starttips-set>
        <legend><?= Lang::e('shell.starttips.legend') ?></legend>
        <label class="shell-check"><input type="checkbox" name="startTips" data-start-tips> <?= Lang::e('shell.starttips.all') ?></label>
        <p class="shell-hint-text"><?= Lang::e('shell.starttips.hint') ?></p>
      </fieldset>
      <fieldset data-sec-group="other" class="shell-set" data-tours-set>
        <legend><?= Lang::e('shell.tours.legend') ?></legend>
        <label class="shell-check"><input type="checkbox" name="toursAll" data-tours-all> <?= Lang::e('shell.tours.all') ?></label>
        <p class="shell-hint-text"><?= Lang::e('shell.tours.hint') ?></p>
      </fieldset>
<?php if ($__setShip): /* 2026-11-12 (owner: "can those be reset from settings??"): every "Don't show this again" / "Don't ask again" in one list, each with Show again (app-settings.js fills it) */ ?>
      <fieldset data-sec-group="other" class="shell-set" data-hidden-set>
        <legend><?= Lang::e('shell.hidden.legend') ?></legend>
        <p class="shell-hint-text"><?= Lang::e('shell.hidden.lede') ?></p>
        <ul class="shell-hidden-list" data-hidden-list></ul>
        <p class="shell-hint-text" data-hidden-none hidden><?= Lang::e('shell.hidden.none') ?></p>
        <div><button type="button" class="btn-line btn-sm-cc" data-hidden-all hidden><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> <?= Lang::e('shell.hidden.all') ?></button></div>
      </fieldset>
<?php endif; ?>

<?php endif; ?>
<?php /* MW.182: a tone when a long job on the busy card ends (assets/js/app-busy.js; one choice for every app, localStorage cc-job-sound; app-settings.js).
   Lab builds and releases from 0.13.12 (owner 2026-12-10: "ship two delta items"), whose own app-busy.js can play it. */
if (!empty($__build['dir']) && is_file($__build['dir'] . '/app-busy.js') && (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.13.12', '>='))): ?>
      <fieldset data-sec-group="other" class="shell-set" data-job-sound data-sound-src="<?= e(($__build['url'] ?? '') . 'app-busy.js') ?>">
        <legend><?= Lang::e('shell.jobsound.legend') ?></legend>
        <label class="shell-check"><input type="checkbox" name="jobSound"> <?= Lang::e('shell.jobsound.on') ?></label>
        <div class="shell-row">
          <label for="shell-jobsound-min"><?= Lang::e('shell.jobsound.after') ?></label>
          <input type="number" id="shell-jobsound-min" name="jobSoundMin" min="5" max="600" step="1" value="20" inputmode="numeric" class="field-cc" style="width:6rem">
        </div>
        <div class="shell-btns">
          <button type="button" class="btn-line btn-sm-cc" data-job-sound-try><i class="bi bi-volume-up" aria-hidden="true"></i> <?= Lang::e('shell.jobsound.try') ?></button>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.jobsound.hint') ?></p>
      </fieldset>
<?php endif; ?>
      <fieldset data-sec-group="interface" class="shell-set"<?= $__secOrd(6) ?>>
        <legend><?= Lang::e('shell.settings.screen') ?></legend>
        <div class="shell-row">
          <label for="shell-screen"><?= Lang::e('shell.settings.screen.label', $__an) ?></label>
          <select id="shell-screen" class="select-cc" name="screen">
            <option value="normal"><?= Lang::e('shell.screen.now.normal') ?></option>
            <option value="full"><?= Lang::e('shell.screen.now.full') ?></option>
            <option value="autohide"><?= Lang::e('shell.screen.now.autohide') ?></option>
          </select>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.screen.hint') ?></p>
      </fieldset>

      <fieldset data-sec-group="interface" class="shell-set" data-tb-set<?= $__secOrd(4) ?>>
        <legend><?= Lang::e('shell.settings.tb') ?></legend>
        <section class="shell-group" aria-labelledby="shell-grp-tbbtn"><h3 class="shell-group-h" id="shell-grp-tbbtn"><?= Lang::e('shell.group.tb.buttons') ?></h3>
        <div class="shell-seg" role="radiogroup" aria-label="<?= Lang::e('shell.settings.tb.buttons') ?>">
          <label><input type="radio" name="tb" value="both"> <i class="bi bi-card-text" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.both') ?></label>
          <label><input type="radio" name="tb" value="icons"> <i class="bi bi-grid-3x2-gap" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.icons') ?></label>
          <label><input type="radio" name="tb" value="labels"> <i class="bi bi-fonts" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.labels') ?></label>
        </div>
        <label class="shell-check" data-tb-groups-row><input type="checkbox" name="tbGroups"> <?= Lang::e('shell.settings.tb.groups') ?></label>
        </section>
        <section class="shell-group" aria-labelledby="shell-grp-tbrows"><h3 class="shell-group-h" id="shell-grp-tbrows"><?= Lang::e('shell.group.tb.rows') ?></h3>
        <?php if ($__shell_07): /* 0.8 CP.1(d): one rows setting for every app's toolbar (CadCraft keeps its own in its tab) */ ?>
        <div data-tb-rows-row>
          <p class="shell-hint-text mb-1" id="shell-tb-rows-l"><?= Lang::e('shell.settings.tb.rows') ?></p>
          <div class="shell-seg" role="radiogroup" aria-labelledby="shell-tb-rows-l">
            <label><input type="radio" name="tbRows" value="wrap"> <i class="bi bi-text-wrap" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.rows.wrap') ?></label>
            <label><input type="radio" name="tbRows" value="2"> <i class="bi bi-layout-split" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.rows.2') ?></label>
            <label><input type="radio" name="tbRows" value="1"> <i class="bi bi-distribute-vertical" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.rows.1') ?></label>
            <?php if ($__setShip): /* 0.11 UI.17 (owner 2026-11-21): Automatic = one row when wrapping would take three or more; lab builds only */ ?>
            <label><input type="radio" name="tbRows" value="auto"> <i class="bi bi-magic" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.rows.auto') ?></label>
            <?php endif; ?>
          </div>
          <p class="shell-hint-text"><?= Lang::e('shell.settings.tb.rows.hint') ?></p>
          <?php if ($__setShip): ?><p class="shell-hint-text"><?= Lang::e('shell.settings.tb.rows.auto.hint') ?></p><?php endif; ?>
        </div>
        <?php endif; ?>
        <div data-tb-touch-row hidden>
          <p class="shell-hint-text mb-1" id="shell-tb-touch-l"><?= Lang::e('shell.settings.tb.touch') ?></p>
          <div class="shell-seg" role="radiogroup" aria-labelledby="shell-tb-touch-l">
            <label><input type="radio" name="tbTouch" value="row"> <i class="bi bi-arrow-left-right" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.touch.row') ?></label>
            <label><input type="radio" name="tbTouch" value="wrap"> <i class="bi bi-text-wrap" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.touch.wrap') ?></label>
          </div>
        </div>
        </section>
        <section class="shell-group" aria-labelledby="shell-grp-tbarr"><h3 class="shell-group-h" id="shell-grp-tbarr"><?= Lang::e('shell.group.tb.arrange') ?></h3>
        <div class="shell-btns">
          <button type="button" class="btn-line btn-sm-cc" data-tb-arrange><i class="bi bi-arrows-move" aria-hidden="true"></i> <?= Lang::e('shell.settings.tb.arrange') ?></button>
          <button type="button" class="btn-line btn-sm-cc" data-tb-order-reset><?= Lang::e('shell.settings.tb.original') ?></button>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.tb.hint') ?></p>
        <?php if ($__shell_ui): /* 0.6 DF.27: the lock and the right-click menu */ ?>
        <label class="shell-check"><input type="checkbox" name="tbLock" data-tb-lock> <?= Lang::e('shell.settings.tb.lock') ?></label>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.tb.menu_hint') ?></p>
        <?php endif; ?>
        </section>
      </fieldset>

      <?php if ($__shell_ui): /* 0.6 DC.102: pen and touch on the drawing (app-phone.js wires it; shown with a touch screen or a pen) */ ?>
      <fieldset data-sec-group="input" class="shell-set" data-pen-set hidden>
        <legend><?= Lang::e('shell.pen.title') ?></legend>
        <label class="shell-check"><input type="checkbox" name="penPalm" data-pen="palm"> <?= Lang::e('shell.pen.palm') ?></label>
        <p class="shell-hint-text mb-1" id="shell-pen-fingers-l"><?= Lang::e('shell.pen.fingers') ?></p>
        <div class="shell-seg" role="radiogroup" aria-labelledby="shell-pen-fingers-l">
          <label><input type="radio" name="penFingers" value="draw" data-pen="fingers"> <i class="bi bi-hand-index" aria-hidden="true"></i> <?= Lang::e('shell.pen.fingers.draw') ?></label>
          <label><input type="radio" name="penFingers" value="view" data-pen="fingers"> <i class="bi bi-arrows-move" aria-hidden="true"></i> <?= Lang::e('shell.pen.fingers.view') ?></label>
        </div>
        <?php $__dev = AppBuilds::devices($__build); /* 0.8 Track ID: Input devices sets the taps and the pen's buttons (any command) */ ?>
        <div data-pen-own<?= $__dev ? ' hidden' : '' ?>>
        <label class="shell-check"><input type="checkbox" name="penTaps" data-pen="taps"> <?= Lang::e('shell.pen.taps') ?></label>
        <div class="shell-row">
          <label for="shell-pen-side"><?= Lang::e('shell.pen.side') ?></label>
          <select id="shell-pen-side" class="select-cc" name="penSide" data-pen="side">
            <option value="app"><?= Lang::e('shell.pen.app.side') ?></option>
            <option value="undo"><?= Lang::e('shell.pen.undo') ?></option>
            <option value="redo"><?= Lang::e('shell.pen.redo') ?></option>
          </select>
        </div>
        <div class="shell-row">
          <label for="shell-pen-eraser"><?= Lang::e('shell.pen.eraser') ?></label>
          <select id="shell-pen-eraser" class="select-cc" name="penEraser" data-pen="eraser">
            <option value="app"><?= Lang::e('shell.pen.app.eraser') ?></option>
            <option value="undo"><?= Lang::e('shell.pen.undo') ?></option>
            <option value="redo"><?= Lang::e('shell.pen.redo') ?></option>
          </select>
        </div>
        </div>
        <?php if ($__dev): ?><p class="shell-hint-text"><?= Lang::e('shell.dev.pen.moved') ?></p><?php endif; ?>
        <p class="shell-hint-text"><?= Lang::e('shell.pen.hint') ?></p>
      </fieldset>
      <?php endif; ?>

      <?php if (AppBuilds::devices($__build)): /* 0.8 Track ID: input devices, every app or this app (assets/js/app-devices-ui.js fills it) */ ?>
      <fieldset data-sec-group="<?= $__setShip ? 'input' : 'other' ?>" class="shell-set shell-set-wide" data-dev-set>
        <legend><?= Lang::e('shell.dev.legend') ?></legend>
        <div data-dev-settings><p class="shell-hint-text"><?= Lang::e('shell.input.loading') ?></p></div>
      </fieldset>
      <?php endif; ?>

      <?php if (in_array('access', AppBuilds::extras($__build), true)): /* round 3 EG.52: drafting without sight, one switch for every app (assets/js/app-access.js fills it) */ ?>
      <fieldset data-sec-group="input" class="shell-set" data-access-set>
        <legend><?= Lang::e('shell.access.legend') ?></legend>
        <div data-access-settings><p class="shell-hint-text"><?= Lang::e('shell.input.loading') ?></p></div>
      </fieldset>
      <?php endif; ?>

      <fieldset data-sec-group="interface" class="shell-set" data-sizes-set<?= $__secOrd(5) ?>>
        <legend><?= Lang::e($__shell_ui ? 'shell.settings.sizes' : 'shell.settings.panels') ?></legend>
        <section class="shell-group" aria-labelledby="shell-grp-szsize"><h3 class="shell-group-h" id="shell-grp-szsize"><?= Lang::e('shell.group.sz.text') ?></h3>
        <?php if ($__shell_ui): /* 0.6 DF.28: the whole app's size, beside the panel text size */ ?>
        <div class="shell-row">
          <label for="shell-ui"><?= Lang::e('shell.settings.ui') ?></label>
          <select id="shell-ui" class="select-cc" name="ui" data-ui-size>
            <?php foreach (['0.8', '0.9', '1', '1.1', '1.2', '1.3', '1.4'] as $__u): $__pct = (int)round((float)$__u * 100); ?>
              <option value="<?= $__u ?>"><?= Lang::e($__u === '1' ? 'shell.settings.ui.normal' : 'shell.settings.ui.pct', ['pct' => $__pct]) ?></option>
            <?php endforeach; ?>
            <?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.16', '>=')): /* MW.1211 (lab, and releases from 0.16; owner 2026-12-21: lab-first ships): Automatic is the last entry; app-ui-auto.js holds the rule and the words of the line under the list */ ?>
            <!-- i18n-ignore: lab-only English stand-in (no new key in lang/shell/en.json for a lab-only change) -->
            <option value="auto" data-ui-auto-opt>Automatic</option>
            <?php endif; ?>
          </select>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.ui.hint', $__anAll) ?></p>
        <?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.16', '>=')): ?><p class="shell-hint-text" data-ui-auto-line aria-live="polite" hidden></p><?php endif; ?>
        <?php endif; ?>
        <?php if ($__shell_07): /* 0.7 PANEL-COMPACT item 1 */ ?>
        <div class="shell-row">
          <label for="shell-density"><?= Lang::e('shell.settings.density') ?></label>
          <select id="shell-density" class="select-cc" name="density" data-density>
            <option value="comfortable"><?= Lang::e('shell.settings.density.comfortable') ?></option>
            <option value="compact"><?= Lang::e('shell.settings.density.compact') ?></option>
          </select>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.density.hint', $__anAll) ?></p>
        <?php endif; ?>
        <div class="shell-row">
          <label for="shell-zoom"><?= Lang::e('shell.settings.zoom') ?></label>
          <select id="shell-zoom" class="select-cc" name="zoom">
            <?php foreach (['0.75' => 'tiny', '0.85' => 'small', '0.92' => 'compact', '1' => 'normal', '1.1' => 'large', '1.25' => 'larger', '1.4' => 'largest'] as $__z => $__zk): ?>
              <option value="<?= $__z ?>"><?= Lang::e('shell.settings.zoom.' . $__zk, ['pct' => (int)round((float)$__z * 100)]) ?></option>
            <?php endforeach; ?>
          </select>
        </div>
        </section>
        <section class="shell-group" aria-labelledby="shell-grp-szpanel"><h3 class="shell-group-h" id="shell-grp-szpanel"><?= Lang::e('shell.group.sz.panels') ?></h3>
        <div class="shell-row">
          <label for="shell-left"><?= Lang::e('shell.settings.left') ?></label>
          <span class="shell-range"><input type="range" id="shell-left" name="left" min="10" max="40" step="0.5"><output for="shell-left" class="tabular" data-out="left"></output></span>
        </div>
        <div class="shell-row">
          <label for="shell-right"><?= Lang::e('shell.settings.right') ?></label>
          <span class="shell-range"><input type="range" id="shell-right" name="right" min="10" max="40" step="0.5"><output for="shell-right" class="tabular" data-out="right"></output></span>
        </div>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.width.hint') ?></p>
        <?php if ($__shell_07): /* 0.7 sections: kept beside the widths it is about */ ?>
        <p class="shell-hint-text" data-wide-only hidden><?= Lang::e('shell.settings.wide_only') ?></p>
        <?php endif; ?>
        <?php if ($__panels): ?>
          <div class="shell-row" data-panels-row>
            <span><?= Lang::e('shell.settings.panels') ?></span>
            <span class="shell-btns">
              <button type="button" class="btn-line btn-sm-cc" data-panels-reset><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> <?= Lang::e('shell.settings.panels.reset') ?></button>
              <?php if (in_array('window', $__panels, true)): ?>
                <button type="button" class="btn-line btn-sm-cc" data-panels-window><i class="bi bi-window-split" aria-hidden="true"></i> <?= Lang::e('shell.settings.panels.window') ?></button>
              <?php endif; ?>
            </span>
          </div>
          <p class="shell-hint-text"><?= Lang::e('shell.settings.panels.hint') ?></p>
        <?php endif; ?>
        </section>
        <section class="shell-group" aria-labelledby="shell-grp-szbeh"><h3 class="shell-group-h" id="shell-grp-szbeh"><?= Lang::e('shell.group.sz.behaviour') ?></h3>
        <label class="shell-check"><input type="checkbox" name="tips"> <?= Lang::e('shell.settings.tips') ?></label>
        <label class="shell-check"><input type="checkbox" name="autofocus"> <?= Lang::e('shell.settings.autofocus') ?></label>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.autofocus.hint') ?></p>
        <label class="shell-check"><input type="checkbox" name="focushints" checked> <?= Lang::e('shell.settings.focushints') ?></label>
        <p class="shell-hint-text"><?= Lang::e('shell.settings.focushints.hint') ?></p>
        </section>
        <?php if (!empty($__build['is_dev'])): /* MW.537 (lab): Autosave interval. Kept in the shared entry cc-settings-global (app-settings.js GFIELDS asDelay, asMax); app-autosave.js reads
                 it. English words stand in until the tree is released (a new key in lang/shell/en.json would change every released page today). */ ?>
        <section class="shell-group" aria-labelledby="shell-grp-autosave"><h3 class="shell-group-h" id="shell-grp-autosave"><?= Lang::e('shell.asint.group') ?></h3>
        <label class="shell-row"><span><?= Lang::e('shell.asint.delay') ?></span> <input type="number" class="field-cc" name="asDelay" min="1" max="600" step="1" value="2" inputmode="numeric"></label>
        <label class="shell-row"><span><?= Lang::e('shell.asint.max') ?></span> <input type="number" class="field-cc" name="asMax" min="1" max="600" step="1" value="30" inputmode="numeric"></label>
        <p class="shell-hint-text"><?= Lang::e('shell.asint.hint') ?></p>
        <div class="shell-btns"><button type="button" class="btn-line btn-sm-cc" data-autosave-reset><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> <?= Lang::e('shell.asint.reset') ?></button></div>
        </section>
        <?php endif; ?>
        <?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.15', '>=')): /* releases from 0.15 (owner 2026-12-16: ships). The owner, 2026-12-15: layer color for selection handles everywhere, "a global option setting that can be turned off". Kept in the shared
                 entry cc-settings-global (app-settings.js GFIELDS "handlesLayer", on by default); the drawing of an app that has layers reads it (CadCraft). English words stand in
                 until the tree is released (no new key in lang/shell/en.json for a lab-only change). */ ?>
        <!-- i18n-ignore: lab-only English stand-in (owner rule: no new key in lang/shell/en.json for a lab-only change) -->
        <section class="shell-group" aria-labelledby="shell-grp-handles"><h3 class="shell-group-h" id="shell-grp-handles">Selection</h3>
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <label class="shell-check"><input type="checkbox" name="handlesLayer" checked> Selection handles take the layer's color</label>
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <p class="shell-hint-text">Changes the color of the grips and the outline of selected objects in the drawing: each object's own layer color. Turn it off for one color on every object. A layer color that would hardly show on the background keeps the normal color.</p>
        </section>
        <!-- MW.1208: after the existing rows, nothing moves -->
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <section class="shell-group" aria-labelledby="shell-grp-reopen"><h3 class="shell-group-h" id="shell-grp-reopen">At start</h3>
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <label class="shell-check"><input type="checkbox" name="reopen"> At start: reopen the last session</label>
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <p class="shell-hint-text" data-reopen-hint="browser">The start screen lists the files that were open when you closed the app, first, with Reopen all. A click is still needed: the browser asks before it lets a page read a file again.</p>
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <p class="shell-hint-text" data-reopen-hint="studio" hidden>The files that were open when you closed the window open by themselves at start, after the recovery offer is answered. A file that is gone is skipped.</p>
        </section>
        <?php endif; ?>
      </fieldset>

      <?php /* owner 2026-12-12: what the account keeps for the person is its own group in the list, "Account" (first in the Global list; app-settings.js custom groups):
                 Your account (who is signed in, Sign out, the online profile), Account sync (settings, swatches, palettes, material sets) and Your add-ons. The group's name is lab-only English, like the words of Account sync. */ ?>
      <!-- i18n-ignore: lab-only English stand-in for the group name (no new key in lang/shell/en.json for a lab-only change) -->
      <fieldset class="shell-set shell-set-wide" data-sec-group="account" data-sec-group-label="Account" data-sec-order="1" data-account-info-set hidden></fieldset>
      <fieldset class="shell-set shell-set-wide" data-sec-group="account" data-sec-order="2" data-account-sync-set hidden></fieldset>
      <?php /* owner 2026-12-20: ONE add-ons section, here in Account ("we should not have two add-on sections"). app-addons-account.js draws it (switch, version, update badge, pin, Remove and the folded About of
               each add-on come from addons.js row()); the two [data-keep] blocks stay inside it when it is drawn again: the loader's list, and the hint and Add-on options at the foot. The Library link is
               the section's "Browse the Library" button (data-browse-url). */ ?>
      <fieldset class="shell-set shell-set-wide" data-sec-group="account" data-sec-order="3" data-addons-account-set data-browse-url="<?= e((function_exists('devshell_app') ? 'https://getcadcraft.com' : rtrim(url('/'), '/')) . '/library/addons?app=' . (RoadmapCatalog::keyForSlug($app['slug']) ?? $app['slug'])) ?>" hidden>
        <legend><?= Lang::e('shell.addons') ?></legend>
        <div data-keep="list" data-addons-set hidden>
          <ul class="shell-addons" data-addons-list></ul>
          <p class="shell-hint-text" data-addons-none hidden><?= Lang::e('shell.addons.none', $__an) ?></p>
          <p class="shell-hint-text shell-addon-dev" data-addons-dev hidden><?= Lang::e('shell.addons.dev') ?></p>
        </div>
        <div data-keep="end">
          <p class="shell-hint-text"><?= Lang::e('shell.addons.hint', $__an) ?></p>
          <?php if (!empty($__build['is_dev'])): /* The owner, 2026-12-09: "make the (?) button visibility an option in Settings > Global > Addon-Options". The floating
                 "What can I do here?" button exists in lab builds only, so the row does too. Kept in the shared entry cc-settings-global (app-settings.js
                 GFIELDS "whatcan"): every open app follows at once. The two texts get keys of their own when the tree is released (a new key in
                 lang/shell/en.json would change every released page today); until then the English words stand in. */ ?>
        <!-- i18n-ignore: lab-only English stand-in (owner rule: no new key in lang/shell/en.json for a lab-only change) -->
        <section class="shell-group" aria-labelledby="shell-grp-addonopt"><h3 class="shell-group-h" id="shell-grp-addonopt">Add-on options</h3>
        <!-- i18n-ignore: lab-only English stand-in, see above -->
        <label class="shell-check"><input type="checkbox" name="whatcan" checked> Show the (?) button: <?= Lang::e('shell.whatcan.title') ?></label>
        </section>
        <?php endif; ?>
        </div>
      </fieldset>
      <?php if (!$__shell_07): ?>
      <p class="shell-hint-text" data-wide-only hidden><?= Lang::e('shell.settings.wide_only') ?></p>
      <?php endif; ?>
      </section>
    </div>
    <div class="shell-dlg-foot">
      <button type="button" class="btn-line btn-sm-cc" data-settings-reset><?= Lang::e('shell.settings.reset', $__an) ?></button>
      <button type="submit" class="btn-plot btn-sm-cc"><?= Lang::e('shell.settings.done') ?></button>
    </div>
  </form>
</dialog>

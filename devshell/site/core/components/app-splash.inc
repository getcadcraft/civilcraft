<?php
/**
 * app-splash.inc — the start-up splash of an app page (owner 2026-11-27: "a centered splash app page with the tiny bottom statusline that covers the
 * loading js files … the edition and version on the splash graphic … the logo would animate, like a true 3D animation with motion … displayed
 * immediately and then load the files").
 *
 * Printed by app-shell.inc as the FIRST thing in <body>, before the app bar, so it is in the first bytes the browser parses. Everything it needs is
 * in this markup: its stylesheet (assets/css/app-splash.css) is printed inline and the logo is built from elements (the mark = eight 3D boxes, the
 * app's name = letters of stacked layers), so there is no image, font file or script to wait for. assets/js/app-boot.js (FX.86), which already names
 * each file the page requests, writes the same step text into [data-splash-step] and takes the splash away when the app has settled; a click or Esc
 * takes it away sooner. The app-bar chip keeps working underneath.
 *
 * Switch `.env APP_SPLASH`: `lab` (default) = dev builds only, `1` = every build, `0` = off. Never in an embedded frame (?embed=1) or a ?shot=1 frame.
 * Under browser automation (navigator.webdriver) it removes itself at once unless the address carries ?splash=1, so page tests and recordings start
 * as before.
 *
 * Reads: $app (slug, name, layer), $__build (label, is_dev), $__area (key, label).
 */
$__splOn = strtolower(trim((string)env('APP_SPLASH', 'lab')));
// Owner 2026-11-29: a version (`0.12`) = dev builds + every frozen build of that version or later (the released 0.11 keeps no splash).
$__splVer = preg_match('/^\d+\.\d+$/', $__splOn) === 1;
if (!($__splOn === '1' || (($__splOn === 'lab' || $__splVer) && !empty($__build['is_dev']))
    || ($__splVer && empty($__build['is_dev']) && version_compare((string)($__build['version'] ?? '0'), $__splOn, '>=')))) return;
if (($_GET['embed'] ?? '') === '1' || shot_mode()) return;

/* the app's layer colour, as it reads on the dark stage */
$__splColors = ['red' => '#b8242f', 'blue' => '#2f5fe0', 'orange' => '#d9691a', 'magenta' => '#b936a4', 'ochre' => '#c4901a', 'green' => '#1f9a52', 'violet' => '#7354e0', 'cyan' => '#12a0b0'];
$__splC = ($app['slug'] ?? '') === 'supercadcraft' ? '#b9c2cd' : ($__splColors[$app['layer'] ?? ''] ?? '#b9c2cd');   // 0.13 (FX.598): SuperCad Studio has no colour of its own (its page carries PartCraft's cyan layer): a warm grey, as the row says
$__splName = (string)$app['name'];
$__splChars = preg_split('//u', $__splName, -1, PREG_SPLIT_NO_EMPTY) ?: [];
$__splFs = round(min(3.2, 27 / max(1, count($__splChars))), 2);
/* the mark (logo-mark.inc, 32-unit box): the pickbox square as four bars, then the four crosshair ticks. [x, y, w, h, tick direction x, y] */
$__splBoxes = [
    [8.7, 8.7, 14.6, 2.6, 0, 0], [8.7, 20.7, 14.6, 2.6, 0, 0], [8.7, 11.3, 2.6, 9.4, 0, 0], [20.7, 11.3, 2.6, 9.4, 0, 0],
    [15, 0.5, 2, 8.2, 0, -1], [15, 23.3, 2, 8.2, 0, 1], [0.5, 15, 8.2, 2, -1, 0], [23.3, 15, 8.2, 2, 1, 0],
];
/* Owner 2026-11-28: "the floor of the 3D to be a blueprint image of a design that would be developed/seen in the actual app" (CadCraft a technical object, CivilCraft
   topography lines, BimCraft a floor plan). The drawings are the apps' own concept sheets (core/components/sheets/<slug>-<n>.svg.inc, the ones the app pages show),
   printed inline so the floor needs no request; app-splash.css draws them in blueprint line (.spl-dwg). */
$__splSheets = ['cadcraft' => 'cadcraft-1', 'bimcraft' => 'bimcraft-2', 'civilcraft' => 'civilcraft-1', 'modelcraft' => 'modelcraft-1', 'markupcraft' => 'markupcraft-1',
    'takeoffcraft' => 'takeoffcraft-1', 'detailcraft' => 'detailcraft-1', 'partcraft' => 'partcraft-3', 'supercadcraft' => 'bimcraft-2'];
$__splDwg = '';
$__splSheetFile = CC_PUBLIC . '/core/components/sheets/' . ($__splSheets[$app['slug'] ?? ''] ?? 'cadcraft-1') . '.svg.inc';
if (is_file($__splSheetFile)) {
    $__splDwg = (string)file_get_contents($__splSheetFile);
    $__splDwg = preg_replace('/<!--.*?-->/s', '', $__splDwg) ?? $__splDwg;
    $__splDwg = str_replace(['__ID__', 'class="cc-dwg"', '</script'], ['spl-dwg', 'class="spl-dwg"', ''], $__splDwg);
}
$__splEdition = Lang::t('shell.about.edition.web');
/* a lab build has no version number: its build stamp says which build this is (kept in $__devStamp for app-bar.inc, so the folder is walked once) */
$__devStamp = !empty($__build['is_dev']) && $__area['key'] === 'lab' ? AppBuilds::devStamp($app['slug']) : null;
$__splVer = Lang::t('shell.bar.ver.tip', ['version' => $__build['label'] . ($__devStamp ? ' ' . $__devStamp['hash'] : '')]);
$__splArea = !empty($__build['is_dev']) ? (Lang::has('shell.bar.area.lab') ? Lang::t('shell.bar.area.lab') : 'Lab') : '';
?>
<style><?= str_replace('</', '<\/', (string)@file_get_contents(CC_PUBLIC . (method_exists('AppBuilds', 'styleUrl') ? AppBuilds::styleUrl($__build ?? [], '/assets/css/app-splash.css') : '/assets/css/app-splash.css'))) ?></style>
<div class="spl spl-m-<?= e(preg_replace('/[^a-z0-9-]/', '', (string)($app['slug'] ?? ''))) ?>" data-splash style="--spl-c:<?= e($__splC) ?>">
  <?php /* FX (2026-12-12, a Samsung tablet on 0.14: every app closed Studio before its interface showed): inside Studio on Android the logo is drawn FLAT and still.
     The 3D logo is some 250 stacked 3D layers; an Android web view draws them in the program's own process, and where the graphics driver gives up on them the
     whole program closes (seen on the emulator: 0.14 died at every app's start, and never with the flat logo). Set here, before the stage is parsed, so no 3D layer is ever made. */ ?>
  <script>(function(){var f=window.__ccShellFlags;if(f&&f.mobile===true&&/Android/.test(navigator.userAgent))document.currentScript.parentNode.classList.add('spl-flat')})()</script>
  <div class="spl-card">
    <div class="spl-stage" aria-hidden="true">
      <div class="spl-cam">
        <div class="spl-obj" style="--c:<?= e($__splC) ?>">
          <span class="spl-floor"><?= $__splDwg ?></span><span class="spl-shadow"></span>
          <div class="spl-mark">
            <?php foreach ($__splBoxes as $__b): ?><span class="spl-box<?= ($__b[4] || $__b[5]) ? ' is-tick' : '' ?>" style="--x:<?= $__b[0] ?>;--y:<?= $__b[1] ?>;--w:<?= $__b[2] ?>;--h:<?= $__b[3] ?>;--tx:<?= $__b[4] ?>;--ty:<?= $__b[5] ?>"><i class="o"></i><i class="l"></i><i class="r"></i><i class="t"></i></span><?php endforeach; ?>
            <?php /* owner 2026-11-28 ("solid face, not segmented"): the front and the back are ONE piece each, the mark's whole outline with its hole; the boxes above only give the sides */ ?>
            <i class="spl-face is-back"></i><i class="spl-face"></i>
          </div>
          <div class="spl-name" style="--fs:<?= $__splFs ?>">
            <?php foreach ($__splChars as $__n => $__ch): ?><span class="spl-ch" style="--n:<?= $__n ?><?= $__ch === ' ' ? ';width:.28em' : '' ?>"><?php for ($__i = 0; $__i < 12; $__i++): ?><b style="--i:<?= $__i ?>"><?= e($__ch) ?></b><?php endfor; ?></span><?php endforeach; ?>
            <?php if (in_array($__splName, Catalog::TRADEMARKS, true)): ?><span class="spl-tm">™</span><?php endif; ?>
          </div>
        </div>
      </div>
    </div>
    <p class="spl-meta"><strong data-splash-edition><?= e($__splEdition) ?></strong><?= e($__splVer) ?><?= $__splArea !== '' ? ' · ' . e($__splArea) : '' ?></p>
    <div class="spl-status" aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12" focusable="false"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4v4l2.6 1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="spl-status-label"><?= Lang::e('shell.bar.starting') ?></span><span class="spl-status-step" data-splash-step><?= Lang::e('shell.boot.page') ?></span><span class="spl-status-pct" data-splash-pct></span></div>
  </div>
  <script>(function(){var s=document.currentScript.parentNode;if(navigator.webdriver&&!/[?&]splash=1(&|$)/.test(location.search))s.parentNode.removeChild(s);else document.documentElement.setAttribute('data-cc-splash-p','0')})()</script>
</div>
<?php unset($__splOn, $__splColors, $__splC, $__splName, $__splChars, $__splFs, $__splBoxes, $__splEdition, $__splArea, $__splVer, $__splSheets, $__splDwg, $__splSheetFile, $__b, $__n, $__ch, $__i); ?>

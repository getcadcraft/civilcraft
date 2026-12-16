<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * app-newhere.inc — "I'm new…": the guided tour card for someone opening an app for the first time (assets/js/app-newhere.js).
 * One card for all apps and layouts: a top-layer popover (so it stays above the app's dialogs) plus a ring that marks the real
 * button a step talks about. The steps are drawn by the script from shell.newhere.* strings; this file is only the frame.
 * Reads: $app. Opened from any [data-newhere-open] button (Help panel, Vector Help menu) or by the one-time offer.
 */
?>
<aside class="newhere tour-toast" data-newhere popover="manual" role="dialog" aria-modal="false" aria-labelledby="nh-title" data-app="<?= e($app['slug']) ?>" data-name="<?= e($app['name']) ?>">
  <div class="nh-head">
    <p class="nh-step" data-newhere-step></p>
    <button type="button" class="help-icon" data-newhere-close aria-label="<?= Lang::e('shell.newhere.close') ?>" title="<?= Lang::e('shell.newhere.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
  </div>
  <h2 class="nh-title" id="nh-title" data-newhere-title><?= Lang::e('shell.newhere.title') ?></h2>
  <div class="nh-body" data-newhere-body></div>
  <ol class="nh-dots" data-newhere-dots aria-hidden="true"></ol>
  <div class="nh-foot">
    <button type="button" class="nh-btn nh-quiet" data-newhere-skip><?= Lang::e('shell.newhere.skip') ?></button>
    <span class="nh-grow"></span>
    <button type="button" class="nh-btn" data-newhere-back hidden><?= Lang::e('shell.newhere.back') ?></button>
    <button type="button" class="nh-btn nh-primary" data-newhere-next><?= Lang::e('shell.newhere.next') ?></button>
  </div>
</aside>
<div class="newhere-ring" data-newhere-ring popover="manual" aria-hidden="true"></div>

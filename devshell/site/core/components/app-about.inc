<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * app-about.inc — "About <app>" in every app's Help (owner 2026-11-05): the app's name and logo, edition, version, a link back to the
 * home page, and "Report a problem" with screenshots. One dialog for all apps and layouts (Help panel, Vector Help menu, any
 * [data-about-open] button; assets/js/app-about.js). The report is the /support form (topic "bug", files through Attachments), posted
 * by script so the open drawing is never reloaded. Reads: $app, $__build, $__stamp (app-bar.inc), $__member.
 * BK.148 (lab builds): with "the steps I took" or the model excerpt ticked, the report is written from the window's history (ai-history.js)
 * and goes through the one intake, POST /api/suggest (Submissions), not the support form; the excerpt is the intake's one file (RevitShare).
 */
$__ab_id = 'cc-about';
$__ab_ver = (string)$__build['label'] . (!empty($__build['is_dev']) && !empty($__stamp) ? ' · ' . $__stamp['hash'] : '');
if (shot_mode()) $__ab_ver = shot_version();   // ?shot=1: the release number only
?>
<dialog class="about-dialog" data-about aria-labelledby="<?= $__ab_id ?>-title" data-support="/support" data-app="<?= e($app['slug']) ?>" data-name="<?= e($app['name']) ?>">
  <div class="about-head dlg-head-cc">
    <span class="about-brand"><span class="about-mark" data-about-mark aria-hidden="true"></span>
      <h2 id="<?= $__ab_id ?>-title"><?= Lang::e('shell.about.title', ['app' => $app['name']]) ?></h2></span>
    <button type="button" class="help-icon" data-about-close aria-label="<?= Lang::e('shell.about.close') ?>" title="<?= Lang::e('shell.about.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
  </div>
  <div class="about-body dlg-body-cc">
  <dl class="about-facts" data-about-facts>
    <dt><?= Lang::e('shell.about.app') ?></dt><dd><?= e($app['name']) ?></dd>
    <dt><?= Lang::e('shell.about.edition') ?></dt><dd data-about-edition><?= Lang::e('shell.about.edition.web') ?></dd>
    <dt><?= Lang::e('shell.about.version') ?></dt><dd data-about-version><?= e($__ab_ver) ?></dd>
    <dt><?= Lang::e('shell.about.home') ?></dt><dd><a href="/" data-about-site rel="noopener">getcadcraft.com</a></dd>
  </dl>
  <h3 class="about-sub"><?= Lang::e('shell.about.report') ?></h3>
  <form class="about-form" data-about-form method="post" action="/api/contact" enctype="multipart/form-data" novalidate>
    <?= csrf_field() ?>
    <?= honeypot_field() ?>
    <input type="hidden" name="form_id" value="contact">
    <input type="hidden" name="return" value="/support">
    <input type="hidden" name="topic" value="bug">
    <input type="hidden" name="message" data-about-message>
    <div class="about-row">
      <label><span><?= Lang::e('shell.about.name') ?></span><input type="text" class="field-cc" name="name" required maxlength="120" autocomplete="name" value="<?= e($__member ? Auth::displayName($__member) : '') ?>"></label>
      <label><span><?= Lang::e('shell.about.email') ?></span><input type="email" class="field-cc" name="email" required maxlength="190" autocomplete="email" value="<?= e($__member['email'] ?? '') ?>"></label>
    </div>
    <?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.16', '>=')): /* MW.1212 (lab builds, and releases from 0.16; owner 2026-12-21: lab-first ships): what kind of report this is. Words: app-about-log.js keeps the English (EN table). */ ?>
    <fieldset class="about-kind" data-about-kind>
      <legend data-about-kind-title>What kind of report is it?</legend>
      <label class="about-check"><input type="radio" name="about-kind" value="problem" checked> <span data-about-kind-word="problem">A problem</span></label>
      <label class="about-check"><input type="radio" name="about-kind" value="idea"> <span data-about-kind-word="idea">An idea</span></label>
      <label class="about-check"><input type="radio" name="about-kind" value="question"> <span data-about-kind-word="question">A question</span></label>
    </fieldset>
    <?php endif; ?>
    <label><span><?= Lang::e('shell.about.what') ?></span><textarea class="field-cc" data-about-text required maxlength="4200" rows="5" placeholder="<?= Lang::e('shell.about.what.hint') ?>"></textarea></label>
    <?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.12.1', '>=')): /* FX.692: releases from 0.12.1. BK.148 (lab builds, where the Ask box and its history are): the report written from the history. app-about.js shows this once window.ccAssist is there. */ ?>
    <fieldset class="about-assist" data-about-assist hidden>
      <label class="about-check"><input type="checkbox" data-about-steps checked> <span><?= Lang::e('shell.about.assist.steps') ?></span></label>
      <details class="about-see"><summary><?= Lang::e('shell.about.assist.steps.see') ?></summary><pre data-about-steps-view></pre></details>
      <?php if (RevitShare::configured()): ?>
      <label class="about-check"><input type="checkbox" data-about-excerpt> <span><?= Lang::e('shell.about.assist.excerpt') ?></span></label>
      <details class="about-see"><summary><?= Lang::e('shell.about.assist.excerpt.see') ?></summary><pre data-about-excerpt-view></pre></details>
      <?php endif; ?>
      <p class="about-hint"><?= Lang::e('shell.about.assist.note') ?></p>
    </fieldset>
    <?php endif; ?>
    <?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.16', '>=')): /* MW.1212 (lab builds, and releases from 0.16; owner 2026-12-21: lab-first ships): the activity log and a copy of the open file go with the report only when ticked (assets/js/app-about-log.js). The limit and the days are the intake's own (RevitShare, share_days 14). */ ?>
    <fieldset class="about-assist about-pack" data-about-copy-box data-max-mb="<?= (int)RevitShare::maxMb() ?>" data-days="14">
      <label class="about-check"><input type="checkbox" data-about-log> <span data-about-log-label>Attach the activity log</span></label>
      <details class="about-see" data-about-log-see><summary data-about-log-sum>See what is sent</summary><pre data-about-log-view></pre></details>
      <label class="about-check"><input type="checkbox" data-about-copy disabled> <span data-about-copy-label>Attach a copy of the open file</span></label>
      <p class="about-hint" data-about-copy-info></p>
      <p class="about-hint" data-about-pack-note></p>
    </fieldset>
    <?php endif; ?>
    <?php if (!empty($__build['is_dev']) || version_compare((string)($__build['version'] ?? '0'), '0.13', '>=')): /* ABT.2 (lab builds, and releases from 0.13; suggestion #2398): the picture that goes with the report, captured here and drawn on (assets/js/app-about-capture.js). The report then goes through the one intake with its Follow link. */ ?>
    <fieldset class="about-cap" data-about-capture>
      <legend><?= Lang::e('shell.about.cap.title') ?></legend>
      <div class="about-cap-sources">
        <button type="button" class="btn-line btn-sm-cc" data-about-cap-window><i class="bi bi-window" aria-hidden="true"></i> <?= Lang::e('shell.about.cap.window') ?></button>
        <button type="button" class="btn-line btn-sm-cc" data-about-cap-drawing><i class="bi bi-vector-pen" aria-hidden="true"></i> <?= Lang::e('shell.about.cap.drawing') ?></button>
        <label class="btn-line btn-sm-cc about-cap-choose"><i class="bi bi-image" aria-hidden="true"></i> <?= Lang::e('shell.about.cap.choose') ?><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-about-cap-files hidden></label>
      </div>
      <p class="about-hint"><?= Lang::e('shell.about.cap.hint') ?></p>
      <div class="about-cap-editor" data-about-cap-editor hidden>
        <div class="about-cap-tools" role="toolbar" aria-label="<?= Lang::e('shell.about.cap.tools') ?>">
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-tool="arrow" aria-pressed="true" title="<?= Lang::e('shell.about.cap.tool.arrow') ?>"><i class="bi bi-arrow-up-right" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.tool.arrow') ?></span></button>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-tool="box" aria-pressed="false" title="<?= Lang::e('shell.about.cap.tool.box') ?>"><i class="bi bi-square" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.tool.box') ?></span></button>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-tool="circle" aria-pressed="false" title="<?= Lang::e('shell.about.cap.tool.circle') ?>"><i class="bi bi-circle" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.tool.circle') ?></span></button>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-tool="pen" aria-pressed="false" title="<?= Lang::e('shell.about.cap.tool.pen') ?>"><i class="bi bi-pencil" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.tool.pen') ?></span></button>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-tool="text" aria-pressed="false" title="<?= Lang::e('shell.about.cap.tool.text') ?>"><i class="bi bi-fonts" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.tool.text') ?></span></button>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-tool="crop" aria-pressed="false" title="<?= Lang::e('shell.about.cap.crop.hint') ?>"><i class="bi bi-crop" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.tool.crop') ?></span></button>
          <span class="about-cap-colours" data-about-cap-colours role="group" aria-label="<?= Lang::e('shell.about.cap.colour') ?>"></span>
          <span class="about-cap-gap"></span>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-undo disabled title="<?= Lang::e('shell.about.cap.undo') ?>"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.undo') ?></span></button>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-clear disabled title="<?= Lang::e('shell.about.cap.clear') ?>"><i class="bi bi-eraser" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.clear') ?></span></button>
          <button type="button" class="about-cap-tool btn-line btn-xs-cc" data-about-cap-remove title="<?= Lang::e('shell.about.cap.remove') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i><span><?= Lang::e('shell.about.cap.remove') ?></span></button>
        </div>
        <div class="about-cap-stage" data-about-cap-stage><canvas data-about-cap-canvas data-tool="arrow" width="1" height="1" aria-label="<?= Lang::e('shell.about.cap.canvas') ?>"></canvas></div>
        <p class="about-hint" data-about-cap-ready hidden><?= Lang::e('shell.about.cap.privacy') ?></p>
        <p class="about-hint" data-about-cap-excerpt-off hidden><?= Lang::e('shell.about.cap.excerpt.off') ?></p>
      </div>
    </fieldset>
    <?php endif; ?>
    <?php if (Attachments::enabled()): ?>
    <div class="about-shots" data-about-drop>
      <label class="about-pick"><i class="bi bi-image" aria-hidden="true"></i> <?= Lang::e('shell.about.shots.add') ?>
        <input type="file" name="files[]" multiple accept="image/png,image/jpeg" data-about-files hidden></label>
      <span class="about-hint"><?= Lang::e('shell.about.shots.hint', ['n' => Attachments::MAX_FILES, 'mb' => Attachments::MAX_BYTES >> 20]) ?></span>
      <ul class="about-thumbs" data-about-thumbs></ul>
    </div>
    <?php endif; ?>
    <p class="about-status" role="status" data-about-status hidden></p>
    <p class="about-status" data-about-followed hidden><a href="/suggest" data-about-follow target="_blank" rel="noopener"><?= Lang::e('shell.about.assist.follow') ?></a></p>
    <p class="about-hint"><?= Lang::e('shell.about.privacy') ?></p>
    <div class="about-foot dlg-foot-cc">
      <button type="submit" class="btn-plot btn-sm-cc" data-about-send><?= Lang::e('shell.about.send') ?></button>
      <a href="/support" data-about-site target="_blank" rel="noopener"><?= Lang::e('shell.about.support') ?></a>
    </div>
  </form>
  <p class="about-offline" data-about-offline hidden><?= Lang::e('shell.about.offline') ?> <a href="/support" data-about-site target="_blank" rel="noopener">getcadcraft.com/support</a></p>
  </div>
</dialog>
<?php unset($__ab_id, $__ab_ver); ?>

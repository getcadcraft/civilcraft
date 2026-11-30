<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * Track RE / WALK / VP-NAME: set the status (and optionally "Waits on") of one of my own 0.8 roadmap rows (rule 28), stamped with a note.
 *   sudo -u www-data php tools/render/roadmap-status.php RE.1 done "what landed, test counts" [session] [waits-text]
 * Pattern of tools/fields/roadmap-status.php.
 */
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/public_html/core/bootstrap.php';
[$_, $key, $status, $note, $session, $waits] = $argv + [null, '', '', '', 'oltl-re_PART_3', null];
if (!in_array($status, ['planned', 'partial', 'done'], true) || !preg_match('/^(RE\.\d+|VP-NAME|WALK)$/', $key)) { fwrite(STDERR, "usage: roadmap-status.php KEY planned|partial|done \"note\" [session] [waits]\n"); exit(2); }
$it = RoadmapItems::byKey('0.8', $key);
if (!$it || $it['archived_at']) { fwrite(STDERR, "no such row $key\n"); exit(1); }
$in = ['status' => $status] + ['item_key' => $key, 'group_name' => $it['group_name'], 'title' => $it['title'], 'description' => $it['description'], 'kind' => $it['kind'],
       'apps' => $it['apps'], 'layers' => $it['layers'], 'days' => $it['days'], 'waits' => $waits !== null ? $waits : $it['waits'], 'source' => $it['source'],
       'requester' => $it['requester'], 'channel' => $it['channel'], 'artcraft' => $it['artcraft'] ? '1' : '', 'sort' => (string)$it['sort']];
$s = RoadmapItems::save(null, $in, $it['id']);
if (!$s['ok']) { fwrite(STDERR, "save failed: {$s['message']}\n"); exit(1); }
if ($note !== '') RoadmapItems::markChecked([$it['id']], $note, null, $session);
echo "$key: {$it['status']} → $status\n";

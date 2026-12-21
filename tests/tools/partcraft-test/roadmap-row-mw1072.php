<?php
// usage: php tools/partcraft-test/roadmap-row-mw1072.php <status> <reach> "<note>"   (run as root under the roadmap lock)
require '/var/www/CADCRAFT/getcadcraft.com/public_html/core/bootstrap.php';
[$_, $status, $reach, $desc] = $argv;
$it = RoadmapItems::byKey('0.16', 'MW.1072');
if (!$it) { fwrite(STDERR, "no row\n"); exit(1); }
$in = ['status' => $status, 'item_key' => $it['item_key'], 'group_name' => $it['group_name'], 'title' => $it['title'],
  'description' => $desc !== '' ? $desc : $it['description'], 'kind' => $it['kind'], 'apps' => $it['apps'], 'layers' => $it['layers'], 'days' => $it['days'],
  'waits' => $it['waits'], 'source' => $it['source'], 'source_url' => $it['source_url'], 'requester' => $it['requester'], 'channel' => $it['channel'],
  'artcraft' => $it['artcraft'] ? '1' : '', 'sort' => (string)$it['sort'], 'reach' => $reach, 'visibility' => $it['visibility']];
$r = RoadmapItems::save(null, $in, (int)$it['id']);
echo json_encode(['ok' => $r['ok'], 'message' => $r['message'] ?? '']) . "\n";
exit($r['ok'] ? 0 : 1);

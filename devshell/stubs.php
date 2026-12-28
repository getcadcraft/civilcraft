<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * stubs.php — the few getcadcraft.com helpers an app's ui.inc / settings.inc and the shared settings dialog call,
 * for the standalone dev shell (docs/DEVSHELL.md). Reads devshell/app.json (written by pack.php): the app's catalog
 * entry, its pinned libraries, the other apps' names. Nothing here touches a database or the network.
 *
 * Only defined when the real site is not loaded, so the same ui.inc runs in both places.
 */

declare(strict_types=1);

const DEVSHELL = true;
if (!defined('CC_PUBLIC')) define('CC_PUBLIC', __DIR__ . '/site');

function devshell_app(): array
{
    static $a = null;
    if ($a === null) {
        $a = json_decode((string)@file_get_contents(__DIR__ . '/app.json'), true);
        if (!is_array($a)) { fwrite(STDERR, "devshell: app.json is missing or broken (run pack.php again)\n"); exit(1); }
    }
    return $a;
}

if (!function_exists('e')) {
    function e(string|int|float|null $s): string { return htmlspecialchars((string)($s ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
    function tm(string $name): string { return e($name); }
    function json_embed(mixed $data): string
    {
        return (string)json_encode($data, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES);
    }
    function url(string $path = '/'): string { return $path; }
    function asset(string $path): string { return '/' . ltrim($path, '/'); }
    function current_path(): string { return '/'; }
    function space_preference(): ?string { return null; }
    function can_lab(): bool { return true; }
    function is_admin(): bool { return false; }
}
if (!function_exists('slugify')) {
    /** The site's slugify() (help headings → anchors); keep in step with core/functions/helpers.php. */
    function slugify(string $s): string
    {
        $s = strtolower(trim($s));
        $s = preg_replace('/[^a-z0-9]+/', '-', $s) ?? '';
        return trim(substr($s, 0, 120), '-');
    }
}
// Screenshot mode (helpers.php, 2026-11-08) is a /lab-only staff tool: a packed edition is never in it. header.inc, app-bar.inc, app-settings.inc and app-about.inc call these.
if (!function_exists('shot_mode')) {
    function shot_mode(): bool { return false; }
}
if (!function_exists('shot_version')) {
    function shot_version(): string { return '0.9'; }
}

// FX.901: what app-about.inc calls. A packed page has no session, no form guard and no attachments: the dialog then links to the site (app-about.js, data-site).
if (!function_exists('csrf_field')) { function csrf_field(): string { return ''; } }
if (!function_exists('honeypot_field')) { function honeypot_field(): string { return ''; } }
if (!class_exists('Attachments')) { final class Attachments { public const MAX_FILES = 3; public const MAX_BYTES = 52428800; public static function enabled(): bool { return false; } } }
if (!class_exists('RevitShare')) { final class RevitShare { public static function configured(): bool { return false; } public static function maxMb(): int { return 500; } } }
if (!class_exists('Auth')) { final class Auth { public static function displayName(array $m): string { return (string)($m['name'] ?? ''); } } }

if (!class_exists('Catalog')) {
    final class Catalog
    {
        public const TRADEMARKS = ['CadCraft'];   // as the site's Catalog (app-splash.inc)
        /** The app this shell runs, or one of the other apps (name only: they are not in this repo). */
        public static function app(string $slug): ?array
        {
            $d = devshell_app();
            if ($slug === $d['app']['slug']) return $d['app'];
            if (isset($d['mount_rows'][$slug])) return $d['mount_rows'][$slug];   // an app SuperCad Studio hosts (edition-super.php)
            return isset($d['others'][$slug]) ? ['slug' => $slug, 'name' => $d['others'][$slug], 'open_in' => []] : null;
        }
        /** As the site's Catalog::anyApp (Help::compileApp): here the same lookup as app(), the apps not in this repo are name-only rows. */
        public static function anyApp(string $slug): ?array
        {
            return self::app($slug);
        }
        /** Only this app runs here; links to other apps are never shown. */
        public static function openIn(array $app, string $area): bool
        {
            return $app['slug'] === devshell_app()['app']['slug'];
        }
        public static function areas(): array { return []; }
    }
}

if (!class_exists('RoadmapCatalog')) {
    /** Only what the shell components call (app-settings.inc's Library link, owner 2026-11-22): the site's keyForSlug, same keys. Closing 0.11 (FX.458). */
    final class RoadmapCatalog
    {
        public const APPS = ['cad' => 1, 'bim' => 1, 'model' => 1, 'markup' => 1, 'takeoff' => 1, 'civil' => 1, 'detail' => 1, 'part' => 1, 'studio' => 1, 'super' => 1];
        public static function keyForSlug(string $slug): ?string
        {
            $k = preg_replace('/craft$/', '', $slug);
            return is_string($k) && $k !== $slug && isset(self::APPS[$k]) ? $k : null;
        }
    }
}

if (!class_exists('AppBuilds')) {
    final class AppBuilds
    {
        public const PANEL_FEATURES = ['move', 'window'];
        public const PANELS_SCRIPT = '/assets/js/app-panels.js';

        public static function panels(array $build): array
        {
            $want = $build['manifest']['panels'] ?? [];
            return is_array($want) ? array_values(array_intersect(self::PANEL_FEATURES, $want)) : [];
        }
        /** Phones and fold phones (0.5 track PH), as the site's AppBuilds::phone. */
        public const PHONE_SCRIPT = '/assets/js/app-phone.js';
        public static function phone(array $build): ?array
        {
            $p = $build['manifest']['phone'] ?? null;
            if ($p === true) return [];
            if (!is_array($p)) return null;
            $out = [];
            foreach (['stage', 'toolbar', 'options', 'hint', 'keep', 'sheets'] as $k) if (isset($p[$k]) && is_string($p[$k]) && strlen($p[$k]) <= 400) $out[$k] = $p[$k];
            return $out;
        }
        /** Menus, keys and mouse (0.5 track IP), as the site's AppBuilds::input / wideSettings. */
        public const INPUT_SCRIPT = '/assets/js/app-input-ui.js';
        public const INPUT_ENGINE = '/assets/js/app-input.js';
        public const INPUT_CSS = '/assets/css/app-input.css';
        public static function input(array $build): ?string
        {
            $f = $build['manifest']['input'] ?? null;
            if (!is_string($f) || !preg_match('/^input-[a-z0-9-]+\.js$/', $f) || !is_file(($build['dir'] ?? '') . '/' . $f)) return null;
            return $build['url'] . $f;
        }
        public static function wideSettings(array $build): bool
        {
            $v = (string)($build['version'] ?? '');
            return !empty($build['is_dev']) || (preg_match('/^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/', $v) === 1 && version_compare($v, '0.5', '>='));
        }
        /** The shared property grid (0.7 PANEL-COMPACT item 4), as the site's AppBuilds::propgrid: a build opts in with manifest "propgrid": true. */
        public const PROPGRID_SCRIPT = '/assets/js/app-propgrid.js';
        public const PROPGRID_CSS = '/assets/css/app-propgrid.css';
        public static function propgrid(array $build): bool { return ($build['manifest']['propgrid'] ?? false) === true; }
        /** Hardware specs from the six apps without lib/compute (0.7 HW.2), as the site's AppBuilds::hardware. */
        public const HARDWARE_SCRIPT = '/assets/js/app-hardware.js';
        public static function hardware(array $build): bool { return ($build['manifest']['hardware'] ?? false) === true; }
        /** FX.43: Problems and the node editor, as the site's AppBuilds::problems / nodes (manifest keys; the site's page prints the Problems tag, the adapter imports the node editor on first use). */
        public const PROBLEMS_SCRIPT = '/assets/js/app-problems.js';
        public const PROBLEMS_MODULES = ['/assets/js/problems.js', '/assets/js/problems-pdf.js', '/assets/js/app-problems.js', '/assets/js/app-workspace-popout.js', '/assets/js/app-windows.js'];
        public const PROBLEMS_CSS = '/assets/css/app-problems.css';
        public static function problems(array $build): bool { return ($build['manifest']['problems'] ?? false) === true; }
        public const NODES_SCRIPT = '/assets/js/app-nodes.js';
        public const NODES_CSS = '/assets/css/app-nodes.css';
        public static function nodes(array $build): bool { return ($build['manifest']['nodes'] ?? false) === true; }
        /** Input devices (0.8 Track ID), as the site's AppBuilds::devices: a build opts in with manifest "devices": true. */
        public const DEVICES_SCRIPT = '/assets/js/app-devices-ui.js';
        public static function devices(array $build): bool { return ($build['manifest']['devices'] ?? false) === true; }
        /** Round 2 shell_PART_2: calc, reasons, totals, lessons, as the site's AppBuilds::extras / extraScript. */
        public const EXTRA_KEYS = ['calc', 'reasons', 'totals', 'lessons', 'ai-suggest', 'ai-activity', 'ai-ask', 'access', 'fields', 'engines', 'docinfo'];   // not 'teamwork': it talks to the site's /api/v1/team (FX.43)
        public const EXTRA_CSS = '/assets/css/app-tools.css';
        public static function extras(array $build): array { return array_values(array_filter(self::EXTRA_KEYS, fn($k) => ($build['manifest'][$k] ?? false) === true)); }
        public static function extraScript(string $key): string { return '/assets/js/app-' . $key . '.js'; }
        /** Workspace layouts (0.7 WS.6), as the site's AppBuilds::workspaces / workspaceAdapter / hasWorkspaces / workspaceConfig. */
        public const WORKSPACE_BUILTINS = ['docked', 'toolbox', 'autorev', 'duncan', 'vector', 'sketch', 'rhino', 'pro-cad1', 'pro-cad2', 'pro-cad3', 'pro-cad4', 'simple', 'rail', 'focus', 'three-d'];   // keep equal to AppBuilds::WORKSPACE_BUILTINS (it was left at two, so every browser edition and Studio showed the other layouts as "not in <app> yet")
        public const WORKSPACE_MODULES = ['/assets/js/app-workspace.js', '/assets/js/app-workspace-format.js', '/assets/js/app-workspace-popout.js', '/assets/js/app-windows.js', '/assets/js/app-workspace-input.js', '/assets/js/app-workspace-extras.js', '/assets/js/app-workspace-icons.js', '/assets/js/app-workspace-vector.js', '/assets/js/app-workspace-arrange.js', '/assets/js/app-state.js', '/assets/js/app-workspace-blocks.js', '/assets/js/app-workspace-overflow.js', '/assets/js/app-workspace-tools.js', '/assets/js/app-workspace-edit.js', '/assets/js/app-cmdline.js', '/assets/js/i18n.js', '/assets/js/app-launch.js'];
        public const WORKSPACE_BLOCK_MODULES = ['/assets/js/app-dock.js', '/assets/js/app-block-core.js', '/assets/js/app-block-index.js', '/assets/js/app-block-titlebar.js', '/assets/js/app-block-craft.js', '/assets/js/app-block-commandline.js', '/assets/js/app-block-viewoverlays.js', '/assets/js/app-block-ribbonx.js', '/assets/js/app-block-statusx.js', '/assets/js/app-block-modeltabs.js', '/assets/js/app-block-tone.js', '/assets/js/app-block-theme.js', '/assets/js/app-block-density.js', '/assets/js/app-block-labels.js', '/assets/js/app-block-menuset-drafting.js'];   // 0.11: keep equal to AppBuilds::WORKSPACE_BLOCK_MODULES (the site lists them behind WORKSPACE_BLOCK_FILES; a packed page always carries them)
        public const WORKSPACE_BLOCK_CSS = ['/assets/css/app-block.css', '/assets/css/app-dock.css'];
        public static function workspaces(array $build): array
        {
            $w = $build['manifest']['workspaces'] ?? [];
            if (is_array($w) && isset($w['layouts'])) $w = $w['layouts'];
            return is_array($w) ? array_values(array_intersect(self::WORKSPACE_BUILTINS, $w)) : [];
        }
        public static function workspaceAdapter(array $build): ?string
        {
            $f = $build['manifest']['workspaces']['adapter'] ?? null;
            return is_string($f) && preg_match('/^workspace-[a-z0-9-]+\.js$/', $f) && is_file(($build['dir'] ?? '') . '/' . $f) ? $f : null;
        }
        public static function hasWorkspaces(array $build): bool { return (bool)self::workspaces($build) || self::workspaceAdapter($build) !== null; }
        /** The built-in layouts' text from the shell's copy (site/assets/workspaces); add-ons of the build from its workspace/index.json. */
        public static function workspaceConfig(array $build, array $app): array
        {
            $builtins = [];
            foreach (self::workspaces($build) as $id) { $f = CC_PUBLIC . '/assets/workspaces/' . $id . '.ccworkspace.json'; if (is_file($f) && filesize($f) <= 65536) $builtins[$id] = (string)file_get_contents($f); }
            $addons = [];
            $ix = json_decode((string)@file_get_contents(($build['dir'] ?? '') . '/workspace/index.json'), true);
            if (is_array($ix) && ($ix['format'] ?? '') === 'cadcraft-workspace-addons' && ($ix['version'] ?? null) === 1 && is_array($ix['addons'] ?? null)) {
                foreach (array_slice($ix['addons'], 0, 50) as $p) {
                    $file = (string)($p['file'] ?? '');
                    $path = $build['dir'] . '/workspace/' . $file;
                    if (!preg_match('/^[a-z0-9][a-z0-9.-]{0,80}\.ccworkspace\.json$/', $file) || !is_file($path) || filesize($path) > 65536) continue;
                    $addons[] = ['id' => (string)($p['id'] ?? ''), 'file' => $file, 'name' => (string)($p['name'] ?? ''), 'text' => (string)file_get_contents($path)];
                }
            }
            return ['app' => $app['slug'], 'appName' => $app['name'], 'layouts' => array_keys($builtins), 'builtins' => (object)$builtins, 'addons' => $addons];
        }
        /** Another app's build is never here (an "Edit in <app>" handoff stays hidden). */
        public static function resolve(string $slug, string $area, ?string $version = null): ?array
        {
            // SuperCad Studio's browser edition stages the apps it hosts in <stage>/mounts/<slug> (devshell/edition-super.php)
            $ver = devshell_app()['mounts'][$slug] ?? null;
            $dir = __DIR__ . '/../mounts/' . $slug;
            if ($ver === null || !is_dir($dir) || !preg_match('/^[a-z0-9-]+$/', $slug)) return null;
            $m = json_decode((string)@file_get_contents("$dir/manifest.json"), true);
            return [
                'slug' => $slug, 'version' => $ver, 'label' => $ver, 'dir' => (string)realpath($dir), 'url' => '/assets/apps/' . $slug . '/' . $ver . '/',
                'is_dev' => false, 'is_current' => true, 'current' => $ver, 'manifest' => is_array($m) ? $m : [], 'release' => null,
            ];
        }
        public static function versions(string $slug): array { return []; }
        public static function hasDev(string $slug): bool { return false; }
    }
}

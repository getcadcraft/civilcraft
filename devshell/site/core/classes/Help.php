<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * Help — the app help system (docs/HELP-SPEC.md). One Markdown source per topic, compiled once
 * to safe HTML and read three ways: the in-app help panel (help/help.js inside the build, so it
 * works offline and ships with desktop builds), the site (/tutorials/<app>/<topic>), and tests.
 *
 *   assets/apps/<slug>/<build>/help/*.md   one topic per file (front matter + the Markdown subset)
 *   assets/apps/<slug>/<build>/help/help.js compiled: `export default {…}` — never edited by hand
 *   assets/help/common/*.md                the shared "basics", compiled into every app's help.js
 *
 * compile() is the only parser. The HTML it writes carries the reader-dependent parts as data:
 *   variant blocks  <div class="hv" data-v="os:mac;browser:safari">…   (shown by help-panel.js / help-page.js)
 *   picks           <span class="hp"><span class="hpv" data-v="os:mac">…</span>…</span>
 *   keys            <kbd class="hk"><span class="k-mac">⇧⌘S</span><span class="k-pc">Ctrl+Shift+S</span></kbd>
 *   links           <a href="/tutorials/<app>/<slug>" data-topic="<scope>/<slug>">
 * Text is escaped before any markup is added, so a topic cannot inject HTML.
 */

declare(strict_types=1);

final class Help
{
    public const COMMON = 'basics';   // the shared collection: /tutorials/basics/<slug>

    public const SECTIONS = [
        'start'     => 'Getting started',
        'tasks'     => 'Walkthroughs',
        'switching' => 'Coming from other software',
        'reference' => 'Reference',
        'trouble'   => 'Troubleshooting and limits',
    ];

    /** Variant dimensions → tokens → label. */
    public const VARIANTS = [
        'os'      => ['mac' => 'Mac', 'windows' => 'Windows', 'linux' => 'Linux'],
        'browser' => ['chromium' => 'Chrome or Edge', 'brave' => 'Brave', 'firefox' => 'Firefox', 'safari' => 'Safari'],
        'shell'   => ['web' => 'In the browser', 'desktop' => 'Desktop app'],
        'net'     => ['online' => 'Online', 'offline' => 'Offline'],
        'input'   => ['mouse' => 'Mouse', 'touch' => 'Touch'],
    ];

    public const CALLOUTS = ['tip' => 'Tip', 'note' => 'Note', 'warning' => 'Warning'];

    /** Never in a title, summary, heading, keyword or table header (the trademark rule in the site docs). */
    public const TRADEMARKS = ['AutoCAD', 'Revit', 'Civil 3D', 'SketchUp', 'Bluebeam', 'PlanSwift', 'Tekla',
        'SolidWorks', 'Navisworks', 'Inventor', 'Autodesk', 'Trimble', 'Excel', 'Acrobat', 'ArcGIS', 'Esri', 'QGIS'];

    /** Minimum topics each app ships (missing = warning, not an error). */
    public const REQUIRED = ['getting-started', 'workspace', 'files', 'coming-from', 'keyboard', 'troubleshooting', 'not-built-yet'];

    private const NAMED_KEYS = [
        // name => [pc, mac]
        'mod' => ['Ctrl', '⌘'], 'ctrl' => ['Ctrl', '⌃'], 'shift' => ['Shift', '⇧'], 'alt' => ['Alt', '⌥'],
        'enter' => ['Enter', 'Return'], 'esc' => ['Esc', 'Esc'], 'tab' => ['Tab', 'Tab'], 'space' => ['Space', 'Space'],
        'backspace' => ['Backspace', 'Delete'], 'delete' => ['Delete', 'fn Delete'],
        'up' => ['↑', '↑'], 'down' => ['↓', '↓'], 'left' => ['←', '←'], 'right' => ['→', '→'],
        'pageup' => ['Page Up', 'fn ↑'], 'pagedown' => ['Page Down', 'fn ↓'], 'home' => ['Home', 'fn ←'], 'end' => ['End', 'fn →'],
        'plus' => ['+', '+'], 'minus' => ['−', '−'],
    ];
    private const MAC_MODS = ['ctrl' => 0, 'alt' => 1, 'shift' => 2, 'mod' => 3];   // Apple's order: ⌃⌥⇧⌘
    private const SPOKEN = ['⌘' => 'Command', '⌃' => 'Control', '⌥' => 'Option', '⇧' => 'Shift'];

    // ------------------------------------------------------------------ locations

    public static function sourceDir(string $slug, string $build = 'dev'): ?string
    {
        $root = AppBuilds::root($slug);
        return $root ? "$root/$build/help" : null;
    }

    public static function commonDir(): string
    {
        return CC_PUBLIC . '/assets/help/common';
    }

    // ------------------------------------------------------------------ compile

    /**
     * Compile one app's help (its topics + the shared basics) from a help folder.
     * @return array{data: array, errors: string[], warnings: string[]}
     */
    public static function compileApp(string $slug, string $helpDir): array
    {
        $app = Catalog::anyApp($slug);
        $errors = $warnings = [];
        if (!$app) return ['data' => [], 'errors' => ["Unknown app $slug."], 'warnings' => []];

        $own = self::readTopics($helpDir, $slug, $errors);
        $common = self::readTopics(self::commonDir(), self::COMMON, $errors);
        foreach (array_keys($own) as $s) {
            if (isset($common[$s])) $errors[] = "$slug/$s.md: the slug \"$s\" is taken by a shared topic.";
        }
        foreach (self::REQUIRED as $r) {
            if (!isset($own[$r])) $warnings[] = "$slug: missing the required topic $r.md.";
        }
        $index = [$slug => array_keys($own), self::COMMON => array_keys($common)];
        $topics = [];
        foreach ([$slug => $own, self::COMMON => $common] as $scope => $set) {
            foreach ($set as $s => $raw) {
                $topics[] = self::compileTopic($raw, $scope, $slug, $index, $errors);
            }
        }
        usort($topics, [self::class, 'topicOrder']);

        return [
            'data' => [
                'format'   => 'cadcraft-help',
                'version'  => 1,
                'app'      => $slug,
                'name'     => $app['name'],
                'common'   => self::COMMON,
                'sections' => self::SECTIONS,
                'variants' => self::VARIANTS,
                'topics'   => $topics,
            ],
            'errors'   => $errors,
            'warnings' => $warnings,
        ];
    }

    /** Compile just the shared basics (the site's /tutorials/basics). */
    public static function compileCommon(): array
    {
        $errors = [];
        $common = self::readTopics(self::commonDir(), self::COMMON, $errors);
        $index = [self::COMMON => array_keys($common)];
        $topics = [];
        foreach ($common as $raw) $topics[] = self::compileTopic($raw, self::COMMON, null, $index, $errors);
        usort($topics, [self::class, 'topicOrder']);
        return ['data' => ['app' => self::COMMON, 'name' => 'Basics', 'sections' => self::SECTIONS, 'topics' => $topics], 'errors' => $errors, 'warnings' => []];
    }

    /** The module text for help/help.js. */
    public static function moduleText(array $data): string
    {
        $json = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_THROW_ON_ERROR);
        return "// Compiled by bin/build-help.php from help/*.md and assets/help/common/*.md. Do not edit.\n"
            . "export default " . $json . ";\n";
    }

    /** Topics' bodies are packed into chunk files of about this many bytes of HTML (PERF.60). */
    public const LEAN_CHUNK_BYTES = 160000;

    /**
     * PERF.60: one compiled module as a small index plus files read on demand, so F1 does not parse 2 MB. $data is what compileApp() or
     * HelpLocales::compile() returned for locale $loc ('en' for English). Returns [file name => text] for the folder help.js is in:
     *   help.<loc>.js          the index: the module without each topic's html and text; lean = 1, and each topic's `c` is the chunk its html is in
     *   help.<loc>.c<N>.js     {"<scope>/<slug>": html, …}, topics in index order, about LEAN_CHUNK_BYTES each
     *   help.<loc>.search.js   {"<scope>/<slug>": plain text}, read when the person first searches
     * assets/js/help-panel.js reads both this and the whole module (help.js, the site's source), so a build with the old files still works.
     */
    public static function leanFiles(array $data, string $loc): array
    {
        $flags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_THROW_ON_ERROR;
        $head = "// Compiled by bin/build-help.php from help/*.md and assets/help/common/*.md. Do not edit.\n";
        $files = []; $chunk = []; $size = 0; $n = 0; $search = [];
        $flush = static function () use (&$files, &$chunk, &$size, &$n, $loc, $head, $flags): void {
            if (!$chunk) return;
            $files["help.$loc.c$n.js"] = $head . 'export default ' . json_encode((object)$chunk, $flags) . ";\n";
            $chunk = []; $size = 0;
        };
        $topics = [];
        foreach ($data['topics'] as $t) {
            $html = (string)($t['html'] ?? '');
            $key = $t['scope'] . '/' . $t['slug'];
            if ($chunk && $size + strlen($html) > self::LEAN_CHUNK_BYTES) $flush();
            if (!$chunk) $n++;
            $chunk[$key] = $html; $size += strlen($html);
            $search[$key] = (string)($t['text'] ?? '');
            unset($t['html'], $t['text']);
            $t['c'] = $n;
            $topics[] = $t;
        }
        $flush();
        $data['topics'] = $topics;
        $data['lean'] = 1;
        $files["help.$loc.search.js"] = $head . 'export default ' . json_encode((object)$search, $flags) . ";\n";
        $files["help.$loc.js"] = $head . 'export default ' . json_encode($data, $flags) . ";\n";
        return $files;
    }

    /** Write leanFiles() beside help.js (only files whose text changed) and remove this locale's chunk files that are no longer made. Returns how many were written. */
    public static function writeLean(string $dir, array $data, string $loc): int
    {
        $files = self::leanFiles($data, $loc);
        $wrote = 0;
        foreach ($files as $name => $text) {
            $f = "$dir/$name";
            if (@file_get_contents($f) === $text) continue;
            $tmp = "$f.tmp";
            if (file_put_contents($tmp, $text) === false || !rename($tmp, $f)) throw new RuntimeException("cannot write $f");
            $wrote++;
        }
        foreach (glob("$dir/help.$loc.c*.js") ?: [] as $f) if (!isset($files[basename($f)]) && preg_match('/\.c\d+\.js$/', $f)) @unlink($f);
        return $wrote;
    }

    /** Read a compiled help.js back (the site reads the build's compiled help). */
    public static function readModule(string $file): ?array
    {
        $t = @file_get_contents($file);
        if ($t === false) return null;
        $p = strpos($t, 'export default ');
        if ($p === false) return null;
        $json = rtrim(substr($t, $p + 15), " ;\n\r\t");
        $d = json_decode($json, true);
        return is_array($d) && ($d['format'] ?? '') === 'cadcraft-help' ? $d : null;
    }

    private static function topicOrder(array $a, array $b): int
    {
        $sec = array_flip(array_keys(self::SECTIONS));
        return [$a['scope'] === self::COMMON ? 1 : 0, $sec[$a['section']] ?? 9, $a['order'], $a['title']]
           <=> [$b['scope'] === self::COMMON ? 1 : 0, $sec[$b['section']] ?? 9, $b['order'], $b['title']];
    }

    /** @return array<string, array{slug, file, meta, body, line}> */
    private static function readTopics(string $dir, string $scope, array &$errors): array
    {
        $out = [];
        if (!is_dir($dir)) return $out;
        $files = glob($dir . '/*.md') ?: [];
        sort($files);
        foreach ($files as $f) {
            $slug = basename($f, '.md');
            $where = "$scope/$slug.md";
            if (!preg_match('/^[a-z0-9]+(-[a-z0-9]+)*$/', $slug)) { $errors[] = "$where: file names are lowercase words joined by hyphens."; continue; }
            $text = str_replace(["\r\n", "\r"], "\n", (string)file_get_contents($f));
            if (!preg_match('/^---\n(.*?)\n---\n(.*)$/s', $text, $m)) { $errors[] = "$where: starts without a --- front matter block."; continue; }
            $meta = [];
            foreach (explode("\n", $m[1]) as $i => $line) {
                if (trim($line) === '') continue;
                if (!preg_match('/^([a-z]+):\s*(.*)$/', $line, $kv)) { $errors[] = "$where:" . ($i + 2) . ": front matter lines are key: value."; continue; }
                $meta[$kv[1]] = trim($kv[2]);
            }
            $out[$slug] = ['slug' => $slug, 'where' => $where, 'meta' => $meta, 'body' => $m[2],
                           'line' => substr_count($m[1], "\n") + 3];
        }
        return $out;
    }

    private static function compileTopic(array $raw, string $scope, ?string $app, array $index, array &$errors): array
    {
        $w = $raw['where'];
        $meta = $raw['meta'];
        foreach (['title', 'summary', 'section', 'order'] as $k) {
            if (($meta[$k] ?? '') === '') $errors[] = "$w: front matter needs $k.";
        }
        foreach (array_diff(array_keys($meta), ['title', 'summary', 'section', 'order', 'keywords']) as $k) {
            $errors[] = "$w: unknown front matter key $k.";
        }
        $section = $meta['section'] ?? '';
        if ($section !== '' && !isset(self::SECTIONS[$section])) $errors[] = "$w: section must be one of " . implode(', ', array_keys(self::SECTIONS)) . '.';
        if (isset($meta['order']) && !preg_match('/^\d{1,4}$/', $meta['order'])) $errors[] = "$w: order is a whole number.";
        foreach (['title', 'summary', 'keywords'] as $k) self::lintPlain($meta[$k] ?? '', "$w $k", $errors);

        $ctx = ['where' => $w, 'scope' => $scope, 'app' => $app, 'index' => $index, 'line' => $raw['line'], 'headings' => []];
        $html = self::renderBody($raw['body'], $ctx, $errors);

        return [
            'slug'     => $raw['slug'],
            'scope'    => $scope,
            'title'    => $meta['title'] ?? $raw['slug'],
            'summary'  => $meta['summary'] ?? '',
            'section'  => isset(self::SECTIONS[$section]) ? $section : 'reference',
            'order'    => (int)($meta['order'] ?? 0),
            'keywords' => array_values(array_filter(array_map('trim', explode(',', $meta['keywords'] ?? '')))),
            'headings' => $ctx['headings'],
            'html'     => $html,
            'text'     => self::plainText($html),
        ];
    }

    /** Titles, summaries, keywords, headings, table headers: no trademarks, no "crafts". */
    private static function lintPlain(string $s, string $where, array &$errors): void
    {
        foreach (self::TRADEMARKS as $tm) {
            if (stripos($s, $tm) !== false) $errors[] = "$where: \"$tm\" may appear in body text only (trademark rule).";
        }
        self::lintCopy($s, $where, $errors);
    }

    private static function lintCopy(string $s, string $where, array &$errors): void
    {
        if (preg_match('/\bcrafts\b/i', $s)) $errors[] = "$where: never \"crafts\" for the apps; say \"apps\".";
        if (str_contains($s, '→')) $errors[] = "$where: no \"→\" in copy; write \"then\".";
    }

    // ------------------------------------------------------------------ blocks

    private static function renderBody(string $body, array &$ctx, array &$errors): string
    {
        $lines = explode("\n", $body);
        $out = [];
        $stack = [];          // open directives
        $para = [];
        $list = null;         // ['type' => ul|ol, 'items' => [[text, children[]]], 'sub' => ?]
        $n = count($lines);

        $flushPara = function () use (&$para, &$out, &$ctx, &$errors) {
            if ($para) { $out[] = '<p>' . self::inline(implode(' ', $para), $ctx, $errors) . '</p>'; $para = []; }
        };
        $flushList = function () use (&$list, &$out, &$ctx, &$errors) {
            if ($list) { $out[] = self::renderList($list, $ctx, $errors); $list = null; }
        };

        for ($i = 0; $i < $n; $i++) {
            $line = rtrim($lines[$i]);
            $ctx['lineNo'] = $ctx['line'] + $i;
            $at = $ctx['where'] . ':' . $ctx['lineNo'];

            // Fenced code.
            if (preg_match('/^```/', $line)) {
                $flushPara(); $flushList();
                $code = [];
                for ($i++; $i < $n && !preg_match('/^```\s*$/', rtrim($lines[$i])); $i++) $code[] = $lines[$i];
                if ($i >= $n) $errors[] = "$at: code block never closed.";
                $out[] = '<pre class="hcode"><code>' . e(implode("\n", $code)) . '</code></pre>';
                continue;
            }
            // Directive close.
            if ($line === ':::') {
                $flushPara(); $flushList();
                if (!$stack) { $errors[] = "$at: ::: closes nothing."; continue; }
                $out[] = array_pop($stack);
                continue;
            }
            // Directive open.
            if (preg_match('/^:::\s*([a-z][a-z ]*)$/', $line, $m)) {
                $flushPara(); $flushList();
                $tokens = preg_split('/\s+/', trim($m[1]));
                if (count($tokens) === 1 && isset(self::CALLOUTS[$tokens[0]])) {
                    $out[] = '<aside class="hc hc-' . $tokens[0] . '"><p class="hc-label">' . self::CALLOUTS[$tokens[0]] . '</p>';
                    $stack[] = '</aside>';
                    continue;
                }
                [$spec, $label, $bad] = self::variantSpec($tokens);
                if ($bad) $errors[] = "$at: unknown variant or callout \"" . implode(' ', $bad) . '".';
                $out[] = '<div class="hv" data-v="' . e($spec) . '"><p class="hv-label">' . e($label) . '</p>';
                $stack[] = '</div>';
                continue;
            }
            if (str_starts_with($line, ':::')) { $errors[] = "$at: a directive line is ::: then lowercase tokens."; continue; }

            // Blank.
            if (trim($line) === '') { $flushPara(); $flushList(); continue; }

            // Screenshot: ![what it shows](file.webp) alone on a line; the file lives in assets/help/img/<scope>/.
            if (preg_match('/^!\[([^\]]+)\]\(([a-z0-9][a-z0-9-]*\.(?:webp|png|jpg))\)$/', $line, $m)) {
                $flushPara(); $flushList();
                $rel = '/assets/help/img/' . self::imgFolder((string)$ctx['scope']) . '/' . $m[2];
                $size = @getimagesize(CC_PUBLIC . $rel);
                if (!$size) { $errors[] = "$at: screenshot $rel does not exist."; continue; }
                self::lintCopy($m[1], "$at screenshot", $errors);
                $out[] = '<figure class="hfig"><img src="' . e($rel) . '?v=' . (int)@filemtime(CC_PUBLIC . $rel) . '" alt="' . e($m[1]) . '" width="' . (int)$size[0]
                       . '" height="' . (int)$size[1] . '" loading="lazy" decoding="async"><figcaption>' . e($m[1]) . '</figcaption></figure>';
                continue;
            }

            // Headings.
            if (preg_match('/^(#{1,6})\s+(.+)$/', $line, $m)) {
                $flushPara(); $flushList();
                $lvl = strlen($m[1]);
                if ($lvl < 2 || $lvl > 3) { $errors[] = "$at: use ## or ### (the title is the page heading)."; $lvl = max(2, min(3, $lvl)); }
                $text = trim($m[2]);
                self::lintPlain($text, "$at heading", $errors);
                $id = slugify($text) ?: 'section';
                $base = $id; $k = 2;
                while (in_array($id, array_column($ctx['headings'], 'id'), true)) $id = $base . '-' . $k++;
                $ctx['headings'][] = ['id' => $id, 'text' => $text, 'level' => $lvl];
                $out[] = "<h$lvl id=\"" . e($id) . '">' . self::inline($text, $ctx, $errors) . "</h$lvl>";
                continue;
            }
            // Rule.
            if (preg_match('/^-{3,}$/', $line)) { $flushPara(); $flushList(); $out[] = '<hr>'; continue; }

            // Table: a pipe row followed by a separator row.
            if (str_starts_with(ltrim($line), '|') && $i + 1 < $n && preg_match('/^\s*\|?\s*:?-{2,}/', $lines[$i + 1])) {
                $flushPara(); $flushList();
                $rows = [];
                for (; $i < $n && str_starts_with(ltrim($lines[$i]), '|'); $i++) $rows[] = rtrim($lines[$i]);
                $i--;
                $out[] = self::renderTable($rows, $ctx, $errors);
                continue;
            }

            // Lists (top level, or nested 3+ spaces).
            if (preg_match('/^( {0,2})([-*]|\d{1,3}\.)\s+(.*)$/', $line, $m)) {
                $flushPara();
                $type = ctype_digit($m[2][0]) ? 'ol' : 'ul';
                if ($list && $list['type'] !== $type) $flushList();
                $list ??= ['type' => $type, 'items' => []];
                $list['items'][] = ['text' => [$m[3]], 'sub' => null];
                continue;
            }
            if ($list && preg_match('/^ {3,}([-*]|\d{1,3}\.)\s+(.*)$/', $line, $m)) {
                $type = ctype_digit($m[1][0]) ? 'ol' : 'ul';
                $last = &$list['items'][count($list['items']) - 1];
                $last['sub'] ??= ['type' => $type, 'items' => []];
                $last['sub']['items'][] = ['text' => [$m[2]], 'sub' => null];
                unset($last);
                continue;
            }
            if ($list && preg_match('/^ {2,}\S/', $line)) {
                // Continuation of the last item (or of its last sub-item).
                $last = &$list['items'][count($list['items']) - 1];
                if ($last['sub'] && preg_match('/^ {5,}/', $line)) $last['sub']['items'][count($last['sub']['items']) - 1]['text'][] = trim($line);
                else $last['text'][] = trim($line);
                unset($last);
                continue;
            }
            $flushList();
            if (str_starts_with($line, '>')) { $errors[] = "$at: use :::note / :::tip instead of > quotes."; }
            $para[] = trim($line);
        }
        $flushPara(); $flushList();
        if ($stack) $errors[] = $ctx['where'] . ': ' . count($stack) . ' ::: block(s) never closed.';
        while ($stack) $out[] = array_pop($stack);
        return implode("\n", $out);
    }

    /** @return array{0: string, 1: string, 2: string[]} spec "os:mac,windows;browser:safari", label, unknown tokens */
    private static function variantSpec(array $tokens): array
    {
        $by = [];
        $bad = [];
        foreach ($tokens as $t) {
            $hit = false;
            foreach (self::VARIANTS as $dim => $opts) {
                if (isset($opts[$t])) { $by[$dim][] = $t; $hit = true; break; }
            }
            if (!$hit) $bad[] = $t;
        }
        $spec = $labels = [];
        foreach (self::VARIANTS as $dim => $opts) {
            if (empty($by[$dim])) continue;
            $spec[] = $dim . ':' . implode(',', $by[$dim]);
            $labels[] = implode(' or ', array_map(static fn($t) => $opts[$t], $by[$dim]));
        }
        return [implode(';', $spec), implode(', ', $labels), $bad];
    }

    private static function renderList(array $list, array &$ctx, array &$errors): string
    {
        $h = '<' . $list['type'] . '>';
        foreach ($list['items'] as $it) {
            $h .= '<li>' . self::inline(implode(' ', $it['text']), $ctx, $errors);
            if ($it['sub']) $h .= self::renderList($it['sub'], $ctx, $errors);
            $h .= '</li>';
        }
        return $h . '</' . $list['type'] . '>';
    }

    private static function renderTable(array $rows, array &$ctx, array &$errors): string
    {
        $split = static function (string $row): array {
            $row = trim($row);
            $row = preg_replace('/^\||\|$/', '', $row);
            $cells = preg_split('/(?<!\\\\)\|/', $row);
            return array_map(static fn($c) => str_replace('\|', '|', trim($c)), $cells);
        };
        $head = $split($rows[0]);
        foreach ($head as $c) self::lintPlain($c, $ctx['where'] . ' table header', $errors);
        $h = '<div class="ht-wrap"><table class="ht"><thead><tr>';
        foreach ($head as $c) $h .= '<th scope="col">' . self::inline($c, $ctx, $errors) . '</th>';
        $h .= '</tr></thead><tbody>';
        foreach (array_slice($rows, 2) as $r) {
            $cells = $split($r);
            $h .= '<tr>';
            foreach ($head as $k => $_) $h .= '<td>' . self::inline($cells[$k] ?? '', $ctx, $errors) . '</td>';
            $h .= '</tr>';
        }
        return $h . '</tbody></table></div>';
    }

    // ------------------------------------------------------------------ inline

    private static function inline(string $s, array &$ctx, array &$errors): string
    {
        $at = $ctx['where'] . ':' . ($ctx['lineNo'] ?? $ctx['line']);
        self::lintCopy($s, $at, $errors);
        // Each call has its own marker space (FX.1050): a link's text is inlined again inside this call and may carry this call's markers; with
        // plain 0, 1, 2 the inner call read them as its own ("Undefined array key 0" and a dropped word in translated help).
        static $calls = 0; $tag = ++$calls;
        $slots = [];
        $hold = static function (string $html) use (&$slots, $tag): string {
            $slots[] = $html;
            return "\x01" . $tag . ':' . (count($slots) - 1) . "\x02";
        };
        // Code spans first: nothing inside them is markup.
        $s = preg_replace_callback('/`([^`]+)`/', static fn($m) => $hold('<code>' . e($m[1]) . '</code>'), $s);
        // Tokens.
        $s = preg_replace_callback('/\{\{([a-z]+):((?:[^{}]|\{(?!\{))*?)\}\}/', function ($m) use ($hold, $at, &$errors, &$ctx) {
            return $hold(self::token($m[1], $m[2], $at, $errors, $ctx));
        }, $s);
        if (str_contains($s, '{{') || str_contains($s, '}}')) $errors[] = "$at: a {{token}} is malformed.";
        // Links.
        $s = preg_replace_callback('/\[([^\]]+)\]\(([^)\s]+)\)/', function ($m) use ($hold, $at, &$errors, &$ctx) {
            return $hold(self::link($m[1], $m[2], $at, $errors, $ctx));
        }, $s);
        $s = e($s);
        $s = preg_replace('/\*\*(.+?)\*\*/s', '<strong>$1</strong>', $s);
        $s = preg_replace('/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/s', '<em>$1</em>', $s);
        // Restore held fragments (they may nest: a link's text can hold a token).
        for ($k = 0; $k < 3 && str_contains($s, "\x01" . $tag . ':'); $k++) {
            $s = preg_replace_callback('/\x01' . $tag . ':(\d+)\x02/', static fn($m) => $slots[(int)$m[1]] ?? '', $s);
        }
        return $s;
    }

    private static function token(string $kind, string $arg, string $at, array &$errors, array &$ctx): string
    {
        switch ($kind) {
            case 'key':
                return self::keys($arg, $at, $errors);
            case 'ui':
                return '<span class="hui">' . e(trim($arg)) . '</span>';
            case 'cmd':
                if (!preg_match('/^[A-Z][A-Z0-9_]*$/', trim($arg))) $errors[] = "$at: {{cmd:…}} is an uppercase command name.";
                return '<code class="hcmd">' . e(trim($arg)) . '</code>';
            case 'pick':
                $parts = [];
                foreach (preg_split('/(?<!\\\\)\|/', $arg) as $p) {
                    if (!preg_match('/^\s*([a-z ]+?)\s*=(.*)$/s', $p, $m)) { $errors[] = "$at: {{pick:…}} parts are token=text."; continue; }
                    [$spec, $label, $bad] = self::variantSpec(preg_split('/\s+/', trim($m[1])));
                    if ($bad) $errors[] = "$at: {{pick:…}} unknown variant \"" . implode(' ', $bad) . '".';
                    $inner = self::inline(str_replace('\|', '|', trim($m[2])), $ctx, $errors);
                    $parts[] = '<span class="hpv" data-v="' . e($spec) . '" title="' . e($label) . '">' . $inner . '</span>';
                }
                return '<span class="hp">' . implode('<span class="hp-sep"> / </span>', $parts) . '</span>';
        }
        $errors[] = "$at: unknown token {{" . $kind . ':…}}.';
        return e('{{' . $kind . ':' . $arg . '}}');
    }

    /** {{key:Mod+Shift+S Esc}} → <kbd> with a Mac and a PC rendering. */
    public static function keys(string $arg, string $at = '', ?array &$errors = null): string
    {
        $errors ??= [];
        $pcSeq = $macSeq = $spoken = [];
        foreach (preg_split('/\s+/', trim($arg)) as $chord) {
            if ($chord === '') continue;
            $parts = explode('+', $chord);
            $mods = $keys = [];
            foreach ($parts as $p) {
                $l = strtolower($p);
                if (isset(self::MAC_MODS[$l])) { $mods[] = $l; continue; }
                if (isset(self::NAMED_KEYS[$l])) { $keys[] = self::NAMED_KEYS[$l]; continue; }
                if (preg_match('/^f([1-9]|1[0-2])$/', $l)) { $keys[] = [strtoupper($p), strtoupper($p)]; continue; }
                if (preg_match('/^[a-z0-9]$/i', $p) || preg_match('/^[\[\]\/\\\\;\',.`=?<>]$/', $p)) { $keys[] = [strtoupper($p), strtoupper($p)]; continue; }
                $errors[] = "$at: unknown key \"$p\" in {{key:$arg}}.";
                $keys[] = [$p, $p];
            }
            $pcMods = array_map(static fn($m) => self::NAMED_KEYS[$m][0], $mods);
            $pcSeq[] = implode('+', array_merge(array_unique($pcMods), array_column($keys, 0)));
            usort($mods, static fn($a, $b) => self::MAC_MODS[$a] <=> self::MAC_MODS[$b]);
            $macMods = implode('', array_map(static fn($m) => self::NAMED_KEYS[$m][1], array_unique($mods)));
            $macKeys = implode(' ', array_column($keys, 1));
            $macSeq[] = $macMods . (($macMods !== '' && mb_strlen($macKeys) > 1) ? ' ' : '') . $macKeys;
            $spoken[] = trim(implode(' ', array_map(static fn($m) => self::SPOKEN[self::NAMED_KEYS[$m][1]], array_unique($mods))) . ' ' . $macKeys);
        }
        $pc = implode(', then ', $pcSeq);
        $mac = implode(', then ', $macSeq);
        return '<kbd class="hk"><span class="k-mac" title="' . e(implode(', then ', $spoken)) . '">' . e($mac)
            . '</span><span class="k-pc">' . e($pc) . '</span></kbd>';
    }

    private static function link(string $text, string $target, string $at, array &$errors, array &$ctx): string
    {
        $inner = self::inline($text, $ctx, $errors);
        if (preg_match('#^https://[^\s<>"]+$#', $target)) {
            return '<a href="' . e($target) . '" class="hx" target="_blank" rel="noopener">' . $inner . '</a>';
        }
        if (!preg_match('/^(topic|common|app):([a-z0-9-]+)(?:\/([a-z0-9-]+))?(?:#([a-z0-9-]+))?$/', $target, $m)) {
            $errors[] = "$at: link target \"$target\" is not topic:, common:, app: or https://.";
            return $inner;
        }
        [$all, $kind, $a, $b] = $m + [3 => ''];
        $hash = $m[4] ?? '';
        if ($kind === 'topic') { $scope = $ctx['scope']; $slug = $a; }
        elseif ($kind === 'common') { $scope = self::COMMON; $slug = $a; }
        else {
            $scope = $a; $slug = $b;
            if (!Catalog::app($scope) || $slug === '') $errors[] = "$at: app:$a/$b is not app:<slug>/<topic>.";
        }
        if (isset($ctx['index'][$scope]) && !in_array($slug, $ctx['index'][$scope], true)) {
            $errors[] = "$at: link to a topic that does not exist ($scope/$slug).";
        }
        $href = '/tutorials/' . $scope . '/' . $slug . ($hash !== '' ? '#' . $hash : '');
        return '<a href="' . e($href) . '" data-topic="' . e($scope . '/' . $slug) . '"' . ($hash !== '' ? ' data-hash="' . e($hash) . '"' : '') . '>' . $inner . '</a>';
    }

    /** Search text: one rendering (PC keys, every variant), no tags. */
    private static function plainText(string $html): string
    {
        $t = preg_replace('#<span class="k-mac"[^>]*>.*?</span>#s', '', $html);
        $t = preg_replace('#<p class="(hv|hc)-label">.*?</p>#s', ' ', $t);
        $t = html_entity_decode(strip_tags(preg_replace('#<(/p|li|/li|ul|ol|/h\d|br|/td|/th)>#', ' $0', $t)), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        return trim(preg_replace('/\s+/u', ' ', $t));
    }

    // ------------------------------------------------------------------ site reads

    /**
     * The help the site shows for an app: the build its public area runs (current release),
     * else the dev build. Null when the app has no compiled help.
     * @return ?array{data: array, build: string}
     */
    /**
     * Site-only pictures for a topic, from assets/help/img/shots.json: {scope: {topic: [{file, alt, before?}]}}.
     * An entry is a screenshot ({file}) or, rarely, a short silent clip ({video, poster}, mp4 beside its poster).
     * Each goes before the heading id in `before`, else after the topic's first paragraph; entries with the same
     * `before` keep their listed order. Works on frozen builds too. Made by tools/help-walkthrough-shots.mjs.
     */
    /**
     * The folder under assets/help/img/ that holds a scope's pictures. An add-on's scope is "addon:<id>", and a colon cannot be in a
     * Windows file name: the 0.12 installers carried img/addon:plant/ and could not unpack (FX.709). The folder is "addon-<id>".
     */
    public static function imgFolder(string $scope): string
    {
        return str_replace(':', '-', $scope);
    }

    public static function withScreens(string $html, string $scope, string $slug): string
    {
        static $map = null;
        $map ??= json_decode((string)@file_get_contents(CC_PUBLIC . '/assets/help/img/shots.json'), true) ?: [];
        if ($map && !isset($map['__d'])) {   // shots.d/<app>.json: one file per app so sessions never share a file; same shape
            foreach (glob(CC_PUBLIC . '/assets/help/img/shots.d/*.json') ?: [] as $f) {
                foreach ((json_decode((string)@file_get_contents($f), true) ?: []) as $sc => $topics) {
                    foreach ((array)$topics as $tp => $list) $map[$sc][$tp] = $list;
                }
            }
            $map['__d'] = 1;
        }
        $afterFirst = null;   // pictures with no `before` go one after another after the first paragraph, in listed order
        foreach ($map[$scope][$slug] ?? [] as $s) {
            if (($s['alt'] ?? '') === '') continue;
            // `needs` (a heading id): a picture of lab work stays off a page whose text, from the released build, lacks that heading
            if (isset($s['needs']) && !str_contains($html, ' id="' . $s['needs'] . '"')) continue;
            $dir = '/assets/help/img/' . self::imgFolder($scope) . '/';
            // "Step 3: ..." captions show the number as the same solid disc the picture carries on its control
            // "Step 3: ..." captions show the number as the same solid disc the picture carries on its control
            $cap = preg_match('/^Step (\\d+):\\s*(.*)$/s', $s['alt'], $cm)
                ? '<span class="hfig-n" aria-hidden="true">' . (int)$cm[1] . '</span><span class="hfig-sr">Step ' . (int)$cm[1] . ': </span>' . e($cm[2])
                : (preg_match('/^Clip:\\s*(.*)$/s', $s['alt'], $cm)
                    ? '<span class="hfig-n hfig-play" aria-hidden="true">&#9654;</span><span class="hfig-sr">Clip: </span>' . e($cm[1])
                    : e($s['alt']));
            if (isset($s['video'])) {
                $poster = $dir . ($s['poster'] ?? '');
                $size = @getimagesize(CC_PUBLIC . $poster);
                if (!$size || !is_file(CC_PUBLIC . $dir . $s['video'])) continue;
                // Click to play, never autoplays with sound (there is none); loops quietly once started, no data until asked.
                $fig = '<figure class="hfig hfig-video"><video controls muted loop playsinline preload="none" poster="' . e($poster)
                     . '" width="' . (int)$size[0] . '" height="' . (int)$size[1] . '" aria-label="' . e($s['alt']) . '">'
                     . video_sources($dir . $s['video']) . '</video><figcaption>' . $cap . ' (short silent clip)</figcaption></figure>';
            } else {
                $rel = $dir . ($s['file'] ?? '');
                $size = @getimagesize(CC_PUBLIC . $rel);
                if (!$size) continue;
                $img = '<img src="' . e($rel) . '?v=' . (int)@filemtime(CC_PUBLIC . $rel) . '" alt="' . e($s['alt']) . '" width="' . (int)$size[0]
                     . '" height="' . (int)$size[1] . '" loading="lazy" decoding="async">';
                $holes = [];
                $over = '';
                foreach ((array)($s['marks'] ?? []) as $mk) {
                    $x = max(0, min(100, (float)($mk['x'] ?? 0))); $y = max(0, min(100, (float)($mk['y'] ?? 0)));
                    $w = max(0, min(100 - $x, (float)($mk['w'] ?? 0))); $h = max(0, min(100 - $y, (float)($mk['h'] ?? 0)));
                    if ($w <= 0 || $h <= 0) continue;
                    $x2 = $x + $w; $y2 = $y + $h;
                    $holes[] = "$x% $y%,$x% $y2%,$x2% $y2%,$x2% $y%,$x% $y%,0 0";
                    $over .= '<span class="hfig-ring" style="left:' . $x . '%;top:' . $y . '%;width:' . $w . '%;height:' . $h . '%">'
                           . (!empty($mk['n']) ? '<b>' . (int)$mk['n'] . '</b>' : '') . '</span>';
                }
                if ($holes) {
                    // everything outside the marked controls blurs while the picture rests (hover-capable screens only; see help.css)
                    $mask = '<span class="hfig-mask" style="clip-path:polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,' . implode(',', $holes) . ')"></span>';
                    $img = '<div class="hfig-shot">' . $img . $mask . $over . '</div>';
                }
                $fig = '<figure class="hfig">' . $img . '<figcaption>' . $cap . '</figcaption></figure>';
            }
            $at = false;
            if (isset($s['before'])) {   // an h2 or an h3 id
                foreach (['<h2 id="', '<h3 id="'] as $hp) { $at = strpos($html, $hp . $s['before'] . '"'); if ($at !== false) break; }
            }
            $isDefault = $at === false;
            if ($isDefault) {
                if ($afterFirst === null) { $p = strpos($html, '</p>'); $afterFirst = $p === false ? 0 : $p + 4; }
                $at = $afterFirst;
            }
            $html = substr($html, 0, $at) . $fig . substr($html, $at);
            if ($isDefault) $afterFirst += strlen($fig);
        }
        return self::cdnPictures($html);
    }

    /**
     * Tutorial pictures and clip posters from the CDN (owner 2026-12-04: "move the pictures to the CDN too"): any src/poster under
     * /assets/help/img/ whose checked copy is on the CDN host (CdnAssets::mediaUrl: switch on, copied, file here unchanged) points there,
     * and keeps this server's address in data-local / data-local-poster; assets/js/help-page.js swaps back to it if the CDN copy fails.
     */
    public static function cdnPictures(string $html): string
    {
        return (string)preg_replace_callback('#\b(src|poster)="(/assets/help/img/[^"?]+\.(?:webp|png|jpe?g|gif))(\?v=\d+)?"#', static function (array $m): string {
            $local = $m[2] . ($m[3] ?? '');
            try { $cdn = CdnAssets::mediaUrl($m[2]); } catch (Throwable) { $cdn = null; }
            if ($cdn === null) return $m[0];
            return $m[1] . '="' . e($cdn) . '" data-local' . ($m[1] === 'poster' ? '-poster' : '') . '="' . e($local) . '"';
        }, $html);
    }

    private static array $forAppMemo = [];

    /** PERF.13: read-only and derived from the build's files, so one answer per app per request (the pages ask two or three times). */
    public static function forApp(string $slug): ?array
    {
        if (!array_key_exists($slug, self::$forAppMemo)) self::$forAppMemo[$slug] = self::loadForApp($slug);
        return self::$forAppMemo[$slug];
    }

    /**
     * PERF.13: what the lists need from an app's help without reading all of it (the eight help.js files are 10 MB of JSON):
     * {build, own: [topic slugs of this app's own scope, in order], whats_new: the whats-new topic|null}, or null without help.
     * Kept on disk under a key made of the help files' sizes and mtimes and this class's mtime, so an edited or rebuilt help
     * is read again at once. Pages that need the topics' bodies (a topic, a search) still use forApp().
     */
    public static function overview(string $slug): ?array
    {
        if (!Catalog::app($slug)) return null;
        $sig = [(string)@filemtime(__FILE__), (string)AppBuilds::current($slug)];
        foreach (array_unique(array_filter([AppBuilds::current($slug), AppBuilds::hasDev($slug) ? 'dev' : null])) as $b) {
            $f = self::sourceDir($slug, $b) . '/help.js';
            $sig[] = $b . ':' . @filesize($f) . ':' . @filemtime($f);
        }
        $key = 'help-overview-' . preg_replace('/[^a-z0-9]/i', '', $slug) . '-' . substr(sha1(implode('|', $sig)), 0, 20);
        $r = Cache::remember($key, 86400 * 30, static function () use ($slug): array {
            $found = self::forApp($slug);
            if (!$found) return ['none' => true];
            $own = [];
            foreach ($found['data']['topics'] as $t) if ($t['scope'] === $slug) $own[] = $t['slug'];
            return ['build' => $found['build'], 'own' => $own, 'whats_new' => self::topic($found['data'], 'whats-new', $slug)];
        });
        return isset($r['none']) ? null : $r;
    }

    /**
     * The test build's help, for a signed-in person who may open that app's lab build (staff, lab access, or an active lab pass
     * for its dev build): a topic written for something not released yet can then be read on the site (OPT.1, owner 2026-11-19:
     * "put the help topic link in the email"). Anyone else: null, so the page 404s as before and nothing unreleased is announced.
     * @return ?array{data: array, build: string}
     */
    public static function forLab(string $slug, ?array $user): ?array
    {
        if (!$user || !Catalog::app($slug) || !AppBuilds::hasDev($slug)) return null;
        $scope = LabPass::scopeFor($user);   // null = every lab build
        if ($scope !== null && !in_array('dev', $scope[$slug] ?? [], true)) return null;
        $d = self::readModule(self::sourceDir($slug, 'dev') . '/help.js');
        return $d ? ['data' => $d, 'build' => 'dev'] : null;
    }

    private static function loadForApp(string $slug): ?array
    {
        if (!Catalog::app($slug)) return null;
        $builds = [];
        if ($cur = AppBuilds::current($slug)) $builds[] = $cur;
        if (AppBuilds::hasDev($slug)) $builds[] = 'dev';
        foreach ($builds as $b) {
            $d = self::readModule(self::sourceDir($slug, $b) . '/help.js');
            if ($d) return ['data' => $b === 'dev' ? $d : self::withReleaseNotes($d, $slug, $b), 'build' => $b];
        }
        return null;
    }

    // ------------------------------------------------------------------ search (the /tutorials search bars)

    /** The words of a query: lower case, 2+ characters, at most 8 (extra words are ignored). */
    public static function searchTerms(string $q): array
    {
        $q = mb_strtolower(trim(preg_replace('/\s+/u', ' ', $q) ?? ''));
        $out = [];
        foreach (explode(' ', mb_substr($q, 0, 120)) as $w) {
            $w = trim($w, " \t\n\r\0\x0B.,;:!?\"'()[]");
            if (mb_strlen($w) >= 2 && !in_array($w, $out, true)) $out[] = $w;
        }
        return array_slice($out, 0, 8);
    }

    /**
     * Search compiled help. $sets = [[appRowOrNull, compiledData], ...]; a shared-basics topic is listed once.
     * Every word must appear somewhere in a topic (title, keywords, headings, summary or body); title and keyword hits rank first.
     * @return array<int, array{topic: array, app: ?array, url: string, score: int, snippet: string}>
     */
    public static function search(array $sets, string $q, int $limit = 40): array
    {
        $terms = self::searchTerms($q);
        if (!$terms) return [];
        $seen = [];
        $hits = [];
        foreach ($sets as [$app, $data]) {
            foreach ($data['topics'] as $t) {
                $isCommon = $t['scope'] === self::COMMON;
                $key = $t['scope'] . '/' . $t['slug'];
                if (isset($seen[$key])) continue;
                $seen[$key] = true;
                $title = mb_strtolower($t['title']);
                $kw = mb_strtolower(implode(' ', (array)($t['keywords'] ?? [])));
                $hd = mb_strtolower(implode(' ', array_map(static fn($h) => is_array($h) ? (string)($h['text'] ?? $h['title'] ?? '') : (string)$h, (array)($t['headings'] ?? []))));
                $sum = mb_strtolower((string)($t['summary'] ?? ''));
                $body = mb_strtolower((string)($t['text'] ?? ''));
                $score = 0;
                foreach ($terms as $w) {
                    $n = 0;
                    if (str_contains($title, $w)) $n += 10;
                    if (str_contains($kw, $w)) $n += 6;
                    if (str_contains($hd, $w)) $n += 4;
                    if (str_contains($sum, $w)) $n += 3;
                    $c = $body === '' ? 0 : mb_substr_count($body, $w);
                    if ($c) $n += min($c, 5);
                    if ($n === 0) { $score = 0; continue 2; }   // every word must match
                    $score += $n;
                }
                if (str_contains($title, implode(' ', $terms))) $score += 8;
                $hits[] = ['topic' => $t, 'app' => $isCommon ? null : $app, 'score' => $score,
                    'url' => '/tutorials/' . ($isCommon ? self::COMMON : $t['scope']) . '/' . $t['slug'],
                    'snippet' => self::snippet((string)($t['text'] ?? ''), $terms, (string)($t['summary'] ?? ''))];
            }
        }
        usort($hits, static fn($a, $b) => $b['score'] <=> $a['score'] ?: strcmp($a['topic']['title'], $b['topic']['title']));
        return array_slice($hits, 0, $limit);
    }

    /** ~180 characters of the body around the first word that is in it (else the summary). */
    private static function snippet(string $text, array $terms, string $fallback): string
    {
        $lower = mb_strtolower($text);
        $at = null;
        foreach ($terms as $w) { $p = mb_strpos($lower, $w); if ($p !== false && ($at === null || $p < $at)) $at = $p; }
        if ($at === null) return $fallback;
        $from = max(0, $at - 60);
        $s = trim(mb_substr($text, $from, 180));
        return ($from > 0 ? '… ' : '') . $s . (mb_strlen($text) > $from + 180 ? ' …' : '');
    }

    /**
     * A frozen release's help can't be corrected after it ships, but its "What's new" can be late (0.8.1 shipped with the 0.7
     * text). The site shows the dev copy of the release-note topics (whats-new, whats-new-*) when the dev copy's title names the
     * release being shown (e.g. "What's new in 0.8 and 0.8.1" for build 0.8.1), so nothing unreleased is ever announced here.
     */
    private static function withReleaseNotes(array $data, string $slug, string $build): array
    {
        $dev = self::readModule(self::sourceDir($slug, 'dev') . '/help.js');
        if (!$dev) return $data;
        $new = null;
        foreach ($dev['topics'] as $t) if ($t['scope'] === $slug && $t['slug'] === 'whats-new') $new = $t;
        if (!$new || !str_contains($new['title'], $build)) return $data;
        $take = [];
        foreach ($dev['topics'] as $t) if ($t['scope'] === $slug && ($t['slug'] === 'whats-new' || str_starts_with($t['slug'], 'whats-new-'))) $take[$t['slug']] = $t;
        $topics = array_values(array_filter($data['topics'], static fn($t) => !($t['scope'] === $slug && isset($take[$t['slug']]))));
        foreach ($take as $t) $topics[] = $t;
        usort($topics, static fn($a, $b) => self::topicOrder($a, $b));
        $data['topics'] = $topics;
        return $data;
    }

    /** The shared basics for the site. */
    public static function common(): array
    {
        // PERF.13: the Markdown of the shared basics was compiled on every call (several per page); now once per request, and kept on
        // disk under a key made of the files' names, sizes and mtimes and of this class's own mtime, so an edited topic or a changed
        // compiler is compiled again at once and nothing is ever served stale.
        if (self::$commonMemo !== null) return self::$commonMemo;
        $sig = [(string)@filemtime(__FILE__)];
        foreach (glob(self::commonDir() . '/*.md') ?: [] as $f) $sig[] = basename($f) . ':' . @filesize($f) . ':' . @filemtime($f);
        sort($sig);
        $key = 'help-common-' . substr(sha1(implode('|', $sig)), 0, 20);
        return self::$commonMemo = Cache::remember($key, 86400 * 30, static fn() => self::compileCommon()['data']);
    }

    private static ?array $commonMemo = null;

    /** One topic of a compiled set. */
    /** Help topics that were renamed: 'app/old-slug' => new slug (WaterCraft became WaterWorks, 2026-11-25). tutorials/topic.php 301s an old address once the old topic is gone from every build. */
    public const RENAMED_TOPICS = ['civilcraft/watercraft' => 'waterworks'];

    public static function topic(array $data, string $slug, ?string $scope = null): ?array
    {
        foreach ($data['topics'] as $t) {
            if ($t['slug'] === $slug && ($scope === null || $t['scope'] === $scope)) return $t;
        }
        return null;
    }

    /** Topics of a set grouped by section key, in order. Own topics only unless $withCommon. */
    public static function bySection(array $data, bool $withCommon = false): array
    {
        $out = [];
        foreach ($data['topics'] as $t) {
            if (!$withCommon && $t['scope'] !== $data['app']) continue;
            $out[$t['section']][] = $t;
        }
        return array_replace(array_intersect_key(array_fill_keys(array_keys(self::SECTIONS), null), $out), $out);
    }

    /** Previous and next topic in reading order (own topics). */
    public static function neighbors(array $data, array $topic): array
    {
        $list = array_values(array_filter($data['topics'], static fn($t) => $t['scope'] === $topic['scope']));
        foreach ($list as $i => $t) {
            if ($t['slug'] === $topic['slug']) return [$list[$i - 1] ?? null, $list[$i + 1] ?? null];
        }
        return [null, null];
    }

    /**
     * What the site says about the build a set of help describes (honesty rule): an app nobody
     * outside the team can run yet is labeled, and its help pages are noindex until it opens.
     * @return array{public: bool, where: ?string, note: string}
     */
    public static function siteStatus(array $app, string $build): array
    {
        $where = null;
        foreach (['app', 'try'] as $area) {
            if (Catalog::openIn($app, $area)) { $where = Catalog::area($area)['path'] . '/' . $app['slug']; break; }
        }
        if ($where === null) {
            return ['public' => false, 'where' => null,
                'note' => $app['name'] . ' is not open to the public yet. These pages describe the build the team is testing now, so they change as it does.'];
        }
        return ['public' => true, 'where' => $where,
            'note' => 'Written for ' . $app['name'] . ($build === 'dev' ? ' as it is today' : ' ' . $build) . '. The same help is inside the app: press F1.'];
    }

    /** Server guess of the reader's OS for the site's first render (script refines it). */
    public static function guessOs(?string $ua = null): string
    {
        $ua ??= $_SERVER['HTTP_USER_AGENT'] ?? '';
        if (preg_match('/Macintosh|Mac OS X|iPhone|iPad/i', $ua)) return 'mac';
        if (preg_match('/Linux|X11|CrOS/i', $ua) && !preg_match('/Android/i', $ua)) return 'linux';
        return 'windows';
    }
}

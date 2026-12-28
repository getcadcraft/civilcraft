<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * Lang — language files on the server (docs/LANG.md): the strings in an app's ui.inc and settings.inc, chosen by the
 * same rules as assets/js/i18n.js, which then reads the catalog this class embeds in the page (bootTag()).
 *
 *   assets/apps/<slug>/<build>/lang/<locale>.json   the app's strings (en.json is the source; others translate it)
 *   assets/lang/shell/<locale>.json                 the shared shell's strings (keys start "shell.")
 *
 * In a build's PHP (app-shell.inc calls use(); calling it again is harmless):
 *   <?php Lang::use($__build); ?>
 *   <button><?= Lang::e('toolbar.open') ?></button>              escaped for text and attributes
 *   <?= Lang::e('sheets.count', ['n' => 3]) ?>                    plural chosen by n
 *   <?= Lang::bootTag() ?>                                         once per page (later calls print nothing)
 *
 * Which language: cookie cc_lang (the user's choice), else ?lang=, else Accept-Language, matched against the locales
 * the app has a file for (exact, then the language alone: es-MX → es); else English. Chain = [locale, its language,
 * en] (those with a file); a key missing from one falls through to the next, then to the key itself.
 *
 * Self-contained (no site helpers, no DB) so the standalone dev shell and the per-app repos can use it as is.
 */

declare(strict_types=1);

final class Lang
{
    public const DEFAULT = 'en';
    public const COOKIE = 'cc_lang';
    public const LOCALE_RE = '/^[a-z]{2,3}(?:-(?:[A-Z]{2}|[0-9]{3}|[A-Z][a-z]{3}))?$/';
    public const KEY_RE = '/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/';
    public const CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];

    /** Pseudo-locale (0.4 item 0.4): English with accents, 40% longer, in brackets — dev builds only (?lang=en-XA). */
    public const PSEUDO = 'en-XA';
    private const PSEUDO_MAP = [
        'a' => 'á', 'b' => 'ƀ', 'c' => 'ç', 'd' => 'ð', 'e' => 'é', 'f' => 'ƒ', 'g' => 'ĝ', 'h' => 'ĥ', 'i' => 'î', 'j' => 'ĵ',
        'k' => 'ķ', 'l' => 'ļ', 'm' => 'ɱ', 'n' => 'ñ', 'o' => 'ö', 'p' => 'þ', 'q' => 'ǫ', 'r' => 'ŕ', 's' => 'š', 't' => 'ţ',
        'u' => 'û', 'v' => 'ṽ', 'w' => 'ŵ', 'x' => 'ẋ', 'y' => 'ý', 'z' => 'ž',
        'A' => 'Å', 'B' => 'Ɓ', 'C' => 'Ç', 'D' => 'Ð', 'E' => 'É', 'F' => 'Ƒ', 'G' => 'Ĝ', 'H' => 'Ĥ', 'I' => 'Î', 'J' => 'Ĵ',
        'K' => 'Ķ', 'L' => 'Ļ', 'M' => 'Ṁ', 'N' => 'Ñ', 'O' => 'Ö', 'P' => 'Þ', 'Q' => 'Ǫ', 'R' => 'Ŕ', 'S' => 'Š', 'T' => 'Ţ',
        'U' => 'Û', 'V' => 'Ṽ', 'W' => 'Ŵ', 'X' => 'Ẋ', 'Y' => 'Ý', 'Z' => 'Ž',
    ];

    /** Shared shell strings; null = <public_html>/assets/lang/shell. */
    public static ?string $shellDir = null;

    /** Language packs (LangPacks::install sets it on the site; null in the dev shell and the app repos = files only): an object
     *  with applies(array $build): bool, locales(string $slug): array, overlay(string $slug, array $english, string $locale): array.
     *  A pack locale is offered beside the build's own files; its entries are laid over them (newest translation wins) but only
     *  where the build's English hashes the same as the English the entry was made from. docs/LANG-PACKS.md. */
    public static ?object $packs = null;

    private static ?array $cur = null;     // {app, dir, locale, chain, strings}
    private static bool $booted = false;
    private static ?array $printed = null;  // record(): every t() in call order, for a packed page (printedTag)
    private static array $fileCache = [];
    private static ?array $split = null;    // splitFor(): {eager: [group => true], keys: [key => true], dir, url}

    // ------------------------------------------------------------------ setup

    /** Use a build (AppBuilds::resolve() row, or ['slug' => …, 'dir' => …]) for this request. */
    public static function use(array $build, ?string $locale = null): void
    {
        $dir = (string)($build['dir'] ?? '');
        $slug = (string)($build['slug'] ?? basename(dirname($dir)));
        if (self::$cur && self::$cur['dir'] === $dir && ($locale === null || self::$cur['locale'] === $locale)) return;
        $available = self::locales($dir);
        $packs = self::$packs !== null && self::$packs->applies($build) ? self::$packs : null;
        if ($packs) { $available = array_values(array_unique(array_merge($available, $packs->locales($slug)))); sort($available); }
        if (!empty($build['is_dev']) || basename($dir) === 'dev') $available[] = self::PSEUDO;
        $loc = $locale !== null && self::validLocale($locale) ? $locale : self::negotiate($available);
        if ($loc === self::PSEUDO) {
            self::$cur = ['app' => $slug, 'dir' => $dir, 'locale' => $loc, 'chain' => [self::PSEUDO, self::DEFAULT],
                'strings' => array_map([self::class, 'pseudoValue'], self::merged($dir, [self::DEFAULT]))];
            return;
        }
        $chain = self::chain($loc, $available);
        if ($packs && $chain !== [self::DEFAULT]) {
            // Each locale = its files, then its pack entries on top (newer); the chain then runs most general first, so an
            // es-MX file still beats an es pack entry.
            $en = self::merged($dir, [self::DEFAULT]);
            $strings = $en;
            foreach (array_reverse($chain) as $c) {
                if ($c === self::DEFAULT) continue;
                $strings = array_replace($strings, self::merged($dir, [$c]), $packs->overlay($slug, $en, $c));
            }
        } else {
            $strings = self::merged($dir, $chain);
        }
        self::$cur = ['app' => $slug, 'dir' => $dir, 'locale' => $loc, 'chain' => $chain, 'strings' => $strings, 'available' => $available];
    }

    /** The locales this page could be shown in: the build's files, plus language packs when they apply (no pseudo-locale).
     *  The language picker lists these. Before use(): the build's files only. */
    public static function available(string $buildDir = ''): array
    {
        $list = self::$cur !== null && ($buildDir === '' || self::$cur['dir'] === $buildDir) && isset(self::$cur['available'])
            ? self::$cur['available'] : self::locales($buildDir);
        return array_values(array_filter($list, static fn($l) => $l !== self::PSEUDO));
    }

    /**
     * A language file's own name ("@name"), or null when it has none. Reads only the head of the file: every file written
     * by tools/lang puts "@locale" and "@name" first, so a 1 KB read finds it (0.9 FX.141, 2026-11-08: the Settings dialog
     * used to json_decode every locale of the build AND the shell — 130 files, 43 MB — on every app page, 150 ms of its
     * 218 ms). A file whose head has no "@name" (hand-written, keys in another order) is decoded in full, as before.
     */
    public static function nameOf(string $file): ?string
    {
        if (!is_file($file)) return null;
        $head = (string)file_get_contents($file, false, null, 0, 1024);
        if (preg_match('/"@name"\s*:\s*"((?:[^"\\\\]|\\\\.)*)"/', $head, $m)) {
            $name = json_decode('"' . $m[1] . '"');
            if (is_string($name) && $name !== '') return $name;
        }
        if (strlen($head) < 1024) return null;   // the whole file was in the head: no "@name"
        $j = json_decode((string)file_get_contents($file), true);
        return is_array($j) && is_string($j['@name'] ?? null) && $j['@name'] !== '' ? $j['@name'] : null;
    }

    /** The languages a person can pick on the website (the footer's picker, lab only for now): every shell language file
     *  that names itself ("@name"), English first. → [locale => its own name]. The apps read the same cc_lang cookie. */
    public static function siteChoices(): array
    {
        $out = [self::DEFAULT => 'English'];
        foreach (glob(self::shellDir() . '/*.json') ?: [] as $f) {
            $l = basename($f, '.json');
            if ($l === self::DEFAULT || $l === self::PSEUDO || !self::validLocale($l)) continue;
            $name = self::nameOf($f);
            if ($name !== null) $out[$l] = $name;
        }
        return $out;
    }

    /** Remember the choice the way the apps do (i18n.js setLocale, app-settings.js): cookie cc_lang, a year; '' = Automatic. */
    public static function rememberChoice(string $locale): bool
    {
        if ($locale !== '' && !isset(self::siteChoices()[$locale])) return false;
        return setcookie(self::COOKIE, $locale, [
            'expires' => $locale === '' ? time() - 3600 : time() + 31536000,
            'path' => '/', 'samesite' => 'Lax', 'secure' => true, 'httponly' => false,   // the packed apps read it in the browser
        ]);
    }

    /** Forget one file read by readFile() (it was just rewritten: SiteLocale::writeKey). */
    public static function forgetFile(string $file): void
    {
        unset(self::$fileCache[$file]);
    }

    /** Forget the current build (tests). */
    public static function reset(): void
    {
        self::$cur = null;
        self::$booted = false;
        self::$fileCache = [];
        self::$split = null;
    }

    public static function shellDir(): string
    {
        if (self::$shellDir !== null) return self::$shellDir;
        return (defined('CC_PUBLIC') ? CC_PUBLIC : dirname(__DIR__, 2)) . '/assets/lang/shell';
    }

    /** Locales an app has a file for (always includes en), sorted. */
    public static function locales(string $buildDir): array
    {
        $out = [self::DEFAULT];
        foreach (glob(rtrim($buildDir, '/') . '/lang/*.json') ?: [] as $f) {
            $l = basename($f, '.json');
            if (self::validLocale($l)) $out[] = $l;
        }
        foreach (array_keys(self::listed($buildDir)) as $l) $out[] = (string)$l;   // 0.14: languages a packed edition lists but does not carry
        $out = array_values(array_unique($out));
        sort($out);
        return $out;
    }

    /**
     * 0.14 (Studio size): a packed edition carries English only and fetches the person's language once (assets/js/app-lang-boot.js).
     * Its picker still lists every language: lang/locales.json beside en.json, written by the packers,
     * {"@format":"cadcraft-lang-locales","locales":{"<locale>":{"name":"Deutsch","cover":99}}} (cover = whole percent translated).
     * → [locale => ['name' => …, 'cover' => …]]; [] for a build with no such file (the website, a release before 0.14).
     */
    public static function listed(string $buildDir): array
    {
        $f = rtrim($buildDir, '/') . '/lang/locales.json';
        if ($buildDir === '' || !is_file($f)) return [];
        $d = json_decode((string)file_get_contents($f), true);
        if (!is_array($d) || ($d['@format'] ?? '') !== 'cadcraft-lang-locales' || !is_array($d['locales'] ?? null)) return [];
        $out = [];
        foreach ($d['locales'] as $l => $e) {
            if (is_string($l) && self::validLocale($l) && is_array($e) && is_string($e['name'] ?? null)) $out[$l] = ['name' => $e['name'], 'cover' => (int)($e['cover'] ?? 0)];
        }
        return $out;
    }

    public static function validLocale(string $l): bool
    {
        return (bool)preg_match(self::LOCALE_RE, $l);
    }

    /**
     * The locale for this request among $available.
     * @param ?string $cookie / $query / $accept default to the request's (cc_lang cookie, ?lang=, Accept-Language)
     */
    public static function negotiate(array $available, ?string $cookie = null, ?string $query = null, ?string $accept = null): string
    {
        $cookie ??= isset($_COOKIE[self::COOKIE]) ? (string)$_COOKIE[self::COOKIE] : null;
        $query ??= isset($_GET['lang']) && is_string($_GET['lang']) ? $_GET['lang'] : null;
        $accept ??= (string)($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '');
        $wants = [];
        foreach ([$cookie, $query] as $w) if ($w !== null && $w !== '') $wants[] = $w;
        foreach (self::parseAccept($accept) as $w) $wants[] = $w;
        foreach ($wants as $w) {
            $m = self::match($w, $available);
            if ($m !== null) return $m;
        }
        return self::DEFAULT;
    }

    /** Accept-Language → tags by q, best first ("es-mx" normalised to "es-MX"; "*" and q=0 dropped). */
    public static function parseAccept(string $header): array
    {
        $out = [];
        foreach (explode(',', $header) as $i => $part) {
            $bits = array_map('trim', explode(';', $part));
            $tag = $bits[0] ?? '';
            if ($tag === '' || $tag === '*') continue;
            $q = 1.0;
            foreach (array_slice($bits, 1) as $b) if (str_starts_with($b, 'q=')) $q = (float)substr($b, 2);
            if ($q <= 0) continue;
            $out[] = [self::normalise($tag), $q, $i];
        }
        usort($out, static fn($a, $b) => $b[1] <=> $a[1] ?: $a[2] <=> $b[2]);
        return array_column($out, 0);
    }

    /** "es_mx" / "ES-mx" → "es-MX"; script subtags Title-case. */
    public static function normalise(string $tag): string
    {
        $p = preg_split('/[-_]/', trim($tag));
        $out = [strtolower((string)array_shift($p))];
        foreach ($p as $s) {
            if (strlen($s) === 2) $out[] = strtoupper($s);
            elseif (strlen($s) === 4) $out[] = ucfirst(strtolower($s));
            else $out[] = $s;
        }
        return implode('-', $out);
    }

    /** Best available locale for a wanted tag: exact, else its language alone, else the first with that language. */
    public static function match(string $want, array $available): ?string
    {
        $want = self::normalise($want);
        if (!self::validLocale($want)) return null;
        if (in_array($want, $available, true)) return $want;
        $lang = explode('-', $want)[0];
        if (in_array($lang, $available, true)) return $lang;
        foreach ($available as $a) if (explode('-', $a)[0] === $lang) return $a;
        return null;
    }

    /** [locale, its language, en] — only those that exist in $available (en always). */
    public static function chain(string $locale, array $available): array
    {
        $c = [$locale];
        $lang = explode('-', $locale)[0];
        if ($lang !== $locale && in_array($lang, $available, true)) $c[] = $lang;
        $c[] = self::DEFAULT;
        return array_values(array_unique($c));
    }

    // ------------------------------------------------------------------ files

    /** One language file as an array (missing or broken file → []). Keys starting with "@" are notes, not strings. */
    public static function readFile(string $file): array
    {
        if (array_key_exists($file, self::$fileCache)) return self::$fileCache[$file];
        $data = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
        $out = [];
        if (is_array($data)) {
            foreach ($data as $k => $v) {
                if (!is_string($k) || $k === '' || $k[0] === '@') continue;
                if (is_string($v) || (is_array($v) && isset($v['other']) && is_string($v['other']))) $out[$k] = $v;
            }
        }
        return self::$fileCache[$file] = $out;
    }

    /** Shell + app strings for a chain, the first file that has a key winning. */
    public static function merged(string $buildDir, array $chain): array
    {
        $out = [];
        foreach (array_reverse($chain) as $loc) {
            $out = array_replace($out, self::readFile(self::shellDir() . "/$loc.json"));
            $out = array_replace($out, self::readFile(rtrim($buildDir, '/') . "/lang/$loc.json"));
        }
        return $out;
    }

    // ------------------------------------------------------------------ pseudo-locale

    /**
     * "Open {file}" → "[Öþéñ {file} ·····]": letters accented (shows text that skipped the language files: it stays
     * plain), 40% longer (shows labels with no room to grow), brackets (show cut-off or glued-together strings).
     * Fills and literal braces are kept as they are.
     */
    public static function pseudo(string $text): string
    {
        $parts = preg_split('/(\{\{|\}\}|\{[A-Za-z_][A-Za-z0-9_]*\})/', $text, -1, PREG_SPLIT_DELIM_CAPTURE | PREG_SPLIT_NO_EMPTY) ?: [];
        $out = '';
        $len = 0;
        foreach ($parts as $p) {
            if ($p[0] === '{' || $p === '}}') { $out .= $p; continue; }
            $out .= strtr($p, self::PSEUDO_MAP);
            $len += mb_strlen($p);
        }
        $pad = (int)ceil($len * 0.4);
        return '[' . $out . ($pad ? ' ' . str_repeat('·', max(1, $pad - 1)) : '') . ']';
    }

    /** pseudo() for a string or every form of a plural. */
    public static function pseudoValue(string|array $v): string|array
    {
        return is_string($v) ? self::pseudo($v) : array_map([self::class, 'pseudo'], $v);
    }

    // ------------------------------------------------------------------ strings

    public static function locale(): string
    {
        return self::$cur['locale'] ?? self::DEFAULT;
    }

    public static function has(string $key): bool
    {
        return isset(self::$cur['strings'][$key]);
    }

    /** The string, with fills (plain text — use e() in HTML). Unknown key → the key. */
    public static function t(string $key, array $vars = []): string
    {
        $v = self::$cur['strings'][$key] ?? null;
        if ($v === null) return $key;
        if (self::$printed !== null) {
            $fills = array_filter($vars, static fn($x) => is_scalar($x));
            self::$printed[] = $fills ? [$key, $fills] : [$key];
        }
        $text = is_string($v) ? $v : self::choosePlural($v, $vars['n'] ?? null, self::locale());
        return self::fill($text, $vars);
    }

    /** t() escaped for HTML text and attribute values. */
    public static function e(string $key, array $vars = []): string
    {
        return htmlspecialchars(self::t($key, $vars), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function fill(string $text, array $vars): string
    {
        return (string)preg_replace_callback('/\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/', static function ($m) use ($vars) {
            if ($m[0] === '{{') return '{';
            if ($m[0] === '}}') return '}';
            $name = $m[1];
            return array_key_exists($name, $vars) && $vars[$name] !== null ? (string)$vars[$name] : $m[0];
        }, $text);
    }

    public static function choosePlural(array $forms, int|float|string|null $n, string $locale): string
    {
        if ($n !== null && isset($forms['=' . $n]) && is_string($forms['=' . $n])) return $forms['=' . $n];
        $cat = $n === null ? 'other' : self::pluralCategory($n, $locale);
        return is_string($forms[$cat] ?? null) ? $forms[$cat] : (string)$forms['other'];
    }

    /** CLDR plural category through ICU (the same data as the browser's Intl.PluralRules). */
    public static function pluralCategory(int|float|string $n, string $locale): string
    {
        if (!is_numeric($n) || !class_exists('MessageFormatter')) return 'other';
        static $fmt = [];
        $fmt[$locale] ??= \MessageFormatter::create($locale,
            '{0,plural,zero{zero}one{one}two{two}few{few}many{many}other{other}}');
        $r = $fmt[$locale] ? $fmt[$locale]->format([$n + 0]) : false;
        return is_string($r) && in_array($r, self::CATEGORIES, true) ? $r : 'other';
    }

    // ------------------------------------------------------------------ page

    /** Keys no script asks for, only PHP prints: the "@server" list of the shell's en.json and the build's en.json
     * (every language follows en.json). → [key => true]. bin/test-lang.mjs fails when a script uses one of them. */
    public static function serverKeys(): array
    {
        if (self::$cur === null) return [];
        $out = [];
        foreach ([self::shellDir() . '/en.json', rtrim(self::$cur['dir'], '/') . '/lang/en.json'] as $f) {
            $data = is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
            if (!is_array($data) || !is_array($data['@server'] ?? null)) continue;
            foreach ($data['@server'] as $k) if (is_string($k)) $out[$k] = true;
        }
        return $out;
    }

    /** A packed page (devshell/render.php --edition) is printed once, in English: record which key printed each string, so
     * assets/js/app-lang-boot.js can swap it by key. Without this, English that several keys share with different
     * translations ("Open", "New", "Save") and text with fills ("About {app}") stayed English (FX, Discord 2026-11-07). */
    public static function record(bool $on = true): void
    {
        self::$printed = $on ? [] : null;
    }

    /** The keys t() gave so far, in order: <script type="application/json" id="cc-lang-printed">[[key], [key, {fills}]…]. */
    public static function printedTag(): string
    {
        if (self::$printed === null) return '';
        $json = json_encode(self::$printed, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        return '<script type="application/json" id="cc-lang-printed">' . $json . '</script>';
    }

    /** The catalog for i18n.js, once per page: <script type="application/json" id="cc-lang">. Keys only PHP prints
     * (serverKeys()) stay out: the page is lighter and its text checks never match the catalog. */
    public static function bootTag(): string
    {
        if (self::$booted || self::$cur === null) return '';
        self::$booted = true;
        return '<script type="application/json" id="cc-lang">' . self::bootJson() . '</script>';
    }

    /** The text bootTag() puts in its tag, without printing or marking anything (app-shell.inc names the cached catalog file from it, to hint it in <head>). */
    public static function bootJson(): ?string
    {
        if (self::$cur === null) return null;
        $strings = array_diff_key(self::$cur['strings'], self::serverKeys());
        $data = ['locale' => self::$cur['locale'], 'chain' => self::$cur['chain']];
        if (self::$split !== null && ($sp = self::splitStrings($strings)) !== null) { $strings = $sp['strings']; $data['deferred'] = (object)$sp['deferred']; }
        $data['strings'] = (object)$strings;
        return (string)json_encode($data, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    // ------------------------------------------------------------------ deferred groups (0.13 PERF.55)

    /** Where a page may ask for the language groups it does not read at start: the lists in `assets/lang/eager/<slug>.json`. */
    public const EAGER_DIR = 'assets/lang/eager';
    /** Groups smaller than this share a file with their neighbours (bytes of JSON), so a page asks for few files. */
    private const BUNDLE_MIN = 12000;

    /**
     * Ship only what a page reads at start (PERF.55): the shell's keys, the groups and the single keys named in
     * assets/lang/eager/<slug>.json, and for every other group a URL of a static file the browser reads the first time a key
     * of it is asked for (assets/js/i18n.js, "deferred"). Off (returns false, the catalog is whole as before) unless the build
     * has such a list and an i18n.js that reads the `deferred` map. $publicDir is the document root; $buildUrlDir is unused room for a CDN.
     */
    public static function splitFor(array $build, string $publicDir): bool
    {
        self::$split = null;
        if (self::$cur === null) return false;
        $dir = (string)($build['dir'] ?? '');
        $slug = (string)($build['slug'] ?? '');
        $list = $publicDir . '/' . self::EAGER_DIR . '/' . $slug . '.json';
        if ($slug === '' || !preg_match('/^[a-z0-9-]+$/', $slug) || !is_file($list) || !is_file($dir . '/i18n.js')) return false;
        if (!str_contains((string)file_get_contents($dir . '/i18n.js', false, null, 0, 6000), 'Deferred namespaces')) return false;
        $d = json_decode((string)file_get_contents($list), true);
        if (!is_array($d)) return false;
        $groups = ['shell' => true];
        foreach ((array)($d['groups'] ?? []) as $g) if (is_string($g)) $groups[$g] = true;
        $keys = [];
        foreach ((array)($d['keys'] ?? []) as $k) if (is_string($k)) $keys[$k] = true;
        // "since": keys that newer builds read at start, {"0.16": [key, …]}; the dev build and releases from that number get them inline, older releases ship what they shipped.
        $ver = (string)($build['version'] ?? '');
        foreach ((array)($d['since'] ?? []) as $from => $more) {
            if ($ver === 'dev' || version_compare($ver, (string)$from, '>=')) foreach ((array)$more as $k) if (is_string($k)) $keys[$k] = true;
        }
        self::$split = ['eager' => $groups, 'keys' => $keys, 'dir' => $publicDir . '/assets/lang/cache/ns', 'url' => '/assets/lang/cache/ns/', 'slug' => $slug,
            'version' => (string)($build['version'] ?? 'v')];
        return true;
    }

    /** The cached bundle files of the page's deferred groups (for "Save for offline"): [url, …]. */
    public static function deferredUrls(): array
    {
        if (self::$split === null || self::$cur === null) return [];
        $sp = self::splitStrings(array_diff_key(self::$cur['strings'], self::serverKeys()), false);
        return $sp === null ? [] : array_values(array_unique(array_values($sp['deferred'])));
    }

    /** {strings: the part shipped inline, deferred: group => url}; null when nothing would be deferred. */
    private static function splitStrings(array $strings, bool $write = true): ?array
    {
        $sp = self::$split;
        $inline = []; $groups = [];
        foreach ($strings as $k => $v) {
            $k = (string)$k;
            $dot = strpos($k, '.');
            if ($dot === false || $dot === 0) { $inline[$k] = $v; continue; }
            $g = substr($k, 0, $dot);
            if (isset($sp['eager'][$g])) { $inline[$k] = $v; continue; }
            if (isset($sp['keys'][$k])) $inline[$k] = $v;    // read at start: also ships whole; the group file repeats it, harmless
            $groups[$g][$k] = $v;
        }
        if (!$groups) return null;
        $flags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE;
        ksort($groups);
        // bundle: a group of 12 KB or more is a file of its own; smaller ones join the next small ones up to 12 KB
        $bundles = []; $open = null; $openSize = 0;
        foreach ($groups as $g => $kv) {
            $json = (string)json_encode((object)$kv, $flags);
            if (strlen($json) >= self::BUNDLE_MIN) { $bundles[] = [[$g], $kv]; continue; }
            if ($open === null) { $open = [[], []]; $openSize = 0; }
            $open[0][] = $g; $open[1] = array_merge($open[1], $kv); $openSize += strlen($json);
            if ($openSize >= self::BUNDLE_MIN) { $bundles[] = $open; $open = null; }
        }
        if ($open !== null) $bundles[] = $open;
        $deferred = [];
        $loc = preg_replace('/[^a-z0-9-]+/i', '-', (string)self::$cur['locale']);
        foreach ($bundles as [$names, $kv]) {
            $json = (string)json_encode((object)$kv, $flags);
            $file = $sp['slug'] . '-' . preg_replace('/[^a-z0-9.]+/i', '-', $sp['version']) . '-' . $loc . '-' . substr(sha1($json), 0, 12) . '.json';
            if ($write && !is_file($sp['dir'] . '/' . $file)) {
                if (!is_dir($sp['dir']) && !@mkdir($sp['dir'], 0775, true) && !is_dir($sp['dir'])) return null;   // cannot cache: ship it whole
                $tmp = $sp['dir'] . '/' . $file . '.' . getmypid() . '.tmp';
                if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $sp['dir'] . '/' . $file)) { @unlink($tmp); return null; }
                // an older bundle of this build and language is of no use once its words changed: keep two weeks for pages already open (one still in use is written again when missing)
                $pre = $sp['slug'] . '-' . preg_replace('/[^a-z0-9.]+/i', '-', $sp['version']) . '-' . $loc . '-';
                foreach (glob($sp['dir'] . '/' . $pre . '*.json') ?: [] as $old) if ($old !== $sp['dir'] . '/' . $file && filemtime($old) < time() - 14 * 86400) @unlink($old);
            }
            foreach ($names as $g) $deferred[$g] = $sp['url'] . $file;
        }
        return ['strings' => $inline, 'deferred' => $deferred];
    }
}

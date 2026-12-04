<?php
// One-shot unpacker for the /radweg/ release on Hetzner Webhosting (no SSH there, and FTP needs a
// round trip per file: ~23 000 files took 1–2 h). The "Upload to Hetzner" step of
// .github/workflows/pages-viewer.yml uploads this script together with site.zip into a fresh
// random folder next to the target, calls it over HTTPS step by step (each call stays well below
// PHP's max_execution_time) and deletes the folder afterwards, also when something failed.
//
// __TOKEN_SHA256__ and __TARGET__ are filled in per run: a new random token each time, only its
// hash is in this file. Paths are relative to this script's folder, so it works wherever the
// webspace lives.
//
// POST action=ping    → reachable over HTTPS (before the archive is uploaded)
// POST action=check   → is ZipArchive there, does the archive open
// POST action=extract → unpack the next entries into <target>.new (call until done)
// POST action=swap    → <target> → <target>.old, <target>.new → <target>
// POST action=cleanup → delete <target>.old (call until done)

header('Content-Type: application/json');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

const TOKEN_SHA256 = '__TOKEN_SHA256__';
const TARGET = '__TARGET__';
const BUDGET_S = 20;

function done(int $code, array $body): void {
  http_response_code($code);
  echo json_encode($body), "\n";
  exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') done(405, ['error' => 'POST only']);
$token = (string)($_POST['token'] ?? '');
if (strlen(TOKEN_SHA256) !== 64 || !hash_equals(TOKEN_SHA256, hash('sha256', $token))) {
  done(403, ['error' => 'forbidden']);
}
if (!preg_match('/^[A-Za-z0-9_-]+$/', TARGET)) done(500, ['error' => 'bad target']);

@set_time_limit(60);
$parent = dirname(__DIR__);
$target = $parent . '/' . TARGET;
$new = $target . '.new';
$old = $target . '.old';
$zipPath = __DIR__ . '/site.zip';
$start = microtime(true);
$inBudget = fn() => microtime(true) - $start < BUDGET_S;

/** Deletes $dir depth-first until the time budget runs out; true when it is gone. */
function removeTree(string $dir, callable $inBudget): bool {
  if (!file_exists($dir) && !is_link($dir)) return true;
  if (is_file($dir) || is_link($dir)) return unlink($dir);
  $it = new RecursiveIteratorIterator(
    new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
    RecursiveIteratorIterator::CHILD_FIRST
  );
  foreach ($it as $f) {
    if (!$inBudget()) return false;
    $f->isDir() && !$f->isLink() ? rmdir($f->getPathname()) : unlink($f->getPathname());
  }
  return rmdir($dir);
}

switch ((string)($_POST['action'] ?? '')) {
  case 'ping':
    done(200, ['ok' => true, 'zip' => class_exists('ZipArchive'), 'php' => PHP_VERSION]);

  case 'check':
    if (!class_exists('ZipArchive')) done(500, ['error' => 'ZipArchive missing']);
    $zip = new ZipArchive();
    if ($zip->open($zipPath, ZipArchive::RDONLY) !== true) done(500, ['error' => 'cannot open site.zip']);
    $n = $zip->numFiles;
    $zip->close();
    // Leftovers of an aborted run must not end up in this release.
    if (!removeTree($new, $inBudget)) done(500, ['error' => 'could not clear ' . TARGET . '.new in time']);
    done(200, ['ok' => true, 'entries' => $n, 'php' => PHP_VERSION]);

  case 'extract':
    $from = max(0, (int)($_POST['from'] ?? 0));
    $zip = new ZipArchive();
    if ($zip->open($zipPath, ZipArchive::RDONLY) !== true) done(500, ['error' => 'cannot open site.zip']);
    $n = $zip->numFiles;
    if (!is_dir($new) && !mkdir($new, 0755, true)) done(500, ['error' => 'mkdir failed']);
    $i = $from;
    while ($i < $n && $inBudget()) {
      $batch = [];
      for ($j = $i; $j < min($n, $i + 200); $j++) {
        $name = $zip->getNameIndex($j);
        if ($name === false || str_contains($name, '..') || str_starts_with($name, '/')) {
          done(500, ['error' => "bad entry $j"]);
        }
        $batch[] = $name;
      }
      if (!$zip->extractTo($new, $batch)) done(500, ['error' => "extract failed at $i"]);
      $i = $j;
    }
    $zip->close();
    done(200, ['next' => $i, 'total' => $n, 'done' => $i >= $n]);

  case 'swap':
    if (!is_dir($new)) done(500, ['error' => TARGET . '.new missing']);
    if (!removeTree($old, $inBudget)) done(500, ['error' => 'old leftover not removed in time']);
    if (is_dir($target) && !rename($target, $old)) done(500, ['error' => 'rename current failed']);
    if (!rename($new, $target)) {
      if (is_dir($old)) rename($old, $target);
      done(500, ['error' => 'rename new failed, rolled back']);
    }
    done(200, ['ok' => true]);

  case 'cleanup':
    done(200, ['done' => removeTree($old, $inBudget)]);

  default:
    done(400, ['error' => 'unknown action']);
}

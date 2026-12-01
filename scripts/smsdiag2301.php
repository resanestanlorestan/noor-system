<?php
// استاب تشخیصی پیامک — node را از /proc می‌یابد و sms-diag-2301.js اپ را
// اجرا می‌کند؛ خروجی JSON و خودحذف پس از نخستین پاسخ موفق.
header('Content-Type: application/json');
$K = 'tR9Xm4Kp7Vb2Nw6Q';
if (!hash_equals($K, $_GET['k'] ?? '')) { http_response_code(403); exit; }
$H = '/home/epqoisdl';
$APP = $H . '/noor-system';
$o = ['ok' => false];
$node = null;
foreach (glob('/proc/[0-9]*/comm') ?: [] as $cf) {
    $comm = @file_get_contents($cf);
    if (is_string($comm) && strpos($comm, 'next-server') === 0) {
        $exe = @readlink(str_replace('/comm', '/exe', $cf));
        if ($exe && is_executable($exe)) { $node = $exe; break; }
    }
}
$o['node'] = $node ? 'found' : 'not found';
if ($node) {
    $p = proc_open($node . ' ' . $APP . '/sms-diag-2301.js 2>&1', [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    $raw = '';
    if (is_resource($p)) {
        stream_set_blocking($pipes[1], false);
        stream_set_blocking($pipes[2], false);
        $deadline = time() + 60;
        while (time() < $deadline) {
            $r = [$pipes[1], $pipes[2]]; $w = null; $x = null;
            if (!stream_select($r, $w, $x, 1)) continue;
            foreach ($r as $st) { $raw .= fread($st, 4096); }
            if (!proc_get_status($p)['running']) break;
        }
        proc_close($p);
    }
    $o['diag_raw'] = trim((string)$raw);
    $j = json_decode((string)$raw, true);
    $o['ok'] = is_array($j) && !empty($j['ok']);
    // خودحذف فقط در پاسخ موفق؛ در شکست برای تلاش بعدی می‌ماند
    if ($o['ok']) @unlink(__FILE__);
} else {
    $o['diag_raw'] = 'node not found';
}
echo json_encode($o);

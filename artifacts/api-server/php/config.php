<?php
declare(strict_types=1);

function envv(string $key, string $default = ''): string {
    $v = getenv($key);
    return $v === false || $v === '' ? $default : $v;
}
function db(): PDO {
    static $pdo;
    if ($pdo instanceof PDO) return $pdo;
    $dsn = 'mysql:host='.envv('DB_HOST','127.0.0.1').';port='.envv('DB_PORT','3306').';dbname='.envv('DB_DATABASE','law_office').';charset=utf8mb4';
    $pdo = new PDO($dsn, envv('DB_USERNAME','law_office'), envv('DB_PASSWORD'), [
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES=>false,
    ]);
    return $pdo;
}
function json_out(mixed $value, int $status=200): never {
    http_response_code($status); header('Content-Type: application/json; charset=utf-8');
    echo json_encode($value, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES); exit;
}
function fail(string $message, int $status=400): never { json_out(['error'=>$message], $status); }
function body(): array {
    $v=json_decode(file_get_contents('php://input') ?: '{}', true);
    return is_array($v) ? $v : fail('JSON inválido',422);
}
function require_auth(): array {
    if (empty($_SESSION['user_id'])) fail('Sessão ausente ou expirada',401);
    $s=$_SESSION['user']; return is_array($s) ? $s : fail('Sessão ausente ou expirada',401);
}
function csrf(): void {
    if (!isset($_SESSION['csrf'])) $_SESSION['csrf']=bin2hex(random_bytes(32));
    setcookie('csrf_token', $_SESSION['csrf'], ['httponly'=>false,'samesite'=>'Lax','secure'=>!empty($_SERVER['HTTPS']),'path'=>'/']);
    $login = str_ends_with(parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '', '/auth/login');
    if (!$login && in_array($_SERVER['REQUEST_METHOD'],['POST','PATCH','DELETE'],true) &&
        !hash_equals((string)$_SESSION['csrf'], (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''))) fail('Token CSRF inválido',419);
}
function validate(array $d, array $required, array $enums=[]): void {
    foreach ($required as $k) if (!array_key_exists($k,$d) || $d[$k] === '' || $d[$k] === null) fail("Campo obrigatório: $k",422);
    foreach ($enums as $k=>$allowed) if (isset($d[$k]) && !in_array($d[$k],$allowed,true)) fail("Valor inválido: $k",422);
}
function q(string $sql, array $params=[]): PDOStatement { $s=db()->prepare($sql); $s->execute($params); return $s; }
function audit(string $action, string $entity, ?int $entityId = null): void {
    if (empty($_SESSION['user_id'])) return;
    q('INSERT INTO audit_logs(user_id,action,entity,entity_id,ip_address) VALUES(?,?,?,?,?)', [
        (int)$_SESSION['user_id'], $action, $entity, $entityId, $_SERVER['REMOTE_ADDR'] ?? 'unknown',
    ]);
}
function rowmap(array $r): array {
    foreach ($r as $k=>$v) if (is_numeric($v) && in_array($k,['id','client_id','process_id','processes_count','deadlines_count','responsible_user_id'],true)) $r[$k]=(int)$v;
    foreach (['amount'] as $k) if (isset($r[$k])) $r[$k]=(float)$r[$k];
    return $r;
}
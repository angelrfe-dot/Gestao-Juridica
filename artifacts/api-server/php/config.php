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
function valid_brazilian_cpf(string $value): bool {
    if (!preg_match('/^[0-9.\-\s]+$/', trim($value))) return false;
    $cpf = preg_replace('/\D/', '', $value);
    if (strlen($cpf) !== 11 || preg_match('/^(\d)\1{10}$/', $cpf)) return false;
    $digit = static function (string $numbers, int $firstWeight): int {
        $sum = 0;
        for ($i=0; $i<strlen($numbers); $i++) $sum += (int)$numbers[$i] * ($firstWeight-$i);
        $remainder = $sum % 11;
        return $remainder < 2 ? 0 : 11-$remainder;
    };
    $first = $digit(substr($cpf,0,9),10);
    $second = $digit(substr($cpf,0,9).$first,11);
    return (int)$cpf[9] === $first && (int)$cpf[10] === $second;
}
function valid_brazilian_cnpj(string $value): bool {
    $cnpj = strtoupper($value);
    if (preg_match('/[^A-Z0-9.\/\-\s]/', $cnpj)) return false;
    $cnpj = preg_replace('/[.\/\-\s]/', '', $cnpj);
    if (!preg_match('/^[A-Z0-9]{12}\d{2}$/', $cnpj) || preg_match('/^(\d)\1{13}$/', $cnpj)) return false;
    $values = array_map(static fn(string $character): int => ord($character)-48, str_split(substr($cnpj,0,12)));
    $calculate = static function (array $numbers, array $weights): int {
        $sum = 0;
        foreach ($numbers as $index=>$number) $sum += $number*$weights[$index];
        $remainder = $sum % 11;
        return $remainder < 2 ? 0 : 11-$remainder;
    };
    $first = $calculate($values,[5,4,3,2,9,8,7,6,5,4,3,2]);
    $second = $calculate([...$values,$first],[6,5,4,3,2,9,8,7,6,5,4,3,2]);
    return (int)$cnpj[12] === $first && (int)$cnpj[13] === $second;
}
function valid_brazilian_document(string $value, string $personType): bool {
    return $personType === 'individual' ? valid_brazilian_cpf($value) :
        ($personType === 'company' && valid_brazilian_cnpj($value));
}
function valid_brazilian_phone(string $value): bool {
    if (!preg_match('/^\+?[\d\s().-]+$/u', trim($value))) return false;
    $digits = preg_replace('/\D/', '', $value);
    if ((str_starts_with(trim($value), '+') || strlen($digits)>11) && str_starts_with($digits,'55')) $digits = substr($digits,2);
    return (bool)preg_match('/^[1-9]\d(?:[2-9]\d{7}|9\d{8})$/', $digits) &&
        !preg_match('/^(\d)\1+$/', $digits);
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
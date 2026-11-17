<?php
declare(strict_types=1);

function envFile(string $path): array
{
    if (!is_file($path)) {
        throw new RuntimeException('The local MariaDB connection file was not found.');
    }
    $values = parse_ini_file($path, false, INI_SCANNER_RAW);
    if (!is_array($values)) {
        throw new RuntimeException('The local MariaDB connection file could not be read.');
    }
    return $values;
}

function pgConnection(string $url): PDO
{
    $parts = parse_url($url);
    if (!is_array($parts) || empty($parts['host']) || empty($parts['path'])) {
        throw new RuntimeException('DATABASE_URL is not a valid PostgreSQL URL.');
    }
    parse_str($parts['query'] ?? '', $query);
    $dsn = 'pgsql:host='.$parts['host']
        .';port='.($parts['port'] ?? 5432)
        .';dbname='.ltrim(rawurldecode($parts['path']), '/')
        .';sslmode='.($query['sslmode'] ?? 'prefer');
    return new PDO($dsn, rawurldecode($parts['user'] ?? ''), rawurldecode($parts['pass'] ?? ''), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

$sourceConfig = envFile(__DIR__.'/.storage/mariadb/.env');
$source = new PDO(
    'mysql:host='.($sourceConfig['DB_HOST'] ?? '127.0.0.1')
        .';port='.($sourceConfig['DB_PORT'] ?? '3307')
        .';dbname='.($sourceConfig['DB_DATABASE'] ?? 'law_office')
        .';charset=utf8mb4',
    $sourceConfig['DB_USERNAME'] ?? 'law_office',
    $sourceConfig['DB_PASSWORD'] ?? '',
    [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ],
);
$target = pgConnection(getenv('DATABASE_URL') ?: '');

$migrations = [
    ['roles', 'office_roles', ['id', 'name']],
    ['permissions', 'office_permissions', ['id', 'name']],
    ['role_permissions', 'office_role_permissions', ['role_id', 'permission_id']],
    ['users', 'office_members', ['id', 'name', 'email', 'role_id', 'active']],
    ['clients', 'clients', [
        'id', 'person_type', 'name', 'document', 'email', 'phone', 'rg', 'birth_date',
        'marital_status', 'profession', 'whatsapp', 'zip_code', 'address', 'address_number',
        'complement', 'district', 'city', 'state', 'notes', 'status', 'created_at', 'updated_at',
    ]],
    ['processes', 'processes', [
        'id', 'case_number', 'client_id', 'responsible_user_id', 'area', 'court', 'venue',
        'jurisdiction', 'process_type', 'class_name', 'subject', 'opposing_party',
        'opposing_lawyer', 'status', 'priority', 'amount', 'distribution_date',
        'confidential', 'free_justice', 'notes', 'created_at', 'updated_at',
    ]],
    ['tasks', 'tasks', [
        'id', 'title', 'description', 'status', 'priority', 'due_date', 'client_id',
        'process_id', 'created_at',
    ]],
    ['deadlines', 'deadlines', [
        'id', 'description', 'due_date', 'status', 'priority', 'client_id', 'process_id', 'created_at',
    ]],
    ['appointments', 'appointments', [
        'id', 'title', 'kind', 'starts_at', 'location', 'online_url', 'status',
        'client_id', 'process_id', 'created_at',
    ]],
    ['audit_logs', 'audit_logs', [
        'id', 'legacy_user_id', 'action', 'entity', 'entity_id', 'ip_address', 'created_at',
    ], ['id', 'user_id', 'action', 'entity', 'entity_id', 'ip_address', 'created_at']],
];

$emptyCheck = [
    'office_roles', 'office_permissions', 'office_role_permissions', 'office_members',
    'clients', 'processes', 'tasks', 'deadlines', 'appointments', 'audit_logs',
];
$target->beginTransaction();
try {
    foreach ($emptyCheck as $table) {
        $count = (int)$target->query('SELECT COUNT(*) FROM "'.$table.'"')->fetchColumn();
        if ($count !== 0) {
            throw new RuntimeException('Migration stopped because PostgreSQL already contains business data.');
        }
    }

    $totalRows = 0;
    foreach ($migrations as $migration) {
        [$sourceTable, $targetTable, $columns] = $migration;
        $sourceColumns = $migration[3] ?? $columns;
        $rows = $source->query('SELECT '.implode(', ', array_map(
            static fn(string $column): string => '`'.$column.'`',
            $sourceColumns,
        )).' FROM `'.$sourceTable.'`')->fetchAll();
        if (!$rows) continue;

        $quotedColumns = implode(', ', array_map(
            static fn(string $column): string => '"'.$column.'"',
            $columns,
        ));
        $insert = $target->prepare(
            'INSERT INTO "'.$targetTable.'" ('.$quotedColumns.') VALUES ('
            .implode(', ', array_fill(0, count($columns), '?')).')',
        );
        foreach ($rows as $row) {
            $insert->execute(array_values($row));
            $totalRows++;
        }
    }

    foreach (['clients', 'processes', 'tasks', 'deadlines', 'appointments', 'audit_logs'] as $table) {
        $target->exec(
            "SELECT setval(pg_get_serial_sequence('{$table}', 'id'), "
            ."GREATEST(COALESCE((SELECT MAX(id) FROM \"{$table}\"), 1), 1), "
            ."EXISTS(SELECT 1 FROM \"{$table}\"))",
        );
    }

    $target->commit();
    fwrite(STDOUT, "Migrated {$totalRows} existing records. MariaDB source was left unchanged.\n");
} catch (Throwable $error) {
    if ($target->inTransaction()) $target->rollBack();
    fwrite(STDERR, $error->getMessage()."\n");
    exit(1);
}

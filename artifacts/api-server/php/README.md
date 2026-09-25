# API PHP

PHP 8.1+, PDO and MariaDB/MySQL implementation of the contract mounted at
`/api`. Development starts with `pnpm --filter @workspace/api-server run dev`.
Set `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` and `DB_PASSWORD` to use
an existing database. Without them, the script uses a loopback-only development
MariaDB data directory (`php/.storage`, never commit it).

The development seed account is **admin@example.test / ChangeMe123!**. It is
only for local preview and must be replaced before any production deployment.
Database credentials must be supplied through environment/secrets in production.
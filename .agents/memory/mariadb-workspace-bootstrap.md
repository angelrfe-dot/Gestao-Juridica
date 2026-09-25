---
name: MariaDB workspace bootstrap
description: Environment-specific constraints for the PHP/MariaDB preview service.
---

The local PHP preview must initialize MariaDB with `mariadb-install-db`, not the unsupported `mariadbd --initialize-insecure` option, and it must pass an explicit socket path because the workspace may not have `/run/mysqld`.

**Why:** MariaDB 10.11 in this environment otherwise exits before opening the TCP port. The workflow restarts the database while retaining its data directory, so regenerating the application password on every start breaks the next PHP connection.

**How to apply:** Keep the local database directory private and persist its generated app password in a mode-0600 file; reuse that password on later workflow starts. External MariaDB connections should continue to use the documented DB_* environment variables.
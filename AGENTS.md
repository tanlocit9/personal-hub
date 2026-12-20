# Personal Hub

The project is in active development. When the schema changes, update the current migrations directly and verify them with a new data directory or an explicit `--fresh` reset of a temporary database. Leave backward compatibility and legacy migration paths out of scope unless requested.

Use the shared SQLite database and the single ordered migration sequence in `migrations/` for all modules.

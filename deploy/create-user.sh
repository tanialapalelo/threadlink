#!/bin/sh
# Postgres runs this once, when the database is new. The API gets a user that
# owns this one database and is not a superuser.
set -eu

psql -v ON_ERROR_STOP=1 -v password="$APP_PASSWORD" -U postgres -d threadlink <<'SQL'
CREATE ROLE threadlink LOGIN PASSWORD :'password';
ALTER DATABASE threadlink OWNER TO threadlink;
REVOKE CONNECT ON DATABASE threadlink FROM PUBLIC;
SQL

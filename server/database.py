"""Account storage: local SQLite, or persistent PostgreSQL for hosted services."""
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import os
import sqlite3
import threading

from book_source import SourceError

SCHEMA = '''
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, password TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS studies(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, revision INTEGER NOT NULL DEFAULT 0, data TEXT, previous TEXT, previous_at TEXT, updated BIGINT);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
'''


class PostgresConnection:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, query, parameters=()):
        # SQL is authored by Barden; values always remain bound parameters.
        return self.connection.execute(query.replace('?', '%s'), parameters)


class Database:
    def __init__(self, filename, url=''):
        self.filename, self.url = str(filename), url
        self.postgres = bool(url)
        self.slots = threading.BoundedSemaphore(8)
        self.integrity_errors = (sqlite3.IntegrityError,)
        if self.postgres:
            parsed = urlsplit(url)
            if parsed.scheme not in ('postgres', 'postgresql') or not parsed.hostname or not parsed.path.strip('/'):
                raise ValueError('BARDEN_DATABASE_URL must be a PostgreSQL connection URL')
            ssl = parse_qs(parsed.query).get('sslmode', ['require'])[0]
            if parsed.hostname not in ('localhost', '127.0.0.1', '::1') and ssl not in ('require', 'verify-ca', 'verify-full'):
                raise ValueError('Remote database connections require TLS')
            import psycopg
            from psycopg.rows import dict_row
            self.psycopg, self.row_factory, self.sslmode = psycopg, dict_row, ssl
            self.integrity_errors += (psycopg.errors.UniqueViolation,)
        else:
            Path(filename).parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with self.connect() as db:
            if not self.postgres:
                db.execute('PRAGMA journal_mode=WAL')
            for statement in SCHEMA.split(';'):
                if statement.strip():
                    db.execute(statement)
        if not self.postgres:
            os.chmod(filename, 0o600)

    @contextmanager
    def connect(self):
        if not self.slots.acquire(timeout=3):
            raise SourceError('书房同步繁忙，请稍后重试。', 503, 'database-busy')
        try:
            if self.postgres:
                with self.psycopg.connect(self.url, sslmode=self.sslmode, connect_timeout=10,
                                          row_factory=self.row_factory, prepare_threshold=None) as db:
                    # Transaction-local settings work with Neon/PgBouncer pooled connections.
                    db.execute('SET LOCAL statement_timeout = 15000')
                    yield PostgresConnection(db)
            else:
                db = sqlite3.connect(self.filename, timeout=15)
                db.row_factory = sqlite3.Row
                db.execute('PRAGMA foreign_keys=ON')
                try:
                    with db:
                        yield db
                finally:
                    db.close()
        finally:
            self.slots.release()

    def lock_write(self, db):
        if not self.postgres:
            db.execute('BEGIN IMMEDIATE')

    @property
    def row_lock(self):
        return ' FOR UPDATE' if self.postgres else ''

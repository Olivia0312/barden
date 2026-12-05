"""Integration checks; use an isolated test database, never an existing user's database."""
from concurrent.futures import ThreadPoolExecutor
import os
import tempfile
import unittest
import uuid

from accounts import Accounts
from book_source import SourceError
from test_accounts import state


@unittest.skipUnless(os.environ.get('BARDEN_TEST_DATABASE_URL'), 'PostgreSQL test database not configured')
class PostgresTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.store = Accounts(self.directory.name+'/unused.sqlite3', os.environ['BARDEN_TEST_DATABASE_URL'])
        self.users = []

    def tearDown(self):
        with self.store.db() as db:
            for user in self.users:
                db.execute('DELETE FROM users WHERE id=?', (user['id'],))
        self.directory.cleanup()

    def register(self):
        user, token = self.store.authenticate({'email':uuid.uuid4().hex+'@example.test','password':'integration-only-password'},True)
        self.users.append(user)
        return user, token

    def test_persistence_isolation_restore_and_sessions(self):
        a, token = self.register(); b, _ = self.register()
        self.store.save(a['id'], {'revision':0,'state':state('A only')})
        second = Accounts(self.directory.name+'/also-unused.sqlite3', os.environ['BARDEN_TEST_DATABASE_URL'])
        self.assertEqual(second.user(token), a)
        self.assertEqual(second.study(a['id'])['state']['books'][0]['title'], 'A only')
        self.assertIsNone(second.study(b['id'])['state'])
        second.save(a['id'], {'revision':1,'state':state('restored')}, True)
        self.assertEqual(self.store.study(a['id'], True)['state']['books'][0]['title'], 'A only')
        self.assertIsNone(self.store.study(b['id'], True))
        second.logout(token)
        self.assertIsNone(self.store.user(token))

    def test_concurrent_saves_do_not_overwrite_and_rollback_is_clean(self):
        a, _ = self.register()
        def save(title):
            try:
                return self.store.save(a['id'], {'revision':0,'state':state(title)})['revision']
            except SourceError as error:
                return error.code
        with ThreadPoolExecutor(2) as workers:
            result = list(workers.map(save, ['first','second']))
        self.assertEqual(result.count(1), 1)
        self.assertEqual(result.count('storage-conflict'), 1)
        self.assertEqual(self.store.study(a['id'])['revision'], 1)
        self.store.save(a['id'], {'revision':1,'state':state('next')})
        self.assertEqual(self.store.study(a['id'])['revision'], 2)

    def test_duplicate_account_and_size_limit(self):
        a, _ = self.register()
        with self.assertRaises(SourceError) as error:
            self.store.authenticate({'email':a['email'],'password':'integration-only-password'},True)
        self.assertEqual(error.exception.code, 'exists')
        self.store.max_study = 1
        with self.assertRaises(SourceError):
            self.store.save(a['id'], {'revision':0,'state':state('too large')})
        self.assertIsNone(self.store.study(a['id'])['state'])

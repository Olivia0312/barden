import json
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
import requests
from accounts import Accounts, AccountServer
from test_books import FixtureSource

PASSWORD='fixture-password-only'
def state(title):
    return {'version':9,'books':[{'id':'b','title':title,'author':'fixture','chapters':[{'title':'正文','text':'private body'}]}],'notes':[],'highlights':[],'settings':{}}

class AccountTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory();self.filename=Path(self.directory.name)/'private.sqlite3'
        self.server=AccountServer(('127.0.0.1',0),self.filename,factory=FixtureSource)
        threading.Thread(target=self.server.serve_forever,daemon=True).start();self.base='http://127.0.0.1:'+str(self.server.server_port)
        self.clients=[]
    def tearDown(self):
        for client in self.clients:client.close()
        self.server.shutdown();self.server.server_close();self.directory.cleanup()
    def client(self,email):
        client=requests.Session();self.clients.append(client);client.headers.update({'X-Barden-Request':'1'})
        result=client.post(self.base+'/api/auth/register',json={'email':email,'password':PASSWORD},timeout=10)
        self.assertEqual(result.status_code,200);self.assertNotIn('token',result.json());self.assertIn('HttpOnly',result.headers['Set-Cookie']);client.headers['X-Barden-Account']=result.json()['user']['id'];return client
    def save(self,client,title,revision=0,**extra):
        return client.post(self.base+'/api/study/save',json={'revision':revision,'state':state(title),**extra},timeout=5)
    def test_identity_data_revision_and_persistence(self):
        a=self.client('a@example.test');b=self.client('b@example.test')
        self.assertEqual(self.save(a,'A only',userId=b.headers['X-Barden-Account']).status_code,200)
        self.assertIsNone(b.get(self.base+'/api/study').json()['state'])
        self.assertEqual(self.save(b,'B only').status_code,200)
        self.assertEqual(a.get(self.base+'/api/study?userId='+b.headers['X-Barden-Account']).json()['state']['books'][0]['title'],'A only')
        self.assertEqual(self.save(a,'stale').status_code,409)
        store=Accounts(self.filename);self.assertEqual(store.study(a.headers['X-Barden-Account'])['state']['books'][0]['title'],'A only')
        with sqlite3.connect(self.filename) as db:
            password=db.execute('SELECT password FROM users LIMIT 1').fetchone()[0];token=db.execute('SELECT token FROM sessions LIMIT 1').fetchone()[0]
        self.assertNotEqual(password,PASSWORD);self.assertNotIn(token,[cookie.value for cookie in a.cookies])
    def test_cookie_switch_cannot_write_other_account(self):
        a=self.client('a@example.test');old=a.headers['X-Barden-Account'];self.save(a,'A only')
        login=a.post(self.base+'/api/auth/register',json={'email':'b@example.test','password':PASSWORD});new=login.json()['user']['id']
        self.assertEqual(self.save(a,'A stale tab').status_code,401)
        self.assertEqual(a.post(self.base+'/api/auth/logout',json={}).status_code,401)
        a.headers['X-Barden-Account']=new;self.assertIsNone(a.get(self.base+'/api/study').json()['state'])
        a.headers['X-Barden-Account']=old;self.assertEqual(a.get(self.base+'/api/study').status_code,401)
    def test_logout_csrf_expiry_and_book_session_owner(self):
        a=self.client('a@example.test');self.assertEqual(a.post(self.base+'/api/books/connect',json={'email':'fixture@example.test','password':'fixture'}).status_code,200)
        self.assertTrue(a.get(self.base+'/api/books/status').json()['connected'])
        login=a.post(self.base+'/api/auth/register',json={'email':'b@example.test','password':PASSWORD});a.headers['X-Barden-Account']=login.json()['user']['id']
        self.assertFalse(a.get(self.base+'/api/books/status').json()['connected'])
        self.assertEqual(a.post(self.base+'/api/books/search',json={'query':'test'}).status_code,401)
        self.assertEqual(a.post(self.base+'/api/study/save',json={'state':state('bad'),'revision':0},headers={'Origin':'https://attacker.invalid'}).status_code,403)
        self.assertEqual(a.get(self.base+'/api/auth/session',headers={'Host':'attacker.invalid'}).status_code,403)
        token=list(a.cookies)[0].value;self.assertEqual(a.post(self.base+'/api/auth/logout',json={}).status_code,200)
        self.assertEqual(a.get(self.base+'/api/study').status_code,401);self.assertEqual(a.get(self.base+'/api/music/status').status_code,401)
    def test_restore_point_is_private_and_bad_revision_changes_nothing(self):
        a=self.client('a@example.test');b=self.client('b@example.test');self.save(a,'original')
        result=a.post(self.base+'/api/study/restore',json={'revision':1,'state':state('restored')});self.assertEqual(result.status_code,200)
        self.assertEqual(a.get(self.base+'/api/study/previous').json()['previous']['state']['books'][0]['title'],'original')
        self.assertIsNone(b.get(self.base+'/api/study/previous').json()['previous'])
        result=a.post(self.base+'/api/study/restore',json={'revision':1,'state':state('stale')});self.assertEqual(result.status_code,409)
        self.assertEqual(a.get(self.base+'/api/study').json()['state']['books'][0]['title'],'restored')
    def test_password_login_validation_and_native_bearer(self):
        a=self.client('a@example.test');a.post(self.base+'/api/auth/logout',json={})
        self.assertEqual(a.post(self.base+'/api/auth/login',json={'email':'a@example.test','password':'wrong-password'}).status_code,401)
        reply=a.post(self.base+'/api/auth/login',json={'email':'A@EXAMPLE.TEST','password':PASSWORD},headers={'X-Barden-Native':'1'});self.assertEqual(reply.status_code,200)
        result=reply.json();b=requests.Session();self.clients.append(b);b.headers.update({'Authorization':'Bearer '+result['token'],'X-Barden-Account':result['user']['id'],'X-Barden-Request':'1'})
        self.assertEqual(b.get(self.base+'/api/study').status_code,200)
        self.assertEqual(b.get(self.base+'/server/.data/accounts.sqlite3').status_code,404)
        with self.server.accounts.db() as db:db.execute('UPDATE sessions SET expires=0')
        self.assertEqual(b.get(self.base+'/api/study').status_code,401)

if __name__=='__main__':unittest.main()

"""Private account service. User identity always comes from the server session."""
import argparse
import hashlib
import hmac
import http.cookies
import ipaddress
import json
import os
import re
import secrets
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

import requests
from app import Server, Handler
from book_source import SourceError
from database import Database

MAX_STUDY = 64 * 1024 * 1024
COOKIE = 'barden_session'
TTL = 7 * 86400


class Accounts:
    def __init__(self, filename, database_url='', max_users=0, max_study=MAX_STUDY):
        self.filename = str(filename)
        self.storage = Database(filename, database_url)
        self.max_users, self.max_study = max_users, max_study
        self.lock = threading.Lock()
        self.attempts = {}

    @contextmanager
    def db(self):
        with self.storage.connect() as connection:
            yield connection

    @staticmethod
    def digest(password, salt):
        return hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 600000).hex()

    @staticmethod
    def token_hash(token):
        return hashlib.sha256(token.encode()).hexdigest()

    def rate_limit(self, address, limit=20):
        now = time.monotonic()
        with self.lock:
            self.attempts = {k: [t for t in v if now-t < 600] for k, v in self.attempts.items() if v and now-v[-1] < 600}
            attempts = self.attempts.setdefault(address, [])
            if len(attempts) >= limit:
                raise SourceError('登录尝试过于频繁，请十分钟后重试。', 429, 'rate_limit')
            attempts.append(now)

    def authenticate(self, fields, register=False):
        email, password = fields.get('email'), fields.get('password')
        if not isinstance(email, str) or not re.fullmatch(r'[^\s@]{1,100}@[^\s@.]+(?:\.[^\s@.]+)+', email.strip()) or len(email) > 254:
            raise SourceError('请填写有效邮箱。', 400, 'input')
        if not isinstance(password, str) or not 10 <= len(password) <= 128:
            raise SourceError('密码需要 10–128 个字符。', 400, 'input')
        email = email.strip().casefold()
        if register:
            uid, salt = secrets.token_hex(16), secrets.token_hex(16)
            encoded = self.digest(password, salt)
            try:
                with self.db() as db:
                    self.storage.lock_write(db)
                    if self.storage.postgres:
                        db.execute('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE')
                    if self.max_users and db.execute('SELECT COUNT(*) AS count FROM users').fetchone()['count'] >= self.max_users:
                        raise SourceError('本轮试用名额已满，已有账号仍可登录。', 503, 'registration-full')
                    db.execute('INSERT INTO users VALUES(?,?,?,?,?)', (uid, email, salt, encoded, int(time.time())))
                    db.execute('INSERT INTO studies(user_id,revision) VALUES(?,0)', (uid,))
            except self.storage.integrity_errors:
                raise SourceError('此邮箱已注册，请使用密码登录。', 409, 'exists') from None
        else:
            with self.db() as db:
                row = db.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
            actual = self.digest(password, row['salt'] if row else '00'*16)
            if not row or not hmac.compare_digest(actual, row['password']):
                raise SourceError('邮箱或密码不正确。', 401, 'credentials')
            uid = row['id']
        token = secrets.token_urlsafe(40)
        with self.db() as db:
            db.execute('DELETE FROM sessions WHERE expires<?', (int(time.time()),))
            db.execute('INSERT INTO sessions VALUES(?,?,?)', (self.token_hash(token), uid, int(time.time())+TTL))
        return {'id': uid, 'email': email}, token

    def user(self, token):
        if not token or len(token) > 200:
            return None
        with self.db() as db:
            row = db.execute('SELECT users.id,users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token=? AND sessions.expires>?', (self.token_hash(token), int(time.time()))).fetchone()
        return dict(row) if row else None

    def logout(self, token):
        with self.db() as db:
            db.execute('DELETE FROM sessions WHERE token=?', (self.token_hash(token),))

    def study(self, uid, previous=False):
        with self.db() as db:
            row = db.execute('SELECT * FROM studies WHERE user_id=?', (uid,)).fetchone()
        if previous:
            return {'state': json.loads(row['previous']), 'createdAt': row['previous_at']} if row['previous'] else None
        return {'revision': row['revision'], 'state': json.loads(row['data']) if row['data'] else None}

    def save(self, uid, fields, restore=False):
        revision, data = fields.get('revision'), fields.get('state')
        if type(revision) is not int or revision < 0 or not isinstance(data, dict) or data.get('version') != 9 or not all(isinstance(data.get(k), list) for k in ['books','notes','highlights']) or not isinstance(data.get('settings'), dict):
            raise SourceError('书房数据不完整，未保存。', 400, 'input')
        with self.db() as db:
            self.storage.lock_write(db)
            row = db.execute('SELECT revision,data FROM studies WHERE user_id=?'+self.storage.row_lock, (uid,)).fetchone()
            if row['revision'] != revision:
                raise SourceError('书房已在另一台设备更新，请重新打开后继续。', 409, 'storage-conflict')
            if any(book.get('_contentUnchanged') for book in data['books'] if isinstance(book,dict)):
                existing = {book['id']: book for book in json.loads(row['data'] or '{"books":[]}')['books']}
                for book in data['books']:
                    if book.pop('_contentUnchanged',False):
                        old = existing.get(book.get('id'))
                        if old is None: raise SourceError('这本书尚未同步，请重新打开后重试。',400,'input')
                        for key in ['chapters','epub','cover']:
                            book.pop(key,None)
                            if key in old: book[key]=old[key]
            ids=set()
            for book in data['books']:
                if not isinstance(book,dict) or not isinstance(book.get('id'),str) or book['id'] in ids or not isinstance(book.get('title'),str) or not isinstance(book.get('chapters'),list) or not book['chapters'] or any(not isinstance(c,dict) or not isinstance(c.get('text'),str) for c in book['chapters']):
                    raise SourceError('图书数据不完整，未保存。',400,'input')
                ids.add(book['id'])
            text = json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
            if len(text.encode()) > self.max_study: raise SourceError(f'这份书房超过 {self.max_study//1024//1024} MB，暂时无法同步。',413,'too_large')
            if restore:
                db.execute('UPDATE studies SET previous=data,previous_at=? WHERE user_id=?', (time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), uid))
            db.execute('UPDATE studies SET data=?,revision=revision+1,updated=? WHERE user_id=?', (text, int(time.time()), uid))
        return {'revision': revision+1}


class AccountServer(Server):
    def __init__(self, address, database, public_origin='', database_url='', api_only=False, max_users=0, max_study=MAX_STUDY, **kwargs):
        self.accounts = Accounts(database, database_url, max_users, max_study)
        self.public_origin = public_origin.rstrip('/')
        self.api_only = api_only
        self.music_sessions = {}
        self.request_slots = threading.BoundedSemaphore(12)
        super().__init__(address, **kwargs)
        from functools import partial
        self.RequestHandlerClass = partial(AccountHandler, directory=str(Path(__file__).resolve().parents[1]))

    def get_request(self):
        request, address = super().get_request()
        request.settimeout(15)
        return request, address

    def process_request(self, request, address):
        if not self.request_slots.acquire(False):
            try:
                request.sendall(b'HTTP/1.0 503 Service Unavailable\r\nRetry-After: 5\r\nCache-Control: no-store\r\nContent-Length: 0\r\n\r\n')
            finally:
                self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except Exception:
            self.request_slots.release()
            raise

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.request_slots.release()


class AccountHandler(Handler):
    def serve_static(self, head):
        if self.server.api_only:
            self.send_error(404)
        else:
            super().serve_static(head)

    def can_connect_source(self):
        return self.server.public_origin.startswith('https://') or super().can_connect_source()

    def source_rate_key(self):
        return getattr(self, 'owner', None) or super().source_rate_key()

    def guard(self, mutation=False):
        host = self.headers.get('Host', '')
        origin = self.headers.get('Origin')
        allowed = self.server.public_origin or 'http://'+host
        allowed_host = urlsplit(self.server.public_origin).hostname
        if urlsplit('http://'+host).hostname not in self.server.hosts | ({allowed_host} if allowed_host else set()):
            raise SourceError('服务地址无效。', 403, 'host')
        if origin and origin != allowed:
            raise SourceError('请从 Barden 页面发起请求。', 403, 'origin')
        if mutation and self.headers.get('X-Barden-Request') != '1':
            raise SourceError('请求无效，请刷新后重试。', 403, 'csrf')

    def account_token(self):
        bearer = self.headers.get('Authorization', '')
        if bearer.startswith('Bearer '):
            return bearer[7:]
        try:
            cookies = http.cookies.SimpleCookie(self.headers.get('Cookie',''))
            return cookies[COOKIE].value if COOKIE in cookies else ''
        except http.cookies.CookieError:
            return ''

    def identity(self, required=True):
        user = self.server.accounts.user(self.account_token())
        if required and not user:
            raise SourceError('登录已过期，请重新登录。', 401, 'auth-required')
        if user and required and self.headers.get('X-Barden-Account') != user['id']:
            raise SourceError('当前登录账号已改变，请重新打开页面。', 401, 'account-changed')
        return user

    def account_body(self, large=False):
        try:
            length = int(self.headers.get('Content-Length','0'))
            if not 1 <= length <= (self.server.accounts.max_study+65536 if large else 8192) or self.headers.get('Content-Type','').split(';')[0] != 'application/json':
                raise ValueError()
            self.connection.settimeout(30)
            value = json.loads(self.rfile.read(length), parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
            if not isinstance(value,dict):
                raise ValueError()
            return value
        except (ValueError, OSError, RecursionError):
            raise SourceError('请求内容无效或过大。', 400, 'input') from None

    def token(self):
        token = super().token()
        session = self.server.session(token)
        return token if session and session.get('owner') == getattr(self, 'owner', None) else ''

    def connect(self, fields, old_token):
        # The base connector allocates its session before returning the cookie.
        return super().connect(fields, old_token)

    def api(self, mutation):
        try:
            self.guard(mutation)
            path = urlsplit(self.path).path
            if path == '/api/health' and not mutation:
                # Liveness only: frequent platform probes must not keep a sleeping database awake.
                self.json({'ok': True}); return
            if path == '/api/auth/session' and not mutation:
                self.json({'enabled': True, 'user': self.identity(False)}); return
            if path in ['/api/auth/register','/api/auth/login'] and mutation:
                if not self.server.public_origin.startswith('https://') and not ipaddress.ip_address(self.client_address[0]).is_loopback:
                    raise SourceError('登录需要 HTTPS 连接。', 403, 'https-required')
                fields = self.account_body()
                # Cloud reverse proxies share an IP; one person's mistakes must not lock out everyone.
                email = str(fields.get('email', ''))[:254].strip().casefold()
                self.server.accounts.rate_limit('account:'+hashlib.sha256(email.encode()).hexdigest())
                self.server.accounts.rate_limit('network:'+self.client_address[0], 200)
                user, token = self.server.accounts.authenticate(fields, path.endswith('/register'))
                self.account_json({'user':user, **({'token':token} if self.headers.get('X-Barden-Native')=='1' else {})}, token); return
            user = self.identity(); self.owner = user['id']
            if path == '/api/auth/logout' and mutation:
                self.server.accounts.logout(self.account_token());self.account_json({'ok':True}, '');return
            if path == '/api/study' and not mutation:
                self.json(self.server.accounts.study(self.owner));return
            if path == '/api/study/previous' and not mutation:
                self.json({'previous':self.server.accounts.study(self.owner, True)});return
            if path in ['/api/study/save','/api/study/restore'] and mutation:
                self.json(self.server.accounts.save(self.owner,self.account_body(True),path.endswith('/restore')));return
            if path.startswith('/api/music/'):
                self.music_proxy(path, mutation);return
            if path.startswith('/api/books/'):
                super().api(mutation);return
            raise SourceError('找不到此功能。',404,'not_found')
        except SourceError as error:
            self.json({'error':str(error),'code':error.code},error.status)
        except (BrokenPipeError,ConnectionResetError):
            pass
        except Exception:
            self.json({'error':'暂时无法完成请求，请稍后重试。','code':'internal'},500)

    def account_json(self, value, token):
        body=json.dumps(value).encode();self.send_response(200)
        secure='; Secure' if self.server.public_origin.startswith('https://') else ''
        self.send_header('Set-Cookie',f'{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age={TTL if token else 0}{secure}')
        self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)

    def music_proxy(self, path, mutation):
        if path.rsplit('/',1)[-1] not in ['status','verify','qr','check','sms-send','sms-login','resume-verification','disconnect','playlists','tracks','play']:
            raise SourceError('找不到此功能。',404,'not_found')
        with self.server.session_lock:
            item=self.server.music_sessions.setdefault(self.owner,{'lock':threading.Lock(),'cookie':''})
        with item['lock']:
            try:
                response=requests.request('POST' if mutation else 'GET','http://127.0.0.1:4174'+path,json=self.account_body() if mutation else None,headers={'Origin':'http://localhost:4173','X-Barden-Request':'1','X-Barden-Music-Owner':self.owner,'Cookie':item['cookie']},timeout=25)
                if 'barden_music' in response.cookies:
                    item['cookie']='barden_music='+response.cookies['barden_music']
                self.json(response.json(),response.status_code)
            except requests.RequestException:
                raise SourceError('音乐服务暂时无法连接。',502,'music-unavailable') from None


if __name__ == '__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=4180);parser.add_argument('--host',default='127.0.0.1');parser.add_argument('--database',default=os.environ.get('BARDEN_DATABASE_PATH',str(Path(__file__).parent/'.data/accounts.sqlite3')));parser.add_argument('--public-origin',default=os.environ.get('BARDEN_PUBLIC_ORIGIN',''));args=parser.parse_args()
    # Exact backend hostnames are explicit; never trust forwarded Host/Origin headers.
    backend_hosts=[host.strip().lower() for host in os.environ.get('BARDEN_BACKEND_HOSTS','').split(',') if host.strip()]
    if any(not re.fullmatch(r'[a-z0-9.-]+',host) for host in backend_hosts):
        parser.error('BARDEN_BACKEND_HOSTS must contain hostnames without ports or paths')
    server=AccountServer((args.host,args.port),args.database,args.public_origin,
        database_url=os.environ.get('BARDEN_DATABASE_URL',''),
        api_only=os.environ.get('BARDEN_API_ONLY')=='1',allowed_hosts=backend_hosts,
        max_users=int(os.environ.get('BARDEN_MAX_USERS','0')),
        max_study=int(os.environ.get('BARDEN_MAX_STUDY_MB','64'))*1024*1024)
    print(f'Barden accounts ready on port {args.port}',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()

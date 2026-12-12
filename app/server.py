"""Small HTTP service with a bounded experiment worker and a public static root.

Only web/ is served as files; source documents and server filesystem are not
exposed. This is a trusted-network demo deployment, without account management.
"""
import argparse
import csv
import hashlib
import io
import json
import mimetypes
import os
from pathlib import Path
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from .simulation import DEFAULTS, simulate, validate_config
from .scene import make_scene

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
RUNS = ROOT / 'artifacts' / 'runs'
LOCK = threading.Lock()
JOBS = {}
VERSION = '0.8.0'


def code_digest():
    digest = hashlib.sha256()
    for p in sorted((ROOT / 'app').glob('*.py')):
        digest.update(p.name.encode()); digest.update(p.read_bytes())
    return digest.hexdigest()


def run_job(identifier, config):
    try:
        result = simulate(config)
        result.update(id=identifier, code_digest=code_digest(), created_at=time.time())
        RUNS.mkdir(parents=True, exist_ok=True)
        temp = RUNS / (identifier + '.tmp')
        temp.write_text(json.dumps(result, ensure_ascii=False, allow_nan=False), encoding='utf-8')
        temp.replace(RUNS / (identifier + '.json'))
        with LOCK:
            JOBS[identifier] = dict(id=identifier, status='ready', outcome=result['status'])
    except Exception as error:
        with LOCK:
            JOBS[identifier] = dict(id=identifier, status='error', error=str(error))


class Handler(BaseHTTPRequestHandler):
    def send(self, status, body, content_type='application/json; charset=utf-8'):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/health':
            return self.send(200, dict(status='ok', version=VERSION))
        if path == '/api/bootstrap':
            return self.send(200, dict(defaults=DEFAULTS, scene=make_scene(), version=VERSION))
        if path == '/api/runs':
            rows = []
            for p in sorted(RUNS.glob('*.json'), reverse=True)[:50]:
                try:
                    r = json.loads(p.read_text())
                    rows.append({k: r[k] for k in ('id', 'status', 'created_at', 'config', 'metrics')})
                except (ValueError, KeyError):
                    pass
            return self.send(200, rows)
        match = re.fullmatch(r'/api/runs/([a-z0-9-]+)(/result|/csv)?', path)
        if match:
            identifier, suffix = match.groups()
            saved = RUNS / (identifier + '.json')
            if suffix and saved.exists():
                data = saved.read_bytes()
                if suffix == '/csv':
                    r = json.loads(data)
                    buf = io.StringIO()
                    w = csv.writer(buf)
                    w.writerow(['time_s','stage','rov_x','rov_y','rov_z','cable_used_m','distance_m','task_id','link_available','rejected','paid_out_length_m','speed_mps','tension_n','max_tension_n','ax_mps2','ay_mps2','az_mps2'])
                    for f in r['frames']:
                        w.writerow([f['time_s'], f['stage'], *f['rov'], f['cable_used'], f['traveled_m'], f['task_id'], f['link_available'], f['rejected'],f.get('paid_out_length',''),f.get('speed_mps',''),f.get('tension_n',''),f.get('max_tension_n',''),*f.get('acceleration',['','',''])])
                    return self.send(200, ('\ufeff'+buf.getvalue()).encode(), 'text/csv; charset=utf-8')
                return self.send(200, data)
            with LOCK:
                job = JOBS.get(identifier)
            if job:
                return self.send(200, job)
            if saved.exists():
                return self.send(200, dict(id=identifier, status='ready'))
            return self.send(404, dict(error='运行记录不存在'))
        if path.startswith('/api/'):
            return self.send(404, dict(error='接口不存在'))
        candidate = (WEB / (path.lstrip('/') or 'index.html')).resolve()
        if not candidate.is_relative_to(WEB) or not candidate.is_file():
            return self.send(404, dict(error='文件不存在'))
        mime = mimetypes.guess_type(candidate.name)[0] or 'application/octet-stream'
        self.send(200, candidate.read_bytes(), mime + ('; charset=utf-8' if mime.startswith('text/') or mime in ('application/javascript',) else ''))

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ('/api/runs', '/api/scene'):
            return self.send(404, dict(error='接口不存在'))
        try:
            n = int(self.headers.get('Content-Length', '0'))
            if not 0 < n <= 16384:
                return self.send(413, dict(error='请求大小无效'))
            cfg = validate_config(json.loads(self.rfile.read(n)))
        except (ValueError, TypeError, json.JSONDecodeError) as error:
            return self.send(400, dict(error=str(error)))
        if path == '/api/scene':
            return self.send(200, make_scene(cfg['scene'], cfg['depth']))
        with LOCK:
            if any(j['status'] == 'running' for j in JOBS.values()):
                return self.send(409, dict(error='服务器正在计算一个实验，请稍候'))
            identifier = str(time.time_ns()) + '-' + os.urandom(3).hex()
            JOBS[identifier] = dict(id=identifier, status='running')
        threading.Thread(target=run_job, args=(identifier, cfg), daemon=True).start()
        return self.send(202, dict(id=identifier, status='running'))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default='0.0.0.0')
    parser.add_argument('--port', type=int, default=8092)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f'Offshore Mooring serving on http://{args.host}:{args.port}', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()

"""index.html 하나에 CSS·JS·Supabase 라이브러리를 모두 넣은 단일 파일을 만든다.
사용: python3 tools/build-single.py [출력 경로]  (기본: dist/index.html)"""
import re, sys, pathlib, hashlib, base64
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist' / 'index.html'
read = lambda n: (root / n).read_text(encoding='utf-8')

# CSP: 인라인 스크립트는 해시로만 허용한다
INLINE = re.compile(r'<script(\s[^>]*)?>(.*?)</script>', re.S)
sha = lambda code: "'sha256-" + base64.b64encode(hashlib.sha256(code.encode('utf-8')).digest()).decode() + "'"
inline_hashes = lambda html: [sha(m.group(2)) for m in INLINE.finditer(html) if 'src=' not in (m.group(1) or '')]
CSP_RE = re.compile(r'(<meta http-equiv="Content-Security-Policy" content="[^"]*script-src )([^;"]*)')
# 인라인 스크립트를 고치고 CSP 해시를 안 바꾸면 사이트가 멈추므로, 배포 전에 여기서 막는다
for page in ['index.html', 'privacy.html']:
    h = read(page)
    m = CSP_RE.search(h)
    assert m, page + ' 에 CSP 가 없음'
    for x in inline_hashes(h):
        assert x in m.group(2), f'{page}: 인라인 스크립트 해시 {x} 가 CSP script-src 에 없음 (해시를 고쳐 주세요)'

def strip_module(src):
    src = re.sub(r"^import [^;]+;\s*$", '', src, flags=re.M)   # 모듈 import 제거
    return re.sub(r"^export ", '', src, flags=re.M)             # export 키워드 제거

MODULES = ['config.js', 'icons.js', 'flowers.js', 'ink.js', 'weather.js', 'calendar.js', 'wrapped.js', 'privacy.js', 'protect.js', 'api.js', 'meeting.js', 'app.js']
# 한 스코프로 합치므로 모듈 최상위 이름이 겹치면 안 된다
seen = {}
for n in MODULES:
    for name in re.findall(r"^(?:export )?(?:async )?(?:const|let|function|class) ([A-Za-z_$][\w$]*)", read(n), flags=re.M):
        assert name not in seen, f'최상위 이름 {name} 이(가) {seen.get(name)} 와 {n} 에 모두 있음'
        seen[name] = n
js = '\n'.join(strip_module(read(n)) for n in MODULES)
vendor = read('vendor/supabase-2.120.0.js')
for name, code in [('app', js), ('vendor', vendor)]:
    assert '</script' not in code.lower(), name + ' 에 </script 가 있어 인라인할 수 없음'
html = read('index.html')
html = re.sub(r'<link rel="stylesheet" href="styles\.css(\?v=[\w.]+)?">', lambda _: '<style>\n' + read('styles.css') + '\n</style>', html, count=1)
html = html.replace('<script src="vendor/supabase-2.120.0.js"></script>', '<script>\n' + vendor + '\n</script>')
html = re.sub(r'<script type="module" src="app\.js(\?v=[\w.]+)?"></script>', lambda _: '<script type="module">\n' + js + '\n</script>', html, count=1)
assert 'src="app.js' not in html and 'href="styles.css' not in html
# 단일 파일은 다른 곳에 올려 iframe 안에서 열 수도 있으므로 iframe 막기는 뺀다. 인라인 스크립트 해시를 새로 넣는다
html = re.sub(r'/\*frame\*/.*?/\*/frame\*/', '', html, count=1, flags=re.S)
html = CSP_RE.sub(lambda m: m.group(1) + "'self' " + ' '.join(inline_hashes(html)), html, count=1)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding='utf-8')
print(out, len(html.encode()), 'bytes')

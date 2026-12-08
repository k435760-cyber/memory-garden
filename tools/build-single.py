"""index.html 하나에 CSS·JS·Supabase 라이브러리를 모두 넣은 단일 파일을 만든다.
사용: python3 tools/build-single.py [출력 경로]  (기본: dist/index.html)"""
import re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist' / 'index.html'
read = lambda n: (root / n).read_text(encoding='utf-8')

def strip_module(src):
    src = re.sub(r"^import [^;]+;\s*$", '', src, flags=re.M)   # 모듈 import 제거
    return re.sub(r"^export ", '', src, flags=re.M)             # export 키워드 제거

MODULES = ['config.js', 'icons.js', 'flowers.js', 'ink.js', 'weather.js', 'calendar.js', 'wrapped.js', 'privacy.js', 'protect.js', 'api.js', 'app.js']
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
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n' + read('styles.css') + '\n</style>')
html = html.replace('<script src="vendor/supabase-2.120.0.js"></script>', '<script>\n' + vendor + '\n</script>')
html = html.replace('<script type="module" src="app.js"></script>', '<script type="module">\n' + js + '\n</script>')
assert 'src="app.js"' not in html and 'href="styles.css"' not in html
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding='utf-8')
print(out, len(html.encode()), 'bytes')

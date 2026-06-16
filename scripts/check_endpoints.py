import requests

paths = ['/login', '/signup']
for p in paths:
    url = f'http://127.0.0.1:5000{p}'
    try:
        r = requests.get(url, timeout=5)
        print(p, r.status_code, len(r.text))
    except Exception as e:
        print(p, 'ERROR', e)

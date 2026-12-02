#!/usr/bin/env python3
"""يجمع app/style.css و app/app.js في ملف واحد apps-script/Index.html جاهز للصق في Apps Script."""
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
css = (root / 'app/style.css').read_text(encoding='utf-8')
js = (root / 'app/app.js').read_text(encoding='utf-8')
for name, src in (('style.css', css), ('app.js', js)):
    if '<?' in src or '</script' in src.lower():
        raise SystemExit(f'{name} contains a sequence that breaks the Apps Script template')
html = f'''<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <base target="_top">
  <meta charset="utf-8">
  <!-- الملف ده متولد تلقائياً من app/style.css و app/app.js (tools/build.py) — متعدلوش بإيدك -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
{css}
  </style>
</head>
<body>
  <div id="app"><div class="boot"><div class="spinner"></div></div></div>
  <div id="sheet-root"></div>
  <div id="toast" role="status" aria-live="polite"></div>
  <script>window.INITIAL_DATA = <?!= boot ?>;</script>
  <script>
{js}
  </script>
</body>
</html>
'''
(root / 'apps-script/Index-full.html').write_text(html, encoding='utf-8')
print('wrote apps-script/Index.html', len(html), 'bytes')

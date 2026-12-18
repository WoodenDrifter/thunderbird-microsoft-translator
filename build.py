"""Build the installable XPI from a fixed list, excluding local settings/tests."""
import json
import pathlib
import zipfile

root = pathlib.Path(__file__).resolve().parent
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
files = ['manifest.json', 'translator.js', 'background.js', 'content.js',
         'popup.html', 'popup.js', 'options.html', 'options.js', 'ui.css', 'LICENSE']
out = root / 'dist' / f'thunderbird-microsoft-translator-{manifest["version"]}.xpi'
out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as archive:
    for name in files:
        archive.write(root / name, name)
with zipfile.ZipFile(out) as archive:
    assert archive.testzip() is None
    assert json.loads(archive.read('manifest.json')) == manifest
print(out)

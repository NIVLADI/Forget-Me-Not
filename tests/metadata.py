"""Offline image privacy regression checks. Requires Pillow and Node."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
from PIL import Image, PngImagePlugin

source = Path('index.js').read_text()
cleaner = source[source.index('  function orientationOnly'):source.index('  async function imageBlob')]
runner = cleaner + """
import fs from 'node:fs';
const path = process.argv[1];
const original = new Blob([fs.readFileSync(path)], {type: process.argv[2]});
const result = await cleanPhoto(original);
fs.writeFileSync(path + '.clean', new Uint8Array(await result.arrayBuffer()));
"""
with TemporaryDirectory() as tmp:
    for fmt in ['JPEG', 'PNG', 'WEBP']:
        for orientation in [1, 6]:
            path = Path(tmp) / fmt
            exif = Image.Exif()
            exif[274] = orientation
            exif[315] = 'private-author'
            exif[34853] = {1:'N', 2:(12, 34, 56)}
            png = PngImagePlugin.PngInfo()
            png.add_text('parameters', 'private-prompt')
            png.add_text('workflow', 'private-workflow', zip=True)
            png.add_itxt('caption', 'private-caption')
            image = Image.new('RGB', (32, 16), 'blue')
            image.putpixel((0,0), (255,0,0))
            image.save(path, format=fmt, exif=exif, pnginfo=png, progressive=True,
                       xmp=b'<x:xmpmeta>private-xmp</x:xmpmeta>')
            subprocess.run(['node','--input-type=module','-e',runner,str(path),'image/'+fmt.lower()],check=True)
            cleaned = Path(str(path)+'.clean')
            assert b'private-' not in cleaned.read_bytes()
            with Image.open(path) as old, Image.open(cleaned) as new:
                assert old.getexif().get_ifd(34853)
                assert not new.getexif().get_ifd(34853)
                assert new.getexif().get(274,1) == orientation
                assert old.tobytes() == new.tobytes()
                assert 'workflow' not in new.info
            print(fmt, orientation, 'OK')

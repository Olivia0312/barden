"""Copy approved originals, optimize delivery, and measure alpha bounds.

This does not paint, segment or remove a background. Transparent originals are
produced by image_gen; bounds are used for CSS placement and pointer hit testing.
"""
from pathlib import Path
from PIL import Image
import json
import shutil
import argparse

project = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path, help='Folder containing generation-records.json and approved originals')
design = parser.parse_args().source.resolve()
records = json.loads((design / 'generation-records.json').read_text())['records']
target = project / 'assets' / 'room-layers'
target.mkdir(parents=True, exist_ok=True)
(design / 'originals').mkdir(exist_ok=True)
metadata = {}
for record in records:
    name, path = record['id'], record['path']
    if not path:
        raise RuntimeError(f'Missing generated asset: {name}')
    shutil.copy2(path, design / 'originals' / (name + '.png'))
    image = Image.open(path)
    if name == 'empty-room':
        image.save(target / (name + '.webp'), quality=87, method=6)
        continue
    if image.mode != 'RGBA' or image.getchannel('A').getextrema()[0] != 0:
        raise RuntimeError(f'Asset has no genuine transparent background: {name}')
    image.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
    image.save(target / (name + '.webp'), quality=87, method=6)
    alpha = image.getchannel('A')
    bounds = alpha.point(lambda a: 255 if a > 32 else 0).getbbox()
    x, y, right, bottom = bounds
    metadata[name] = {'src': 'assets/room-layers/' + name + '.webp',
                      'width': image.width, 'height': image.height,
                      'bounds': {'x': x, 'y': y, 'width': right-x, 'height': bottom-y}}
(project / 'src' / 'room-assets.js').write_text('export const ROOM_ASSETS = ' + json.dumps(metadata, ensure_ascii=False, indent=2) + ';\n')
print(f'Prepared {len(metadata)} transparent assets and one empty room plate.')

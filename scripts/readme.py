# Packs the frames of scripts/readme.mjs into animated WebP files: python3 scripts/readme.py <frame dir>
import glob, os, re, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

def pack(key):
    files = sorted(glob.glob(f'{sys.argv[1]}/{key}-*.png'))
    frames = [Image.open(f).convert('RGB') for f in files]
    out = f'docs/{key}.webp'
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=33, loop=0, quality=62, method=5)
    return f'{out}: {len(files)} frames, {os.path.getsize(out) // 1024} KB'

if __name__ == '__main__':
    keys = sorted({re.sub(r'-\d+\.png$', '', os.path.basename(f)) for f in glob.glob(f'{sys.argv[1]}/*.png')})
    with ProcessPoolExecutor(8) as ex:
        print('\n'.join(ex.map(pack, keys)))

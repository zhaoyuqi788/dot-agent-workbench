import argparse
import sys

from PIL import Image


def prepare(source, output, reference=None, pixel=False):
    with Image.open(source) as image:
        if image.width > 3072 or image.height > 2048 or abs(image.width / image.height - 1.5) > 0.045:
            raise ValueError("图集尺寸不符合六格布局")
        if image.width < 720 or "A" not in image.getbands():
            raise ValueError("图集缺少透明通道或分辨率不足")
        image = image.convert("RGBA")
    cells = []
    for i in range(6):
        col, row = i % 3, i // 3
        tile = image.crop((col * image.width // 3, row * image.height // 2,
                           (col + 1) * image.width // 3, (row + 1) * image.height // 2))
        alpha = tile.getchannel("A")
        if sum(alpha.histogram()[:24]) < tile.width * tile.height * 0.12:
            raise ValueError("图格背景没有有效透明区域")
        mask = alpha.point(lambda value: 255 if value > 100 else 0)
        bounds = mask.getbbox()
        if not bounds:
            raise ValueError("图格缺少角色")
        x0, y0, x1, y1 = bounds
        min_height = 0.32 if x1-x0 >= tile.width*0.55 else 0.38
        if (x1-x0 < tile.width*0.24 or y1-y0 < tile.height*min_height or
                x0 < 1 or y0 < 1 or x1 >= tile.width or y1 >= tile.height):
            raise ValueError("角色缺失、越界或被切边")
        inset = max(2, round(tile.width*0.012))
        cells.append(tile.crop((max(0,x0-inset), max(0,y0-inset),
                                min(tile.width,x1+inset), min(tile.height,y1+inset))))
    heights = sorted(cell.height for cell in cells)
    if heights[-1] > heights[0]*1.38:
        raise ValueError("各姿态的角色比例相差过大")
    atlas = Image.new("RGBA", (768,512))
    resampling = Image.Resampling.NEAREST if pixel else Image.Resampling.LANCZOS
    for index, cell in enumerate(cells):
        scale = min(226/max(c.width for c in cells),230/heights[-1])
        cell = cell.resize((max(1,round(cell.width*scale)), max(1,round(cell.height*scale))), resampling)
        atlas.alpha_composite(cell,(index%3*256+(256-cell.width)//2,(index//3+1)*256-10-cell.height))
    def palette(im):
        small = im.convert("RGBA")
        return [ch.histogram(mask=small.getchannel("A").point(lambda v: 255 if v>170 else 0))
                for ch in small.convert("RGB").split()]
    if reference:
        with Image.open(reference) as ref:
            first, second = palette(ref), palette(atlas)
        def bins(channel):
            total = max(1,sum(channel))
            return [sum(channel[i:i+32])/total for i in range(0,256,32)]
        drift = sum(abs(a-b) for one,two in zip(first,second) for a,b in zip(bins(one),bins(two)))/6
        if drift > 0.48:
            raise ValueError("扩展表情与基础形象的颜色不一致")
    atlas.save(output, "WEBP", quality=89, method=5, exact=True, lossless=pixel)


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--portrait":
            with Image.open(sys.argv[2]) as image:
                w, h = image.size
                avatar = image.crop((w // 3, 0, 2 * w // 3, h // 2))
                avatar.thumbnail((160, 160), Image.Resampling.LANCZOS)
                avatar.save(sys.stdout.buffer, "WEBP", quality=90)
            sys.exit(0)
        parser = argparse.ArgumentParser()
        parser.add_argument("source")
        parser.add_argument("output")
        parser.add_argument("reference", nargs="?")
        parser.add_argument("--pixel", action="store_true")
        prepare(**vars(parser.parse_args()))
    except (ValueError, OSError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)

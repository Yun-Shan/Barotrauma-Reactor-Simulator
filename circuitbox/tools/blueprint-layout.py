"""Measure circuit-box connectors and draw review sheets without running the game."""
import hashlib
import json
import math
import sys
from pathlib import Path
import xml.etree.ElementTree as ET
from PIL import Image, ImageColor, ImageDraw, ImageFont

def fonts(game):
    base = Path(game) / 'Content/Fonts'
    return {
        'body': ImageFont.truetype(str(base / 'NotoSans/NotoSansCJKsc-Medium.otf'), 16),
        'header': ImageFont.truetype(str(base / 'NotoSans/NotoSansCJKsc-Bold.otf'), 32),
        'zh': ImageFont.truetype(str(base / 'NotoSans/NotoSansCJKsc-Bold.otf'), 20),
        'en': ImageFont.truetype(str(base / 'Exo2-Bold.ttf'), 20),
    }


def translations(game, language):
    result = {}
    for filename in (Path(game) / 'Content/Texts' / language).glob('*.xml'):
        for node in ET.parse(filename).getroot():
            if node.text and node.tag not in result:
                result[node.tag] = node.text
    return result


def localize(key, texts):
    parts = key.split('~')
    value = texts.get(parts[0], parts[0])
    for p in parts[1:]:
        if '=' in p:
            k, v = p.split('=', 1)
            value = value.replace(k, v)
    return value


def metrics(game, catalog):
    ff = fonts(game)
    items = {}
    for filename in (Path(game) / 'Content/Items/Electricity').glob('*.xml'):
        for node in ET.parse(filename).getroot().iter():
            if node.tag.lower() == 'item' and node.get('identifier'):
                items[node.get('identifier')] = node
    langs = {k: translations(game, k) for k in ['English', 'SimplifiedChinese']}

    def labels(identifier):
        node = items.get(identifier)
        if node is None:
            return {}
        result = labels(node.get('variantof')) if node.get('variantof') else {}
        for panel in node:
            if panel.tag.lower() == 'connectionpanel':
                for pin in panel:
                    if pin.tag.lower() in ('input', 'output'):
                        result[pin.get('name')] = pin.get('displayname', pin.get('name'))
        return result

    components = {}
    for identifier, entry in catalog.items():
        names = labels(identifier)
        dimensions = []
        connector_text = {}
        for lang, texts in langs.items():
            font = ff['en' if lang == 'English' else 'zh']
            widths = []
            for direction in ['inputs', 'outputs']:
                strings = [localize(names.get(pin, pin), texts) for pin in entry[direction]]
                connector_text[lang + '/' + direction] = strings
                widths.append(max([0] + [32 + 8 + font.getlength(s.upper()) for s in strings]))
            dimensions.append(math.ceil(sum(widths) + 64))
        components[identifier] = {
            'width': max(dimensions) + 16,
            'height': 64 + 32 * max(len(entry['inputs']), len(entry['outputs'])),
            'header': 48, 'connectorLabels': connector_text,
        }
    advances = {}
    extra = '±×÷πΔδσ％≤≥→①②③④⑤⑥⑦⑧⑨⑩（）【】；，。：“”‘’、·—…℃²³αβ'
    chars = ''.join(map(chr, range(32, 256))) + extra
    for role in ['body', 'header']:
        advances[role] = {ch: ff[role].getlength(ch) for ch in chars}
    return {
        'game': str(game), 'profile': '20px connector fonts, English and Simplified Chinese; 16px body; 32px title; 1x GUI scale; extra 16px connector margin',
        'sourceCommit': '5332d91fe05e051db61360136b317389b5f5e3f3',
        'rules': {'connector': 32, 'padding': 64, 'header': 48, 'textPadding': 8},
        'components': components, 'advances': advances,
        'files': {str(p.relative_to(game)): hashlib.sha256(p.read_bytes()).hexdigest() for p in [
            Path(game) / 'Content/UI/style.xml', Path(game) / 'Content/Items/Electricity/signalitems.xml']},
    }


def render(game, sheet, destination):
    ff = fonts(game)
    layouts = sheet['files']
    out = Path(destination)
    out.mkdir(parents=True, exist_ok=True)
    wire_colors = {
        'wire': '#D2D7DA', 'redwire': '#FE1711', 'bluewire': '#3379AD',
        'orangewire': '#FF8C0D', 'greenwire': '#388F6F',
        'blackwire': '#323232', 'brownwire': '#7B4D3E',
    }
    def tint(color, strength):
        base = (25, 36, 47)
        return tuple(round(a + (b - a) * strength) for a, b in zip(base, ImageColor.getrgb(color)))

    for entry in layouts:
        if not entry.get('preview'):
            continue
        objects = entry['objects']
        x0 = min(o['x'] for o in objects) - 80
        y0 = min(o['y'] for o in objects) - 100
        x1 = max(o['x'] + o['w'] for o in objects) + 80
        y1 = max(o['y'] + o['h'] for o in objects) + 80
        scale = min(1.0, 2600 / (x1 - x0), 2200 / (y1 - y0))
        canvas = Image.new('RGB', (math.ceil(x1 - x0), math.ceil(y1 - y0)), '#101a25')
        draw = ImageDraw.Draw(canvas)
        for o in objects:
            x, y = o['x'] - x0, o['y'] - y0
            if o['type'] != 'label':
                continue
            color = o.get('color', '#7ED3E0')
            draw.rectangle([x, y, x + o['w'], y + o['h']], fill=tint(color, .1), outline=tint(color, .55), width=2)
            draw.rectangle([x, y, x + o['w'], y + 48], fill=tint(color, .28), outline=tint(color, .55), width=2)
            draw.text((x + 8, y + 5), o['header'], font=ff['header'], fill='#e2f5fa')
            yy = y + 56
            for line in o.get('lines', []):
                draw.text((x + 8, yy), line, font=ff['body'], fill='#c9dde5')
                yy += 24
        for wire in entry.get('wires', []):
            points = [(x - x0, y - y0) for x, y in wire['points']]
            draw.line(points, fill='#101820', width=14, joint='curve')
            draw.line(points, fill=wire_colors.get(wire['prefab'], '#d2d7da'), width=10, joint='curve')
        for o in objects:
            if o['type'] == 'label':
                continue
            x, y = o['x'] - x0, o['y'] - y0
            accent = {'inputNode': '#64bc83', 'outputNode': '#e17c73'}.get(o['id'], '#b7c3c9')
            draw.rectangle([x, y, x + o['w'], y + o['h']], fill=tint(accent, .12), outline=tint(accent, .7), width=2)
            draw.rectangle([x, y, x + o['w'], y + 48], fill=tint(accent, .34))
            draw.text((x + 9, y + 8), o['title'], font=ff['body'], fill='#ffffff')
            center_y = y + 48 + (o['h'] - 48) / 2
            for direction in ['inputs', 'outputs']:
                stride = o.get(direction, [])
                for i, text in enumerate(stride):
                    cy = center_y + 32 * (i + .5 - len(stride) / 2)
                    right = direction == 'outputs'
                    cx = x + o['w'] - 16 if right else x + 16
                    color = '#ddc37b' if right else '#b3d8e5'
                    draw.ellipse([cx - 9, cy - 9, cx + 9, cy + 9], fill=color)
                    xx = cx - 14 - ff['zh'].getlength(text) if right else cx + 14
                    draw.text((xx, cy - 13), text, font=ff['zh'], fill='#e0e8eb')
        if scale < 1:
            canvas = canvas.resize((round(canvas.width * scale), round(canvas.height * scale)), Image.Resampling.LANCZOS)
        filename = out / (entry['preview'] + '.png')
        filename.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(filename)


if __name__ == '__main__':
    mode, game = sys.argv[1:3]
    if mode == 'metrics':
        catalog = json.loads(Path(sys.argv[3]).read_text(encoding='utf-8-sig'))
        Path(sys.argv[4]).write_text(json.dumps(metrics(game, catalog), ensure_ascii=False, indent=2), encoding='utf-8')
    elif mode == 'render':
        render(game, json.loads(Path(sys.argv[3]).read_text(encoding='utf-8')), sys.argv[4])

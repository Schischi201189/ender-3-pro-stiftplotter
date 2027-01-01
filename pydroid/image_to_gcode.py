import argparse
import math
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from svgpathtools import Line, parse_path

NUMBER_RE = re.compile(r"[-+]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?")
BAYER4 = np.array(
    [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5],
    ],
    dtype=float,
)
IDENTITY = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
RESAMPLE = getattr(Image, "Resampling", Image).LANCZOS


def numbers(text):
    return [float(value) for value in NUMBER_RE.findall(text or "")]


def mat_mul(left, right):
    a, b, c, d, e, f = left
    A, B, C, D, E, F = right
    return (
        a * A + c * B,
        b * A + d * B,
        a * C + c * D,
        b * C + d * D,
        a * E + c * F + e,
        b * E + d * F + f,
    )


def mat_apply(matrix, point):
    a, b, c, d, e, f = matrix
    x, y = point
    return (a * x + c * y + e, b * x + d * y + f)


def parse_transform(text):
    result = IDENTITY
    if not text:
        return result
    for name, arguments in re.findall(r"([A-Za-z]+)\s*\(([^)]*)\)", text):
        values = numbers(arguments)
        if name == "translate" and values:
            tx = values[0]
            ty = values[1] if len(values) > 1 else 0.0
            matrix = (1.0, 0.0, 0.0, 1.0, tx, ty)
        elif name == "scale" and values:
            sx = values[0]
            sy = values[1] if len(values) > 1 else sx
            matrix = (sx, 0.0, 0.0, sy, 0.0, 0.0)
        elif name == "rotate" and values:
            angle = math.radians(values[0])
            rotation = (math.cos(angle), math.sin(angle), -math.sin(angle), math.cos(angle), 0.0, 0.0)
            if len(values) >= 3:
                cx, cy = values[1], values[2]
                matrix = mat_mul(
                    mat_mul((1.0, 0.0, 0.0, 1.0, cx, cy), rotation),
                    (1.0, 0.0, 0.0, 1.0, -cx, -cy),
                )
            else:
                matrix = rotation
        elif name == "matrix" and len(values) >= 6:
            matrix = tuple(values[:6])
        elif name == "skewX" and values:
            matrix = (1.0, 0.0, math.tan(math.radians(values[0])), 1.0, 0.0, 0.0)
        elif name == "skewY" and values:
            matrix = (1.0, math.tan(math.radians(values[0])), 0.0, 1.0, 0.0, 0.0)
        else:
            continue
        result = mat_mul(result, matrix)
    return result


def attr_number(element, name, default=0.0):
    value = element.get(name)
    if value is None:
        return default
    match = NUMBER_RE.match(value.strip())
    return float(match.group(0)) if match else default


def sample_path(data):
    parsed = parse_path(data)
    subpaths = []
    current = []
    previous_end = None
    for segment in parsed:
        count = 2 if isinstance(segment, Line) else 16
        if previous_end is None or abs(segment.start - previous_end) > 1e-6:
            if current:
                subpaths.append(current)
            current = []
            indices = range(count)
        else:
            indices = range(1, count)
        for index in indices:
            point = segment.point(index / (count - 1))
            current.append((point.real, point.imag))
        previous_end = segment.end
    if current:
        subpaths.append(current)
    return [path for path in subpaths if len(path) >= 2]


def ellipse_points(cx, cy, rx, ry, count=64):
    points = []
    for index in range(count):
        angle = 2.0 * math.pi * index / count
        points.append((cx + rx * math.cos(angle), cy + ry * math.sin(angle)))
    points.append(points[0])
    return points


def svg_paths(element, matrix=IDENTITY):
    current_matrix = mat_mul(matrix, parse_transform(element.get("transform", "")))
    tag = element.tag.rsplit("}", 1)[-1]
    paths = []
    if tag == "path" and element.get("d"):
        for points in sample_path(element.get("d")):
            paths.append([mat_apply(current_matrix, point) for point in points])
    elif tag == "rect":
        x = attr_number(element, "x")
        y = attr_number(element, "y")
        width = attr_number(element, "width")
        height = attr_number(element, "height")
        if width > 0 and height > 0:
            points = [
                (x, y),
                (x + width, y),
                (x + width, y + height),
                (x, y + height),
                (x, y),
            ]
            paths.append([mat_apply(current_matrix, point) for point in points])
    elif tag == "circle":
        cx = attr_number(element, "cx")
        cy = attr_number(element, "cy")
        radius = attr_number(element, "r")
        if radius > 0:
            points = ellipse_points(cx, cy, radius, radius)
            paths.append([mat_apply(current_matrix, point) for point in points])
    elif tag == "ellipse":
        cx = attr_number(element, "cx")
        cy = attr_number(element, "cy")
        rx = attr_number(element, "rx")
        ry = attr_number(element, "ry")
        if rx > 0 and ry > 0:
            points = ellipse_points(cx, cy, rx, ry)
            paths.append([mat_apply(current_matrix, point) for point in points])
    elif tag == "line":
        points = [
            (attr_number(element, "x1"), attr_number(element, "y1")),
            (attr_number(element, "x2"), attr_number(element, "y2")),
        ]
        paths.append([mat_apply(current_matrix, point) for point in points])
    elif tag in ("polyline", "polygon"):
        values = numbers(element.get("points", ""))
        points = list(zip(values[0::2], values[1::2]))
        if tag == "polygon" and points and points[0] != points[-1]:
            points.append(points[0])
        if len(points) >= 2:
            paths.append([mat_apply(current_matrix, point) for point in points])
    for child in list(element):
        paths.extend(svg_paths(child, current_matrix))
    return paths


def load_svg(filename):
    try:
        root = ET.parse(filename).getroot()
    except ET.ParseError as exc:
        raise ValueError(f"Ungültiges SVG: {exc}") from exc
    paths = [path for path in svg_paths(root) if len(path) >= 2]
    if not paths:
        raise ValueError("SVG enthält keine unterstützten Pfade.")
    return paths


def marching_segments(binary):
    padded = np.pad(binary, 1, constant_values=False)
    top_left = padded[:-1, :-1].astype(np.uint8)
    top_right = padded[:-1, 1:].astype(np.uint8)
    bottom_right = padded[1:, 1:].astype(np.uint8)
    bottom_left = padded[1:, :-1].astype(np.uint8)
    cases = top_left | (top_right << 1) | (bottom_right << 2) | (bottom_left << 3)
    lookup = {
        1: (("L", "T"),),
        2: (("T", "R"),),
        3: (("L", "R"),),
        4: (("R", "B"),),
        5: (("L", "T"), ("R", "B")),
        6: (("T", "B"),),
        7: (("L", "B"),),
        8: (("B", "L"),),
        9: (("T", "B"),),
        10: (("T", "R"), ("B", "L")),
        11: (("R", "B"),),
        12: (("L", "R"),),
        13: (("T", "R"),),
        14: (("L", "T"),),
    }
    segments = []
    ys, xs = np.nonzero((cases != 0) & (cases != 15))
    for y, x in zip(ys, xs):
        x = int(x)
        y = int(y)
        points = {
            "T": (x + 0.5, y),
            "R": (x + 1.0, y + 0.5),
            "B": (x + 0.5, y + 1.0),
            "L": (x, y + 0.5),
        }
        for start, end in lookup[int(cases[y, x])]:
            segments.append((points[start], points[end]))
    return segments


def join_segments(segments):
    adjacency = {}
    for index, (start, end) in enumerate(segments):
        adjacency.setdefault(start, []).append(index)
        adjacency.setdefault(end, []).append(index)
    used = [False] * len(segments)
    paths = []
    for index, (start, end) in enumerate(segments):
        if used[index]:
            continue
        used[index] = True
        path = [start, end]
        current = end
        while current != start:
            candidates = [item for item in adjacency.get(current, []) if not used[item]]
            if not candidates:
                break
            next_index = candidates[0]
            used[next_index] = True
            next_start, next_end = segments[next_index]
            next_point = next_end if next_start == current else next_start
            path.append(next_point)
            current = next_point
        if len(path) >= 2:
            paths.append(path)
    return paths


def hatch_paths(gray, spacing_px):
    height, width = gray.shape
    paths = []
    columns = np.arange(width) % 4
    for y in range(0, height, spacing_px):
        thresholds = (BAYER4[y % 4, columns] + 0.5) * 255.0 / 16.0
        mask = (255.0 - gray[y].astype(float)) > thresholds
        x = 0
        while x < width:
            if not mask[x]:
                x += 1
                continue
            start = x
            while x < width and mask[x]:
                x += 1
            paths.append([(float(start), float(y)), (float(x), float(y))])
    return paths


def load_raster(filename, mode, pixels_per_mm, max_draw_width, max_draw_height, threshold, hatch_spacing):
    with Image.open(filename) as source:
        image = ImageOps.exif_transpose(source)
        if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
            rgba = image.convert("RGBA")
            background = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
            image = Image.alpha_composite(background, rgba).convert("L")
        else:
            image = image.convert("L")
        max_width = max(16, int(max_draw_width * pixels_per_mm))
        max_height = max(16, int(max_draw_height * pixels_per_mm))
        image.thumbnail((max_width, max_height), RESAMPLE)
        gray = np.array(image)
    if mode == "lines":
        paths = join_segments(marching_segments(gray < threshold))
    else:
        spacing = max(1, int(round(hatch_spacing * pixels_per_mm)))
        paths = hatch_paths(gray, spacing)
    paths = [path for path in paths if len(path) >= 2]
    if not paths:
        raise ValueError("Keine Stiftwege erzeugt. Bild oder Einstellungen prüfen.")
    return paths


def fit_paths(paths, width, height, margin, origin_x, origin_y, flip_y):
    all_points = [point for path in paths for point in path]
    min_x = min(point[0] for point in all_points)
    max_x = max(point[0] for point in all_points)
    min_y = min(point[1] for point in all_points)
    max_y = max(point[1] for point in all_points)
    source_width = max_x - min_x
    source_height = max_y - min_y
    max_draw_width = width - 2.0 * margin
    max_draw_height = height - 2.0 * margin
    scales = []
    if source_width > 0:
        scales.append(max_draw_width / source_width)
    if source_height > 0:
        scales.append(max_draw_height / source_height)
    if not scales:
        raise ValueError("Die Stiftwege haben keine Ausdehnung.")
    scale = min(scales)
    draw_width = source_width * scale
    draw_height = source_height * scale
    offset_x = origin_x + (width - draw_width) / 2.0
    offset_y = origin_y + (height - draw_height) / 2.0
    fitted = []
    for path in paths:
        new_path = []
        for x, y in path:
            new_x = offset_x + (x - min_x) * scale
            if flip_y:
                new_y = offset_y + draw_height - (y - min_y) * scale
            else:
                new_y = offset_y + (y - min_y) * scale
            new_path.append((new_x, new_y))
        fitted.append(new_path)
    return fitted


def fmt(value):
    text = f"{value:.3f}".rstrip("0").rstrip(".")
    return "0" if text in ("", "-0") else text


def generate_gcode(paths, pen_up, pen_down, feed, travel_feed):
    lines = ["G21", "G90", "G94", f"G0 Z{fmt(pen_up)} F{fmt(travel_feed)}"]
    for path in paths:
        first_x, first_y = path[0]
        lines.append(f"G0 X{fmt(first_x)} Y{fmt(first_y)} F{fmt(travel_feed)}")
        lines.append(f"G0 Z{fmt(pen_down)} F{fmt(travel_feed)}")
        for x, y in path[1:]:
            lines.append(f"G1 X{fmt(x)} Y{fmt(y)} F{fmt(feed)}")
        lines.append(f"G0 Z{fmt(pen_up)} F{fmt(travel_feed)}")
    lines.append("M2")
    return "\n".join(lines) + "\n"


def save_preview(paths, filename, width, height, origin_x, origin_y):
    size = 800
    border = 20
    image = Image.new("RGB", (size, size), "white")
    draw = ImageDraw.Draw(image)
    for path in paths:
        points = []
        for x, y in path:
            px = border + (x - origin_x) / width * (size - 2 * border)
            py = size - border - (y - origin_y) / height * (size - 2 * border)
            points.append((px, py))
        if len(points) > 1:
            draw.line(points, fill="black", width=2)
    image.save(filename)


def validate_settings(
    width,
    height,
    margin,
    origin_x,
    origin_y,
    pen_up,
    pen_down,
    feed,
    travel_feed,
    pixels_per_mm,
    hatch_spacing,
    threshold,
):
    if not (0 < width <= 220 and 0 < height <= 220):
        raise ValueError("Plotfläche muss zwischen 0 und 220 mm liegen.")
    if margin < 0 or 2 * margin >= min(width, height):
        raise ValueError("Der Rand ist für die Plotfläche zu groß.")
    if origin_x < 0 or origin_y < 0 or origin_x + width > 220 or origin_y + height > 220:
        raise ValueError("Plotfläche und Ursprung müssen innerhalb von 220 × 220 mm liegen.")
    if not (0 <= pen_down < pen_up <= 250):
        raise ValueError("Es muss 0 ≤ Stift-runter < Stift-hoch ≤ 250 gelten.")
    if pen_up - pen_down < 0.5:
        raise ValueError("Der Unterschied zwischen Stift hoch und runter muss mindestens 0,5 mm betragen.")
    if feed <= 0 or travel_feed <= 0:
        raise ValueError("Vorschübe müssen größer als 0 sein.")
    if not (0 < pixels_per_mm <= 20):
        raise ValueError("Pixel pro mm müssen zwischen 0 und 20 liegen.")
    if hatch_spacing <= 0:
        raise ValueError("Schraffurabstand muss größer als 0 sein.")
    if not 0 <= threshold <= 255:
        raise ValueError("Schwellwert muss zwischen 0 und 255 liegen.")


def build_parser():
    parser = argparse.ArgumentParser(description="Bild in G-code für den Ender 3 Pro v1 Stiftplotter umwandeln.")
    parser.add_argument("input", help="PNG-, JPG- oder SVG-Eingabedatei")
    parser.add_argument("output", help="Ausgabedatei für G-code")
    parser.add_argument("--mode", choices=("lines", "gray"), default="lines")
    parser.add_argument("--width", type=float, default=220.0)
    parser.add_argument("--height", type=float, default=220.0)
    parser.add_argument("--margin", type=float, default=5.0)
    parser.add_argument("--origin-x", type=float, default=0.0)
    parser.add_argument("--origin-y", type=float, default=0.0)
    parser.add_argument("--pen-up", type=float, default=10.0)
    parser.add_argument("--pen-down", type=float, default=0.0)
    parser.add_argument("--feed", type=float, default=1500.0)
    parser.add_argument("--travel-feed", type=float, default=3000.0)
    parser.add_argument("--threshold", type=int, default=128)
    parser.add_argument("--pixels-per-mm", type=float, default=2.0)
    parser.add_argument("--hatch-spacing", type=float, default=1.0)
    parser.add_argument("--no-flip-y", dest="flip_y", action="store_false", default=True)
    parser.add_argument("--preview", help="Optionale PNG-Vorschau der Stiftwege")
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        validate_settings(
            args.width,
            args.height,
            args.margin,
            args.origin_x,
            args.origin_y,
            args.pen_up,
            args.pen_down,
            args.feed,
            args.travel_feed,
            args.pixels_per_mm,
            args.hatch_spacing,
            args.threshold,
        )
        input_path = Path(args.input)
        suffix = input_path.suffix.lower()
        max_draw_width = args.width - 2 * args.margin
        max_draw_height = args.height - 2 * args.margin
        if suffix == ".svg":
            paths = load_svg(input_path)
        elif suffix in (".png", ".jpg", ".jpeg"):
            paths = load_raster(
                input_path,
                args.mode,
                args.pixels_per_mm,
                max_draw_width,
                max_draw_height,
                args.threshold,
                args.hatch_spacing,
            )
        else:
            raise ValueError("Unterstützt werden PNG, JPG und SVG.")
        paths = fit_paths(
            paths,
            args.width,
            args.height,
            args.margin,
            args.origin_x,
            args.origin_y,
            args.flip_y,
        )
        gcode = generate_gcode(paths, args.pen_up, args.pen_down, args.feed, args.travel_feed)
        Path(args.output).write_text(gcode, encoding="utf-8")
        if args.preview:
            save_preview(paths, args.preview, args.width, args.height, args.origin_x, args.origin_y)
    except (ValueError, OSError) as exc:
        print(f"Fehler: {exc}", file=sys.stderr)
        return 1
    print(f"Stiftwege: {len(paths)}")
    print(f"G-code: {args.output}")
    if args.preview:
        print(f"Vorschau: {args.preview}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

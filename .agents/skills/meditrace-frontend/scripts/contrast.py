#!/usr/bin/env python3
"""Calculate WCAG contrast for opaque sRGB colors; not a rendered-page audit."""

import argparse
import json


def parse_color(value: str) -> tuple[int, int, int]:
    color = value.removeprefix("#")
    if len(color) == 3:
        color = "".join(channel * 2 for channel in color)
    if len(color) != 6:
        raise argparse.ArgumentTypeError("Use #RGB or #RRGGBB opaque sRGB colors")
    try:
        return tuple(int(color[index:index + 2], 16) for index in (0, 2, 4))
    except ValueError as error:
        raise argparse.ArgumentTypeError("Invalid hexadecimal color") from error


def luminance(color: tuple[int, int, int]) -> float:
    linear = []
    for channel in color:
        value = channel / 255
        linear.append(value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4)
    return sum(weight * value for weight, value in zip((0.2126, 0.7152, 0.0722), linear))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("foreground", type=parse_color)
    parser.add_argument("background", type=parse_color)
    args = parser.parse_args()
    lighter, darker = sorted((luminance(args.foreground), luminance(args.background)), reverse=True)
    ratio = (lighter + 0.05) / (darker + 0.05)
    print(json.dumps({
        "contrast_ratio": round(ratio, 4),
        "normal_text_4_5": ratio >= 4.5,
        "large_text_or_required_non_text_3": ratio >= 3,
        "scope": "Opaque sRGB colors only; verify font size, weight and rendered context",
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

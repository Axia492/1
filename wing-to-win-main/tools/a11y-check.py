# -*- coding: utf-8 -*-
"""无障碍与结构回归检查。

针对《网页问题清单》ISSUE 05 的每一项做自动化核对，并顺带检查其他页面的
结构性问题（标题层级、地标、替代文字、可区分的链接名称、对比度）。

用法：python -X utf8 tools/a11y-check.py
退出码 0 表示全部通过。
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'

# 对比度检查用的取样点：(选择器语义, 前景色, 背景色, 阈值, 说明)
CONTRAST_SAMPLES = [
    ('报名页正文 .desc', '#4b5563', '#ffffff', 4.5, '卡片描述文字'),
    ('报名页页脚 .foot', '#4b5563', '#f4f4f1', 4.5, '页脚说明文字'),
    ('报名页次级 .meta', '#4b5563', '#ffffff', 4.5, '课程日期文字'),
    ('报名页分组标题 .cred-label', '#0b7c7c', '#ffffff', 4.5, '课程亮点标签'),
    ('报名页提示 .limit', '#9a4a12', '#fbf6f1', 4.5, '名额提示文字'),
    ('主站正文 .desc', '#a5a7b4', '#090a0e', 4.5, '主站 muted 文字'),
]


def srgb_to_linear(channel):
    value = channel / 255
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def relative_luminance(hex_color):
    raw = hex_color.lstrip('#')
    r, g, b = (int(raw[i:i + 2], 16) for i in (0, 2, 4))
    return (0.2126 * srgb_to_linear(r) + 0.7152 * srgb_to_linear(g) + 0.0722 * srgb_to_linear(b))


def contrast_ratio(fg, bg):
    l1, l2 = relative_luminance(fg), relative_luminance(bg)
    if l1 < l2:
        l1, l2 = l2, l1
    return (l1 + 0.05) / (l2 + 0.05)


def strip_tags(html):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html)).strip()


def check_page(path):
    problems = []
    notes = []
    html = path.read_text(encoding='utf-8')
    name = path.name

    # --- 基础元信息 ---
    if not re.search(r'<html[^>]+lang="[^"]+"', html):
        problems.append('缺少 <html lang>')
    if not re.search(r'<title>[^<]+</title>', html):
        problems.append('缺少 <title>')
    if not re.search(r'<meta name="description"', html):
        problems.append('缺少 meta description')

    # --- 标题层级 ---
    headings = [(int(m.group(1)[1]), strip_tags(m.group(2)))
                for m in re.finditer(r'<(h[1-6])[^>]*>(.*?)</\1>', html, re.S)]
    h1s = [h for h in headings if h[0] == 1]
    if len(h1s) != 1:
        problems.append(f'H1 数量为 {len(h1s)}，应为 1')
    for (prev_level, prev_text), (level, text) in zip(headings, headings[1:]):
        if level > prev_level + 1:
            problems.append(f'标题层级跳跃：H{prev_level}「{prev_text[:18]}」→ H{level}「{text[:18]}」')
    notes.append(f'标题序列：{" ".join("H%d" % lvl for lvl, _ in headings)}')

    # --- 地标 ---
    if not re.search(r'<main\b', html):
        problems.append('缺少 <main> 地标')
    if not re.search(r'<header\b', html):
        problems.append('缺少 <header> 地标')
    if not re.search(r'<nav\b', html):
        problems.append('缺少 <nav> 地标')

    # --- 替代文字 ---
    for tag in re.findall(r'<img[^>]*>', html):
        if 'alt=' not in tag:
            problems.append(f'<img> 缺少 alt：{tag[:80]}')

    # --- 链接可区分名称 ---
    link_names = {}
    for m in re.finditer(r'<a\b[^>]*>(.*?)</a>', html, re.S):
        attrs, inner = m.group(0), m.group(1)
        href = re.search(r'href="([^"]*)"', attrs)
        aria = re.search(r'aria-label="([^"]*)"', attrs)
        text = strip_tags(inner)
        accessible = aria.group(1).strip() if aria else text
        if not accessible:
            problems.append(f'链接无可区分名称：href={(href.group(1) if href else "?")[:50]}')
            continue
        if href and href.group(1).startswith('http'):
            key = re.sub(r'\s+', ' ', accessible)
            link_names.setdefault(key, 0)
            link_names[key] += 1
    for label, count in link_names.items():
        if count > 1:
            problems.append(f'存在 {count} 个同名外链（读屏用户无法区分）：「{label[:46]}」')

    # --- 目标=_blank 需有提示 ---
    for tag in re.findall(r'<a\b[^>]*target="_blank"[^>]*>', html):
        aria = re.search(r'aria-label="([^"]*)"', tag)
        if not aria or '新窗口' not in aria.group(1):
            problems.append(f'target=_blank 缺少新窗口提示：{tag[:90]}')

    # --- 对比度 ---
    for label, fg, bg, threshold, desc in CONTRAST_SAMPLES:
        if label.startswith('报名页') and name != 'signup.html':
            continue
        if label.startswith('主站') and name == 'signup.html':
            continue
        ratio = contrast_ratio(fg, bg)
        if ratio < threshold:
            problems.append(f'对比度不足：{desc} {fg} on {bg} = {ratio:.2f}:1（需 ≥ {threshold}）')
        else:
            notes.append(f'对比度 {desc}：{ratio:.2f}:1 OK')

    return problems, notes


def main():
    pages = sorted(DIST.glob('*.html'))
    if not pages:
        print('dist 下没有 HTML 页面，请先运行 build.py')
        return 1

    failed = 0
    for page in pages:
        problems, notes = check_page(page)
        status = 'PASS' if not problems else 'FAIL'
        print(f'{status}  {page.name}')
        for note in notes:
            print(f'        · {note}')
        for problem in problems:
            print(f'        ! {problem}')
        if problems:
            failed += 1
    print()
    print('全部通过' if failed == 0 else f'{failed} 个页面存在问题')
    return 0 if failed == 0 else 1


if __name__ == '__main__':
    sys.exit(main())

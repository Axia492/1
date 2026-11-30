# -*- coding: utf-8 -*-
"""生成翼展未来 AI 人才节官网的四个静态页面。

内容来源
  content/site.json        全站内容唯一数据源（课程、时间线、公告、报名入口）
  templates/signup.html    报名页模板

产物
  dist/index.html  courses.html  hackathon.html  signup.html
  dist/site-data.js          由 site.json 生成，供 app.js 读取

dist/app.js、dist/style.css、dist/signup.css、dist/_headers 与 dist/assets/ 是手写源文件，
不由本脚本生成，但与生成页面同处 dist 目录 —— 请勿清空 dist。
"""
import json
from html import escape
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
CONTENT = ROOT / 'content'
TEMPLATES = ROOT / 'templates'


# --------------------------------------------------------------------------
# 读写工具：统一 UTF-8 编码与 LF 换行
# --------------------------------------------------------------------------

def read_text(path):
    """按 UTF-8 读取。

    显式指定 encoding，避免在默认编码不是 UTF-8 的平台（例如中文 Windows 的
    cp936）上抛 UnicodeDecodeError —— 缺少该参数会让本脚本在中文 Windows 上直接崩溃。
    """
    return Path(path).read_text(encoding='utf-8')


def write_text(path, text):
    """以 UTF-8 + LF 写出，使 Windows 与 Linux 的构建产物字节一致。"""
    with open(path, 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(text)


def rich(text):
    """按 <br> 分行后逐行转义：既保留换行，又不放开任意 HTML。"""
    return '<br>'.join(escape(part) for part in str(text).split('<br>'))


# --------------------------------------------------------------------------
# 业务规则守卫：内容被改动后，构建应当直接失败，而不是静默产出错误文案
# --------------------------------------------------------------------------

def must_contain(text, snippet, label):
    if snippet not in text:
        raise SystemExit(f'[build] 业务规则校验失败：{label}\n  期望包含：{snippet[:70]}')
    return text


def must_not_contain(text, snippet, label):
    if snippet in text:
        raise SystemExit(f'[build] 业务规则校验失败：{label}\n  不应包含：{snippet[:70]}')
    return text


def validate_public_form(url, label):
    """报名入口必须是公开的飞书 / Lark 表单地址，防止误填后台管理链接。"""
    parsed = urlparse(url)
    host = parsed.hostname or ''
    allowed = ('feishu.cn', 'larksuite.com')
    if parsed.scheme != 'https' or parsed.username or parsed.password or not any(
            host == domain or host.endswith('.' + domain) for domain in allowed):
        raise SystemExit(f'[build] {label} 不是公开的飞书/Lark 表单地址：{url}')


# --------------------------------------------------------------------------
# 页面公共组件
# --------------------------------------------------------------------------

def header(active, cta_href='register.html', cta_text='黑客松报名', strip=True):
    nav = [('home', 'index.html', '活动首页'), ('register', 'register.html', '黑客松报名'),
           ('courses', 'courses.html', '课程报名'), ('hackathon', 'hackathon.html', '黑客松')]
    links = ''.join(f'<a href="{url}"' + (' aria-current="page"' if key == active else '')
                    + f'>{text}</a>' for key, url, text in nav)
    strip_html = '''
    <div class="preview-strip" id="registration-notice" role="status" aria-live="polite"><span>黑客松团队报名</span>每队固定 3 人 · 提交后待审核；课程直接入群。</div>''' if strip else ''
    return f'''<a class="skip" href="#main">跳到主要内容</a><header class="site-header"><div class="wrap nav-shell">
    <a class="brand" href="index.html" aria-label="翼展未来，返回首页"><span class="brand-name">可翼开物<b>·</b><small>CoEvolve / WING TO WIN</small></span></a>
    <button class="menu-toggle" aria-expanded="false" aria-controls="main-nav">菜单</button><nav class="main-nav" id="main-nav" aria-label="主导航">{links}<a href="index.html#calendar">活动日历</a></nav><a class="nav-cta" href="{cta_href}">{cta_text} <span aria-hidden="true">↗</span></a></div></header>{strip_html}'''


footer = '''<footer class="footer"><div class="wrap"><div class="footer-top"><div><h3>翼展未来，让才华发生。</h3><p class="english">Wing to Win.</p></div><div class="footer-links"><a href="register.html">黑客松报名 ↗</a><a href="signup.html">课程报名 ↗</a><a href="hackathon.html">黑客松 ↗</a><button class="poster-button" data-poster>查看活动海报 ↗</button></div></div><div class="footer-bottom"><span>联合主办：可翼开物 · 湖北民族大学</span><span>2026 恩施首届 AI 人才节　 /　 11.12 — 12.13</span></div></div></footer>
<div class="mobile-cta"><span>翼展未来黑客松<small>每队 3 人 · 队长统一提交</small></span><a href="register.html">填写团队报名 ↗</a></div>
<dialog id="course-dialog" aria-labelledby="dialog-title"><div class="dialog-head"><p class="eyebrow" id="dialog-code">COURSE INFORMATION</p><button class="close-dialog" data-close aria-label="关闭课程详情">×</button></div><div class="dialog-body" id="dialog-content"></div></dialog>
<dialog id="poster-dialog" class="poster-dialog" aria-label="AI 人才节活动海报"><div class="dialog-head"><p class="eyebrow">WING TO WIN / OFFICIAL POSTER</p><button class="close-dialog" data-close aria-label="关闭活动海报">×</button></div><div class="poster-frame"><img src="assets/wingtowin.jpg" alt="恩施首届 AI 人才节：翼展未来，2026年11月12日至12月13日；可扫描海报下方二维码关注官方公众号，回复人才节。" width="729" height="2158" loading="lazy"></div></dialog>'''

scripts = '<script src="site-data.js?v=3" defer></script><script src="app.js?v=3" defer></script>'


def course_section():
    return '''<section class="section" id="courses"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">01 / FIND YOUR START</p><h2>从一门课，打开新的可能。</h2><p>校方支持的公益免费课程。两个创作方向可同时报名，通识与实训独立报名。</p></div><span class="section-index">LEARN → CREATE</span></div>
    <div class="course-filters" role="group" aria-label="按课程方向筛选"><button class="filter" data-filter="all" aria-pressed="true">全部课程</button><button class="filter" data-filter="video" aria-pressed="false">AI 影视</button><button class="filter" data-filter="brand" aria-pressed="false">品牌内容设计</button><span class="filter-count" id="course-count" aria-live="polite">4 门课程</span></div>
    <div class="course-grid" id="course-grid"></div><noscript><p class="empty-message">请开启浏览器 JavaScript 查看课程详情。四类课程为 AI 影视通识、品牌内容设计通识、AI 影视实训、品牌内容设计实训。可直接前往<a href="signup.html">报名总页</a>填写报名信息。</p></noscript>
    <p class="section-note">课程公益免费；具体授课时间、名额及准备事项将在对应课程资讯群内通知。</p>
    <div class="registration-guide"><div><b>01</b><p>选择想学的课程<small>查看日期与参与说明</small></p></div><div><b>02</b><p>填写报名信息<small>进入报名总页，选择对应飞书表单</small></p></div><div><b>03</b><p>加入对应资讯群，确认报名<small>课程无需审核；已在对应群内无需重复加入</small></p></div></div></div></section>'''


def faq():
    return '''<section class="section faq-section" id="faq"><div class="wrap faq-layout"><div><p class="eyebrow">GOOD TO KNOW</p><h2>你可能想知道。</h2><p class="muted faq-lede">开始之前，先把这些小问题说清楚。</p></div><div class="faq-list">
    <details><summary>不是相关专业，或者没有 AI 基础，可以参加吗？</summary><p>人才节欢迎不同专业的同学。通识课与实训课都从零基础起步，实训按步骤带练，不要求先参加通识课。具体课程安排将在对应资讯群内发布。</p></details>
    <details><summary>通识课和实训课必须一起报名吗？</summary><p>不必。通识课与实训课可以分别报名，也可以选择多门感兴趣的课程。实训按整套课程报名，请提前确认各次上课日期。</p></details>
    <details><summary>报名课程，就自动获得黑客松参赛资格吗？</summary><p>不会。课程与黑客松分别报名，未参加课程的同学也可报名黑客松。赛事按 3 人 / 队由队长统一提交，并根据作品及相关能力证明进行筛选，请在报名页提交作品链接。课程出勤不作为黑客松报名条件。</p></details>
    <details><summary>为什么报名要跳转到飞书？</summary><p>官网的报名总页汇总了课程入口与 QQ 群信息，飞书表单用于登记报名信息。请完成对应表单，并加入所选方向的课程群；入群即确认课程报名，无需审核。</p></details>
    <details><summary>课程费用、证书和学时怎么安排？</summary><p>课程为公益免费。完成所有课程并保持全勤，方可获得证书。</p><p>学时按校方批准规则执行，以官方通知为准。</p><p>Token、算力等资源超出课程友情赠送额度的部分，费用需自行承担。</p></details>
    <details><summary>在哪里获取最新通知？</summary><p>请前往<a class="poster-button" href="signup.html">官网报名总页</a>，按所选方向加入对应资讯群，获取课程安排与最新活动通知。</p><p>也可通过活动海报中的二维码关注官方公众号，回复“人才节”，获取活动与报名信息。</p><p><button class="poster-button" data-poster>查看活动海报 ↗</button></p></details>
</div></div></section>'''


def timeline(items):
    """items: dict(date, title, desc, type) + 可选 start/end（用于计算状态角标）。"""
    parts = []
    for item in items:
        start = item.get('start', '')
        end = item.get('end', '')
        dated = bool(start or end)
        attrs = f' data-start="{escape(start)}" data-end="{escape(end)}"' if dated else ''
        slot = '<span class="tl-status" hidden></span>' if dated else ''
        parts.append(
            f'<div class="timeline-row"{attrs}><div class="timeline-date">{escape(item["date"])}</div>'
            f'<div><h3>{escape(item["title"])}</h3><p>{escape(item["desc"])}</p></div>'
            f'<span class="timeline-meta"><span class="timeline-type">{escape(item["type"])}</span>{slot}</span></div>'
        )
    return '<div class="timeline">' + ''.join(parts) + '</div>'


# --------------------------------------------------------------------------
# 报名页卡片
# --------------------------------------------------------------------------

def group_card(group):
    number = escape(group['number'])
    join_url = (f'mqqapi://card/show_pslcard?src_type=internal&amp;version=1&amp;uin={number}'
                f'&amp;card_type=group&amp;source=qrcode')
    return f'''<article class="gcard">
        <h3 class="gname">{escape(group['name'])}</h3>
        <img class="gimg" src="{escape(group['qr'])}" alt="{escape(group['name'])}二维码，群号 {number}" width="150" height="150" loading="lazy">
        <div class="gid">QQ群号 <b>{number}</b></div>
        <div class="gactions">
          <button class="copy-btn" type="button" data-copy="{number}" data-copy-label="复制群号">复制群号</button>
          <a class="qq-join" href="{join_url}">一键加群 <span aria-hidden="true">↗</span></a>
        </div>
      </article>'''


def form_card(form):
    """可见文字与 aria-label 保持一致开头，避免语音控制失效。"""
    title = escape(form['title'])
    return f'''<article class="card">
        <div class="tag tag-{escape(form['kind'])}">{escape(form['tag'])}</div>
        <h3>{title}</h3>
        <div class="meta">{rich(form['meta'])}</div>
        <div class="limit">{escape(form['limit'])}</div>
        <div class="desc">{escape(form['desc'])}</div>
        <div class="row">
          <a class="btn" href="{escape(form['url'])}" target="_blank" rel="noopener noreferrer" aria-label="填写报名信息：{title}（新窗口打开）">{escape(form['cta'])}<span aria-hidden="true"> ↗</span></a>
          <img class="qr" src="{escape(form['qr'])}" alt="{escape(form['qrAlt'])}" width="78" height="78" loading="lazy">
        </div>
      </article>'''


def hackathon_card(site):
    return '''<article class="card">
        <div class="tag tag-hackathon">赛事 · 三人组队</div>
        <h3>「遇见」黑客松</h3>
        <div class="meta">12 月 13 日 · 全天</div>
        <div class="limit">提交后待审核</div>
        <div class="desc">每队固定 3 人，由队长统一提交。影视创作 / 品牌设计二选一；作品统一填写分享链接。提交后等待审核，未参加课程也可报名。</div>
        <div class="row"><a class="btn" href="register.html">填写团队报名 <span aria-hidden="true">↗</span></a></div>
      </article>'''


# --------------------------------------------------------------------------
# 主流程
# --------------------------------------------------------------------------

def main():
    site = json.loads(read_text(CONTENT / 'site.json'))

    # ---- 数据校验 -------------------------------------------------------
    for course in site['courses']:
        # 业务规则：课程统一称「AI 影视」，不再称「AI 视频」
        must_not_contain(course['title'], '视频', f'课程命名违反「统一称 AI 影视」规则：{course["id"]}')
        for field in ('title', 'tag', 'summary'):
            must_not_contain(course[field], 'AI视频', f'课程{field}违反「统一称 AI 影视」规则：{course["id"]}')
            must_not_contain(course[field], 'AI 视频', f'课程{field}违反「统一称 AI 影视」规则：{course["id"]}')
    for form in site['signup']['forms']:
        validate_public_form(form['url'], f'报名表单 {form["id"]}')
    for announcement in site['announcements']:
        if announcement['level'] not in ('normal', 'important'):
            raise SystemExit(f'[build] 未知公告级别：{announcement["level"]}')

    # ---- 生成 site-data.js ---------------------------------------------
    payload = {
        'courses': site['courses'],
        'timeline': site['timeline'],
        'hackathon': site['hackathon'],
        'announcements': site['announcements'],
        'signup': site['signup'],
    }
    write_text(DIST / 'site-data.js',
               '/* 本文件由 build.py 从 content/site.json 生成，请勿直接修改。 */\n'
               '/* 仅包含公开表单链接；切勿写入 API 密钥或报名人记录。 */\n'
               'window.FESTIVAL = ' + json.dumps(payload, ensure_ascii=False, indent=2) + ';\n')

    # ---- 报名页 ---------------------------------------------------------
    template = read_text(TEMPLATES / 'signup.html')
    groups = '\n'.join(group_card(group) for group in site['signup']['groups'])
    forms = '\n'.join(form_card(form) for form in site['signup']['forms'])
    forms += '\n' + hackathon_card(site)
    signup = (template
              .replace('{{SITE_HEADER}}', header('signup', strip=False))
              .replace('{{GROUPS}}', groups)
              .replace('{{FORMS}}', forms)
              .replace('{{SITE_FOOTER}}', footer))
    must_not_contain(signup, 'AI视频', '报名页违反「统一称 AI 影视」规则')
    must_not_contain(signup, 'AI 视频', '报名页违反「统一称 AI 影视」规则')
    must_contain(signup, '课程为校方支持的公益免费课程', '报名页缺少公益免费与额度自付说明')
    must_contain(signup, '完成所有课程并保持全勤', '报名页缺少全勤与证书说明')
    must_contain(signup, 'Token、算力等超出课程友情赠送额度的部分', '报名页缺少 Token/算力超额说明')
    must_contain(signup, '用 QQ 扫码加入', '报名页课程群标题缺少 QQ 提示')
    write_text(DIST / 'signup.html', signup)

    # ---- 黑客松团队报名页 -----------------------------------------------
    register_template = read_text(TEMPLATES / 'register.html')
    register_form = read_text(TEMPLATES / 'register-form.html')
    register = (register_template
                .replace('{{SITE_HEADER}}', header('register', strip=False))
                .replace('{{FORM_HTML}}', register_form)
                .replace('{{SITE_FOOTER}}', footer))
    write_text(DIST / 'register.html', register)

    # ---- 三个主站页面 ---------------------------------------------------
    faq_html = faq()

    home = '''<section class="hero"><div class="wrap hero-inner"><div class="hero-art" aria-hidden="true"><img src="assets/butterfly-crystal.png" alt=""></div><div class="hero-copy"><p class="hero-kicker mono"><span class="dot"></span> ENSHI · AI TALENT FESTIVAL · 2026</p><h1><span class="outline">恩施首届</span>AI 人才节<span class="hero-dot">.</span></h1><p class="hero-subtitle">翼展未来 Wing to Win</p><p class="hero-desc">让 AI 成为每个专业的新能力，<br>让每份才华，拥有更多可能。</p><div class="hero-actions"><a class="button" href="courses.html">探索课程与报名 <span aria-hidden="true">↗</span></a><a class="text-link" href="hackathon.html">了解黑客松 <span aria-hidden="true">↗</span></a></div></div><div class="hero-bottom"><strong>2026.11.12 — 12.13</strong><i></i><span>湖北民族大学</span><i></i><span>AI 学习、实践与创作之旅</span></div><span class="art-note mono" aria-hidden="true">LET YOUR IDEAS TAKE WING.</span></div></section>
<div class="week-strip" id="week-strip" hidden></div>''' + course_section() + '''
<section class="manifesto"><div class="wrap"><h2>让一个故事成为短片，<br>让一个想法拥有<span>自己的表达。</span></h2><p>从认识 AI，到动手学习，再到作品实践与企业交流。<br>这一个月，找到属于你的新能力。<br>你可以从任意一个感兴趣的入口开始。</p></div></section>
<section class="section"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">02 / BUILD SOMETHING TOGETHER</p><h2>给想法，一个发生的现场。</h2></div><span class="section-index">HACKATHON / 12.13</span></div><div class="hack-feature"><div class="hack-visual"><img src="assets/butterfly-crystal.png" alt="" loading="lazy"><p class="mono">WING TO WIN / HACKATHON</p><p class="hack-date">12.13<small>2026 · HUBEI MINZU UNIVERSITY</small></p></div><div class="hack-info"><h3>翼展未来黑客松</h3><p>找到伙伴，组队创作。把学到的能力放进一个作品，让更多人看见你的想法。</p><div class="pill-row"><span class="pill">AI 影视</span><span class="pill">品牌内容设计</span><span class="pill">3 人 / 队</span><span class="pill">团队报名 · 提交后审核</span></div><a class="text-link" href="hackathon.html">查看赛道与参与方式 <span aria-hidden="true">↗</span></a></div></div></div></section>
<section class="section timeline-section" id="calendar"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">03 / YOUR MONTH AT A GLANCE</p><h2>把这一个月，留给新的可能。</h2><p>学习与实践交错展开，按你的兴趣和时间参与。</p></div><span class="section-index">NOV → DEC</span></div>''' + timeline(site['timeline']) + '''<p class="section-note">以上为阶段安排，非连续授课。具体开始时间、教室与活动通知以最终公布为准。</p></div></section>
<section class="section" id="enterprise"><div class="wrap partners"><div><p class="eyebrow">04 / MEET THE REAL WORLD</p><h2>你的专业，<br>与未来多一种连接。</h2><p>通过就业沙龙、企业 Workshop 与现场交流，了解行业、岗位与能力需求，也让企业看见学生的创作潜力。</p></div><div class="partner-note"><b>12 月 13 日 · 企业交流</b><p>企业交流面向选手和其他感兴趣的学生开放。<br>企业名单、Workshop 主题及场次将陆续公布。<br>具体地点与参与方式以活动通知为准。</p></div></div></section>''' + faq_html

    courses = '''<section class="page-intro"><div class="wrap"><p class="breadcrumbs"><a href="index.html">人才节首页</a>　/　课程报名</p><p class="eyebrow">COURSES / PICK YOUR START</p><h1>校方支持，公益免费。</h1><p>从认识 AI 到亲手创作，让兴趣长出新能力。<br>通识课与实训课分别报名，AI 影视与品牌内容设计两个方向可以同时报名。</p><div class="course-highlights" aria-label="课程亮点"><div><h2>获奖团队授课</h2><p>教师团队：全球艺术黑客松、戛纳赛季获奖团队。</p></div><div><h2>正课计算学时</h2><p>按校方批准规则执行，具体认定以官方通知为准。</p></div><div><h2>全勤获得证书</h2><p>完成所有课程并保持全勤，方可获得证书。</p></div></div><p class="course-resource-note">课程公益免费；Token、算力等超出课程友情赠送额度的部分，费用需自行承担。</p></div></section>''' + course_section() + faq_html

    hack_rows = [
        {'date': '12 月 13 日', 'title': '签到与命题抽签', 'desc': '主题「遇见」保持公开，具体创作命题当天现场抽取。', 'type': 'START'},
        {'date': '当天', 'title': '多轮创作与审核', 'desc': '影视创作、品牌设计分赛道进行；按各环节要求提交，审核后晋级。', 'type': 'BUILD'},
        {'date': '当天', 'title': '作品展示与结果公布', 'desc': '全部轮次当天完成，具体时段、场地及评审安排以赛前通知为准。', 'type': 'SHOW'},
    ]

    hackathon = '''<section class="page-intro"><div class="wrap"><p class="breadcrumbs"><a href="index.html">人才节首页</a>　/　翼展未来黑客松</p><p class="eyebrow">HACKATHON / MAKE YOUR IDEAS REAL</p><h1>一起，把想法做出来。</h1><p>翼展未来黑客松<br>找到伙伴，组队创作，让你的作品被看见。</p><div class="intro-meta"><span>2026 年 12 月 13 日</span><span>湖北民族大学</span><span>3 人 / 队</span><span>报名人数上限 300 人</span></div></div></section>
<section class="section"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">01 / TWO CREATIVE DIRECTIONS</p><h2>选择你的创作方向。</h2></div></div><div class="two-column"><article class="track"><p class="eyebrow">TRACK / 01</p><h3>AI 影视</h3><p>让故事和想象变成影像，以团队协作完成视频创作。当前作品方向为约 3 分钟视频，具体命题、规格及评审标准将统一公布。</p><div class="pill-row"><span class="pill">故事</span><span class="pill">影像</span><span class="pill">团队创作</span></div></article><article class="track"><p class="eyebrow">TRACK / 02</p><h3>品牌内容设计</h3><p>用设计表达创意，完成能够说明构思与应用的品牌内容设计方案。具体命题、作品规格及评审标准将统一公布。</p><div class="pill-row"><span class="pill">创意</span><span class="pill">视觉表达</span><span class="pill">品牌应用</span></div></article></div></div></section>
<section class="section timeline-section" id="participate"><div class="wrap two-column"><div><p class="eyebrow">02 / HOW TO JOIN</p><h2>带着想法，找到伙伴。</h2><ul class="rules-list"><li><span>01</span>课程与比赛独立报名。未参加课程也可报名黑客松，赛事将根据作品及相关能力证明进行筛选。</li><li><span>02</span>每队固定 3 人（队长 1 人、队员 2 人），组队后由队长统一提交一次。</li><li><span>03</span>自带电脑。账号、工具及创作准备要求将随选手通知发布。</li><li><span>04</span>正式提交时，确认最终成员、角色与队伍信息，并填写每人作品分享链接。</li></ul></div><div class="enroll-box"><p class="eyebrow">HACKATHON REGISTRATION</p><h3>黑客松团队报名</h3><p>请选择影视创作或品牌设计赛道。填写三位成员信息、团队分工及作品链接；提交后等待审核。主题为「遇见」，具体命题比赛当天现场抽签公布。</p><div id="hack-registration"><a class="button is-open-entry" href="register.html">报名入口已公开 <span aria-hidden="true">↗</span></a></div><p>报名截止时间、奖项与最终规则将统一公布。</p><a class="text-link" href="courses.html">想先学一学？探索课程 ↗</a></div></div></section>
<section class="section"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">03 / THE DAY AT A GLANCE</p><h2>一天的创作旅程。</h2><p>12 月 13 日 · 当前流程安排</p></div></div>''' + timeline(hack_rows) + '''<p class="schedule-note">具体场地、入场方式与转场安排将另行通知。评审与闭幕的最终时间以赛前通知为准。</p></div></section>''' + faq_html

    pages = [
        ('home', 'index.html', '恩施首届 AI 人才节 · 翼展未来 Wing to Win', home, footer),
        ('courses', 'courses.html', '课程报名 · 翼展未来 AI 人才节', courses, footer),
        ('hackathon', 'hackathon.html', '翼展未来黑客松 · AI 人才节', hackathon, footer),
    ]
    for key, name, title, content, page_footer in pages:
        page = f'''<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#000004"><title>{escape(title)}</title><meta name="description" content="恩施首届AI人才节，2026年11月12日至12月13日。探索AI影视与品牌内容设计课程，参与翼展未来黑客松及企业交流。"><meta property="og:title" content="{escape(title)}"><meta property="og:description" content="让AI成为每个专业的新能力，让每份才华拥有更多可能。"><meta property="og:type" content="website"><link rel="icon" type="image/svg+xml" href="assets/butterfly-crystal.png"><link rel="stylesheet" href="style.css"></head><body class="{key}-page">{header(key)}<main id="main">{content}</main>{page_footer}{scripts}</body></html>'''
        write_text(DIST / name, page)

    print('Built home, courses, hackathon and signup pages.')
    print(f'Signup cards: {len(site["signup"]["forms"]) + 1}; groups: {len(site["signup"]["groups"])}; announcements: {len(site["announcements"])}')


if __name__ == '__main__':
    main()

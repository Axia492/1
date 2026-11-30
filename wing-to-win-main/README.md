# 翼展未来 · 恩施首届 AI 人才节

官网展示活动，通过报名总页跳转飞书表单；本站不接收或保存报名人的个人信息。

## 页面

- `dist/index.html` 人才节首页、课程、活动日历、企业交流与问答；顶部含「本周进行中」信息条。
- `dist/courses.html` 四类课程：先通识，再实训，各组内按日期排列。
- `dist/signup.html` 报名总页，包含两门通识课表单、双方向实训共用表单、两个 QQ 课程群及志愿者入口。
- `dist/volunteers.html` 志愿者招募，六类岗位方向与招募进度。
- `dist/hackathon.html` 黑客松赛道、参与说明与流程；个人报名暂未开放。
- `dist/assets/wingtowin.jpg` 活动海报（由 `reference/wingtowin-original.png` 压缩而来）。

## 内容与源码结构

站点的**内容集中在一处**：`content/site.json`。课程、时间线、公告、报名表单链接、课程群信息都在这个文件里，
`build.py` 据此生成全部页面与 `dist/site-data.js`。

```
content/site.json          全站内容唯一数据源（改这里）
content/volunteers.json    志愿者状态、链接与六个岗位
templates/signup.html      报名页模板（改这里）
build.py                   生成器
volunteers.py              志愿者页渲染器
dist/                      部署目录，同时存放手写源文件与生成结果
  ├─ *.html                生成结果（勿手改）
  ├─ site-data.js          生成结果（勿手改）
  ├─ app.js / style.css / signup.css / signup.js   手写源文件
  ├─ _headers              手写源文件：安全响应头
  └─ assets/               手写源文件：图片与二维码
reference/                 用户提供的原始素材与旧稿（仅参考，不参与构建）
tools/                     自检脚本
```

> ⚠️ `dist` 同时是**部署目录**和**源码目录**。`dist/app.js`、`dist/style.css`、`dist/signup.css`、
> `dist/signup.js`、`dist/_headers`、`dist/assets/` 是手写源文件，不要清空 `dist`。

## 更新内容

### 改课程、时间线或公告 → 改 `content/site.json`

- 课程字段新增 `start` / `end`（ISO 日期），页面据此自动显示「未开始 / 进行中 / 已结束」，
  已结束的课程不再显示报名入口并降低卡片透明度。
- `timeline` 数组控制首页活动日历；`venue` 字段可填地点，填了才显示。
- `announcements` 为公告列表，字段：`id` `level`(`normal`/`important`) `scope` `label` `text` `startDate` `endDate`。
  `scope` 取 `global` 表示全站显示，取 `volunteers` / `signup` 等表示只在对应页面显示；
  超出 `endDate` 的公告自动下线；访客可关闭公告，状态记在浏览器 localStorage。
  运营只需改这一个数组即可发布通知，无需改页面结构。

### 改报名页 → 改 `templates/signup.html`

课程群入口、报名卡片、填写须知都在模板里。课程群提供三条路径：
复制群号（主路径）、一键加群（`mqqapi://`，已装 QQ 的设备直接唤起）、桌面端扫码。
移动端会隐藏表单二维码（手机无法扫描自身屏幕）。

### 改样式与交互

`dist/style.css`（主站）、`dist/signup.css`（报名页）、`dist/app.js`（交互）、`dist/signup.js`（报名页交互）。

## 报名规则

课程公益免费，无需审核。填写报名信息并加入所选方向的资讯群，入群即确认课程报名。两个方向可同时报名，通识与实训可分别报名。完成所有课程并全勤方可获得证书，学时按校方批准规则执行，以官方通知为准；Token、算力等超出课程友情赠送额度的部分自行承担。

课程出勤不作为黑客松报名条件，未参加实训的同学也可报名赛事；赛事另按作品及能力证明筛选。黑客松保持 `coming_soon`，显示“暂未开放，敬请期待”，待用户明确要求后再开放。

## 构建与部署

运行 `python3 build.py`，将 `dist` 部署至用户现有 Cloudflare Worker `kaiwu-wing-to-win`。配置见 `wrangler.jsonc`，发布版本见 `deployment.json`。

> **Windows 注意**：本仓库已修复默认编码问题，构建脚本所有读文件均显式指定 UTF-8、写出统一使用 LF，
> `python3 build.py` 与 `python build.py` 结果一致。旧版本在中文 Windows 上会抛 `UnicodeDecodeError`。

### 自检脚本

```sh
python3 build.py                 # 构建
node tools/status-test.js        # 活动状态计算回归测试（6 个日期用例）
python3 tools/a11y-check.py      # 无障碍与结构检查（标题层级/地标/alt/对比度/同名链接）
node --check dist/app.js         # JS 语法检查
```

构建内置业务规则守卫：报名页或课程数据若违反「统一称 AI 影视」「公益免费」「全勤得证」等已确认规则，
或表单地址不是公开的飞书/Lark 链接，**构建会直接失败**并说明原因，而不是静默产出错误文案。

正式站：https://wing.its-rae.uk/ ；课程：https://wing.its-rae.uk/courses ；报名：https://wing.its-rae.uk/signup ；赛事：https://wing.its-rae.uk/hackathon ；志愿者：https://wing.its-rae.uk/volunteers 。

## 志愿者招募（2026-11-13）

地址：https://wing.its-rae.uk/volunteers 。首页、黑客松页、各页导航与报名总页均有入口。

内容由 `volunteers.py` 与 `content/volunteers.json` 生成。已接入用户提供的公开飞书表单，状态为 `open`。独立志愿者页和报名总页第五张卡共用该链接；二维码为交接包原始图片，保存在 `dist/assets/volunteer-form-qr.png`。提交表单表示登记意向，岗位及服务安排由负责人沟通确认，三个报名渠道相互独立。

更换公开表单地址时更新 `content/volunteers.json`，同时替换二维码并运行 `python3 build.py`。不要将飞书后台管理地址放入 `dist`。表单字段与报名数据继续在飞书维护，官网不保存报名人的个人信息。

交接包标注：飞书提交成功提示尚需人工设置为“报名意向已收到。后续岗位沟通与服务安排将通过你填写的联系方式通知，请保持联系畅通。提交表单不代表岗位已确认。”官网接入不修改飞书表单设置。

## 技术负责人交接

从 `handoff/01-接手指南.md` 开始阅读；业务规则见 `handoff/02-业务规则与报名维护.md`，权限与自动部署准备见 `handoff/03-持有人准备与接管清单.md`。

私有源码仓库：https://github.com/wumingw956-dotcom/wing-to-win 。正式分支 main 通过 `.github/workflows/deploy.yml` 自动部署至现有 Cloudflare Worker。部署密钥保存在 GitHub Actions Secrets，不随源码交接；90 天有效期及续期说明见持有人清单。

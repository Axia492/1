/**
 * 状态计算回归测试（ISSUE 03）
 * 直接从 dist/app.js 提取真实的状态计算源码执行，而不是复制一份重写，
 * 保证测的就是线上会跑的那段代码。
 */
const fs = require('fs');
const path = require('path');

const DIST = path.join(__dirname, '..', 'dist');
const appSource = fs.readFileSync(path.join(DIST, 'app.js'), 'utf8');

// 从 app.js 中截取状态计算相关的源码片段
const start = appSource.indexOf('const startOfToday');
const end = appSource.indexOf("const STATUS_TEXT");
if (start < 0 || end < 0) throw new Error('未能在 app.js 中定位状态计算逻辑');
const snippet = appSource.slice(start, end + "const STATUS_TEXT = { upcoming: '未开始', ongoing: '进行中', ended: '已结束' };".length);

/**
 * 在固定的"今天"下执行断言。
 * 关键点：状态函数是闭包，会在调用时才求值，因此断言必须在 Date 打桩生效期间完成，
 * 不能先返回函数再在外面调用。
 */
function runWithDate(fixedIso, assert) {
  const RealDate = Date;
  const FixedDate = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(fixedIso);
      else super(...args);
    }
    static now() { return new RealDate(fixedIso).getTime(); }
  };
  global.Date = FixedDate;
  try {
    const fn = new Function(`${snippet}\nreturn { statusOf, parseDate, startOfToday };`);
    assert(fn());
  } finally {
    global.Date = RealDate;
  }
}

const site = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'site.json'), 'utf8'));

const CASES = [
  { date: '2026-11-16', expect: {
      salon: 'ongoing', 'video-intro': 'upcoming', 'video-practice': 'upcoming',
      'brand-intro': 'upcoming', 'brand-practice': 'upcoming', hackathon: 'upcoming' } },
  { date: '2026-11-19', expect: {
      salon: 'ongoing', 'video-intro': 'ongoing', 'video-practice': 'upcoming',
      'brand-intro': 'upcoming', 'brand-practice': 'upcoming', hackathon: 'upcoming' } },
  { date: '2026-11-20', expect: {
      salon: 'ongoing', 'video-intro': 'ended', 'video-practice': 'upcoming',
      'brand-intro': 'upcoming', 'brand-practice': 'upcoming', hackathon: 'upcoming' } },
  { date: '2026-11-25', expect: {
      salon: 'ended', 'video-intro': 'ended', 'video-practice': 'ongoing',
      'brand-intro': 'upcoming', 'brand-practice': 'upcoming', hackathon: 'upcoming' } },
  { date: '2026-12-13', expect: {
      salon: 'ended', 'video-intro': 'ended', 'video-practice': 'ended',
      'brand-intro': 'ended', 'brand-practice': 'ended', hackathon: 'ongoing' } },
  { date: '2026-12-14', expect: {
      salon: 'ended', 'video-intro': 'ended', 'video-practice': 'ended',
      'brand-intro': 'ended', 'brand-practice': 'ended', hackathon: 'ended' } },
];

const LABEL = { upcoming: '未开始', ongoing: '进行中', ended: '已结束' };
let failures = 0;

for (const testCase of CASES) {
  let actual = {};
  runWithDate(testCase.date + 'T10:00:00', ({ statusOf }) => {
    for (const item of site.timeline) actual[item.id] = statusOf(item);
  });
  const ok = JSON.stringify(actual) === JSON.stringify(testCase.expect);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${testCase.date}`);
  for (const item of site.timeline) {
    const got = actual[item.id];
    const want = testCase.expect[item.id];
    const flag = got === want ? ' ' : '!';
    console.log(`     ${flag} ${item.date.padEnd(16)} ${item.title.padEnd(20)} ${LABEL[got]}${got === want ? '' : `  (期望 ${LABEL[want]})`}`);
  }
}

// 公告到期过滤
console.log('');
runWithDate('2026-12-20T10:00:00', ({ parseDate, startOfToday }) => {
  const now = startOfToday().getTime();
  for (const a of site.announcements) {
    const end = parseDate(a.endDate);
    const active = !(end && now > end.getTime());
    console.log(`     公告 ${a.id.padEnd(24)} endDate=${a.endDate} -> ${active ? '仍显示' : '已下线'}`);
  }
});

console.log('');
console.log(failures === 0 ? '全部通过' : `${failures} 个用例失败`);
process.exit(failures === 0 ? 0 : 1);

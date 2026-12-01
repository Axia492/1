export const field = {
  team: '队名', track: '参赛赛道', role: '团队介绍与分工',
  course: '参与过公益课程', courseLink: '公益课程团队作品链接',
  phone: '队长手机号', wechat: '队长微信', status: '报名状态',
};
export const tracks = new Map([['影视创作', [3]], ['品牌设计', [1, 2]]]);
export const statuses = ['待审核', '已通过', '未通过'];
export const people = ['队长', '队员1', '队员2'].map(prefix => ({
  name: prefix + '姓名', student: prefix + '学号', school: prefix + '学院',
  major: prefix + '专业', link: prefix + '作品链接',
}));
export const correctionFields = [field.phone, field.wechat, field.role,
  field.courseLink, ...people.map(person => person.link)];
export const formFields = [...Object.values(field).filter(key => key !== field.status),
  ...people.flatMap(Object.values)];
export const now = () => new Date().toISOString();
export const epoch = () => Math.floor(Date.now() / 1000);
export const isRecord = input => input && typeof input === 'object' && !Array.isArray(input);
export const isUuid = value => typeof value === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
export const isLoopback = host => ['127.0.0.1', 'localhost', '[::1]'].includes(host);
export const previewKey = 'local-test-only-change-when-using-real-data';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const inputText = (value, limit = 100) =>
  typeof value === 'string' && value.trim().length <= limit ? value.trim() : '';
export const studentId = value => inputText(value).normalize('NFKC').toUpperCase();
export const captainName = value => inputText(value).normalize('NFKC');
export const emailAddress = value => {
  const email = inputText(value, 254).toLowerCase();
  return /^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ? email : '';
};

const encoder = new TextEncoder();
const hex = input => Array.from(new Uint8Array(input), byte => byte.toString(16).padStart(2, '0')).join('');
export const hash = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
export async function keyed(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}
export function equal(left, right) {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let i = 0; i < left.length; i++) result |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return result === 0;
}
export function randomCode() {
  const random = new Uint32Array(1);
  do { crypto.getRandomValues(random); } while (random[0] >= 4294000000);
  return String(random[0] % 1000000).padStart(6, '0');
}

function validLink(value) {
  return /https?:\/\/[^\s<>\u3000]+/i.test(value);
}
function checkedField(key, value, required = true) {
  const isLink = key.endsWith('链接');
  const limit = key === field.role ? 3000 : isLink ? 2000 : 100;
  const text = inputText(value, limit);
  if (typeof value !== 'string' || value.trim().length > limit || (required && !text)) {
    throw new ApiError(400, '请检查「' + key + '」是否填写完整。');
  }
  if (text && isLink && !validLink(text)) throw new ApiError(400, '请在「' + key + '」填写可访问的作品链接。');
  if (key === field.phone && !/^\+?[0-9 ()-]{7,24}$/.test(text)) {
    throw new ApiError(400, '请填写有效的队长手机号。');
  }
  return text;
}

export function validateRegistration(raw, teamSize) {
  if (!isRecord(raw) || !tracks.get(raw[field.track])?.includes(teamSize)) {
    throw new ApiError(400, '影视赛道须 3 人，品牌设计赛道须 1–2 人，均含队长。');
  }
  const output = {};
  for (const key of [field.team, field.track, field.phone, field.wechat, field.role, field.course]) {
    output[key] = checkedField(key, raw[key]);
  }
  if (!['参与过', '未参与过'].includes(output[field.course])) throw new ApiError(400, '请选择公益课程经历。');
  if (output[field.course] === '参与过') output[field.courseLink] = checkedField(field.courseLink, raw[field.courseLink]);
  for (const [index, person] of people.slice(0, teamSize).entries()) {
    for (const key of [person.name, person.student, person.school, person.major]) {
      output[key] = checkedField(key, raw[key]);
    }
    output[person.student] = studentId(output[person.student]);
    output[person.link] = checkedField(person.link, raw[person.link] ?? '', index === 0);
  }
  return output;
}

export function validateCorrection(raw, current) {
  if (!isRecord(raw) || Object.keys(raw).some(key => !correctionFields.includes(key) || !(key in current))) {
    throw new ApiError(400, '请核对可修改的报名字段。');
  }
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [
    key, checkedField(key, value, ![people[1].link, people[2].link].includes(key)),
  ]).filter(([key, value]) => current[key] !== value));
}

export async function identity(secret, fields) {
  const numbers = people.map(person => studentId(fields[person.student])).filter(Boolean);
  return {
    students: await Promise.all([...new Set(numbers)].map(value => keyed(secret, 'student:' + value))),
    repeated: numbers.length !== new Set(numbers).size,
    captain: await keyed(secret, 'student:' + studentId(fields[people[0].student])),
    name: await keyed(secret, 'name:' + captainName(fields[people[0].name])),
  };
}

export function sourceText(value) {
  if (Array.isArray(value)) return value.map(sourceText).join('');
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (value && typeof value === 'object') return sourceText(value.text ?? value.name ?? value.link ?? value.value);
  return '';
}
export function sourceFields(raw) {
  const fields = {};
  const inactive = sourceText(raw[field.track]) === '品牌设计' ? new Set(Object.values(people[2])) : new Set();
  for (const key of formFields) if (key in raw && !inactive.has(key)) fields[key] = sourceText(raw[key]);
  for (const person of people) {
    if (fields[person.student] && !(person.link in fields)) fields[person.link] = '';
  }
  const status = sourceText(raw[field.status]);
  return { fields, status: statuses.includes(status) ? status : '' };
}

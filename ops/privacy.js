export function redact(value) {
  return String(value ?? '')
    .replace(/https?:\/\/[^\s<>）】]+/giu, '[链接]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[邮箱]')
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '[手机号]')
    .replace(
      /\b(?:Bearer\s+\S+|(?:sk-|ghp_|gho_|AKIA|ASIA)[\w-]{12,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/gi,
      '[凭据]',
    )
    .replace(
      /((?:密码|口令|password|secret|api[_ -]?key|(?:access|refresh)[_-]?token)\s*[：:=]\s*)[^\s,，;；]+/gi,
      '$1[已遮盖]',
    );
}
export function validDay(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function device(req) {
  const s = String(req.headers['user-agent'] || '');
  const os = /Windows/.test(s)
    ? 'Windows'
    : /iPhone|iPad/.test(s)
      ? 'iOS'
      : /Android/.test(s)
        ? 'Android'
        : /Mac OS/.test(s)
          ? 'macOS'
          : /Linux/.test(s)
            ? 'Linux'
            : '其他系统';
  const browser = /Edg\//.test(s)
    ? 'Edge'
    : /Chrome\//.test(s)
      ? 'Chrome'
      : /Firefox\//.test(s)
        ? 'Firefox'
        : /Safari\//.test(s)
          ? 'Safari'
          : '其他浏览器';
  return browser + ' · ' + os;
}

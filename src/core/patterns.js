/**
 * 结构化文案规则：数量、相对时间、日期、分页等。
 * 只在「整条文本」完全匹配时生效，避免破坏句子。
 */
(function (root) {
  'use strict';

  const MONTHS = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
    may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
  };

  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

  const REL_UNITS = {
    second: '秒', minute: '分钟', hour: '小时', day: '天', week: '周', month: '个月', year: '年'
  };

  const REL_WORDS = {
    'just now': '刚刚',
    today: '今天',
    yesterday: '昨天',
    'last week': '上周',
    'last month': '上个月',
    'last year': '去年',
    'this week': '本周',
    'this month': '本月',
    'this year': '今年'
  };

  const COUNT_NOUNS = {
    commit: '次提交', commits: '次提交',
    comment: '条评论', comments: '条评论',
    file: '个文件', files: '个文件',
    line: '行', lines: '行',
    branch: '个分支', branches: '个分支',
    tag: '个标签', tags: '个标签',
    release: '个发行版', releases: '个发行版',
    contributor: '位贡献者', contributors: '位贡献者',
    issue: '个议题', issues: '个议题',
    'pull request': '个拉取请求', 'pull requests': '个拉取请求',
    check: '项检查', checks: '项检查',
    review: '条审查', reviews: '条审查',
    discussion: '个讨论', discussions: '个讨论',
    topic: '个主题', topics: '个主题',
    project: '个项目', projects: '个项目',
    package: '个软件包', packages: '个软件包',
    item: '项', items: '项',
    star: '个星标', stars: '个星标',
    fork: '个复刻', forks: '个复刻',
    watcher: '位关注者', watchers: '位关注者',
    follower: '位关注者', followers: '位关注者',
    repository: '个仓库', repositories: '个仓库',
    gist: '个代码片段', gists: '个代码片段'
  };

  const COUNT_RE = new RegExp(
    '^([\\d,.]+[kKmM]?)\\s+(' +
      Object.keys(COUNT_NOUNS)
        .sort((a, b) => b.length - a.length)
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|') +
      ')$',
    'i'
  );

  const DATE_MDY = new RegExp('^' + MONTH_RE + '\\.?\\s+(\\d{1,2})(?:,\\s*(\\d{4}))?$', 'i');
  const DATE_DMY = new RegExp('^(\\d{1,2})\\s+' + MONTH_RE + '\\.?\\s+(\\d{4})$', 'i');

  const VERBS = {
    updated: '更新', edited: '编辑', created: '创建', opened: '打开', closed: '关闭',
    merged: '合并', committed: '提交', published: '发布', released: '发布',
    pushed: '推送', started: '开始'
  };

  function monthOf(name) {
    return MONTHS[String(name).toLowerCase()] || 0;
  }

  function formatDate(year, month, day) {
    return (year ? year + '年' : '') + month + '月' + day + '日';
  }

  function parseDate(text) {
    const s = String(text).trim();
    let m = DATE_MDY.exec(s);
    if (m) return formatDate(m[3] || '', monthOf(m[1]), Number(m[2]));
    m = DATE_DMY.exec(s);
    if (m) return formatDate(m[3], monthOf(m[2]), Number(m[1]));
    return null;
  }

  function parseRelative(text) {
    const s = String(text).trim().toLowerCase();
    if (REL_WORDS[s]) return REL_WORDS[s];

    let m = /^(?:an?|one)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/.exec(s);
    if (m) return '1 ' + REL_UNITS[m[1]] + '前';

    m = /^(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/.exec(s);
    if (m) return m[1] + ' ' + REL_UNITS[m[2]] + '前';

    return null;
  }

  const RULES = [
    // just now / yesterday / 2 days ago
    function (text) {
      return parseRelative(text);
    },

    // Updated 3 days ago / Edited 2 hours ago
    function (text) {
      const m = /^(\w+)\s+(.+)$/.exec(text);
      if (!m) return null;
      const verb = VERBS[m[1].toLowerCase()];
      if (!verb) return null;
      const rel = parseRelative(m[2]);
      return rel ? rel + verb : null;
    },

    // Updated on Jan 5, 2024
    function (text) {
      const m = /^(\w+)\s+on\s+(.+)$/.exec(text);
      if (!m) return null;
      const verb = VERBS[m[1].toLowerCase()];
      if (!verb) return null;
      const date = parseDate(m[2]);
      return date ? date + verb : null;
    },

    // Last updated 3 days ago / Last updated on Jan 5
    function (text) {
      const m = /^last updated\s+(.+)$/i.exec(text);
      if (!m) return null;
      const inner = m[1].replace(/^on\s+/i, '');
      const value = parseRelative(inner) || parseDate(inner);
      return value ? '最后更新于 ' + value : null;
    },

    // Commits on Jan 5, 2024
    function (text) {
      const m = /^commits?\s+on\s+(.+)$/i.exec(text);
      if (!m) return null;
      const date = parseDate(m[1]);
      return date ? date + '的提交' : null;
    },

    // on Jan 5, 2024
    function (text) {
      const m = /^on\s+(.+)$/i.exec(text);
      if (!m) return null;
      const date = parseDate(m[1]);
      return date ? '于 ' + date : null;
    },

    // Jan 5, 2024 / January 5
    function (text) {
      const date = parseDate(text);
      return date || null;
    },

    // 3 commits / 1.2k stars
    function (text) {
      const m = COUNT_RE.exec(text);
      if (!m) return null;
      const noun = COUNT_NOUNS[m[2].toLowerCase()];
      return noun ? m[1] + ' ' + noun : null;
    },

    // 3 commits to main
    function (text) {
      const m = /^(\d+)\s+commits?\s+to\s+(.+)$/i.exec(text);
      if (!m) return null;
      return m[1] + ' 次提交到 ' + m[2];
    },

    // Showing 1-10 of 52
    function (text) {
      const m = /^showing\s+([\d,]+)\s*[-–]\s*([\d,]+)\s+of\s+([\d,]+)$/i.exec(text);
      if (!m) return null;
      return '显示第 ' + m[1] + '–' + m[2] + ' 项，共 ' + m[3] + ' 项';
    },

    // Page 2 of 5
    function (text) {
      const m = /^page\s+(\d+)\s+of\s+(\d+)$/i.exec(text);
      if (!m) return null;
      return '第 ' + m[1] + ' 页，共 ' + m[2] + ' 页';
    }
  ];

  function apply(text) {
    const value = String(text).trim();
    if (!value) return null;
    for (const rule of RULES) {
      let out = null;
      try {
        out = rule(value);
      } catch (err) {
        out = null;
      }
      if (out) return out;
    }
    return null;
  }

  const api = { apply, parseRelative, parseDate, COUNT_NOUNS };
  root.GHZB_PATTERNS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

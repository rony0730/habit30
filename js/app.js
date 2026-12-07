/* ===========================================================
 * app.js —— 主应用逻辑
 * 视图：今日 / 打卡 / 数据 / 设置
 * 原则：计划可调整、不补作业、睡眠优先、不判定失败
 * =========================================================== */
(function () {
  'use strict';

  var D = window.PLAN_DATA;
  var S = window.Store;

  var currentView = 'today';
  var activeDate = S.dateKey();
  var toastTimer = null;

  var TYPE_NAME = { workday: '工作日', restday: '休息日', overtime: '加班日' };
  var WEEK_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  /* ---------- 基础工具 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    if (s === null || typeof s === 'undefined') return '';
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtCN(key) {
    var d = S.parseDate(key);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK_CN[d.getDay()];
  }
  function fmtFull(key) {
    var d = S.parseDate(key);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK_CN[d.getDay()];
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }

  function todayInfo() {
    var key = S.dateKey();
    var dayNum = S.dayNumber(key);
    var clamped = clamp(dayNum, 1, D.totalDays);
    return {
      key: key,
      dayNum: dayNum,
      clamped: clamped,
      phase: D.getPhase(clamped),
      type: S.getDayType(key)
    };
  }

  function weekOf(dayNum) { return Math.min(5, Math.ceil(dayNum / 7)); }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 1900);
  }

  /* ---------- 睡眠时长 ---------- */
  function toMinutes(t) {
    if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
    var p = t.split(':');
    return (+p[0]) * 60 + (+p[1]);
  }
  function sleepHours(c) {
    if (!c) return null;
    var a = toMinutes(c.sleepTime);
    var b = toMinutes(c.wakeTime);
    if (a === null || b === null) return null;
    var dur = a > b ? (1440 - a + b) : (b - a);
    if (dur <= 0 || dur > 900) return null;
    return Math.round(dur / 6) / 10;
  }

  /* ---------- 模态框 ---------- */
  function openModal(title, contentHTML) {
    var root = $('modal-root');
    root.innerHTML =
      '<div class="modal-mask" data-action="modal-mask">' +
        '<div class="modal" role="dialog">' +
          '<div class="modal-head"><h3>' + esc(title) + '</h3>' +
          '<button class="modal-close" type="button" data-action="close-modal">×</button></div>' +
          '<div class="modal-body">' + contentHTML + '</div>' +
        '</div>' +
      '</div>';
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    $('modal-root').innerHTML = '';
    document.body.style.overflow = '';
  }

  function showHealthNotice() {
    var h = D.healthNotice;
    openModal(h.title,
      '<div class="warn-box" style="margin-bottom:12px">运动安排必须服从身体状况和医学评估，不要为了完成 30 天打卡而勉强训练。</div>' +
      '<ol class="info-text">' + h.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ol>'
    );
  }

  function showPrinciples() {
    openModal('生活管理的核心原则',
      D.principles.map(function (p, i) {
        return '<div class="list-item"><div class="li-main"><b>' + (i + 1) + '. ' + esc(p.title) + '</b>' +
          '<div class="li-sub">' + esc(p.text) + '</div></div></div>';
      }).join('') +
      '<div class="warn-box" style="margin-top:12px">最终目标不是成为每天都自律的人，而是建立一套不需要依赖严格时间表、也能持续运转的生活方式。</div>'
    );
  }

  function showNutrition() {
    var n = D.nutrition;
    openModal('饮食与增肌参考',
      '<div class="form-label">每日五次进食结构</div>' +
      '<div class="chip-row">' + n.structure.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div>' +
      '<div class="form-label" style="margin-top:14px">早餐参考组合</div>' +
      '<div class="info-text">' + esc(n.breakfastExample) + '</div>' +
      '<div class="form-label" style="margin-top:14px">便携带加餐选择（无需加热）</div>' +
      '<div class="chip-row">' + n.snackOptions.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div>' +
      '<div class="form-label" style="margin-top:14px">初步营养参考</div>' +
      '<div class="info-text">热量：' + esc(n.reference.calorie) + '<br>蛋白质：' + esc(n.reference.protein) + '<br>脂肪：' + esc(n.reference.fat) + '</div>' +
      '<div class="warn-box" style="margin-top:12px">' + esc(n.referenceNote) + '</div>'
    );
  }

  function showHelp() {
    openModal('使用说明',
      '<div class="info-text" style="line-height:1.8">' +
      '<b>1. 设定开始日期</b><br>在「设置」中把计划开始日期改成你实际开始的那一天，第几天与阶段会自动计算。<br><br>' +
      '<b>2. 每天看「今日」</b><br>按阶段显示对应时间表。可以点「完成」或「跳过」，不会判定当天失败。<br><br>' +
      '<b>3. 每天花 1–2 分钟「打卡」</b><br>记录睡眠、饮食、阅读、运动、情绪等，不用写得很细。<br><br>' +
      '<b>4. 每 7 天做一次复盘</b><br>在「数据」页新建周复盘，每周只选 1–2 件最值得调整的事。<br><br>' +
      '<b>5. 日类型可切换</b><br>默认按星期区分工作日/休息日；加班时手动切到「加班日」，当天只要求三件事。<br><br>' +
      '<b>6. 数据备份</b><br>所有数据只存在这台设备的浏览器里。请定期在「设置」中导出完整备份文件保存。<br><br>' +
      '<b>7. 添加到 iPhone 主屏幕</b><br>用 Safari 打开网址 → 点底部分享按钮 → 「添加到主屏幕」。<br><br>' +
      '<b>8. 清除浏览器数据会丢失记录</b><br>清理前务必先导出备份。' +
      '</div>'
    );
  }

  /* ---------- 顶部栏 ---------- */
  function renderTopbar() {
    var t = todayInfo();
    var label = t.dayNum < 1 ? '尚未开始' : (t.dayNum > D.totalDays ? '计划已结束' : '第 ' + t.dayNum + ' 天');
    $('topbar-sub').textContent = label + ' · ' + t.phase.name + ' · ' + fmtCN(t.key);
  }

  /* ---------- 视图：今日 ---------- */
  function renderToday() {
    var t = todayInfo();
    var phase = t.phase;
    var items = D.getSchedule(phase.id, t.type);
    var ts = S.getTaskState(t.key);
    var done = ts.done || [], skipped = ts.skipped || [];
    var pct = Math.round(clamp(t.dayNum, 0, D.totalDays) / D.totalDays * 100);
    var weekFocus = D.weeklyFocus[S.parseDate(t.key).getDay()];
    var isOvertime = t.type === 'overtime';

    var html = '';

    html += '<div class="hero">' +
      '<div class="hero-top">' +
        '<div class="hero-day"><strong>' + (t.dayNum < 1 ? '0' : (t.dayNum > D.totalDays ? D.totalDays : t.dayNum)) + '</strong> / ' + D.totalDays + ' 天</div>' +
        '<div class="hero-phase">' + esc(phase.name) + '</div>' +
      '</div>' +
      '<div class="hero-date">' + esc(fmtFull(t.key)) + ' · ' + TYPE_NAME[t.type] + '</div>' +
      '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="hero-foot"><span>核心目标：' + esc(phase.core) + '</span><span>' + pct + '%</span></div>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>今天的类型</h2><span class="hint">可随时调整</span></div>' +
      '<div class="type-switch">' +
        ['workday', 'restday', 'overtime'].map(function (type) {
          return '<button class="type-btn ' + (t.type === type ? 'active' : '') + '" data-action="set-type" data-type="' + type + '" type="button">' + TYPE_NAME[type] + '</button>';
        }).join('') +
      '</div>' +
      '<div class="type-note">' + (isOvertime
        ? '加班日只要求三件事：' + D.overtimeMusts.map(function (x) { return esc(x); }).join('、') + '。不要求完成阅读、运动、兴趣学习等所有任务。'
        : (t.type === 'restday' ? '休息日的目的是恢复精力、陪伴、兴趣和个人成长，不应该变成另一种工作日。' : '工作日 08:30–17:30，通勤 15 分钟以内。任务可跳过，不补作业。')) +
      '</div>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>阶段目标</h2><span class="hint">' + esc(phase.range) + '</span></div>' +
      '<ul class="goal-list">' + phase.goals.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>' +
      '<div class="stat-chips">' +
        '<span class="chip">起床 <b>' + esc(phase.wake) + '</b></span>' +
        '<span class="chip">上床 <b>' + esc(phase.bed) + '</b></span>' +
        '<span class="chip">阅读 <b>' + esc(phase.read) + '</b></span>' +
      '</div>' +
      '<div class="phase-note">' + esc(phase.note) + '</div>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>今日时间安排</h2><span class="hint">' + TYPE_NAME[t.type] + ' · ' + esc(phase.range) + '</span></div>' +
      '<div class="timeline">' + items.map(function (it, i) {
        var cls = done.indexOf(i) >= 0 ? ' is-done' : (skipped.indexOf(i) >= 0 ? ' is-skipped' : '');
        return '<div class="tl-item' + cls + '">' +
          '<div class="tl-time">' + esc(it.time) + '</div>' +
          '<div class="tl-body">' +
            '<div class="tl-title">' + esc(it.title) + '<span class="tl-tag">' + esc(D.tags[it.tag] || it.tag) + '</span></div>' +
            '<div class="tl-desc">' + esc(it.desc) + '</div>' +
            '<div class="tl-actions">' +
              '<button class="tl-act ' + (done.indexOf(i) >= 0 ? 'done-on' : '') + '" data-action="task-done" data-index="' + i + '" type="button">' + (done.indexOf(i) >= 0 ? '✓ 已完成' : '完成') + '</button>' +
              '<button class="tl-act ' + (skipped.indexOf(i) >= 0 ? 'skip-on' : '') + '" data-action="task-skip" data-index="' + i + '" type="button">' + (skipped.indexOf(i) >= 0 ? '已跳过' : '跳过') + '</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>' +
      '<div class="type-note">完成和跳过都只是记录，不会给当天判定失败。任务没做完，明天也不需要补。</div>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>今日三个重点</h2><span class="hint">第 21 天起只定三件事</span></div>' +
      phase.threeFocus.map(function (f, i) {
        return '<div class="focus-row"><div class="focus-num">' + (i + 1) + '</div>' +
          '<div class="focus-text">' + esc(f) + '<div class="focus-label">' + ['工作', '身体健康', '生活 / 个人成长'][i] + '</div></div></div>';
      }).join('') +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>每周节奏</h2><span class="hint">' + esc(weekFocus.day) + '</span></div>' +
      '<div class="list-item"><div class="li-main"><b>早晨</b><div class="li-sub">' + esc(weekFocus.morning) + '</div></div></div>' +
      '<div class="list-item"><div class="li-main"><b>晚上</b><div class="li-sub">' + esc(weekFocus.evening) + '</div></div></div>' +
      '<div class="type-note">这是生活节奏参考，不是强制训练计划。身体不允许时改为轻活动或休息。</div>' +
    '</div>';

    var c = S.getCheckin(t.key);
    html += '<div class="card">' +
      '<div class="section-title"><h2>快捷入口</h2><span class="hint">' + (c ? '<span class="saved-badge">今日已记录</span>' : '花 1–2 分钟') + '</span></div>' +
      '<div class="quick-grid">' +
        '<button class="quick-btn" data-action="go-checkin" type="button"><div class="q-icon">✓</div><div class="q-title">每日打卡</div><div class="q-sub">睡眠 · 饮食 · 阅读 · 情绪</div></button>' +
        '<button class="quick-btn" data-action="open-weight" type="button"><div class="q-icon">⚖</div><div class="q-title">体重 / 训练</div><div class="q-sub">记录身体变化</div></button>' +
        '<button class="quick-btn" data-action="go-stats" type="button"><div class="q-icon">▤</div><div class="q-title">周复盘</div><div class="q-sub">每周一次简单回顾</div></button>' +
        '<button class="quick-btn" data-action="show-principles" type="button"><div class="q-icon">◇</div><div class="q-title">核心原则</div><div class="q-sub">计划是工具，不是压力</div></button>' +
      '</div>' +
    '</div>';

    $('view-today').innerHTML = html;
  }

  /* ---------- 视图：打卡 ---------- */
  function chipField(label, field, options, current, optional) {
    return '<div class="form-group"><label class="form-label">' + esc(label) +
      (optional ? ' <span class="optional">选填</span>' : '') + '</label>' +
      '<div class="chip-option-wrap">' + options.map(function (o) {
        return '<button type="button" class="chip-option ' + (current === o ? 'on' : '') +
          '" data-action="chip" data-field="' + field + '" data-value="' + esc(o) + '">' + esc(o) + '</button>';
      }).join('') + '</div></div>';
  }

  function renderCheckin() {
    var key = activeDate;
    var c = S.getCheckin(key) || {};
    var dayNum = S.dayNumber(key);
    var clamped = clamp(dayNum, 1, D.totalDays);
    var phase = D.getPhase(clamped);
    var type = S.getDayType(key);
    var isToday = key === S.dateKey();

    var html = '';
    html += '<div class="checkin-nav">' +
      '<button class="cn-arrow" data-action="date-prev" type="button">‹</button>' +
      '<div style="text-align:center"><div class="cn-date">' + esc(fmtCN(key)) + '</div>' +
      '<div class="cn-sub">' + (dayNum >= 1 && dayNum <= D.totalDays ? '第 ' + dayNum + ' 天 · ' + phase.name : '计划范围外') + ' · ' + TYPE_NAME[type] + (isToday ? ' · 今天' : '') + '</div></div>' +
      '<button class="cn-arrow" data-action="date-next" type="button">›</button>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>睡眠</h2><span class="hint">记录实际起床与上床时间</span></div>' +
      '<div class="form-row">' +
        '<div class="form-group"><label class="form-label">起床时间</label><input type="time" data-check-field="wakeTime" value="' + esc(c.wakeTime || '') + '"></div>' +
        '<div class="form-group"><label class="form-label">上床 / 入睡时间</label><input type="time" data-check-field="sleepTime" value="' + esc(c.sleepTime || '') + '"></div>' +
      '</div>' +
      chipField('睡眠质量', 'sleepQuality', ['正常', '夜间醒来', '入睡困难', '睡眠不足'], c.sleepQuality) +
      '<div class="form-row">' +
        '<div class="form-group"><label class="form-label">夜间醒来次数</label><input type="number" min="0" max="20" data-check-field="nightWakings" value="' + esc(c.nightWakings || '') + '" placeholder="0"></div>' +
        '<div class="form-group"><label class="form-label">夜间尿意次数</label><input type="number" min="0" max="20" data-check-field="nightUrination" value="' + esc(c.nightUrination || '') + '" placeholder="0"></div>' +
      '</div>' +
      (sleepHours(c) ? '<div class="type-note">估算睡眠时长约 ' + sleepHours(c) + ' 小时（仅供参考，上床时间不等于实际入睡时间）。</div>' : '') +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>饮食</h2><span class="hint">三餐 + 两次加餐</span></div>' +
      chipField('三餐是否规律', 'mealsRegular', ['规律', '基本规律', '不规律'], c.mealsRegular) +
      chipField('上午加餐', 'snackMorning', ['完成', '未完成', '不需要'], c.snackMorning) +
      chipField('下午加餐', 'snackAfternoon', ['完成', '未完成', '不需要'], c.snackAfternoon) +
      '<button class="btn btn-ghost btn-sm" data-action="open-nutrition" type="button">查看饮食与增肌参考</button>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>运动 · 阅读 · 工作</h2></div>' +
      chipField('运动', 'exercise', ['休息', '散步', '轻活动', '力量训练', '游泳', '其他'], c.exercise) +
      '<div class="form-group"><label class="form-label">阅读时长（分钟）</label><input type="number" min="0" max="300" data-check-field="readingMinutes" value="' + esc(c.readingMinutes || '') + '" placeholder="' + (phase.id === 1 ? '5–10' : phase.id === 2 ? '10–15' : '15–20') + '"></div>' +
      chipField('是否加班', 'workOvertime', ['否', '是'], c.workOvertime) +
      chipField('工作压力', 'workStress', ['平稳', '一般', '较大'], c.workStress) +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>生活 · 身体 · 备注</h2></div>' +
      chipField('陪伴 / 社交', 'companion', ['有', '无'], c.companion) +
      chipField('情绪', 'mood', ['平稳', '有压力', '疲惫', '焦虑'], c.mood) +
      '<div class="form-group"><label class="form-label">体重 kg <span class="optional">选填，每周 2–3 次即可</span></label><input type="number" step="0.1" min="30" max="200" data-check-field="weight" value="' + esc(c.weight || '') + '" placeholder="如 73.5"></div>' +
      '<div class="form-group"><label class="form-label">身体情况 <span class="optional">尿频、尿不尽、腹胀等症状变化</span></label><textarea data-check-field="symptoms" placeholder="今天身体感觉如何？">' + esc(c.symptoms || '') + '</textarea></div>' +
      '<div class="form-group"><label class="form-label">备注 <span class="optional">当天特殊情况</span></label><textarea data-check-field="note" placeholder="例如：今天没有刷手机到很晚">' + esc(c.note || '') + '</textarea></div>' +
    '</div>';

    html += '<div class="card">' +
      '<button class="btn btn-primary btn-block" data-action="save-checkin" type="button">保存当天记录</button>' +
      '<div class="type-note" style="text-align:center">记录只是工具。漏记一天也没关系，不需要补写。</div>' +
    '</div>';

    $('view-checkin').innerHTML = html;
  }

  function saveCheckin() {
    var key = activeDate;
    var data = S.getCheckin(key) || {};
    var root = $('view-checkin');
    root.querySelectorAll('[data-check-field]').forEach(function (node) {
      var f = node.getAttribute('data-check-field');
      data[f] = node.value.trim();
    });
    root.querySelectorAll('[data-action="chip"].on').forEach(function (node) {
      data[node.getAttribute('data-field')] = node.getAttribute('data-value');
    });
    data.dayType = S.getDayType(key);
    S.setCheckin(key, data);
    var w = num(data.weight);
    if (w) S.addWeight(key, w);
    toast('已保存 ' + fmtCN(key) + ' 的记录');
    renderCheckin();
    renderTopbar();
  }

  /* ---------- 统计辅助 ---------- */
  function allDayKeys() {
    var start = S.getState().startDate;
    var keys = [];
    for (var i = 0; i < D.totalDays; i++) keys.push(S.dateAdd(start, i));
    return keys;
  }

  function sparkline(values, labels, color) {
    if (!values.length) return '<div class="list-empty">还没有足够数据</div>';
    var w = 320, h = 110, padL = 26, padR = 8, padT = 10, padB = 18;
    var min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    if (max - min < 0.1) { min -= 1; max += 1; }
    var innerW = w - padL - padR, innerH = h - padT - padB;
    var pts = values.map(function (v, i) {
      var x = padL + (values.length === 1 ? innerW / 2 : i * innerW / (values.length - 1));
      var y = padT + innerH - ((v - min) / (max - min)) * innerH;
      return [x, y];
    });
    var poly = pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    var dots = pts.map(function (p, i) {
      return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="' + color + '"><title>' + esc(labels[i]) + '：' + values[i] + '</title></circle>';
    }).join('');
    return '<svg class="line-chart" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<line x1="' + padL + '" y1="' + (h - padB) + '" x2="' + (w - padR) + '" y2="' + (h - padB) + '" stroke="#e4ece7"/>' +
      '<text x="2" y="' + (padT + 4) + '">' + max.toFixed(1) + '</text>' +
      '<text x="2" y="' + (h - padB) + '">' + min.toFixed(1) + '</text>' +
      '<polyline points="' + poly + '" fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>' +
      dots + '</svg>';
  }

  function renderStats() {
    var s = S.getState();
    var keys = allDayKeys();
    var checkins = keys.map(function (k) { return S.getCheckin(k); }).filter(Boolean);
    var today = todayInfo();
    var doneDays = checkins.length;
    var hours = checkins.map(sleepHours).filter(function (x) { return x !== null; });
    var avgSleep = hours.length ? (hours.reduce(function (a, b) { return a + b; }, 0) / hours.length).toFixed(1) : '—';
    var wakeTimes = checkins.map(function (c) { return c.wakeTime; }).filter(Boolean).map(toMinutes).filter(function (x) { return x !== null; });
    var avgWake = wakeTimes.length ? Math.round(wakeTimes.reduce(function (a, b) { return a + b; }, 0) / wakeTimes.length) : null;
    var wakeStr = avgWake !== null ? S.pad(Math.floor(avgWake / 60)) + ':' + S.pad(avgWake % 60) : '—';
    var readDays = checkins.filter(function (c) { return num(c.readingMinutes) > 0; }).length;
    var exerciseDays = checkins.filter(function (c) { return c.exercise && c.exercise !== '休息'; }).length;
    var regularMeals = checkins.filter(function (c) { return c.mealsRegular === '规律' || c.mealsRegular === '基本规律'; }).length;

    var html = '';
    html += '<div class="card">' +
      '<div class="section-title"><h2>30 天概览</h2><span class="hint">第 ' + (today.dayNum < 1 ? 0 : Math.min(today.dayNum, 30)) + ' 天</span></div>' +
      '<div class="metric-grid">' +
        '<div class="metric"><div class="m-label">已记录天数</div><div class="m-value">' + doneDays + '<span class="m-unit"> / 30 天</span></div></div>' +
        '<div class="metric"><div class="m-label">平均睡眠</div><div class="m-value">' + avgSleep + '<span class="m-unit"> 小时</span></div></div>' +
        '<div class="metric"><div class="m-label">平均起床</div><div class="m-value">' + wakeStr + '</div></div>' +
        '<div class="metric"><div class="m-label">三餐规律天数</div><div class="m-value">' + regularMeals + '<span class="m-unit"> 天</span></div></div>' +
        '<div class="metric"><div class="m-label">阅读天数</div><div class="m-value">' + readDays + '<span class="m-unit"> 天</span></div></div>' +
        '<div class="metric"><div class="m-label">运动天数</div><div class="m-value">' + exerciseDays + '<span class="m-unit"> 天</span></div></div>' +
      '</div>' +
      '<div class="type-note">统计只用于观察趋势，不用于给任何一天打分。做到 70%–80% 已经很有价值。</div>' +
    '</div>';

    // 每周记录条形
    var weekCounts = [0, 0, 0, 0, 0];
    checkins.forEach(function (c) {
      var dn = S.dayNumber(c.date, s.startDate);
      if (dn >= 1 && dn <= 30) weekCounts[weekOf(dn) - 1]++;
    });
    var maxW = Math.max.apply(null, weekCounts.concat([1]));
    html += '<div class="card">' +
      '<div class="section-title"><h2>每周记录情况</h2><span class="hint">按计划开始日期计算</span></div>' +
      '<div class="bars">' + weekCounts.map(function (v, i) {
        return '<div class="bar-col"><div class="bar ' + (v ? '' : 'empty') + '" style="height:' + Math.max(3, v / maxW * 80) + 'px"></div><div class="bar-label">第' + (i + 1) + '周</div></div>';
      }).join('') + '</div>' +
    '</div>';

    // 体重曲线
    var weights = S.getWeights().slice(-20);
    html += '<div class="card">' +
      '<div class="section-title"><h2>体重变化</h2><span class="hint">' + weights.length + ' 条记录</span></div>' +
      sparkline(weights.map(function (w) { return w.kg; }), weights.map(function (w) { return w.date; }), '#3f9280') +
      '<button class="btn btn-ghost btn-sm btn-block" data-action="open-weight" type="button" style="margin-top:10px">记录体重 / 训练</button>' +
    '</div>';

    // 睡眠趋势
    var sleepPairs = checkins.filter(function (c) { return sleepHours(c) !== null; }).slice(-14);
    html += '<div class="card">' +
      '<div class="section-title"><h2>睡眠时长趋势</h2><span class="hint">最近 ' + sleepPairs.length + ' 条</span></div>' +
      sparkline(sleepPairs.map(sleepHours), sleepPairs.map(function (c) { return c.date; }), '#d99a54') +
    '</div>';

    // 每周复盘
    var reviews = s.reviews || {};
    var reviewKeys = Object.keys(reviews).filter(function (k) { return k.indexOf('week') === 0; }).sort();
    html += '<div class="card">' +
      '<div class="section-title"><h2>每周复盘</h2><span class="hint">每 7 天一次</span></div>' +
      (reviewKeys.length ? reviewKeys.map(function (k) {
        var r = reviews[k];
        return '<div class="list-item"><div class="li-main"><b>' + esc(k.replace('week', '第 ') + ' 周') + '</b>' +
          '<div class="li-sub">' + esc((r.focus || '未填写下周重点').slice(0, 46)) + '</div></div>' +
          '<button class="btn btn-ghost btn-sm" data-action="edit-review" data-week="' + k + '" type="button">查看</button></div>';
      }).join('') : '<div class="list-empty">还没有复盘记录。每周结束后做一次简单回顾就好。</div>') +
      '<button class="btn btn-primary btn-block btn-sm" data-action="new-review" type="button" style="margin-top:10px">新建 / 更新周复盘</button>' +
    '</div>';

    // 30天总结
    html += '<div class="card">' +
      '<div class="section-title"><h2>30 天总结</h2></div>' +
      '<button class="btn btn-ghost btn-block" data-action="show-summary" type="button">查看阶段总结</button>' +
      '<div class="btn-row" style="margin-top:9px">' +
        '<button class="btn btn-ghost btn-sm" data-action="export-checkins" type="button">导出打卡 CSV</button>' +
        '<button class="btn btn-ghost btn-sm" data-action="export-workouts" type="button">导出训练 CSV</button>' +
      '</div>' +
    '</div>';

    $('view-stats').innerHTML = html;
  }

  /* ---------- 复盘 ---------- */
  function openReview(weekKey) {
    var r = S.getReview(weekKey) || {};
    var content = '<div class="warn-box" style="margin-bottom:12px">' +
      D.reviewPrinciples.map(function (p) { return esc(p); }).join('<br>') + '</div>';
    content += D.reviewQuestions.map(function (q, i) {
      return '<div class="form-group"><label class="form-label">' + (i + 1) + '. ' + esc(q) + '</label>' +
        '<textarea data-review-field="q' + i + '" placeholder="简单写几句即可">' + esc(r['q' + i] || '') + '</textarea></div>';
    }).join('');
    content += '<div class="form-group"><label class="form-label">下周只改善哪 1–2 件事？</label>' +
      '<input type="text" data-review-field="focus" value="' + esc(r.focus || '') + '" placeholder="例如：23:00 前上床"></div>';
    content += '<button class="btn btn-primary btn-block" data-action="save-review" data-week="' + weekKey + '" type="button">保存复盘</button>';
    openModal(weekKey.replace('week', '第 ') + ' 周复盘', content);
  }

  function saveReview(weekKey) {
    var data = S.getReview(weekKey) || {};
    document.querySelectorAll('[data-review-field]').forEach(function (node) {
      data[node.getAttribute('data-review-field')] = node.value.trim();
    });
    S.setReview(weekKey, data);
    closeModal();
    renderStats();
    toast('复盘已保存');
  }

  function showSummary() {
    var s = S.getState();
    var keys = allDayKeys();
    var checkins = keys.map(function (k) { return S.getCheckin(k); }).filter(Boolean);
    var readDays = checkins.filter(function (c) { return num(c.readingMinutes) > 0; }).length;
    var exDays = checkins.filter(function (c) { return c.exercise && c.exercise !== '休息'; }).length;
    var hours = checkins.map(sleepHours).filter(function (x) { return x !== null; });
    var avg = hours.length ? (hours.reduce(function (a, b) { return a + b; }, 0) / hours.length).toFixed(1) : '—';
    var reviews = Object.keys(s.reviews || {}).filter(function (k) { return k.indexOf('week') === 0; }).length;
    var content = '<div class="metric-grid">' +
      '<div class="metric"><div class="m-label">记录天数</div><div class="m-value">' + checkins.length + '</div></div>' +
      '<div class="metric"><div class="m-label">阅读天数</div><div class="m-value">' + readDays + '</div></div>' +
      '<div class="metric"><div class="m-label">运动天数</div><div class="m-value">' + exDays + '</div></div>' +
      '<div class="metric"><div class="m-label">平均睡眠</div><div class="m-value">' + avg + 'h</div></div>' +
      '</div>' +
      '<div class="form-label" style="margin-top:16px">阶段回顾</div>' +
      D.phases.map(function (p) { return '<div class="list-item"><div class="li-main"><b>' + esc(p.name + ' · ' + p.core) + '</b><div class="li-sub">' + esc(p.note) + '</div></div></div>'; }).join('') +
      '<div class="warn-box" style="margin-top:14px">' +
      '30 天结束后，即使只有 70%–80% 的任务完成，也可能已经建立了非常有价值的习惯。最终目标不是成为每天都自律的人，而是建立一套不需要依赖严格时间表、也能持续运转的生活方式。' +
      '</div>' +
      '<div class="type-note" style="margin-top:10px">已完成 ' + reviews + ' 次周复盘。可以继续保留这份记录，作为长期调整的参考。</div>';
    openModal('30 天总结', content);
  }

  /* ---------- 重量 / 训练 ---------- */
  function openWeightModal() {
    var weights = S.getWeights().slice().reverse();
    var workouts = S.getWorkouts().slice().reverse();
    var medical = S.getSettings().medicalCleared;
    var content = '';
    if (!medical) {
      content += '<div class="warn-box" style="margin-bottom:12px">尚未标记为「医生评估允许恢复训练」。此前存在泌尿系统症状，请暂时避免高强度训练、重深蹲、硬拉和憋气训练，先完成门诊评估。记录训练前请确认身体状况。</div>';
    }
    content += '<div class="form-label">记录体重</div>' +
      '<div class="form-row"><input type="date" id="weight-date" value="' + S.dateKey() + '">' +
      '<input type="number" step="0.1" min="30" max="200" id="weight-kg" placeholder="kg"></div>' +
      '<button class="btn btn-primary btn-block btn-sm" data-action="save-weight" type="button" style="margin-top:8px">保存体重</button>';

    content += '<div class="form-label" style="margin-top:18px">记录一次训练</div>' +
      '<div class="form-row"><input type="date" id="wo-date" value="' + S.dateKey() + '">' +
      '<input type="text" id="wo-name" placeholder="动作名称，如 哑铃卧推"></div>' +
      '<div class="form-row" style="margin-top:8px">' +
        '<input type="number" id="wo-sets" placeholder="组数">' +
        '<input type="number" id="wo-reps" placeholder="次数">' +
        '<input type="number" id="wo-weight" placeholder="重量kg">' +
      '</div>' +
      '<button class="btn btn-primary btn-block btn-sm" data-action="save-workout" type="button" style="margin-top:8px">保存训练</button>';

    content += '<div class="form-label" style="margin-top:18px">体重记录（' + weights.length + '）</div>' +
      (weights.length ? weights.slice(0, 12).map(function (w) {
        return '<div class="list-item"><span>' + esc(w.date) + '</span><span><b>' + esc(w.kg) + ' kg</b> ' +
          '<button class="btn btn-ghost btn-sm" data-action="del-weight" data-date="' + esc(w.date) + '" type="button">删除</button></span></div>';
      }).join('') : '<div class="list-empty">暂无体重记录</div>');

    content += '<div class="form-label" style="margin-top:18px">训练记录（' + workouts.length + '）</div>' +
      (workouts.length ? workouts.slice(0, 15).map(function (w) {
        return '<div class="list-item"><div class="li-main"><b>' + esc(w.name) + '</b><div class="li-sub">' + esc(w.date) + ' · ' + esc(w.sets || '-') + '组 × ' + esc(w.reps || '-') + '次 · ' + esc(w.weight || '-') + 'kg</div></div>' +
          '<button class="btn btn-ghost btn-sm" data-action="del-workout" data-id="' + esc(w.id) + '" type="button">删除</button></div>';
      }).join('') : '<div class="list-empty">暂无训练记录</div>');
    openModal('体重与训练记录', content);
  }

  function refreshWeightModal() {
    if ($('modal-root').innerHTML.indexOf('体重与训练记录') >= 0) openWeightModal();
  }

  /* ---------- 视图：设置 ---------- */
  function renderSettings() {
    var s = S.getState();
    var medical = s.settings.medicalCleared;
    var html = '';

    html += '<div class="card">' +
      '<div class="section-title"><h2>计划设置</h2></div>' +
      '<div class="form-group"><label class="form-label">计划开始日期</label>' +
      '<input type="date" id="start-date" value="' + esc(s.startDate) + '">' +
      '<div class="type-note">修改后，第几天与阶段会按新日期重新计算。已有打卡记录不会被删除。</div></div>' +
      '<button class="btn btn-primary btn-block btn-sm" data-action="save-start" type="button">保存开始日期</button>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>健康与安全</h2><span class="hint">重要</span></div>' +
      '<div class="setting-row"><div><div class="sr-title">医生已评估允许恢复力量训练</div>' +
      '<div class="sr-sub">请在门诊评估后再开启，仅用于提示</div></div>' +
      '<button class="switch ' + (medical ? 'on' : '') + '" data-action="toggle-medical" type="button" aria-label="切换"></button></div>' +
      '<button class="btn btn-ghost btn-block btn-sm" data-action="show-health" type="button" style="margin-top:10px">查看完整健康提示</button>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>数据与隐私</h2><span class="hint">仅保存在本机</span></div>' +
      '<div class="info-text">所有打卡、体重、训练、复盘记录都保存在这台设备的浏览器本地存储中，不会上传云端。清除浏览器数据或更换设备会导致记录丢失，请定期导出备份。</div>' +
      '<div class="btn-row" style="margin-top:12px">' +
        '<button class="btn btn-primary btn-sm" data-action="export-backup" type="button">导出完整备份</button>' +
        '<button class="btn btn-ghost btn-sm" data-action="import-backup" type="button">导入备份</button>' +
      '</div>' +
      '<div class="btn-row" style="margin-top:9px">' +
        '<button class="btn btn-ghost btn-sm" data-action="export-checkins" type="button">打卡 CSV</button>' +
        '<button class="btn btn-ghost btn-sm" data-action="export-workouts" type="button">训练 CSV</button>' +
      '</div>' +
      '<input type="file" id="import-file" accept=".json,application/json" hidden>' +
    '</div>';

    html += '<div class="card">' +
      '<div class="section-title"><h2>更多说明</h2></div>' +
      '<div class="list-item"><div class="li-main">使用说明 / 添加到主屏幕</div><button class="btn btn-ghost btn-sm" data-action="show-help" type="button">查看</button></div>' +
      '<div class="list-item"><div class="li-main">生活管理核心原则</div><button class="btn btn-ghost btn-sm" data-action="show-principles" type="button">查看</button></div>' +
      '<div class="list-item"><div class="li-main">饮食与增肌参考</div><button class="btn btn-ghost btn-sm" data-action="open-nutrition" type="button">查看</button></div>' +
      '<div class="list-item"><div class="li-main">每周重点安排</div><button class="btn btn-ghost btn-sm" data-action="show-weekly" type="button">查看</button></div>' +
    '</div>';

    html += '<div class="card">' +
      '<button class="btn btn-danger btn-block" data-action="clear-all" type="button">清空所有本地数据</button>' +
      '<div class="type-note" style="text-align:center">操作前请先导出备份，清空后无法恢复。</div>' +
    '</div>';

    $('view-settings').innerHTML = html;
  }

  function showWeekly() {
    openModal('每周生活重点安排',
      D.weeklyFocus.map(function (w) {
        return '<div class="list-item"><div class="li-main"><b>' + esc(w.day) + '</b>' +
          '<div class="li-sub">早晨：' + esc(w.morning) + '　晚上：' + esc(w.evening) + '</div></div></div>';
      }).join('') +
      '<div class="warn-box" style="margin-top:12px">以上为生活节奏参考，不是强制训练计划。医生评估允许后再逐渐恢复力量训练；不要为了赶训练计划牺牲睡眠；周末有约会或临时活动可自由调整。</div>'
    );
  }

  /* ---------- 视图切换与渲染 ---------- */
  function switchView(v) {
    currentView = v;
    ['today', 'checkin', 'stats', 'settings'].forEach(function (name) {
      var node = $('view-' + name);
      if (node) node.hidden = name !== v;
    });
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.classList.toggle('active', tab.getAttribute('data-view') === v);
    });
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    renderTopbar();
    if (currentView === 'today') renderToday();
    else if (currentView === 'checkin') renderCheckin();
    else if (currentView === 'stats') renderStats();
    else if (currentView === 'settings') renderSettings();
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('.tab');
    if (tab) { switchView(tab.getAttribute('data-view')); return; }

    var node = e.target.closest('[data-action]');
    if (!node) return;
    var action = node.getAttribute('data-action');

    if (action === 'modal-mask') { if (e.target === node) closeModal(); return; }
    if (action === 'close-modal') { closeModal(); return; }

    if (action === 'set-type') {
      S.setDayType(S.dateKey(), node.getAttribute('data-type'));
      renderToday(); renderTopbar();
      toast('已切换为' + TYPE_NAME[node.getAttribute('data-type')]);
      return;
    }
    if (action === 'task-done' || action === 'task-skip') {
      S.toggleTask(S.dateKey(), +node.getAttribute('data-index'), action === 'task-done' ? 'done' : 'skipped');
      renderToday();
      return;
    }
    if (action === 'go-checkin') { switchView('checkin'); return; }
    if (action === 'go-stats') { switchView('stats'); return; }
    if (action === 'date-prev' || action === 'date-next') {
      activeDate = S.dateAdd(activeDate, action === 'date-prev' ? -1 : 1);
      renderCheckin();
      return;
    }
    if (action === 'chip') {
      var field = node.getAttribute('data-field');
      var val = node.getAttribute('data-value');
      var parent = node.parentNode;
      parent.querySelectorAll('.chip-option').forEach(function (b) { b.classList.remove('on'); });
      node.classList.add('on');
      return;
    }
    if (action === 'save-checkin') { saveCheckin(); return; }
    if (action === 'open-weight') { openWeightModal(); return; }
    if (action === 'save-weight') {
      var d = $('weight-date').value, kg = num($('weight-kg').value);
      if (!d || !kg) { toast('请填写日期和体重'); return; }
      S.addWeight(d, kg);
      toast('体重已记录');
      refreshWeightModal(); renderStats(); renderCheckin();
      return;
    }
    if (action === 'save-workout') {
      var wd = $('wo-date').value, nm = $('wo-name').value.trim();
      if (!wd || !nm) { toast('请填写日期和动作名称'); return; }
      S.addWorkout({ date: wd, name: nm, sets: $('wo-sets').value, reps: $('wo-reps').value, weight: $('wo-weight').value, note: '' });
      toast('训练已记录');
      refreshWeightModal(); renderStats();
      return;
    }
    if (action === 'del-weight') { S.deleteWeight(node.getAttribute('data-date')); refreshWeightModal(); renderStats(); return; }
    if (action === 'del-workout') { S.deleteWorkout(node.getAttribute('data-id')); refreshWeightModal(); renderStats(); return; }
    if (action === 'new-review') {
      var t = todayInfo();
      var w = Math.max(1, Math.min(5, weekOf(t.dayNum)));
      openReview('week' + w);
      return;
    }
    if (action === 'edit-review') { openReview(node.getAttribute('data-week')); return; }
    if (action === 'save-review') { saveReview(node.getAttribute('data-week')); return; }
    if (action === 'show-summary') { showSummary(); return; }
    if (action === 'show-health') { closeModal(); showHealthNotice(); return; }
    if (action === 'show-principles') { closeModal(); showPrinciples(); return; }
    if (action === 'open-nutrition') { closeModal(); showNutrition(); return; }
    if (action === 'show-help') { closeModal(); showHelp(); return; }
    if (action === 'show-weekly') { closeModal(); showWeekly(); return; }

    if (action === 'toggle-medical') {
      var next = !S.getSettings().medicalCleared;
      S.setSetting('medicalCleared', next);
      renderSettings();
      toast(next ? '已标记：医生评估允许' : '已取消标记');
      return;
    }
    if (action === 'save-start') {
      var sd = $('start-date').value;
      if (!sd) { toast('请选择日期'); return; }
      S.setStartDate(sd);
      render();
      toast('开始日期已更新');
      return;
    }
    if (action === 'export-backup') { S.exportBackup(); toast('备份已导出'); return; }
    if (action === 'export-checkins') { S.exportCheckinsCSV(); toast('打卡 CSV 已导出'); return; }
    if (action === 'export-workouts') { S.exportWorkoutsCSV(); toast('训练 CSV 已导出'); return; }
    if (action === 'import-backup') { $('import-file').click(); return; }
    if (action === 'clear-all') {
      if (window.confirm('确定清空所有本地数据吗？此操作不可恢复，建议先导出备份。')) {
        S.clearAll(); activeDate = S.dateKey(); render(); toast('已清空所有数据');
      }
      return;
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'import-file') {
      var file = e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = S.importBackup(reader.result);
        if (res.ok) { closeModal(); render(); toast('备份导入成功'); }
        else { window.alert('导入失败：' + res.error); }
      };
      reader.readAsText(file, 'utf-8');
      e.target.value = '';
    }
  });

  $('btn-health').addEventListener('click', showHealthNotice);

  /* ---------- PWA Service Worker ---------- */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { });
    });
  }

  /* ---------- 初始化 ---------- */
  S.load();
  activeDate = S.dateKey();
  render();
})();

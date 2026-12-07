/* ===========================================================
 * store.js —— 本地数据存储层（localStorage）
 * 所有个人记录仅保存在本机浏览器，不上传云端。
 * =========================================================== */
(function (global) {
  'use strict';

  var KEY = 'habit30_data_v1';

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function dateKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseDate(key) {
    var parts = String(key).split('-');
    return new Date(+parts[0], +parts[1] - 1, +parts[2]);
  }

  function defaultState() {
    return {
      version: 1,
      startDate: dateKey(),
      createdAt: new Date().toISOString(),
      checkins: {},
      dayTypeOverrides: {},
      taskStates: {},
      reviews: {},
      workouts: [],
      weights: [],
      nutrition: {},
      settings: {
        medicalCleared: false,
        reminderEnabled: false
      }
    };
  }

  var state = null;

  function load() {
    try {
      var raw = global.localStorage.getItem(KEY);
      if (!raw) {
        state = defaultState();
        save();
      } else {
        state = JSON.parse(raw);
        var def = defaultState();
        for (var k in def) {
          if (typeof state[k] === 'undefined') state[k] = def[k];
        }
        if (!state.settings) state.settings = def.settings;
        if (typeof state.settings.medicalCleared === 'undefined') state.settings.medicalCleared = false;
      }
    } catch (e) {
      state = defaultState();
    }
    return state;
  }

  function save() {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.error('保存失败', e);
      return false;
    }
  }

  function getState() {
    if (!state) load();
    return state;
  }

  /* ---------- 打卡记录 ---------- */
  function getCheckin(key) {
    return getState().checkins[key] || null;
  }

  function setCheckin(key, data) {
    getState().checkins[key] = Object.assign({}, getCheckin(key) || {}, data, {
      date: key,
      updatedAt: new Date().toISOString()
    });
    return save();
  }

  function getAllCheckins() {
    return getState().checkins;
  }

  /* ---------- 日期类型（工作日/休息日/加班日） ---------- */
  function autoDayType(key) {
    var d = parseDate(key);
    var wd = d.getDay();
    return (wd === 0 || wd === 6) ? 'restday' : 'workday';
  }

  function getDayType(key) {
    var s = getState();
    return s.dayTypeOverrides[key] || autoDayType(key);
  }

  function setDayType(key, type) {
    getState().dayTypeOverrides[key] = type;
    return save();
  }

  /* ---------- 任务状态（完成 / 跳过） ---------- */
  function getTaskState(key) {
    return getState().taskStates[key] || { done: [], skipped: [] };
  }

  function setTaskState(key, value) {
    getState().taskStates[key] = value;
    return save();
  }

  function toggleTask(key, index, kind) {
    var ts = getTaskState(key);
    var other = kind === 'done' ? 'skipped' : 'done';
    ts[kind] = ts[kind] || [];
    ts[other] = ts[other] || [];
    var i = ts[kind].indexOf(index);
    var o = ts[other].indexOf(index);
    if (i >= 0) {
      ts[kind].splice(i, 1);
    } else {
      ts[kind].push(index);
      if (o >= 0) ts[other].splice(o, 1);
    }
    return setTaskState(key, ts) && ts;
  }

  /* ---------- 每周复盘 / 总结 ---------- */
  function getReview(key) {
    return getState().reviews[key] || null;
  }

  function setReview(key, data) {
    getState().reviews[key] = Object.assign({}, getReview(key) || {}, data, {
      updatedAt: new Date().toISOString()
    });
    return save();
  }

  function getAllReviews() {
    return getState().reviews;
  }

  /* ---------- 训练记录 ---------- */
  function getWorkouts() {
    return getState().workouts || [];
  }

  function addWorkout(record) {
    getState().workouts.push(Object.assign({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 6) }, record));
    return save();
  }

  function deleteWorkout(id) {
    var s = getState();
    s.workouts = s.workouts.filter(function (w) { return w.id !== id; });
    return save();
  }

  /* ---------- 体重记录 ---------- */
  function getWeights() {
    return getState().weights || [];
  }

  function addWeight(date, kg) {
    var s = getState();
    var existing = s.weights.filter(function (w) { return w.date === date; })[0];
    if (existing) {
      existing.kg = kg;
    } else {
      s.weights.push({ date: date, kg: kg });
    }
    s.weights.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return save();
  }

  function deleteWeight(date) {
    var s = getState();
    s.weights = s.weights.filter(function (w) { return w.date !== date; });
    return save();
  }

  /* ---------- 营养记录 ---------- */
  function getNutrition(key) {
    return getState().nutrition[key] || {};
  }

  function setMeal(key, meal, data) {
    var s = getState();
    if (!s.nutrition[key]) s.nutrition[key] = {};
    s.nutrition[key][meal] = data;
    return save();
  }

  function clearMeal(key, meal) {
    var s = getState();
    if (s.nutrition[key]) delete s.nutrition[key][meal];
    return save();
  }

  /* ---------- 设置 ---------- */
  function getSettings() {
    return getState().settings;
  }

  function setSetting(name, value) {
    getState().settings[name] = value;
    return save();
  }

  function setStartDate(date) {
    getState().startDate = date;
    return save();
  }

  /* ---------- 导出 / 备份 ---------- */
  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function csvCell(v) {
    var s = (v === null || typeof v === 'undefined') ? '' : String(v);
    s = s.replace(/"/g, '""');
    return '"' + s + '"';
  }

  function exportCheckinsCSV() {
    var headers = [
      '日期', '计划天数', '阶段', '当天类型', '起床时间', '入睡时间', '睡眠质量',
      '夜间醒来次数', '夜间尿意次数', '三餐是否规律', '上午加餐', '下午加餐',
      '运动', '阅读分钟', '是否加班', '工作压力', '陪伴/社交', '情绪', '体重kg',
      '身体情况', '备注'
    ];
    var s = getState();
    var keys = Object.keys(s.checkins).sort();
    var rows = [headers.map(csvCell).join(',')];
    var phaseNames = { 1: '第一阶段', 2: '第二阶段', 3: '第三阶段' };
    var typeNames = { workday: '工作日', restday: '休息日', overtime: '加班日' };
    keys.forEach(function (key) {
      var c = s.checkins[key];
      var dayNum = dayNumber(key, s.startDate);
      var phase = global.PLAN_DATA.getPhase(dayNum).id;
      rows.push([
        c.date, '第' + dayNum + '天', phaseNames[phase], typeNames[c.dayType] || autoDayType(key),
        c.wakeTime, c.sleepTime, c.sleepQuality, c.nightWakings, c.nightUrination,
        c.mealsRegular, c.snackMorning, c.snackAfternoon, c.exercise, c.readingMinutes,
        c.workOvertime, c.workStress, c.companion, c.mood, c.weight, c.symptoms, c.note
      ].map(csvCell).join(','));
    });
    var csv = '\ufeff' + rows.join('\r\n');
    downloadFile('30天计划_每日打卡_' + dateKey() + '.csv', csv, 'text/csv;charset=utf-8');
  }

  function exportWorkoutsCSV() {
    var rows = [['日期', '训练动作', '组数', '次数', '重量kg', '备注'].map(csvCell).join(',')];
    getWorkouts().forEach(function (w) {
      rows.push([w.date, w.name, w.sets, w.reps, w.weight, w.note].map(csvCell).join(','));
    });
    downloadFile('30天计划_训练记录_' + dateKey() + '.csv', '\ufeff' + rows.join('\r\n'), 'text/csv;charset=utf-8');
  }

  function exportBackup() {
    var json = JSON.stringify(getState(), null, 2);
    downloadFile('30天计划_完整备份_' + dateKey() + '.json', json, 'application/json;charset=utf-8');
  }

  function importBackup(text) {
    try {
      var data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !data.checkins) throw new Error('格式不正确');
      state = Object.assign(defaultState(), data);
      save();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || '导入失败' };
    }
  }

  function clearAll() {
    state = defaultState();
    save();
  }

  /* ---------- 日期计算辅助 ---------- */
  function dayNumber(key, startDate) {
    var a = parseDate(startDate || getState().startDate);
    var b = parseDate(key);
    var diff = Math.round((b - a) / 86400000);
    return diff + 1;
  }

  function dateAdd(baseKey, days) {
    var d = parseDate(baseKey);
    d.setDate(d.getDate() + days);
    return dateKey(d);
  }

  global.Store = {
    KEY: KEY,
    dateKey: dateKey,
    parseDate: parseDate,
    pad: pad,
    load: load,
    save: save,
    getState: getState,
    getCheckin: getCheckin,
    setCheckin: setCheckin,
    getAllCheckins: getAllCheckins,
    autoDayType: autoDayType,
    getDayType: getDayType,
    setDayType: setDayType,
    getTaskState: getTaskState,
    setTaskState: setTaskState,
    toggleTask: toggleTask,
    getReview: getReview,
    setReview: setReview,
    getAllReviews: getAllReviews,
    getWorkouts: getWorkouts,
    addWorkout: addWorkout,
    deleteWorkout: deleteWorkout,
    getWeights: getWeights,
    addWeight: addWeight,
    deleteWeight: deleteWeight,
    getNutrition: getNutrition,
    setMeal: setMeal,
    clearMeal: clearMeal,
    getSettings: getSettings,
    setSetting: setSetting,
    setStartDate: setStartDate,
    exportCheckinsCSV: exportCheckinsCSV,
    exportWorkoutsCSV: exportWorkoutsCSV,
    exportBackup: exportBackup,
    importBackup: importBackup,
    clearAll: clearAll,
    dayNumber: dayNumber,
    dateAdd: dateAdd
  };
})(window);

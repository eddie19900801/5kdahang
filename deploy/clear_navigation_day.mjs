import fs from 'node:fs';

const [file, day] = process.argv.slice(2);
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) throw new Error('usage: node clear_navigation_day.mjs DB_FILE YYYY-MM-DD');
const backup = `${file}.before-clear-${day}-${Date.now()}`;
fs.copyFileSync(file, backup);
const db = JSON.parse(fs.readFileSync(file, 'utf8'));

const trafficDay = db.traffic?.daily?.[day];
if (trafficDay) {
  db.traffic.totalPv = Math.max(0, (db.traffic.totalPv || 0) - (trafficDay.pv || 0));
  delete db.traffic.daily[day];
  db.traffic.ips = {};
  for (const item of Object.values(db.traffic.daily || {})) for (const ip of item.ips || []) db.traffic.ips[ip] = true;
  for (const [id, visitor] of Object.entries(db.traffic.visitors || {})) {
    visitor.days = (visitor.days || []).filter((value) => value !== day).sort();
    if (!visitor.days.length) delete db.traffic.visitors[id];
    else { visitor.firstDay = visitor.days[0]; visitor.lastDay = visitor.days.at(-1); }
  }
}

const iconDay = db.analytics?.iconDaily?.[day] || {};
for (const [linkId, metric] of Object.entries(iconDay)) {
  db.analytics.linkImpressions[linkId] = Math.max(0, (db.analytics.linkImpressions[linkId] || 0) - (metric.impressions || 0));
  db.clickCounts[linkId] = Math.max(0, (db.clickCounts[linkId] || 0) - (metric.clicks || 0));
}
if (db.analytics) {
  delete db.analytics.iconDaily?.[day];
  delete db.analytics.iconHourly?.[day];
  delete db.analytics.daily?.[day];
  db.analytics.linkUniqueImpressions = {};
  db.analytics.linkUniqueClicks = {};
  for (const metrics of Object.values(db.analytics.iconDaily || {})) for (const [linkId, metric] of Object.entries(metrics)) {
    db.analytics.linkUniqueImpressions[linkId] ||= [];
    db.analytics.linkUniqueClicks[linkId] ||= [];
    for (const id of metric.uniqueImpressions || []) if (!db.analytics.linkUniqueImpressions[linkId].includes(id)) db.analytics.linkUniqueImpressions[linkId].push(id);
    for (const id of metric.uniqueClicks || []) if (!db.analytics.linkUniqueClicks[linkId].includes(id)) db.analytics.linkUniqueClicks[linkId].push(id);
  }
}
if (db.performance?.daily) delete db.performance.daily[day];
for (const channel of Object.values(db.channels || {})) {
  const daily = channel.daily?.[day];
  if (!daily) continue;
  channel.pv = Math.max(0, (channel.pv || 0) - (daily.pv || 0));
  channel.outboundClicks = Math.max(0, (channel.outboundClicks || 0) - (daily.outboundClicks || 0));
  delete channel.daily[day];
  channel.visitors = [...new Set(Object.values(channel.daily || {}).flatMap((item) => item.visitors || []))];
}

const temporary = `${file}.clear.tmp`;
fs.writeFileSync(temporary, JSON.stringify(db, null, 2));
fs.renameSync(temporary, file);
console.log(JSON.stringify({ cleared: day, backup, previousPv: trafficDay?.pv || 0, previousPerformanceSamples: db.performance?.daily?.[day]?.samples || 0 }));

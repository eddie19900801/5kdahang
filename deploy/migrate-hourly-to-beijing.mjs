import fs from "node:fs";

const file = process.argv[2];
const cutoffDay = process.argv[3];
const cutoffUtcHour = Number(process.argv[4]);
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(cutoffDay) || !Number.isInteger(cutoffUtcHour)) {
  throw new Error("Usage: node migrate-hourly-to-beijing.mjs <db.json> <cutoff-day> <cutoff-utc-hour>");
}

const db = JSON.parse(fs.readFileSync(file, "utf8"));
const shiftedKey = (day, hour) => {
  const date = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
  date.setUTCHours(date.getUTCHours() + 8);
  return [date.toISOString().slice(0, 10), date.toISOString().slice(11, 13)];
};
const isLegacy = (day, hour) => day < cutoffDay || (day === cutoffDay && Number(hour) <= cutoffUtcHour);
const union = (left = [], right = []) => [...new Set([...left, ...right])];

const migratedTraffic = {};
for (const [day, hours] of Object.entries(db.traffic?.hourly || {})) {
  for (const [hour, value] of Object.entries(hours)) {
    const [targetDay, targetHour] = isLegacy(day, hour) ? shiftedKey(day, hour) : [day, hour];
    migratedTraffic[targetDay] ||= {};
    const target = migratedTraffic[targetDay][targetHour] ||= { visitors: [], pv: 0 };
    target.visitors = union(target.visitors, value.visitors);
    target.pv += value.pv || 0;
  }
}
db.traffic.hourly = migratedTraffic;

const mergeMetric = (target, source) => {
  target.uniqueImpressions = union(target.uniqueImpressions, source.uniqueImpressions);
  target.uniqueClicks = union(target.uniqueClicks, source.uniqueClicks);
  target.clicks += source.clicks || 0;
  target.channels ||= {};
  for (const [code, channel] of Object.entries(source.channels || {})) {
    const output = target.channels[code] ||= { uniqueImpressions: [], clicks: 0, uniqueClicks: [] };
    output.uniqueImpressions = union(output.uniqueImpressions, channel.uniqueImpressions);
    output.uniqueClicks = union(output.uniqueClicks, channel.uniqueClicks);
    output.clicks += channel.clicks || 0;
  }
};

const migratedIcons = {};
for (const [day, hours] of Object.entries(db.analytics?.iconHourly || {})) {
  for (const [hour, links] of Object.entries(hours)) {
    const [targetDay, targetHour] = isLegacy(day, hour) ? shiftedKey(day, hour) : [day, hour];
    migratedIcons[targetDay] ||= {};
    migratedIcons[targetDay][targetHour] ||= {};
    for (const [linkId, metric] of Object.entries(links)) {
      const target = migratedIcons[targetDay][targetHour][linkId] ||= { uniqueImpressions: [], clicks: 0, uniqueClicks: [], channels: {} };
      mergeMetric(target, metric);
    }
  }
}
db.analytics.iconHourly = migratedIcons;

fs.writeFileSync(file, JSON.stringify(db, null, 2));
console.log(`Migrated hourly statistics to Beijing time through ${cutoffDay} ${String(cutoffUtcHour).padStart(2, "0")}:59 UTC`);

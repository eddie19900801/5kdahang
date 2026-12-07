import { randomUUID } from 'node:crypto';
import type { AnalyticsV2Database } from './database.js';
import type { LegacySnapshot } from './legacy-migration.js';

export type RolloutMode='legacy'|'shadow'|'canary'|'v2';
const tolerances={pv:0.02,uv:0.03,clicks:0.01} as const;

export class AnalyticsRolloutService {
  constructor(private readonly db:AnalyticsV2Database) {}
  mode(){return String(this.db.sql.prepare("SELECT value FROM storage_settings WHERE name='rollout_mode'").get()?.value||'shadow') as RolloutMode;}
  status(){
    const settings=Object.fromEntries(this.db.sql.prepare("SELECT name,value FROM storage_settings WHERE name LIKE 'rollout_%'").all().map(row=>[String(row.name),String(row.value)]));
    const requiredDays=Number(settings.rollout_required_days||7),available=this.db.sql.prepare("SELECT report_day day,max(created_at) createdAt FROM reconciliation_reports WHERE verification_kind='live' GROUP BY report_day ORDER BY report_day DESC LIMIT ?").all(requiredDays),days:typeof available=[];
    for(const item of available){if(!days.length){days.push(item);continue;}const expected=new Date(`${String(days.at(-1)!.day)}T00:00:00Z`);expected.setUTCDate(expected.getUTCDate()-1);if(String(item.day)!==expected.toISOString().slice(0,10))break;days.push(item);}
    const placeholders=days.map(()=>'?').join(','),failures=days.length?Number(this.db.sql.prepare(`SELECT count(*) count FROM reconciliation_reports WHERE verification_kind='live' AND report_day IN (${placeholders}) AND abs(difference_ratio)>CASE metric WHEN 'pv' THEN 0.02 WHEN 'uv' THEN 0.03 WHEN 'clicks' THEN 0.01 ELSE 0 END`).get(...days.map(item=>item.day))?.count||0):0;
    return {mode:(settings.rollout_mode||'shadow') as RolloutMode,canaryPercent:Number(settings.rollout_canary_percent||0),requiredDays,reconciledDays:days.length,failures,qualified:days.length>=requiredDays&&failures===0,recentDays:days};
  }
  setMode(nextMode:RolloutMode,canaryPercent:number,actor:string,reason=''){
    const current=this.status();if((nextMode==='canary'||nextMode==='v2')&&!current.qualified)throw new Error(`需要连续 ${current.requiredDays} 天对账达标后才能切换`);
    const now=new Date().toISOString();this.db.transaction(()=>{this.setting('rollout_mode',nextMode,now);this.setting('rollout_canary_percent',String(nextMode==='canary'?canaryPercent:nextMode==='v2'?100:0),now);this.db.sql.prepare('INSERT INTO rollout_audits(id,previous_mode,next_mode,canary_percent,actor,reason,created_at) VALUES(?,?,?,?,?,?,?)').run(randomUUID(),current.mode,nextMode,canaryPercent,actor,reason.slice(0,500),now);});return this.status();
  }
  reconcile(snapshot:LegacySnapshot,day:string,siteId:string){
    const channels=new Map(this.db.sql.prepare('SELECT id,code FROM nav_channels').all().map(row=>[String(row.code).toUpperCase(),String(row.id)])),now=new Date().toISOString(),rows:Array<{channelId:string;metric:keyof typeof tolerances;legacy:number;v2:number}>=[];
    for(const [code,traffic] of Object.entries(snapshot.traffic?.channelDaily?.[day]||{})){
      const channelId=channels.get(code.toUpperCase());if(!channelId)continue;const v2=this.db.sql.prepare('SELECT coalesce(sum(pv),0) pv,coalesce(sum(uv),0) uv FROM analytics_daily WHERE day=? AND site_id=? AND nav_channel_id=?').get(day,siteId,channelId)!;
      const content=snapshot.analytics?.iconDaily?.[day]||{},legacyClicks=Object.values(content).reduce((sum,item)=>sum+(item.channels?.[code]?.clicks||0),0),v2Clicks=Number(this.db.sql.prepare('SELECT coalesce(sum(clicks),0) value FROM content_daily WHERE day=? AND site_id=? AND nav_channel_id=?').get(day,siteId,channelId)?.value||0);
      rows.push({channelId,metric:'pv',legacy:traffic.pv||0,v2:Number(v2.pv||0)},{channelId,metric:'uv',legacy:traffic.visitors?.length||0,v2:Number(v2.uv||0)},{channelId,metric:'clicks',legacy:legacyClicks,v2:v2Clicks});
    }
    this.db.transaction(()=>{this.db.sql.prepare('DELETE FROM reconciliation_reports WHERE report_day=? AND site_id=?').run(day,siteId);const insert=this.db.sql.prepare("INSERT INTO reconciliation_reports(id,report_day,site_id,nav_channel_id,metric,legacy_value,v2_value,difference,difference_ratio,created_at,verification_kind) VALUES(?,?,?,?,?,?,?,?,?,?,'live')");for(const row of rows){const difference=row.v2-row.legacy,ratio=row.legacy?difference/row.legacy:(row.v2?1:0);insert.run(randomUUID(),day,siteId,row.channelId,row.metric,row.legacy,row.v2,difference,ratio,now);}});
    return {day,rows:rows.length,passed:rows.every(row=>Math.abs(row.legacy?((row.v2-row.legacy)/row.legacy):(row.v2?1:0))<=tolerances[row.metric])};
  }
  audits(limit=50){return this.db.sql.prepare('SELECT * FROM rollout_audits ORDER BY created_at DESC LIMIT ?').all(limit);}
  private setting(name:string,value:string,at:string){this.db.sql.prepare('INSERT INTO storage_settings(name,value,updated_at) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').run(name,value,at);}
}

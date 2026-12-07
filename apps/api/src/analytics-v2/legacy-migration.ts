import { createHash, randomUUID } from 'node:crypto';
import type { AnalyticsV2Database } from './database.js';

type Metric={pv?:number;visitors?:string[];sessions?:string[]};
export interface LegacySnapshot {
  traffic?:{daily?:Record<string,Metric>;channelDaily?:Record<string,Record<string,Metric>>};
  analytics?:{
    iconDaily?:Record<string,Record<string,ContentMetric>>;
    elementDaily?:Record<string,Record<string,Record<string,ContentMetric>>>;
  };
  adCenter?:{daily?:Record<string,Record<string,ContentMetric & {channels?:Record<string,ContentMetric>}>>};
  searchAnalytics?:Record<string,Record<string,{pv?:number;visitors?:string[];clicks?:Record<string,{count:number;visitors?:string[]}>}>>;
  appPackageDaily?:Record<string,Record<string,Record<string,{landingViews?:number;landingVisitors?:string[];buttonClicks?:number;downloads?:number;installs?:number;launches?:number}>>>;
}
type ContentMetric={impressions:number;uniqueImpressions:string[];clicks:number;uniqueClicks:string[];channels?:Record<string,ContentMetric>};
export interface LegacyMigrationOptions { sourceName:string;sourceFingerprint:string;siteId:string;naturalChannelId:string;cutoffDay:string;dryRun?:boolean }

export class LegacyAnalyticsMigration {
  constructor(private readonly db:AnalyticsV2Database) {}

  migrate(snapshot:LegacySnapshot,options:LegacyMigrationOptions) {
    const existing=this.db.sql.prepare("SELECT id,status,summary_json FROM legacy_imports WHERE source_fingerprint=? AND status='completed'").get(options.sourceFingerprint);
    if(existing)return {skipped:true,importId:String(existing.id),summary:JSON.parse(String(existing.summary_json||'{}'))};
    const importId=randomUUID(),startedAt=new Date().toISOString(),channels=this.channelMap();
    const summary={days:0,dailyRows:0,contentRows:0,elementRows:0,adRows:0,searchRows:0,appRows:0,unknownChannels:new Set<string>()};
    const days=new Set<string>([
      ...Object.keys(snapshot.traffic?.daily||{}),...Object.keys(snapshot.traffic?.channelDaily||{}),
      ...Object.keys(snapshot.analytics?.iconDaily||{}),...Object.keys(snapshot.analytics?.elementDaily||{}),...Object.keys(snapshot.adCenter?.daily||{}),
      ...Object.keys(snapshot.searchAnalytics||{}),...Object.keys(snapshot.appPackageDaily||{}),
    ].filter(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=options.cutoffDay));
    summary.days=days.size;
    if(!options.dryRun)this.db.sql.exec('BEGIN IMMEDIATE');
    try {
    for(const day of days) {
      const channelMetrics=snapshot.traffic?.channelDaily?.[day]||{};
      for(const [code,metric] of Object.entries(channelMetrics)) {
        const channelId=channels.get(code.toUpperCase());if(!channelId){summary.unknownChannels.add(code);continue;}
        if(!options.dryRun)this.upsertDaily(day,options.siteId,channelId,metric);
        summary.dailyRows++;
      }
      if(!Object.keys(channelMetrics).length&&snapshot.traffic?.daily?.[day]) {
        if(!options.dryRun)this.upsertDaily(day,options.siteId,options.naturalChannelId,snapshot.traffic.daily[day]);
        summary.dailyRows++;
      }
      for(const [contentId,item] of Object.entries(snapshot.analytics?.iconDaily?.[day]||{})) {
        const perChannel=item.channels||{};
        if(Object.keys(perChannel).length)for(const [code,metric] of Object.entries(perChannel)) {
          const channelId=channels.get(code.toUpperCase());if(!channelId){summary.unknownChannels.add(code);continue;}
          if(!options.dryRun)this.upsertContent(day,options.siteId,channelId,'navigation_icon',contentId,metric);
          summary.contentRows++;
        } else {
          if(!options.dryRun)this.upsertContent(day,options.siteId,options.naturalChannelId,'navigation_icon',contentId,item);
          summary.contentRows++;
        }
      }
      for(const [type,items] of Object.entries(snapshot.analytics?.elementDaily?.[day]||{}))for(const [contentId,item] of Object.entries(items)) {
        const entries=Object.entries(item.channels||{});
        if(entries.length)for(const [code,metric] of entries){const channelId=channels.get(code.toUpperCase());if(!channelId){summary.unknownChannels.add(code);continue;}if(!options.dryRun)this.upsertContent(day,options.siteId,channelId,type,contentId,metric);summary.elementRows++;}
        else {if(!options.dryRun)this.upsertContent(day,options.siteId,options.naturalChannelId,type,contentId,item);summary.elementRows++;}
      }
      for(const [contentId,item] of Object.entries(snapshot.adCenter?.daily?.[day]||{})) {
        const entries=Object.entries(item.channels||{});
        if(entries.length)for(const [code,metric] of entries){const channelId=channels.get(code.toUpperCase());if(!channelId){summary.unknownChannels.add(code);continue;}if(!options.dryRun)this.upsertContent(day,options.siteId,channelId,'ad_delivery',contentId,metric);summary.adRows++;}
        else {if(!options.dryRun)this.upsertContent(day,options.siteId,options.naturalChannelId,'ad_delivery',contentId,item);summary.adRows++;}
      }
      for(const [keyword,item] of Object.entries(snapshot.searchAnalytics?.[day]||{})) {
        const clicks=Object.values(item.clicks||{}).reduce((sum,value)=>sum+(value.count||0),0);
        if(!options.dryRun)this.upsertSearch(day,options.siteId,options.naturalChannelId,keyword,item.pv||0,item.visitors?.length||0,clicks);
        summary.searchRows++;
      }
      for(const [packageId,entries] of Object.entries(snapshot.appPackageDaily?.[day]||{}))for(const [key,metric] of Object.entries(entries)) {
        const split=key.lastIndexOf(':'),code=(split<0?key:key.slice(0,split)).toUpperCase(),platform=split<0?'web':key.slice(split+1);
        const channelId=channels.get(code)||options.naturalChannelId;if(!channels.has(code)&&code!=='NATURAL')summary.unknownChannels.add(code);
        if(!options.dryRun)this.upsertApp(day,packageId,options.siteId,channelId,platform,metric);
        summary.appRows++;
      }
    }
    const serializable={...summary,unknownChannels:[...summary.unknownChannels].sort()},completedAt=new Date().toISOString();
    if(!options.dryRun){
      this.writeReconciliation(snapshot,options,channels);
      const totalRows=summary.dailyRows+summary.contentRows+summary.elementRows+summary.adRows+summary.searchRows+summary.appRows;
      this.db.sql.prepare(`INSERT INTO legacy_imports(id,source_name,source_fingerprint,range_start,range_end,status,rows_read,rows_written,summary_json,started_at,completed_at)
        VALUES(?,?,?,?,?,'completed',?,?,?,?,?)`).run(importId,options.sourceName,options.sourceFingerprint,[...days].sort()[0]||null,[...days].sort().at(-1)||null,totalRows,totalRows,JSON.stringify(serializable),startedAt,completedAt);
      this.db.sql.exec('COMMIT');
    }
    return {skipped:false,dryRun:Boolean(options.dryRun),importId,summary:serializable};
    } catch(error) {
      if(!options.dryRun)this.db.sql.exec('ROLLBACK');
      throw error;
    }
  }

  reconcile(day:string,siteId:string) {
    const rows=this.db.sql.prepare(`SELECT nav_channel_id,sum(pv) pv,sum(uv) uv,sum(impressions) impressions,sum(clicks) clicks FROM analytics_daily WHERE day=? AND site_id=? GROUP BY nav_channel_id`).all(day,siteId);
    return rows.map(row=>({day,siteId,channelId:String(row.nav_channel_id),pv:Number(row.pv),uv:Number(row.uv),impressions:Number(row.impressions),clicks:Number(row.clicks)}));
  }

  private channelMap(){return new Map(this.db.sql.prepare('SELECT id,code FROM nav_channels').all().map(row=>[String(row.code).toUpperCase(),String(row.id)]));}
  private writeReconciliation(snapshot:LegacySnapshot,options:LegacyMigrationOptions,channels:Map<string,string>) {
    const insert=this.db.sql.prepare("INSERT INTO reconciliation_reports(id,report_day,site_id,nav_channel_id,metric,legacy_value,v2_value,difference,difference_ratio,created_at,verification_kind) VALUES(?,?,?,?,?,?,?,?,?,?,'historical')");
    for(const [day,items] of Object.entries(snapshot.traffic?.channelDaily||{})) {
      if(day>options.cutoffDay)continue;
      for(const [code,metric] of Object.entries(items)) {
        const channelId=channels.get(code.toUpperCase());if(!channelId)continue;
        const actual=this.db.sql.prepare('SELECT coalesce(sum(pv),0) pv,coalesce(sum(uv),0) uv,coalesce(sum(sessions),0) sessions FROM analytics_daily WHERE day=? AND site_id=? AND nav_channel_id=?').get(day,options.siteId,channelId)!;
        for(const [name,legacyValue] of Object.entries({pv:metric.pv||0,uv:metric.visitors?.length||0,sessions:metric.sessions?.length||0})) {
          const v2Value=Number(actual[name]||0),difference=v2Value-legacyValue,ratio=legacyValue?difference/legacyValue:0;
          insert.run(randomUUID(),day,options.siteId,channelId,name,legacyValue,v2Value,difference,ratio,new Date().toISOString());
        }
      }
    }
  }
  private upsertDaily(day:string,siteId:string,channelId:string,metric:Metric){this.db.sql.prepare(`INSERT INTO analytics_daily(day,site_id,nav_channel_id,pv,uv,sessions,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(day,site_id,nav_channel_id,ad_channel_id,platform) DO UPDATE SET pv=excluded.pv,uv=excluded.uv,sessions=excluded.sessions,updated_at=excluded.updated_at`).run(day,siteId,channelId,metric.pv||0,metric.visitors?.length||0,metric.sessions?.length||0,new Date().toISOString());}
  private upsertContent(day:string,siteId:string,channelId:string,contentType:string,contentId:string,metric:ContentMetric){this.db.sql.prepare(`INSERT INTO content_daily(day,site_id,nav_channel_id,content_type,content_id,impressions,unique_impressions,clicks,unique_clicks,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day,site_id,nav_channel_id,ad_channel_id,content_type,content_id,category_id,placement_id,product_id) DO UPDATE SET impressions=excluded.impressions,unique_impressions=excluded.unique_impressions,clicks=excluded.clicks,unique_clicks=excluded.unique_clicks,updated_at=excluded.updated_at`).run(day,siteId,channelId,contentType,contentId,metric.impressions||0,metric.uniqueImpressions?.length||0,metric.clicks||0,metric.uniqueClicks?.length||0,new Date().toISOString());}
  private upsertSearch(day:string,siteId:string,channelId:string,keyword:string,searches:number,uniqueSearchers:number,clicks:number){const key=createHash('sha256').update(keyword.trim().toLowerCase()).digest('hex');this.db.sql.prepare(`INSERT INTO search_daily(day,site_id,nav_channel_id,keyword_key,keyword,searches,unique_searchers,clicks,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(day,site_id,nav_channel_id,keyword_key) DO UPDATE SET searches=excluded.searches,unique_searchers=excluded.unique_searchers,clicks=excluded.clicks,updated_at=excluded.updated_at`).run(day,siteId,channelId,key,keyword,searches,uniqueSearchers,clicks,new Date().toISOString());}
  private upsertApp(day:string,packageId:string,siteId:string,channelId:string,platform:string,metric:{landingViews?:number;landingVisitors?:string[];buttonClicks?:number;downloads?:number;installs?:number;launches?:number}){this.db.sql.prepare(`INSERT INTO app_daily(day,package_id,site_id,nav_channel_id,platform,landing_views,landing_uv,button_clicks,downloads,installs,launches,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day,package_id,site_id,nav_channel_id,platform) DO UPDATE SET landing_views=excluded.landing_views,landing_uv=excluded.landing_uv,button_clicks=excluded.button_clicks,downloads=excluded.downloads,installs=excluded.installs,launches=excluded.launches,updated_at=excluded.updated_at`).run(day,packageId,siteId,channelId,platform,metric.landingViews||0,metric.landingVisitors?.length||0,metric.buttonClicks||0,metric.downloads||0,metric.installs||0,metric.launches||0,new Date().toISOString());}
}

export const legacyFingerprint=(sourceName:string,revision:string,cutoffDay:string)=>createHash('sha256').update(`${sourceName}|${revision}|${cutoffDay}`).digest('hex');

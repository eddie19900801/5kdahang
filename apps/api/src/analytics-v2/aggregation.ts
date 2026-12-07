import { createHash, randomUUID } from 'node:crypto';
import type { AnalyticsV2Database } from './database.js';

export interface AggregationResult { runId:string; rangeStart:string; rangeEnd:string; processedEvents:number }

export class AnalyticsAggregationService {
  constructor(private readonly db:AnalyticsV2Database) {}

  recompute(rangeStart:string,rangeEnd:string,jobName='analytics-v2-recompute'):AggregationResult {
    const runId=randomUUID(),startedAt=new Date().toISOString();
    const staleBefore=new Date(Date.now()-30*60_000).toISOString();
    this.db.sql.prepare("UPDATE aggregation_runs SET status='failed',error_message='stale lock released',completed_at=? WHERE job_name=? AND status='running' AND started_at<?")
      .run(startedAt,jobName,staleBefore);
    const active=Number(this.db.sql.prepare("SELECT count(*) count FROM aggregation_runs WHERE job_name=? AND status='running'").get(jobName)?.count||0);
    if(active)throw new Error(`aggregation job already running: ${jobName}`);
    this.db.sql.prepare(`INSERT INTO aggregation_runs(id,job_name,range_start,range_end,status,started_at) VALUES(?,?,?,?,?,?)`)
      .run(runId,jobName,rangeStart,rangeEnd,'running',startedAt);
    try {
      const processedEvents=Number(this.db.sql.prepare('SELECT count(*) count FROM analytics_events WHERE occurred_at>=? AND occurred_at<?').get(rangeStart,rangeEnd)?.count||0);
      const now=new Date().toISOString();
      const days=this.db.sql.prepare('SELECT DISTINCT event_day day FROM analytics_events WHERE occurred_at>=? AND occurred_at<? ORDER BY event_day').all(rangeStart,rangeEnd).map(row=>String(row.day));
      this.db.transaction(()=>{
        for(const day of days)this.recomputeDay(day,now);
        this.db.sql.prepare(`INSERT INTO analytics_checkpoints(job_name,cursor_value,last_success_at,updated_at) VALUES(?,?,?,?)
          ON CONFLICT(job_name) DO UPDATE SET cursor_value=excluded.cursor_value,last_success_at=excluded.last_success_at,updated_at=excluded.updated_at`)
          .run(jobName,rangeEnd,now,now);
      });
      this.db.sql.prepare("UPDATE aggregation_runs SET status='completed',processed_events=?,cursor_value=?,completed_at=? WHERE id=?").run(processedEvents,rangeEnd,now,runId);
      return {runId,rangeStart,rangeEnd,processedEvents};
    } catch(error) {
      this.db.sql.prepare("UPDATE aggregation_runs SET status='failed',error_message=?,completed_at=? WHERE id=?").run(String(error instanceof Error?error.message:error).slice(0,1000),new Date().toISOString(),runId);
      throw error;
    }
  }

  private recomputeDay(day:string,updatedAt:string) {
    for(const table of ['analytics_daily','analytics_hourly','content_daily','channel_daily','source_daily','search_daily','app_daily'])
      this.db.sql.prepare(`DELETE FROM ${table} WHERE day=?`).run(day);
    this.db.sql.prepare(`INSERT INTO analytics_hourly(day,hour,site_id,nav_channel_id,event_type,content_type,content_id,events,unique_visitors,updated_at)
      SELECT event_day,event_hour,site_id,nav_channel_id,event_type,coalesce(content_type,''),coalesce(content_id,''),count(*),count(DISTINCT visitor_hash),?
      FROM analytics_events WHERE event_day=? GROUP BY event_day,event_hour,site_id,nav_channel_id,event_type,coalesce(content_type,''),coalesce(content_id,'')`).run(updatedAt,day);
    this.db.sql.prepare(`INSERT INTO analytics_daily(day,site_id,nav_channel_id,ad_channel_id,platform,pv,uv,unique_ips,sessions,new_visitors,impressions,unique_impressions,clicks,unique_clicks,searches,downloads,installs,launches,errors,updated_at)
      WITH normalized AS (
        SELECT *,CASE
          WHEN lower(coalesce(platform,''))='android' OR (lower(coalesce(platform,''))='standalone' AND lower(coalesce(metadata_json,'')) LIKE '%android%') THEN 'android'
          WHEN lower(coalesce(platform,''))='ios' OR (lower(coalesce(platform,''))='standalone' AND (lower(coalesce(metadata_json,'')) LIKE '%iphone%' OR lower(coalesce(metadata_json,'')) LIKE '%ipad%')) THEN 'ios'
          WHEN lower(coalesce(platform,'')) IN ('h5','web','windows','macos','linux') AND lower(coalesce(device_type,'')) IN ('mobile','phone','tablet','手机','平板') THEN 'web_mobile'
          WHEN lower(coalesce(platform,'')) IN ('h5','web','windows','macos','linux') AND lower(coalesce(device_type,'')) IN ('desktop','pc','电脑') THEN 'web_desktop'
          WHEN lower(coalesce(platform,'')) IN ('windows','macos','linux') THEN 'web_desktop'
          WHEN lower(coalesce(platform,'')) IN ('h5','web') THEN 'web_mobile'
          ELSE 'unknown' END terminal
        FROM analytics_events WHERE event_day=?
      ), grouped AS (
        SELECT event_day,site_id,nav_channel_id,coalesce(ad_channel_id,'') ad_channel_id,terminal platform,
          sum(event_type='page_view') pv,count(DISTINCT CASE WHEN event_type='page_view' THEN visitor_hash END) uv,count(DISTINCT CASE WHEN event_type='page_view' THEN ip_hash END) unique_ips,count(DISTINCT CASE WHEN event_type='page_view' THEN session_id END) sessions,0 new_visitors,
          sum(event_type='content_impression') impressions,count(DISTINCT CASE WHEN event_type='content_impression' THEN visitor_hash END) unique_impressions,
          sum(event_type='content_click') clicks,count(DISTINCT CASE WHEN event_type='content_click' THEN visitor_hash END) unique_clicks,sum(event_type='search') searches,
          sum(event_type IN ('download_click','download_start')) downloads,sum(event_type='app_install') installs,sum(event_type='app_launch') launches,sum(event_type='load_error') errors
        FROM normalized GROUP BY event_day,site_id,nav_channel_id,coalesce(ad_channel_id,''),terminal
        UNION ALL
        SELECT event_day,site_id,nav_channel_id,coalesce(ad_channel_id,''),'all',
          sum(event_type='page_view'),count(DISTINCT CASE WHEN event_type='page_view' THEN visitor_hash END),count(DISTINCT CASE WHEN event_type='page_view' THEN ip_hash END),count(DISTINCT CASE WHEN event_type='page_view' THEN session_id END),0,
          sum(event_type='content_impression'),count(DISTINCT CASE WHEN event_type='content_impression' THEN visitor_hash END),
          sum(event_type='content_click'),count(DISTINCT CASE WHEN event_type='content_click' THEN visitor_hash END),sum(event_type='search'),
          sum(event_type IN ('download_click','download_start')),sum(event_type='app_install'),sum(event_type='app_launch'),sum(event_type='load_error')
        FROM normalized GROUP BY event_day,site_id,nav_channel_id,coalesce(ad_channel_id,'')
      )
      SELECT event_day,site_id,nav_channel_id,ad_channel_id,platform,pv,uv,unique_ips,sessions,new_visitors,impressions,unique_impressions,clicks,unique_clicks,searches,downloads,installs,launches,errors,?
      FROM grouped`).run(day,updatedAt);
    this.db.sql.prepare(`INSERT INTO content_daily(day,site_id,nav_channel_id,ad_channel_id,content_type,content_id,category_id,placement_id,product_id,impressions,unique_impressions,clicks,unique_clicks,updated_at)
      SELECT event_day,site_id,nav_channel_id,coalesce(ad_channel_id,''),content_type,content_id,coalesce(category_id,''),coalesce(placement_id,''),coalesce(product_id,''),
      sum(event_type='content_impression'),count(DISTINCT CASE WHEN event_type='content_impression' THEN visitor_hash END),sum(event_type='content_click'),count(DISTINCT CASE WHEN event_type='content_click' THEN visitor_hash END),?
      FROM analytics_events WHERE event_day=? AND content_type IS NOT NULL AND content_id IS NOT NULL GROUP BY event_day,site_id,nav_channel_id,coalesce(ad_channel_id,''),content_type,content_id,coalesce(category_id,''),coalesce(placement_id,''),coalesce(product_id,'')`).run(updatedAt,day);
    this.insertChannelDaily(day,updatedAt,'last','nav_channel_id');
    this.insertChannelDaily(day,updatedAt,'first','coalesce(first_nav_channel_id,nav_channel_id)');
    this.insertSources(day,updatedAt);
    this.insertSearches(day,updatedAt);
    this.db.sql.prepare(`INSERT INTO app_daily(day,package_id,site_id,nav_channel_id,platform,landing_views,landing_uv,button_clicks,downloads,installs,launches,updated_at)
      SELECT event_day,content_id,site_id,nav_channel_id,coalesce(platform,'web'),sum(event_type='landing_view'),count(DISTINCT CASE WHEN event_type='landing_view' THEN visitor_hash END),sum(event_type='download_click'),sum(event_type='download_start'),sum(event_type='app_install'),sum(event_type='app_launch'),?
      FROM analytics_events WHERE event_day=? AND content_type='app_package' AND content_id IS NOT NULL GROUP BY event_day,content_id,site_id,nav_channel_id,coalesce(platform,'web')`).run(updatedAt,day);
  }

  private insertSources(day:string,updatedAt:string) {
    const rows=this.db.sql.prepare(`SELECT event_day day,site_id,nav_channel_id,referrer source_url,sum(event_type='page_view') pv,count(DISTINCT visitor_hash) uv,count(DISTINCT session_id) sessions,sum(event_type='content_click') clicks
      FROM analytics_events WHERE event_day=? AND referrer IS NOT NULL AND referrer<>'' GROUP BY event_day,site_id,nav_channel_id,referrer`).all(day);
    const insert=this.db.sql.prepare('INSERT INTO source_daily(day,site_id,nav_channel_id,source_key,source_url,pv,uv,sessions,clicks,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
    for(const row of rows)insert.run(row.day,row.site_id,row.nav_channel_id,this.key(String(row.source_url)),row.source_url,row.pv,row.uv,row.sessions,row.clicks,updatedAt);
  }

  private insertSearches(day:string,updatedAt:string) {
    const rows=this.db.sql.prepare(`SELECT event_day day,site_id,nav_channel_id,lower(trim(search_keyword)) keyword,sum(event_type='search') searches,count(DISTINCT visitor_hash) unique_searchers,sum(event_type='content_click') clicks
      FROM analytics_events WHERE event_day=? AND search_keyword IS NOT NULL AND trim(search_keyword)<>'' GROUP BY event_day,site_id,nav_channel_id,lower(trim(search_keyword))`).all(day);
    const insert=this.db.sql.prepare('INSERT INTO search_daily(day,site_id,nav_channel_id,keyword_key,keyword,searches,unique_searchers,clicks,top_content_id,updated_at) VALUES(?,?,?,?,?,?,?,?,NULL,?)');
    for(const row of rows)insert.run(row.day,row.site_id,row.nav_channel_id,this.key(String(row.keyword)),row.keyword,row.searches,row.unique_searchers,row.clicks,updatedAt);
  }

  private key(value:string) { return createHash('sha256').update(value).digest('hex'); }

  private insertChannelDaily(day:string,updatedAt:string,kind:'first'|'last',channelExpression:string) {
    this.db.sql.prepare(`INSERT INTO channel_daily(day,site_id,nav_channel_id,first_or_last,pv,uv,unique_ips,sessions,new_visitors,impressions,clicks,downloads,installs,updated_at)
      SELECT event_day,site_id,${channelExpression},?,sum(event_type='page_view'),count(DISTINCT CASE WHEN event_type='page_view' THEN visitor_hash END),count(DISTINCT CASE WHEN event_type='page_view' THEN ip_hash END),count(DISTINCT CASE WHEN event_type='page_view' THEN session_id END),0,sum(event_type='content_impression'),sum(event_type='content_click'),sum(event_type IN ('download_click','download_start')),sum(event_type='app_install'),?
      FROM analytics_events WHERE event_day=? GROUP BY event_day,site_id,${channelExpression}`).run(kind,updatedAt,day);
  }

  cleanup(retainEventDays=30,retainHourlyDays=90) {
    const eventBefore=new Date(Date.now()-retainEventDays*86400_000).toISOString();
    const hourlyBefore=new Date(Date.now()-retainHourlyDays*86400_000).toISOString().slice(0,10);
    return this.db.transaction(()=>({events:Number(this.db.sql.prepare('DELETE FROM analytics_events WHERE occurred_at<?').run(eventBefore).changes),hourly:Number(this.db.sql.prepare('DELETE FROM analytics_hourly WHERE day<?').run(hourlyBefore).changes)}));
  }
}

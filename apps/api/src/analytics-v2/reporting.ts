import type { AnalyticsV2Database } from './database.js';
import { ReportingCache } from './reporting-cache.js';

export interface ReportFilter { from:string;to:string;siteId?:string;channelId?:string;platform?:string;attribution:'first'|'last' }
const conditions=(filter:ReportFilter,alias='d')=>{
  const clauses=[`${alias}.day>=?`,`${alias}.day<=?`],params:string[]=[filter.from,filter.to];
  if(filter.siteId){clauses.push(`${alias}.site_id=?`);params.push(filter.siteId);}
  if(filter.channelId){clauses.push(`${alias}.nav_channel_id=?`);params.push(filter.channelId);}
  return {sql:clauses.join(' AND '),params};
};
const terminalSql=(alias='e')=>`CASE
  WHEN lower(coalesce(${alias}.platform,''))='android' OR (lower(coalesce(${alias}.platform,''))='standalone' AND lower(coalesce(${alias}.metadata_json,'')) LIKE '%android%') THEN 'android'
  WHEN lower(coalesce(${alias}.platform,''))='ios' OR (lower(coalesce(${alias}.platform,''))='standalone' AND (lower(coalesce(${alias}.metadata_json,'')) LIKE '%iphone%' OR lower(coalesce(${alias}.metadata_json,'')) LIKE '%ipad%')) THEN 'ios'
  WHEN lower(coalesce(${alias}.platform,'')) IN ('h5','web','windows','macos','linux') AND lower(coalesce(${alias}.device_type,'')) IN ('mobile','phone','tablet','手机','平板') THEN 'web_mobile'
  WHEN lower(coalesce(${alias}.platform,'')) IN ('h5','web','windows','macos','linux') AND lower(coalesce(${alias}.device_type,'')) IN ('desktop','pc','电脑') THEN 'web_desktop'
  WHEN lower(coalesce(${alias}.platform,'')) IN ('windows','macos','linux') THEN 'web_desktop'
  WHEN lower(coalesce(${alias}.platform,'')) IN ('h5','web') THEN 'web_mobile'
  ELSE 'unknown' END`;
const eventConditions=(filter:ReportFilter,alias='e')=>{
  const clauses=[`${alias}.event_day>=?`,`${alias}.event_day<=?`],params:string[]=[filter.from,filter.to];
  if(filter.siteId){clauses.push(`${alias}.site_id=?`);params.push(filter.siteId);}
  if(filter.channelId){clauses.push(`${filter.attribution==='first'?`coalesce(${alias}.first_nav_channel_id,${alias}.nav_channel_id)`:`${alias}.nav_channel_id` }=?`);params.push(filter.channelId);}
  if(filter.platform&&filter.platform!=='all'){clauses.push(`${terminalSql(alias)}=?`);params.push(filter.platform);}
  return {sql:clauses.join(' AND '),params};
};

export class AnalyticsReportingService {
  readonly cache=new ReportingCache();
  constructor(private readonly db:AnalyticsV2Database) {}
  measure<T>(queryName:string,filter:unknown,work:()=>T):T {const started=performance.now();try{return work();}finally{const duration=performance.now()-started,threshold=Number(process.env.ANALYTICS_SLOW_QUERY_MS||500);if(duration>=threshold)this.db.sql.prepare('INSERT INTO slow_queries(query_name,duration_ms,filter_json,created_at) VALUES(?,?,?,?)').run(queryName,duration,JSON.stringify(filter).slice(0,2000),new Date().toISOString());}}
  slowQueries(limit=50){return this.db.sql.prepare('SELECT query_name queryName,duration_ms durationMs,filter_json filterJson,created_at createdAt FROM slow_queries ORDER BY created_at DESC LIMIT ?').all(limit);}
  meta(){return this.cache.getOrLoad('meta',60_000,()=>({sites:this.db.sql.prepare("SELECT id,code,name,domain FROM sites WHERE status='active' ORDER BY name").all(),channels:this.db.sql.prepare("SELECT id,code,name FROM nav_channels WHERE status='active' ORDER BY CASE code WHEN 'NATURAL' THEN 0 WHEN 'UNKNOWN' THEN 2 ELSE 1 END,name").all()}));}
  overview(filter:ReportFilter){
    const key=`overview:${JSON.stringify(filter)}`;return this.cache.getOrLoad(key,60_000,()=>{
      if(filter.attribution==='first'){
        const where=conditions(filter,'d');
        const summary=this.db.sql.prepare(`SELECT coalesce(sum(pv),0) pv,coalesce(sum(uv),0) uv,coalesce(sum(unique_ips),0) uniqueIps,coalesce(sum(sessions),0) sessions,coalesce(sum(new_visitors),0) newVisitors,coalesce(sum(impressions),0) impressions,coalesce(sum(clicks),0) clicks,coalesce(sum(downloads),0) downloads,coalesce(sum(installs),0) installs,0 searches,0 launches,0 errors FROM channel_daily d WHERE d.first_or_last='first' AND ${where.sql}`).get(...where.params) as Record<string,unknown>;
        return {...summary,...this.distinctSummary(filter)};
      }
      const where=conditions(filter,'d'),platform=filter.platform&&filter.platform!=='all'?filter.platform:'all';where.sql+=' AND d.platform=?';where.params.push(platform);
      const summary=this.db.sql.prepare(`SELECT coalesce(sum(pv),0) pv,coalesce(sum(uv),0) uv,coalesce(sum(unique_ips),0) uniqueIps,coalesce(sum(sessions),0) sessions,coalesce(sum(new_visitors),0) newVisitors,coalesce(sum(impressions),0) impressions,coalesce(sum(clicks),0) clicks,coalesce(sum(searches),0) searches,coalesce(sum(downloads),0) downloads,coalesce(sum(installs),0) installs,coalesce(sum(launches),0) launches,coalesce(sum(errors),0) errors FROM analytics_daily d WHERE ${where.sql}`).get(...where.params) as Record<string,unknown>;
      return {...summary,...this.distinctSummary(filter)};
    });
  }
  trend(filter:ReportFilter){
    const key=`trend:${JSON.stringify(filter)}`;return this.cache.getOrLoad(key,180_000,()=>{const table=filter.attribution==='first'?'channel_daily':'analytics_daily',where=conditions(filter,'d'),platform=filter.platform&&filter.platform!=='all'?filter.platform:'all';if(table==='channel_daily'){where.sql+=" AND d.first_or_last='first'";}else{where.sql+=' AND d.platform=?';where.params.push(platform);}
      const rows=this.db.sql.prepare(`SELECT day,sum(pv) pv,sum(uv) uv,sum(unique_ips) uniqueIps,sum(sessions) sessions,sum(new_visitors) newVisitors,sum(impressions) impressions,sum(clicks) clicks,sum(downloads) downloads,sum(installs) installs FROM ${table} d WHERE ${where.sql} GROUP BY day ORDER BY day`).all(...where.params) as Array<Record<string,unknown>>;
      const exact=new Map(this.distinctTrend(filter).map(row=>[String(row.day),row]));
      return rows.map(row=>({...row,...exact.get(String(row.day))}));});
  }
  private distinctSummary(filter:ReportFilter){const where=eventConditions(filter,'e');return this.db.sql.prepare(`SELECT count(DISTINCT CASE WHEN e.event_type='page_view' THEN e.visitor_hash END) uv,count(DISTINCT CASE WHEN e.event_type='page_view' THEN e.ip_hash END) uniqueIps,count(DISTINCT CASE WHEN e.event_type='page_view' THEN e.session_id END) sessions FROM analytics_events e WHERE ${where.sql}`).get(...where.params);}
  private distinctTrend(filter:ReportFilter){const where=eventConditions(filter,'e');return this.db.sql.prepare(`SELECT e.event_day day,count(DISTINCT CASE WHEN e.event_type='page_view' THEN e.visitor_hash END) uv,count(DISTINCT CASE WHEN e.event_type='page_view' THEN e.ip_hash END) uniqueIps,count(DISTINCT CASE WHEN e.event_type='page_view' THEN e.session_id END) sessions FROM analytics_events e WHERE ${where.sql} GROUP BY e.event_day ORDER BY e.event_day`).all(...where.params) as Array<Record<string,unknown>>;}
  content(filter:ReportFilter,page:number,pageSize:number){
    const key=`content:${JSON.stringify(filter)}:${page}:${pageSize}`;return this.cache.getOrLoad(key,180_000,()=>{const where=conditions(filter,'d'),offset=(page-1)*pageSize,total=Number(this.db.sql.prepare(`SELECT count(*) count FROM (SELECT content_type,content_id FROM content_daily d WHERE ${where.sql} GROUP BY content_type,content_id)`).get(...where.params)?.count||0),items=this.db.sql.prepare(`SELECT content_type contentType,content_id contentId,max(product_id) productId,sum(impressions) impressions,sum(unique_impressions) uniqueImpressions,sum(clicks) clicks,sum(unique_clicks) uniqueClicks FROM content_daily d WHERE ${where.sql} GROUP BY content_type,content_id ORDER BY clicks DESC,impressions DESC LIMIT ? OFFSET ?`).all(...where.params,pageSize,offset);return {items,page,pageSize,total,pages:Math.max(1,Math.ceil(total/pageSize))};});
  }
  sources(filter:ReportFilter,page:number,pageSize:number){const where=conditions(filter,'d'),offset=(page-1)*pageSize,total=Number(this.db.sql.prepare(`SELECT count(*) count FROM (SELECT source_key FROM source_daily d WHERE ${where.sql} GROUP BY source_key)`).get(...where.params)?.count||0),items=this.db.sql.prepare(`SELECT source_url sourceUrl,sum(pv) pv,sum(uv) uv,sum(sessions) sessions,sum(clicks) clicks FROM source_daily d WHERE ${where.sql} GROUP BY source_key,source_url ORDER BY pv DESC LIMIT ? OFFSET ?`).all(...where.params,pageSize,offset);return {items,page,pageSize,total,pages:Math.max(1,Math.ceil(total/pageSize))};}
  searches(filter:ReportFilter,page:number,pageSize:number){const where=conditions(filter,'d'),offset=(page-1)*pageSize,total=Number(this.db.sql.prepare(`SELECT count(*) count FROM (SELECT keyword_key FROM search_daily d WHERE ${where.sql} GROUP BY keyword_key)`).get(...where.params)?.count||0),items=this.db.sql.prepare(`SELECT keyword,sum(searches) searches,sum(unique_searchers) uniqueSearchers,sum(clicks) clicks FROM search_daily d WHERE ${where.sql} GROUP BY keyword_key,keyword ORDER BY searches DESC LIMIT ? OFFSET ?`).all(...where.params,pageSize,offset);return {items,page,pageSize,total,pages:Math.max(1,Math.ceil(total/pageSize))};}
}

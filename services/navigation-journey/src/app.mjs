import express from 'express';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {createOverviewReader} from './overview-cache.mjs';
import {groupSiteMetrics} from './group-site-metrics.mjs';
import {attributionReport as keywordReport,attributionMatches as keywordMatches} from './attribution-api.mjs';
import {keywordReport as tdkKeywordReport} from './keyword-api.mjs';
import {uuid,startSchema,eventSchema,cleanEvent,text,safeUrl,origin,canonicalIp,maskIp,day,hmac,equal,seal,unseal,sign,verify,attribution,filter} from './domain.mjs';

const contextSchema=z.object({origin:z.string().max(300),ip:z.string().max(60),ua:z.string().max(1000).default(''),test:z.boolean().default(false),site:z.object({id:z.number().int().nonnegative(),group:z.string().max(300).default(''),tdk:z.record(z.string(),z.string()).default({})}).optional()});
const parentTypes=new Set(['iframe_requested','iframe_loaded','visibility_change','page_leave','navigation_error']);
const join='FROM nav_journeys j JOIN nav_tdk_snapshots s ON s.id=j.snapshot_id';
export function makeApp(pool,cfg){
 const readOverview=createOverviewReader(cfg.overviewPool||pool);
 const app=express();app.disable('x-powered-by');app.use(express.json({limit:'96kb'}));
 const buckets=new Map();setInterval(()=>{const t=Date.now();for(const [k,v] of buckets)if(v.until<t)buckets.delete(k);},60000).unref();
 app.get('/health',async(req,res)=>{await pool.query('SELECT 1');res.json({ok:true,collection_enabled:cfg.enabled,version:'0.1.0'});});
 app.use('/v1',(req,res,next)=>{if(!equal(req.get('x-bridge-key'),cfg.bridgeKey))return res.status(403).json({error:'forbidden'});next();});
 app.use('/v1',(req,res,next)=>{
   try{req.ctx=contextSchema.parse(req.body.context);if(!cfg.enabled&&!(cfg.testEnabled&&req.ctx.test))return res.status(403).json({error:'collection_disabled'});req.ctx.ip=canonicalIp(req.ctx.ip);if(origin(req.ctx.origin)!==req.ctx.origin)throw Error('invalid_origin');const k=req.ctx.ip;const now=Date.now();const b=buckets.get(k)||{count:0,until:now+60000};if(b.until<now){b.count=0;b.until=now+60000;}b.count++;buckets.set(k,b);if(b.count>600)return res.status(429).json({error:'rate_limited'});next();}catch{res.status(400).json({error:'invalid_context'});}
 });
 const token=(j,role,source,nav=null)=>sign(cfg.tokenKey,{j,role,origin:source,nav});
 const claims=req=>{const c=verify(cfg.tokenKey,req.body.token);if(c.origin!==req.ctx.origin)throw Error('origin_mismatch');return c;};
 const ipKey=(ip,d=day())=>hmac(cfg.ipKey,d+'|'+ip);
 const member=async(c,j,scope,ip)=>c.query('INSERT INTO nav_daily_ip_membership(day,journey_id,scope,ip_key) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[day(),j,scope,ipKey(ip)]);
 app.post('/v1/journeys/start',async(req,res)=>{
   const v=startSchema.parse(req.body.data);const ctx=req.ctx;if(v.direct){if(ctx.origin!==cfg.navOrigin)throw Error('origin_mismatch');ctx.site={id:0,group:'导航直接访问',tdk:{}};}if(!ctx.site||origin(v.page_url)!==ctx.origin)throw Error('origin_mismatch');
   const actual={title:text(v.title,1000),description:text(v.description,3000),keywords:text(v.keywords,2000),missing:!v.title};const registered={};for(const k of ['title','description','keywords'])registered[k]=text(ctx.site.tdk[k],3000);
   const hash=createHash('sha256').update(JSON.stringify({actual,registered})).digest('hex');const c=await pool.connect();
   try{await c.query('BEGIN');await c.query('INSERT INTO nav_tdk_snapshots(id,actual,registered) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[hash,actual,registered]);
     const env={device:/ipad|tablet/i.test(ctx.ua)?'tablet':/mobile|iphone|android/i.test(ctx.ua)?'mobile':'pc',browser:/micromessenger/i.test(ctx.ua)?'wechat':/crios|chrome/i.test(ctx.ua)?'chrome':/safari/i.test(ctx.ua)?'safari':'other',bot:/bot|spider|crawler|headless|curl|python/i.test(ctx.ua)};
     await c.query(`INSERT INTO nav_journeys(id,site_id,source_origin,page_host,page_url,group_name,snapshot_id,attribution,referrer,route,sdk_version,visitor_key,session_id,ip_cipher,ip_mask,ip_key,environment,is_test) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) ON CONFLICT DO NOTHING`,[v.journey_id,ctx.site.id,ctx.origin,new URL(v.page_url).hostname,safeUrl(v.page_url),text(ctx.site.group),hash,attribution(v.referrer,ctx.ua),safeUrl(v.referrer),v.direct?'direct':v.route,v.sdk_version,hmac(cfg.tokenKey,v.visitor_id||v.journey_id),v.session_id||null,seal(cfg.ipKey,ctx.ip),maskIp(ctx.ip),ipKey(ctx.ip),env,ctx.test]);
     const stored=(await c.query('SELECT source_origin,page_url,is_test FROM nav_journeys WHERE id=$1',[v.journey_id])).rows[0];if(stored.source_origin!==ctx.origin||stored.page_url!==safeUrl(v.page_url)||stored.is_test!==ctx.test)throw Error('journey_conflict');
     await member(c,v.journey_id,'entry',ctx.ip);await c.query('COMMIT');res.json({journey_id:v.journey_id,token:token(v.journey_id,'parent',ctx.origin),expires_in:7200,nav_origin:cfg.navOrigin});
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 });
 app.post('/v1/journeys/attach',async(req,res)=>{
   if(req.ctx.origin!==cfg.navOrigin)throw Error('origin_mismatch');const v=z.object({nav_visit_id:uuid,parent_origin:z.string().max(300),consent:z.literal(true)}).parse(req.body.data);const p=verify(cfg.tokenKey,req.body.token);if(p.role!=='parent'||p.origin!==v.parent_origin)throw Error('invalid_parent_token');
   const c=await pool.connect();try{await c.query('BEGIN');const j=(await c.query('SELECT * FROM nav_journeys WHERE id=$1',[p.j])).rows[0];if(!j||!['navigation','direct'].includes(j.route)||j.is_test!==req.ctx.test)throw Error('invalid_journey');
     const changed=j.ip_cipher?unseal(cfg.ipKey,j.ip_cipher)!==req.ctx.ip:false;
     await c.query('INSERT INTO nav_visits(id,journey_id,ip_cipher,ip_mask,ip_changed) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[v.nav_visit_id,p.j,seal(cfg.ipKey,req.ctx.ip),maskIp(req.ctx.ip),changed]);
     const visit=(await c.query('SELECT journey_id FROM nav_visits WHERE id=$1',[v.nav_visit_id])).rows[0];if(visit.journey_id!==p.j)throw Error('visit_conflict');await member(c,p.j,'navigation',req.ctx.ip);await c.query('COMMIT');res.json({journey_id:p.j,nav_visit_id:v.nav_visit_id,token:token(p.j,'navigation',cfg.navOrigin,v.nav_visit_id),expires_in:7200});
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 });
 app.post('/v1/events/batch',async(req,res)=>{
   const p=claims(req);if(!['parent','navigation'].includes(p.role))throw Error('invalid_role');const items=z.array(z.unknown()).min(1).max(40).parse(req.body.events);const accepted=[],rejected=[];
   const j=(await pool.query('SELECT is_test FROM nav_journeys WHERE id=$1',[p.j])).rows[0];if(!j||j.is_test!==req.ctx.test)throw Error('invalid_journey');
   for(const raw of items){const parsed=eventSchema.safeParse(raw);if(!parsed.success){rejected.push({event_id:typeof raw?.event_id==='string'?raw.event_id.slice(0,40):'',error:'invalid_event'});continue;}const e=cleanEvent(parsed.data);if(p.role==='parent'&&!parentTypes.has(e.type)){rejected.push({event_id:e.event_id,error:'invalid_role'});continue;}
     const c=await pool.connect();try{await c.query('BEGIN');const insert=await c.query('INSERT INTO nav_events(event_id,journey_id,nav_visit_id,stream_id,seq,type,elapsed_ms,payload,action_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING event_id',[e.event_id,p.j,p.nav,e.stream_id,e.seq,e.type,e.elapsed_ms,e,e.action_id||null]);
       if(insert.rowCount&&p.nav){await c.query('UPDATE nav_visits SET last_seen_at=now() WHERE id=$1',[p.nav]);const col={navigation_ready:'ready_at',navigation_rendered:'rendered_at',navigation_visible:'visible_at',page_leave:'ended_at'}[e.type];if(col)await c.query(`UPDATE nav_visits SET ${col}=coalesce(${col},now()) WHERE id=$1`,[p.nav]);
         if(['element_click','outbound_click'].includes(e.type))await c.query('UPDATE nav_visits SET first_click_ms=LEAST(coalesce(first_click_ms,$2),$2) WHERE id=$1',[p.nav,e.elapsed_ms]);
         if(e.type==='activity_heartbeat'&&e.visible){const delta=Math.min(e.value||0,20000);await c.query('UPDATE nav_visits SET visible_ms=visible_ms+$2,active_ms=active_ms+$3 WHERE id=$1',[p.nav,delta,e.active?delta:0]);}
       }
       await member(c,p.j,p.role==='parent'?'entry':'navigation',req.ctx.ip);
       if(insert.rowCount&&p.role==='navigation'&&['element_click','outbound_click'].includes(e.type))await member(c,p.j,'navigation_click',req.ctx.ip);
       await c.query('COMMIT');accepted.push(e.event_id);
     }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
   }
   res.json({accepted,rejected});
 });
 app.use('/admin',(req,res,next)=>{if(!equal(req.get('x-admin-key'),cfg.adminKey))return res.status(403).json({error:'forbidden'});res.set('Cache-Control','no-store');next();});
 app.get('/admin/keywords',async(req,res)=>res.json(await keywordReport(pool,req.query)));
 app.get('/admin/group-site-metrics',async(req,res)=>res.json(await groupSiteMetrics(pool,req.query)));
 app.get('/admin/tdk-keywords',async(req,res)=>res.json(await tdkKeywordReport(pool,req.query)));
 app.get('/admin/keyword-matches',async(req,res)=>{const ids=String(req.query.ids||'').split(',').filter(Boolean);if(ids.length>50)throw Error('invalid_ids');ids.forEach(id=>uuid.parse(id));res.json(await keywordMatches(pool,ids));});
 const selected=(f)=>`SELECT j.*,s.actual,s.registered ${join} WHERE ${f.where}`;
 app.get('/admin/funnel',async(req,res)=>{
   const f=filter(req.query);
   const q=await pool.query(`WITH chosen AS MATERIALIZED (
     SELECT j.id,j.created_at ${join} WHERE ${f.where}
   ), facts AS MATERIALIZED (
     SELECT c.id,(c.created_at AT TIME ZONE 'Asia/Shanghai')::date event_day,
       EXISTS(SELECT 1 FROM nav_visits v WHERE v.journey_id=c.id) arrived,
       EXISTS(SELECT 1 FROM nav_visits v WHERE v.journey_id=c.id AND v.ready_at IS NOT NULL) ready,
       EXISTS(SELECT 1 FROM nav_visits v WHERE v.journey_id=c.id AND v.rendered_at IS NOT NULL) loaded
     FROM chosen c
   )
   SELECT CASE WHEN grouping(event_day)=1 THEN NULL ELSE event_day::text END AS day,
     count(*)::int attempted,count(*) FILTER(WHERE arrived)::int arrived,
     count(*) FILTER(WHERE ready)::int ready,count(*) FILTER(WHERE loaded)::int loaded
   FROM facts GROUP BY GROUPING SETS ((),(event_day)) ORDER BY day NULLS FIRST`,f.args);
   const decorate=row=>{const attempted=Number(row.attempted||0),arrived=Number(row.arrived||0),loaded=Number(row.loaded||0);return {...row,attempted,arrived,ready:Number(row.ready||0),loaded,arrival_rate:attempted?Math.round(arrived/attempted*10000)/100:0,load_rate:arrived?Math.round(loaded/arrived*10000)/100:0,completion_rate:attempted?Math.round(loaded/attempted*10000)/100:0};};
   res.json({target_origin:cfg.navOrigin,summary:decorate(q.rows.find(row=>row.day===null)||{}),trend:q.rows.filter(row=>row.day!==null).map(decorate),generated_at:new Date().toISOString()});
 });
 app.get('/admin/overview',async(req,res)=>{
   res.json({...await readOverview(filter(req.query)),collection_enabled:cfg.enabled,retention:{raw_ip_days:7,event_days:30}});
 });
 app.get('/admin/sources',async(req,res)=>{const f=filter(req.query);const offset=Math.max(0,Math.min(100000,Number(req.query.offset)||0));const q=await pool.query(`WITH chosen AS (${selected(f)}) SELECT site_id,page_host,group_name,count(*)::int journeys,count(*) FILTER(WHERE route='navigation')::int assigned,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM nav_visits v WHERE v.journey_id=c.id AND v.rendered_at IS NOT NULL))::int rendered,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM nav_events e WHERE e.journey_id=c.id AND e.type='outbound_click'))::int outbound FROM chosen c GROUP BY site_id,page_host,group_name ORDER BY journeys DESC,page_host LIMIT 51 OFFSET ${offset}`,f.args);res.json({items:q.rows.slice(0,50),has_more:q.rows.length>50,next_offset:offset+50});});
 app.get('/admin/visits',async(req,res)=>{const f=filter(req.query);let cursor='';if(req.query.before){const x=JSON.parse(Buffer.from(String(req.query.before),'base64url'));uuid.parse(x.id);if(!Number.isFinite(Date.parse(x.at)))throw Error('invalid_cursor');f.args.push(x.at,x.id);cursor=` AND (j.created_at,j.id)<($${f.args.length-1}::timestamptz,$${f.args.length}::uuid)`;}
   const q=await pool.query(`SELECT j.id,j.created_at,j.page_host,j.page_url,j.group_name,j.ip_mask,j.route,j.attribution,j.environment,s.actual,s.registered,(SELECT count(DISTINCT coalesce(e.action_id,e.event_id))::int FROM nav_events e WHERE e.journey_id=j.id AND e.type IN ('element_click','outbound_click')) clicks,(SELECT coalesce(sum(v.active_ms),0) FROM nav_visits v WHERE v.journey_id=j.id) active_ms ${join} WHERE ${f.where}${cursor} ORDER BY j.created_at DESC,j.id DESC LIMIT 51`,f.args);const rows=q.rows.slice(0,50),last=rows.at(-1);res.json({items:rows,next:q.rows.length>50?Buffer.from(JSON.stringify({at:last.created_at,id:last.id})).toString('base64url'):null});});
 app.get('/admin/visits/:id',async(req,res)=>{uuid.parse(req.params.id);const j=(await pool.query(`SELECT j.id,j.created_at,j.page_host,j.page_url,j.group_name,j.ip_mask,j.route,j.attribution,j.referrer,j.environment,j.is_test,s.actual,s.registered ${join} WHERE j.id=$1`,[req.params.id])).rows[0];if(!j)return res.status(404).json({error:'not_found'});const visits=(await pool.query('SELECT id,created_at,rendered_at,ready_at,visible_at,last_seen_at,visible_ms,active_ms,first_click_ms,ip_mask,ip_changed,ended_at FROM nav_visits WHERE journey_id=$1 ORDER BY created_at',[j.id])).rows;const events=(await pool.query('SELECT event_id,nav_visit_id,received_at,stream_id,seq,type,elapsed_ms,payload FROM nav_events WHERE journey_id=$1 ORDER BY received_at,event_id LIMIT 1001',[j.id])).rows;await pool.query('INSERT INTO nav_analytics_audit(actor,action,object_id) VALUES($1,$2,$3)',[text(req.get('x-actor')||'unknown',100),'view_detail',j.id]);res.json({journey:j,visits,events:events.slice(0,1000),truncated:events.length>1000});});
 app.post('/admin/visits/:id/ip',async(req,res)=>{uuid.parse(req.params.id);if(req.get('x-allow-raw-ip')!=='1')return res.status(403).json({error:'raw_ip_forbidden'});const q=await pool.query("SELECT ip_cipher FROM nav_journeys WHERE id=$1 AND created_at>now()-interval '7 days'",[req.params.id]);if(!q.rows[0]?.ip_cipher)return res.status(410).json({error:'ip_expired_or_missing'});await pool.query('INSERT INTO nav_analytics_audit(actor,action,object_id) VALUES($1,$2,$3)',[text(req.get('x-actor')||'unknown',100),'reveal_ip',req.params.id]);res.json({ip:unseal(cfg.ipKey,q.rows[0].ip_cipher)});});
 app.get('/admin/elements',async(req,res)=>{const f=filter(req.query);const offset=Math.max(0,Math.min(100000,Number(req.query.offset)||0));const q=await pool.query(`WITH chosen AS (${selected(f)}), per_journey AS (SELECT e.journey_id,e.payload->>'element_id' element_id,e.payload->>'text' text,e.payload->>'content_version' version,e.payload->>'category_name' category,bool_or(e.type='element_impression') exposed,bool_or(e.type='element_click') clicked,count(*) FILTER(WHERE e.type='element_click') clicks FROM nav_events e JOIN chosen c ON c.id=e.journey_id WHERE coalesce(e.payload->>'element_id','')<>'' GROUP BY 1,2,3,4,5) SELECT element_id,text,version,category,count(*) FILTER(WHERE exposed)::int impressions,count(*) FILTER(WHERE clicked)::int unique_clicks,count(*) FILTER(WHERE clicked AND exposed)::int exposed_clicks,count(*) FILTER(WHERE clicked AND NOT exposed)::int missing_impression,sum(clicks)::int clicks FROM per_journey GROUP BY element_id,text,version,category ORDER BY clicks DESC,element_id LIMIT 51 OFFSET ${offset}`,f.args);res.json({items:q.rows.slice(0,50),has_more:q.rows.length>50,next_offset:offset+50});});
 app.use((err,req,res,next)=>{const validation=err instanceof z.ZodError||/invalid_|origin_mismatch|journey_conflict|visit_conflict|expired_token/.test(err.message);if(!validation){console.error('journey_request_failed',err.code||err.name);if(cfg.testEnabled)console.error('test_diagnostic',req.path,err.message);}res.status(validation?400:503).json({error:validation?'invalid_request':'service_unavailable'});});return app;
}

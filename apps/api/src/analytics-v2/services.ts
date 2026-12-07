import { createHash, randomUUID } from 'node:crypto';
import type { AnalyticsV2Repositories, AnalyticsEventRecord } from './repositories.js';

const hash=(value:string,purpose:string)=>createHash('sha256').update(`${value}|${purpose}`).digest('hex');
const channelPattern=/^[A-Z0-9]{4,30}$/;
const reportingTimeZone=process.env.ANALYTICS_TIMEZONE||'Asia/Shanghai';
const reportingParts=(date:Date)=>{const values=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:reportingTimeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(date).map(part=>[part.type,part.value]));return {day:`${values.year}-${values.month}-${values.day}`,hour:Number(values.hour)};};
const sanitizeReferrer=(value:string|undefined)=>{if(!value)return null;try{const url=new URL(value);url.hash='';for(const key of [...url.searchParams.keys()])if(/token|auth|password|passwd|secret|api_?key|signature/i.test(key))url.searchParams.set(key,'[redacted]');return url.toString().slice(0,1000);}catch{return null;}};

export class AttributionService {
  constructor(private readonly repositories:AnalyticsV2Repositories) {}

  resolveSite(host:string) {
    const hostname=host.toLowerCase().replace(/:\d+$/,'');
    return this.repositories.db.sql.prepare("SELECT * FROM sites WHERE domain=? AND status='active'").get(hostname) as Record<string,unknown>|undefined;
  }

  resolveNavChannel(raw:unknown) {
    const code=String(raw||'').trim().toUpperCase();
    if (!channelPattern.test(code)) return this.repositories.navChannels.findActiveByCode('NATURAL');
    return this.repositories.navChannels.findActiveByCode(code)||this.repositories.navChannels.findActiveByCode('UNKNOWN');
  }

  attribute(visitorId:string,siteId:string,channelId:string,attributionDays=30) {
    const visitorHash=hash(visitorId,'analytics-v2-visitor');
    const seenAt=new Date().toISOString(),expires=new Date(Date.now()+attributionDays*86400000).toISOString();
    this.repositories.attributions.upsert({visitorHash,siteId,navChannelId:channelId,seenAt,expiresAt:expires});
    return {visitorHash,attribution:this.repositories.attributions.find(visitorHash,siteId) as Record<string,unknown>};
  }
}

export interface IngestionEvent {
  id:string;occurredAt:string;eventType:AnalyticsEventRecord['eventType'];visitorId?:string;sessionId?:string;
  navChannelCode?:string;firstNavChannelCode?:string;adChannelCode?:string;contentType?:string;contentId?:string;
  categoryId?:string;placementId?:string;productId?:string;searchKeyword?:string;referrer?:string;pagePath?:string;
  deviceType?:string;platform?:string;metadata?:Record<string,unknown>;
}

export class EventIngestionService {
  private readonly terminalCache=new Map<string,{deviceType?:string;platform?:string;metadataJson?:string}>();
  constructor(private readonly repositories:AnalyticsV2Repositories,private readonly attribution:AttributionService) {}

  ingest(host:string,events:IngestionEvent[],ipAddress?:string) {
    const site=this.attribution.resolveSite(host) as {id:string}|undefined;
    if(!site)return {accepted:[],rejected:events.map(event=>({id:event.id,reason:'unknown_site'}))};
    const accepted:string[]=[],rejected:Array<{id:string;reason:string}>=[];
    for(const event of events) {
      try {
        const occurred=new Date(event.occurredAt);
        if(!Number.isFinite(occurred.getTime())||Math.abs(Date.now()-occurred.getTime())>7*86400000)throw new Error('invalid_time');
        const reporting=reportingParts(occurred);
        const ipHash=ipAddress&&ipAddress!=='unknown'?hash(`${reporting.day}|${ipAddress}`,process.env.ANALYTICS_IP_HASH_SECRET||process.env.PLAYBACK_SECRET||'analytics-v2-daily-ip'):null;
        const channel=this.attribution.resolveNavChannel(event.navChannelCode) as {id:string;attribution_days:number}|undefined;
        if(!channel)throw new Error('missing_system_channel');
        const identity=event.visitorId?this.attribution.attribute(event.visitorId,site.id,channel.id,channel.attribution_days):undefined;
        const attribution=identity?.attribution as {first_nav_channel_id?:string}|undefined;
        const adChannel=event.adChannelCode?this.repositories.adChannels.findActiveByCode(event.adChannelCode):undefined;
        const sessionId=event.sessionId?hash(event.sessionId,'analytics-v2-session').slice(0,40):null;
        const terminalKey=`${site.id}|${sessionId||identity?.visitorHash||''}`;
        const inherited=terminalKey.endsWith('|')?undefined:this.terminalCache.get(terminalKey);
        const deviceType=event.deviceType||inherited?.deviceType||null,platform=event.platform||inherited?.platform||null,metadataJson=event.metadata?JSON.stringify(event.metadata).slice(0,4000):inherited?.metadataJson||null;
        if(platform&&!terminalKey.endsWith('|')){this.terminalCache.set(terminalKey,{deviceType:deviceType||undefined,platform,metadataJson:metadataJson||undefined});if(this.terminalCache.size>50_000)this.terminalCache.delete(this.terminalCache.keys().next().value!);}
        const inserted=this.repositories.events.insert({
          id:event.id||randomUUID(),occurredAt:occurred.toISOString(),eventDay:reporting.day,eventHour:reporting.hour,eventType:event.eventType,
          siteId:site.id,navChannelId:channel.id,firstNavChannelId:attribution?.first_nav_channel_id||channel.id,adChannelId:adChannel?.id?String(adChannel.id):null,
          visitorHash:identity?.visitorHash||null,sessionId,
          ipHash,
          contentType:event.contentType||null,contentId:event.contentId||null,categoryId:event.categoryId||null,placementId:event.placementId||null,
          productId:event.productId||null,searchKeyword:event.searchKeyword?.replace(/\s+/g,' ').trim().slice(0,120)||null,referrer:sanitizeReferrer(event.referrer),
          pagePath:event.pagePath?.slice(0,1000)||null,deviceType,platform,metadataJson,
        });
        if(inserted)accepted.push(event.id);else accepted.push(event.id);
      } catch(error) { rejected.push({id:event.id,reason:error instanceof Error?error.message:'invalid_event'}); }
    }
    return {accepted,rejected};
  }
}

export function seedAnalyticsV2(repositories:AnalyticsV2Repositories,input:{domains:string[];channels:Array<{id:string;code:string;name:string;status:'active'|'disabled'}>}) {
  const timestamp=Date.now();
  for(const domain of [...new Set(input.domains.map(value=>value.trim().toLowerCase()).filter(Boolean))]) {
    const id=`site-${createHash('sha1').update(domain).digest('hex').slice(0,16)}`;
    repositories.sites.upsert({id,code:`SITE_${createHash('sha1').update(domain).digest('hex').slice(0,8).toUpperCase()}`,name:domain,domain,status:'active'});
  }
  repositories.navChannels.upsert({id:'nav-natural',code:'NATURAL',name:'自然流量',status:'active'});
  repositories.navChannels.upsert({id:'nav-unknown',code:'UNKNOWN',name:'未知渠道',status:'active'});
  for(const channel of input.channels)repositories.navChannels.upsert({id:`legacy-${channel.id}`,code:channel.code,name:channel.name,status:channel.status});
  return {seededAt:timestamp,sites:repositories.sites.list().length,channels:repositories.navChannels.list().length};
}

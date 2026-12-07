import type { AnalyticsV2Database } from './database.js';

const now = () => new Date().toISOString();

export interface SiteRecord { id:string;code:string;name:string;domain:string;status:'active'|'disabled' }
export interface ChannelRecord { id:string;code:string;name:string;status:'active'|'disabled';attributionDays?:number;ownerAccountId?:string|null }
export interface AccountRecord { id:string;accountType:'admin'|'agent'|'publisher';externalId?:string|null;name:string;status:'active'|'disabled' }
export interface PublisherRecord { id:string;accountId?:string|null;code:string;name:string;status:'active'|'disabled' }
export interface AdChannelRecord { id:string;code:string;publisherId:string;siteId?:string|null;name:string;status:'active'|'disabled' }
export interface AnalyticsEventRecord {
  id:string;occurredAt:string;eventDay:string;eventHour:number;eventType:string;siteId:string;navChannelId:string;
  firstNavChannelId?:string|null;adChannelId?:string|null;visitorHash?:string|null;sessionId?:string|null;
  ipHash?:string|null;
  contentType?:string|null;contentId?:string|null;categoryId?:string|null;placementId?:string|null;productId?:string|null;
  searchKeyword?:string|null;referrer?:string|null;pagePath?:string|null;deviceType?:string|null;platform?:string|null;metadataJson?:string|null;
}

export class SiteRepository {
  constructor(private readonly db: AnalyticsV2Database) {}
  upsert(item: SiteRecord) {
    const timestamp=now();
    this.db.sql.prepare(`INSERT INTO sites(id,code,name,domain,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET code=excluded.code,name=excluded.name,domain=excluded.domain,status=excluded.status,updated_at=excluded.updated_at`)
      .run(item.id,item.code,item.name,item.domain,item.status,timestamp,timestamp);
  }
  list() { return this.db.sql.prepare('SELECT id,code,name,domain,status,created_at,updated_at FROM sites ORDER BY name').all(); }
}

export class NavChannelRepository {
  constructor(private readonly db: AnalyticsV2Database) {}
  upsert(item: ChannelRecord) {
    const timestamp=now();
    this.db.sql.prepare(`INSERT INTO nav_channels(id,code,name,owner_account_id,status,attribution_days,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET code=excluded.code,name=excluded.name,owner_account_id=excluded.owner_account_id,status=excluded.status,attribution_days=excluded.attribution_days,updated_at=excluded.updated_at`)
      .run(item.id,item.code,item.name,item.ownerAccountId||null,item.status,item.attributionDays||30,timestamp,timestamp);
  }
  findActiveByCode(code:string) { return this.db.sql.prepare("SELECT * FROM nav_channels WHERE code=? AND status='active'").get(code); }
  list() { return this.db.sql.prepare('SELECT * FROM nav_channels ORDER BY created_at').all(); }
}

export class AccountRepository {
  constructor(private readonly db: AnalyticsV2Database) {}
  upsert(item:AccountRecord) {
    const timestamp=now();
    this.db.sql.prepare(`INSERT INTO accounts(id,account_type,external_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET account_type=excluded.account_type,external_id=excluded.external_id,name=excluded.name,status=excluded.status,updated_at=excluded.updated_at`)
      .run(item.id,item.accountType,item.externalId||null,item.name,item.status,timestamp,timestamp);
  }
}

export class PublisherRepository {
  constructor(private readonly db: AnalyticsV2Database) {}
  upsert(item:PublisherRecord) {
    const timestamp=now();
    this.db.sql.prepare(`INSERT INTO publishers(id,account_id,code,name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id,code=excluded.code,name=excluded.name,status=excluded.status,updated_at=excluded.updated_at`)
      .run(item.id,item.accountId||null,item.code,item.name,item.status,timestamp,timestamp);
  }
}

export class AdChannelRepository {
  constructor(private readonly db: AnalyticsV2Database) {}
  upsert(item:AdChannelRecord) {
    const timestamp=now();
    this.db.sql.prepare(`INSERT INTO ad_channels(id,code,publisher_id,site_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET code=excluded.code,publisher_id=excluded.publisher_id,site_id=excluded.site_id,name=excluded.name,status=excluded.status,updated_at=excluded.updated_at`)
      .run(item.id,item.code,item.publisherId,item.siteId||null,item.name,item.status,timestamp,timestamp);
  }
  findActiveByCode(code:string) { return this.db.sql.prepare("SELECT * FROM ad_channels WHERE code=? AND status='active'").get(code); }
}

export class VisitorAttributionRepository {
  constructor(private readonly db: AnalyticsV2Database) {}
  upsert(input:{visitorHash:string;siteId:string;navChannelId:string;seenAt:string;expiresAt:string}) {
    this.db.sql.prepare(`INSERT INTO visitor_attributions(visitor_hash,site_id,first_nav_channel_id,last_nav_channel_id,first_seen_at,last_seen_at,expires_at)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(visitor_hash,site_id) DO UPDATE SET
      last_nav_channel_id=excluded.last_nav_channel_id,last_seen_at=excluded.last_seen_at,expires_at=excluded.expires_at`)
      .run(input.visitorHash,input.siteId,input.navChannelId,input.navChannelId,input.seenAt,input.seenAt,input.expiresAt);
  }
  find(visitorHash:string,siteId:string) { return this.db.sql.prepare('SELECT * FROM visitor_attributions WHERE visitor_hash=? AND site_id=?').get(visitorHash,siteId); }
}

export class AnalyticsEventRepository {
  private readonly insertStatement;
  constructor(private readonly db: AnalyticsV2Database) {
    this.insertStatement=db.sql.prepare(`INSERT OR IGNORE INTO analytics_events(
      id,occurred_at,event_day,event_hour,event_type,site_id,nav_channel_id,first_nav_channel_id,ad_channel_id,
      visitor_hash,session_id,ip_hash,content_type,content_id,category_id,placement_id,product_id,search_keyword,referrer,
      page_path,device_type,platform,metadata_json,ingested_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  }
  insert(event:AnalyticsEventRecord) {
    const result=this.insertStatement.run(event.id,event.occurredAt,event.eventDay,event.eventHour,event.eventType,event.siteId,event.navChannelId,
      event.firstNavChannelId||null,event.adChannelId||null,event.visitorHash||null,event.sessionId||null,event.ipHash||null,event.contentType||null,event.contentId||null,
      event.categoryId||null,event.placementId||null,event.productId||null,event.searchKeyword||null,event.referrer||null,event.pagePath||null,
      event.deviceType||null,event.platform||null,event.metadataJson||null,now());
    return Number(result.changes)===1;
  }
  insertBatch(events:AnalyticsEventRecord[]) { return this.db.transaction(()=>events.reduce((count,event)=>count+(this.insert(event)?1:0),0)); }
}

export class AnalyticsV2Repositories {
  readonly accounts: AccountRepository;
  readonly sites: SiteRepository;
  readonly navChannels: NavChannelRepository;
  readonly publishers: PublisherRepository;
  readonly adChannels: AdChannelRepository;
  readonly attributions: VisitorAttributionRepository;
  readonly events: AnalyticsEventRepository;
  constructor(readonly db:AnalyticsV2Database) {
    this.accounts=new AccountRepository(db);
    this.sites=new SiteRepository(db);
    this.navChannels=new NavChannelRepository(db);
    this.publishers=new PublisherRepository(db);
    this.adChannels=new AdChannelRepository(db);
    this.attributions=new VisitorAttributionRepository(db);
    this.events=new AnalyticsEventRepository(db);
  }
}

import express from "express";
import helmet from "helmet";
import { z } from "zod";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import sharp from "sharp";
import { IncrementalStore } from "./incremental-store.js";
import { AnalyticsV2Database, analyticsV2Config } from "./analytics-v2/database.js";
import { AnalyticsV2Repositories } from "./analytics-v2/repositories.js";
import { AttributionService, EventIngestionService, seedAnalyticsV2 } from "./analytics-v2/services.js";
import { AnalyticsAggregationService } from "./analytics-v2/aggregation.js";
import { AnalyticsReportingService } from "./analytics-v2/reporting.js";
import { AnalyticsRolloutService } from "./analytics-v2/rollout.js";

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

function beijingNow(date = new Date()) {
  const value = new Date(date.getTime() + BEIJING_OFFSET_MS).toISOString();
  return { day: value.slice(0, 10), hour: value.slice(11, 13) };
}

interface Database {
  appPackages?: Array<{
    id:string;key:string;name:string;androidPackage:string;iosIdentifier:string;icon:string;navigationUrl:string;landingOrigin?:string;
    apkUrl:string;status:"active"|"disabled";configVersion:number;createdAt:string;updatedAt:string;
  }>;
  appPackageDaily?: Record<string,Record<string,Record<string,{landingViews?:number;landingVisitors?:string[];buttonClicks?:number;buttonVisitors?:string[];downloads:number;launches:number;installs?:number;devices:string[];activeDevices?:string[]}>>>;
  appDownloadAttribution?: Record<string,{packageKey:string;channel:string;downloadedAt:string}>;
  appInstallDevices?: Record<string,Record<string,string[]>>;
  appDeviceFirstSeen?: Record<string,Record<string,Record<string,string>>>;
  adCenter?: {
    products:Array<{id:string;name:string;category:string;logo:string;targetUrl:string;description:string;owner:string;status:"active"|"disabled";createdAt:string;updatedAt:string}>;
    creatives:Array<{id:string;productId:string;name:string;type:"icon"|"banner"|"popup"|"feed";image:string;title:string;description:string;buttonText:string;targetUrl:string;status:"active"|"disabled";createdAt:string;updatedAt:string}>;
    sites:Array<{id:string;code:"navigation"|"news";name:string;domain:string;enabled:boolean}>;
    placements:Array<{id:string;siteId:string;code:string;name:string;page:string;allowedTypes:Array<"icon"|"banner"|"popup"|"feed">;recommendedSize:string;maxItems:number;strategy:"fixed"|"random"|"weighted";enabled:boolean;fallbackCreativeId:string}>;
    deliveries:Array<{id:string;name:string;productId:string;creativeId:string;placementId:string;status:"draft"|"active"|"paused"|"ended";startAt:string;endAt:string;channels:string[];devices:Array<"all"|"mobile"|"pc"|"tablet">;weight:number;dailyImpressionLimit:number;userDailyFrequency:number;createdAt:string;updatedAt:string}>;
    daily:Record<string,Record<string,{requests:number;fills:number;impressions:number;uniqueImpressions:string[];clicks:number;uniqueClicks:string[];conversions:number;channels:Record<string,{impressions:number;uniqueImpressions:string[];clicks:number;uniqueClicks:string[];conversions:number}>}>>;
  };
  news?: {
    categories: Array<{id:string;name:string;slug:string;enabled:boolean;sort:number}>;
    tags: Array<{id:string;name:string;slug:string}>;
    articles: Array<{id:string;title:string;slug:string;summary:string;cover:string;content:string;source:string;author:string;categoryId:string;tagIds:string[];status:"draft"|"scheduled"|"published"|"offline";featured:boolean;hot:boolean;sort:number;viewCount:number;commentCount:number;publishedAt:string;scheduledAt:string;createdAt:string;updatedAt:string}>;
  };
  performance?: {
    botFiltered: number;
    daily: Record<string, { samples:number; lcpTotal:number; clsTotal:number; inpTotal:number; ttfbTotal:number; loadTotal:number; configTotal:number }>;
  };
  traffic?: {
    totalPv: number;
    visitors: Record<string, { firstDay: string; lastDay: string; days: string[] }>;
    ips: Record<string, true>;
    daily: Record<string, { pv: number; visitors: string[]; ips: string[]; sessions: string[] }>;
    hourly?: Record<string, Record<string, { visitors: string[]; pv: number }>>;
    environmentDaily?: Record<string, Record<string, { device:string; browser:string; os:string; screen:string; network:string; language:string; displayMode:string }>>;
    channelDaily?: Record<string, Record<string, {pv:number;visitors:string[];ips:string[];rawIps:string[];sessions:string[];environments:Record<string,{device:string;browser:string;os:string;screen:string;network:string;language:string;displayMode:string}>;referrers:Record<string,{pv:number;visitors:string[];ips:string[];rawIps?:string[];clicks?:number}>}>>;
    channelVisitors?: Record<string,Record<string,{firstDay:string;lastDay:string;days:string[]}>>;
    channelHourly?: Record<string,Record<string,Record<string,{visitors:string[];pv:number}>>>;
    referrerDaily?: Record<string,Record<string,{pv:number;visitors:string[];ips:string[];rawIps?:string[];clicks?:number}>>;
    rawIpDaily?: Record<string,Record<string,{pv:number;visitors:string[];channels:string[];sources:string[]}>>;
  };
  analytics?: {
    linkImpressions: Record<string, number>;
    linkUniqueImpressions: Record<string, string[]>;
    linkUniqueClicks: Record<string, string[]>;
    iconDaily: Record<string, Record<string, { impressions:number; uniqueImpressions:string[]; clicks:number; uniqueClicks:string[]; channels:Record<string,{impressions:number;uniqueImpressions:string[];clicks:number;uniqueClicks:string[]}> }>>;
    iconHourly: Record<string, Record<string, Record<string,{uniqueImpressions:string[];clicks:number;uniqueClicks:string[];channels:Record<string,{uniqueImpressions:string[];clicks:number;uniqueClicks:string[]}>}>>>;
    categoryViews: Record<string, number>;
    bannerImpressions: number;
    bannerClicks: number;
    bannerStats: Record<string, { impressions:number; uniqueImpressions:string[]; clicks:number; uniqueClicks:string[] }>;
    popupStats: Record<string, { impressions:number; uniqueImpressions:string[]; clicks:number; uniqueClicks:string[] }>;
    elementDaily: Record<string, Record<"profile"|"banner"|"popup", Record<string,{impressions:number;uniqueImpressions:string[];clicks:number;uniqueClicks:string[];channels:Record<string,{impressions:number;uniqueImpressions:string[];clicks:number;uniqueClicks:string[]}>}>>>;
    profileImpressions: Record<string, number>;
    profileClicks: Record<string, number>;
    daily: Record<string, { impressions: number; clicks: number }>;
  };
  categories?: Array<{
    id: string;
    name: string;
    links: Array<{ id: string; name: string; url: string; image: string; imageSize?: number; enabled?: boolean; adTrackingToken?: string; recommended?: boolean; recommendedUntil?: string | null; hot?: boolean }>;
  }>;
  profiles?: Array<{
    id: string;
    name: string;
    image: string;
    targetUrl: string;
    likes: number;
    distance: string;
    age: number;
    height: number;
    weight: number;
    bust: string;
    description: string;
    priceShort: number;
    priceNight: number;
    priceText?: string;
  }>;
  admins?: Array<{
    id: string;
    account: string;
    passwordHash: string;
    name: string;
    status: "active" | "disabled";
    createdAt: string;
  }>;
  agents?: Array<{ id: string; account: string; passwordHash: string; name: string; channelCode: string; status: "active" | "disabled"; createdAt: string }>;
  channels?: Record<string, { pv: number; visitors: string[]; outboundClicks: number; daily: Record<string, { pv: number; visitors: string[]; outboundClicks: number }> }>;
  searchAnalytics?: Record<string,Record<string,{pv:number;visitors:string[];ips:string[];channels:string[];sources:string[];clicks:Record<string,{count:number;visitors:string[]}>}>>;
  site: {
    navigationDisplayMode?: "text" | "icon";
    domain: string;
    topText?: string;
    footerText?: string;
    contactTopText?: string;
    contactText?: string;
    contactUrl?: string;
    title: string;
    subtitle: string;
    datingPriceText?: string;
    thirdPartyAds?: { scriptUrl:string; bannerKey:string; bannerEnabled:boolean; bottomKey:string; bottomEnabled:boolean; popKey:string; popEnabled:boolean };
    adSlots?: Array<{id:string;name:string;position:"popup"|"below-banner"|"before-dating"|"after-dating"|"bottom-floating";enabled:boolean;code:string}>;
    bannerImage: string;
    bannerLink?: string;
    banners?: Array<{ id: string; image: string; link: string; enabled: boolean }>;
    floatingAds?: Array<{ id: string; image: string; link: string; enabled: boolean }>;
    popups?: Array<{ id: string; title: string; description: string; enabled: boolean; image: string; link: string }>;
    popup: { title: string; description: string; enabled: boolean; image: string; link: string };
  };
  clickCounts: Record<string, number>;
  messages: Array<{
    id: string;
    profileId: string;
    message: string;
    visitorHash: string;
    createdAt: string;
  }>;
}

const defaultDb: Database = {
  site: {
    navigationDisplayMode: "text",
    domain: "5k.ag",
    topText: "永久域名：5k.ag",
    footerText: "",
    contactTopText: "商务联系",
    contactText: "商务合作 | Telegram : @dahe32123",
    contactUrl: "https://t.me/dahe32123",
    title: "18+ 成人导航",
    subtitle: "常用网址一键直达 · 收藏不迷路",
    datingPriceText: "",
    adSlots: [
      {id:"ad-popup",name:"首屏弹窗",position:"popup",enabled:true,code:'<ins class="5a165732" data-key="76198e6853543414f303dc1d08494f1a"></ins>\n<script async src="https://adservercdn.54ads.com/7db20370.js"></script>'},
      {id:"ad-below-banner",name:"顶部 Banner 下方",position:"below-banner",enabled:false,code:'<ins class="5a165732" data-key="f89bcc74fe7a78263585881134ab0384"></ins>\n<script async src="https://adservercdn.54ads.com/7db20370.js"></script>'},
      {id:"ad-before-dating",name:"交友模块上方",position:"before-dating",enabled:false,code:""},
      {id:"ad-after-dating",name:"交友模块下方",position:"after-dating",enabled:false,code:""},
      {id:"ad-bottom-floating",name:"底部悬浮",position:"bottom-floating",enabled:false,code:'<ins class="5a165732" data-key="1cb496259d07772e126693460c951e72"></ins>\n<script async src="https://adservercdn.54ads.com/7db20370.js"></script>'},
    ],
    bannerImage:
      "https://readdy.ai/api/search-image?query=Luxurious%20dark%20velvet%20background%2C%20deep%20wine%20red%20and%20black%20gradient%2C%20subtle%20rose%20gold%20light%20accents%2C%20soft%20bokeh%20glow%20orbs%2C%20mysterious%20sensual%20atmosphere%2C%20rich%20silk%20texture%2C%20no%20people%20no%20text%2C%20elegant%20dark%20aesthetic%2C%20premium%20adult%20lounge%20mood%2C%20smooth%20abstract%20flowing%20shapes&width=960&height=360&seq=adult-banner-01&orientation=landscape&nocache=true",
    banners: [],
    floatingAds: [],
    popups: [],
    popup: {
      title: "欢迎来到 18+ 成人导航站",
      description: "本站仅限 18 岁以上用户访问。继续使用即表示你已年满 18 岁。",
      enabled: true,
      image: "",
      link: "",
    },
  },
  clickCounts: {},
  messages: [],
};

const dataFile = path.resolve(process.env.DATA_FILE || "./data/db.json");
const analyticsV2Settings = analyticsV2Config(dataFile);
let analyticsV2Database: AnalyticsV2Database | undefined;
let analyticsV2Repositories: AnalyticsV2Repositories | undefined;
let analyticsV2Attribution: AttributionService | undefined;
let analyticsV2Ingestion: EventIngestionService | undefined;
let analyticsV2Aggregation: AnalyticsAggregationService | undefined;
let analyticsV2Reporting: AnalyticsReportingService | undefined;
let analyticsV2Rollout: AnalyticsRolloutService | undefined;
function initializeAnalyticsV2(legacy:Database) {
  if (!analyticsV2Settings.enabled || analyticsV2Database) return;
  analyticsV2Database = new AnalyticsV2Database({ filename: analyticsV2Settings.filename });
  analyticsV2Repositories = new AnalyticsV2Repositories(analyticsV2Database);
  analyticsV2Attribution = new AttributionService(analyticsV2Repositories);
  analyticsV2Ingestion = new EventIngestionService(analyticsV2Repositories,analyticsV2Attribution);
  analyticsV2Aggregation = new AnalyticsAggregationService(analyticsV2Database);
  analyticsV2Reporting = new AnalyticsReportingService(analyticsV2Database);
  analyticsV2Rollout = new AnalyticsRolloutService(analyticsV2Database);
  const configured=String(process.env.ANALYTICS_V2_SITE_DOMAINS||'daohang.wflhc.cn,daohang1.wflhc.cn,daohang2.wflhc.cn').split(',');
  seedAnalyticsV2(analyticsV2Repositories,{domains:[legacy.site.domain,...configured],channels:(legacy.agents||[]).map(item=>({id:item.id,code:item.channelCode,name:item.name,status:item.status}))});
}
let cachedDb: Database | undefined;
let incrementalStore: IncrementalStore<Database> | undefined;
function ensureDb() {
  if (fs.existsSync(dataFile)) return;
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  fs.writeFileSync(dataFile, JSON.stringify(defaultDb, null, 2));
}
function normalizeAssetUrl(value: string | undefined) {
  if (!value) return value || "";
  const match = value.match(/\/(?:dahang\/|dhang\/)?api\/v1\/assets\/([^?#]+)(\?[^#]*)?$/i);
  return match ? `/api/v1/assets/${match[1]}${match[2] || ""}` : value;
}
function localAssetSize(value: string) {
  const match = value.match(/^\/api\/v1\/assets\/([a-z0-9._-]+)/i);
  if (!match) return undefined;
  try { return fs.statSync(path.join(assetDir, match[1])).size; } catch { return undefined; }
}
function readDb(): Database {
  if (cachedDb) return cachedDb;
  ensureDb();
  incrementalStore ||= new IncrementalStore<Database>(process.env.SQLITE_FILE || `${dataFile}.sqlite`, () => JSON.parse(fs.readFileSync(dataFile, "utf8")) as Database);
  const db = incrementalStore.data;
  incrementalStore.mutate((db) => {
  db.admins ||= [];
  db.agents ||= [];
  db.channels ||= {};
  db.appPackages ||= [];
  db.appPackageDaily ||= {};
  db.appDeviceFirstSeen ||= {};
  db.appDownloadAttribution ||= {};
  if(!db.appPackages.some(item=>item.key==="91mf")){
    const now=new Date().toISOString();
    db.appPackages.push({id:randomUUID(),key:"91mf",name:"91免费版",androidPackage:"cn.yilihui.mf91",iosIdentifier:"cn.yilihui.mf91",icon:"https://91mf-1016-ldy-hw.yilihui06.cn/91mf.webp",navigationUrl:"https://91mf-1016-ldy-hw.yilihui06.cn/?cid=516",apkUrl:"/download/91mf.apk",status:"active",configVersion:1,createdAt:now,updatedAt:now});
  }
  const package91=db.appPackages.find(item=>item.key==="91mf");if(package91?.apkUrl==="/download/91mf.apk")package91.apkUrl="https://daohang1.wflhc.cn/download/91mf.apk";
  db.searchAnalytics ||= {};
  db.categories ||= [];
  for (const category of db.categories) for (const link of category.links) {
    link.enabled ??= true;
    link.image = normalizeAssetUrl(link.image);
    link.imageSize ||= localAssetSize(link.image);
  }
  db.profiles ||= [];
  for (const profile of db.profiles) profile.image = normalizeAssetUrl(profile.image);
  db.clickCounts ||= {};
  db.analytics ||= {
    linkImpressions: {}, linkUniqueImpressions:{}, linkUniqueClicks:{}, iconDaily:{}, iconHourly:{}, categoryViews: {}, bannerImpressions: 0, bannerClicks: 0, bannerStats:{}, popupStats:{}, elementDaily:{},
    profileImpressions: {}, profileClicks: {}, daily: {},
  };
  db.analytics.linkUniqueImpressions ||= {};
  db.analytics.linkUniqueClicks ||= {};
  db.analytics.iconDaily ||= {};
  db.analytics.iconHourly ||= {};
  db.analytics.bannerStats ||= {};
  db.analytics.popupStats ||= {};
  db.analytics.elementDaily ||= {};
  db.traffic ||= { totalPv: 0, visitors: {}, ips: {}, daily: {} };
  db.traffic.hourly ||= {};
  db.traffic.environmentDaily ||= {};
  db.messages ||= [];
  db.performance ||= { botFiltered: 0, daily: {} };
  db.news ||= { categories:[], tags:[], articles:[] };
  db.adCenter ||= {products:[],creatives:[],sites:[{id:"site-navigation",code:"navigation",name:"导航站",domain:"daohang.ikumep.cn",enabled:true},{id:"site-news",code:"news",name:"新闻站",domain:"5knews.ikumep.cn",enabled:true}],placements:[],deliveries:[],daily:{}};
  if(!db.adCenter.placements.length)db.adCenter.placements=[
    {id:"placement-nav-recommended",siteId:"site-navigation",code:"NAV_RECOMMENDED",name:"站长推荐",page:"首页",allowedTypes:["icon"],recommendedSize:"200×200",maxItems:20,strategy:"fixed",enabled:true,fallbackCreativeId:""},
    {id:"placement-nav-category",siteId:"site-navigation",code:"NAV_CATEGORY",name:"普通导航广告",page:"首页",allowedTypes:["icon"],recommendedSize:"200×200",maxItems:20,strategy:"fixed",enabled:true,fallbackCreativeId:""},
    {id:"placement-nav-top-banner",siteId:"site-navigation",code:"NAV_TOP_BANNER",name:"顶部 Banner",page:"首页",allowedTypes:["banner"],recommendedSize:"750×240",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
    {id:"placement-nav-popup",siteId:"site-navigation",code:"NAV_HOME_POPUP",name:"首页弹窗",page:"首页",allowedTypes:["popup"],recommendedSize:"750×1000",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
    {id:"placement-news-home-top",siteId:"site-news",code:"NEWS_HOME_TOP",name:"首页顶部 Banner",page:"新闻首页",allowedTypes:["banner"],recommendedSize:"750×200",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
    {id:"placement-news-feed",siteId:"site-news",code:"NEWS_FEED",name:"首页信息流",page:"新闻首页",allowedTypes:["feed","banner"],recommendedSize:"750×420",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
    {id:"placement-news-popup",siteId:"site-news",code:"NEWS_HOME_POPUP",name:"首页弹窗",page:"新闻首页",allowedTypes:["popup"],recommendedSize:"750×1000",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
    {id:"placement-news-article-top",siteId:"site-news",code:"NEWS_ARTICLE_TOP",name:"文章顶部",page:"新闻详情",allowedTypes:["banner"],recommendedSize:"750×200",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
    {id:"placement-news-article-middle",siteId:"site-news",code:"NEWS_ARTICLE_MIDDLE",name:"正文中部",page:"新闻详情",allowedTypes:["banner","feed"],recommendedSize:"750×300",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
    {id:"placement-news-article-bottom",siteId:"site-news",code:"NEWS_ARTICLE_BOTTOM",name:"文章底部",page:"新闻详情",allowedTypes:["banner"],recommendedSize:"750×200",maxItems:1,strategy:"weighted",enabled:true,fallbackCreativeId:""},
  ];
  db.site.bannerLink ||= "";
  db.site.bannerImage = normalizeAssetUrl(db.site.bannerImage);
  for (const banner of db.site.banners || []) banner.image = normalizeAssetUrl(banner.image);
  db.site.floatingAds ||= [];
  for (const item of db.site.floatingAds) item.image = normalizeAssetUrl(item.image);
  if (db.site.popup) db.site.popup.image = normalizeAssetUrl(db.site.popup.image);
  if (!Array.isArray(db.site.popups) && db.site.popup?.image) db.site.popups = [{ id: "popup-legacy", ...db.site.popup }];
  db.site.popups ??= [];
  for (const popup of db.site.popups) popup.image = normalizeAssetUrl(popup.image);
  if (!Array.isArray(db.site.banners) && db.site.bannerImage) db.site.banners = [{ id: "banner-legacy", image: db.site.bannerImage, link: db.site.bannerLink, enabled: true }];
  db.site.topText ??= `永久域名：${db.site.domain}`;
  db.site.navigationDisplayMode ??= "text";
  db.site.footerText ??= "";
  db.site.contactTopText ??= "商务联系";
  db.site.contactText ??= "商务合作 | Telegram : @dahe32123";
  db.site.contactUrl ??= "https://t.me/dahe32123";
  db.site.datingPriceText ??= "";
  if(!db.site.adSlots?.length){const legacy=db.site.thirdPartyAds;const script=legacy?.scriptUrl||"https://adservercdn.54ads.com/7db20370.js";const code=(key:string)=>`<ins class="5a165732" data-key="${key}"></ins>\n<script async src="${script}"></script>`;db.site.adSlots=[
    {id:"ad-popup",name:"首屏弹窗",position:"popup",enabled:legacy?.popEnabled??true,code:code(legacy?.popKey||"76198e6853543414f303dc1d08494f1a")},
    {id:"ad-below-banner",name:"顶部 Banner 下方",position:"below-banner",enabled:legacy?.bannerEnabled??false,code:code(legacy?.bannerKey||"f89bcc74fe7a78263585881134ab0384")},
    {id:"ad-before-dating",name:"交友模块上方",position:"before-dating",enabled:false,code:""},{id:"ad-after-dating",name:"交友模块下方",position:"after-dating",enabled:false,code:""},
    {id:"ad-bottom-floating",name:"底部悬浮",position:"bottom-floating",enabled:legacy?.bottomEnabled??false,code:code(legacy?.bottomKey||"1cb496259d07772e126693460c951e72")},
  ];}
  db.site.popup.image ||= db.site.bannerImage;
  db.site.popup.link ||= "";
  });
  cachedDb = db;
  return db;
}
function persistDb() {
  incrementalStore?.checkpoint();
}
function updateDb(mutator: (db: Database) => void) {
  readDb();
  incrementalStore!.mutate(mutator);
}

const keepDatedKeys=(value:Record<string,unknown>|undefined,days:number)=>{
  if(!value)return;
  const cutoff=new Date(`${beijingNow().day}T00:00:00Z`);cutoff.setUTCDate(cutoff.getUTCDate()-days+1);const minimum=cutoff.toISOString().slice(0,10);
  for(const key of Object.keys(value))if(/^\d{4}-\d{2}-\d{2}$/.test(key)&&key<minimum)delete value[key];
};
function maintainAnalyticsRetention() {
  updateDb(db=>{
    keepDatedKeys(db.analytics?.iconHourly,14);
    keepDatedKeys(db.traffic?.hourly,30);
    keepDatedKeys(db.traffic?.channelHourly,30);
    keepDatedKeys(db.traffic?.environmentDaily,30);
    keepDatedKeys(db.traffic?.rawIpDaily,90);
    keepDatedKeys(db.analytics?.iconDaily,180);
    keepDatedKeys(db.analytics?.elementDaily,180);
    keepDatedKeys(db.traffic?.referrerDaily,180);
    keepDatedKeys(db.traffic?.channelDaily,180);
    keepDatedKeys(db.searchAnalytics,180);
    keepDatedKeys(db.performance?.daily,180);
    keepDatedKeys(db.traffic?.daily,730);
    keepDatedKeys(db.analytics?.daily,730);
    keepDatedKeys(db.appPackageDaily,365);
    keepDatedKeys(db.adCenter?.daily,365);
    for(const channel of Object.values(db.channels||{}))keepDatedKeys(channel.daily,180);
  });
}
let maintenanceDay='';
function runStorageMaintenance(force=false) {
  const now=beijingNow();
  if(!force&&(now.hour!=='03'||maintenanceDay===now.day))return;
  maintainAnalyticsRetention();
  const before=incrementalStore!.stats();
  const compacted=force||before.overrides>=250_000||before.overrideBytes>=64*1024*1024?incrementalStore!.compact():undefined;
  maintenanceDay=now.day;
  console.log('Navigation storage maintenance complete',{day:now.day,before,...compacted});
}
process.once("SIGTERM", () => { persistDb(); process.exit(0); });
process.once("SIGINT", () => { persistDb(); process.exit(0); });

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(express.json({ limit: "2mb" }));
const assetDir = path.resolve(path.dirname(dataFile), "assets");
fs.mkdirSync(assetDir, { recursive: true });
const publishedDir = path.resolve(path.dirname(dataFile), "published-site");
fs.mkdirSync(publishedDir, { recursive: true });
const imageUpload = multer({
  dest: assetDir,
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, done) =>
    done(null, ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4"].includes(file.mimetype)),
});
const assetKey = createHash("sha256")
  .update(process.env.ASSET_ENCRYPTION_KEY || process.env.JWT_SECRET || "navigation-development-secret")
  .digest();
// Must remain stable across container restarts because encrypted responses can
// be cached by the CDN and browsers for a long time.
const clientAssetKey = createHash("sha256").update(assetKey).update("5k-client-assets-v1").digest();
const encryptedImageMagic = Buffer.from("5KIM");
const mimeCodes: Record<string, number> = { "image/jpeg": 1, "image/png": 2, "image/webp": 3, "image/gif": 4, "video/mp4": 5 };
const codeMimes: Record<number, string> = { 1: "image/jpeg", 2: "image/png", 3: "image/webp", 4: "image/gif", 5: "video/mp4" };
function encryptImage(bytes: Buffer, mime: string) {
  return encryptImageWithKey(bytes, mime, assetKey);
}
async function optimizeUploadedImage(bytes: Buffer, mime: string, purpose: string) {
  if (mime === "video/mp4") return { bytes, mime };
  const animated = mime === "image/gif";
  let image = sharp(bytes, { animated, limitInputPixels: 80_000_000 }).rotate();
  if (purpose === "profile") image = image.resize(600, 800, { fit: "cover", position: "attention" });
  else if (purpose === "icon") image = image.resize(256, 256, { fit: "cover", position: "attention" });
  else image = image.resize(1600, 1600, { fit: "inside", withoutEnlargement: true });
  if (animated) return { bytes: await image.gif({ effort: 3 }).toBuffer(), mime: "image/gif" };
  return { bytes: await image.webp({ quality: purpose === "icon" ? 80 : 84, effort: 4 }).toBuffer(), mime: "image/webp" };
}
function encryptImageWithKey(bytes: Buffer, mime: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([encryptedImageMagic, Buffer.from([mimeCodes[mime] || 1]), iv, cipher.getAuthTag(), encrypted]);
}
function decryptImage(bytes: Buffer) {
  if (bytes.length < 33 || !bytes.subarray(0, 4).equals(encryptedImageMagic)) throw new Error("invalid encrypted image");
  const decipher = createDecipheriv("aes-256-gcm", assetKey, bytes.subarray(5, 17));
  decipher.setAuthTag(bytes.subarray(17, 33));
  return { mime: codeMimes[bytes[4]] || "application/octet-stream", data: Buffer.concat([decipher.update(bytes.subarray(33)), decipher.final()]) };
}
function migratePlainAssets() {
  ensureDb();
  const extensionMimes: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };
  const replacements: Array<[string, string]> = [];
  const migrated: string[] = [];
  for (const oldName of fs.readdirSync(assetDir)) {
    const mime = extensionMimes[path.extname(oldName).toLowerCase()];
    if (!mime) continue;
    const oldPath = path.join(assetDir, oldName);
    if (!fs.statSync(oldPath).isFile()) continue;
    const newName = `${oldName}.enc`;
    const newPath = path.join(assetDir, newName);
    if (!fs.existsSync(newPath)) fs.writeFileSync(newPath, encryptImage(fs.readFileSync(oldPath), mime));
    replacements.push([oldName, newName]);
    migrated.push(oldPath);
  }
  if (!replacements.length) return;
  updateDb(db => {
    const replace = (node: any) => {
      for (const key of Object.keys(node)) {
        const value = node[key];
        if (typeof value === "string") {
          let next = value;
          for (const [oldName, newName] of replacements) next = next.split(oldName).join(newName);
          if (next !== value) node[key] = next;
        } else if (value && typeof value === "object") replace(value);
      }
    };
    replace(db);
  });
  for (const oldPath of migrated) fs.unlinkSync(oldPath);
  console.log(`Encrypted ${migrated.length} legacy image assets`);
}
migratePlainAssets();
function backfillAssetSizes() {
  let changed = false;
  updateDb(db => { for (const category of db.categories || []) {
    for (const link of category.links) {
      const actualSize = localAssetSize(link.image);
      if (actualSize !== undefined && link.imageSize !== actualSize) {
        link.imageSize = actualSize;
        changed = true;
      }
    }
  } });
  if (!changed) return;
  console.log("Backfilled encrypted asset sizes in database");
}
backfillAssetSizes();
async function optimizeOversizedNavigationIcons() {
  const sourceDb = readDb();
  const optimizedBySource = new Map<string, { image: string; imageSize: number }>();
  const updates = new Map<string, { image: string; imageSize: number }>();
  for (const category of sourceDb.categories || []) for (const link of category.links) {
    const match = link.image.match(/^\/api\/v1\/assets\/([a-z0-9._-]+\.enc)(?:\?[^#]*)?$/i);
    if (!match || (link.imageSize || localAssetSize(link.image) || 0) <= 96 * 1024) continue;
    const sourceName = match[1];
    let optimized = optimizedBySource.get(sourceName);
    try {
      if (!optimized) {
        const sourcePath = path.join(assetDir, sourceName);
        const decrypted = decryptImage(fs.readFileSync(sourcePath));
        if (!decrypted.mime.startsWith("image/")) continue;
        const thumbnailName = `thumb-v1-${createHash("sha256").update(sourceName).digest("hex").slice(0, 20)}.enc`;
        const thumbnailPath = path.join(assetDir, thumbnailName);
        if (!fs.existsSync(thumbnailPath)) {
          const thumbnail = await sharp(decrypted.data, { animated: false, limitInputPixels: 80_000_000 })
            .rotate()
            .resize(256, 256, { fit: "cover", position: "attention", withoutEnlargement: false })
            .webp({ quality: 78, effort: 4 })
            .toBuffer();
          fs.writeFileSync(thumbnailPath, encryptImage(thumbnail, "image/webp"));
        }
        optimized = { image: `/api/v1/assets/${thumbnailName}`, imageSize: fs.statSync(thumbnailPath).size };
        optimizedBySource.set(sourceName, optimized);
      }
      updates.set(link.id, optimized);
    } catch (error) {
      console.error(`Navigation icon optimization failed for ${sourceName}`, error);
    }
  }
  if (!updates.size) return;
  updateDb(db => {
    for (const category of db.categories || []) for (const link of category.links) {
      const update = updates.get(link.id);
      if (update) Object.assign(link, update);
    }
  });
  publishSiteContent();
  console.log(`Optimized ${updates.size} oversized navigation icons (${optimizedBySource.size} source files)`);
}
function publishSiteContent() {
  const db = readDb();
  const version = Date.now().toString(36);
  const content = buildSmartPublishedContent(db, version);
  const staticAssetDir = path.join(publishedDir, "assets");
  fs.mkdirSync(staticAssetDir, { recursive: true });
  const publishedAssets = new Map<string, string>();
  const staticAsset = (value: string) => {
    const match = value.match(/^\/api\/v1\/assets\/([a-z0-9._-]+\.enc)(?:\?[^#]*)?$/i);
    if (!match) return value;
    const sourceName = match[1];
    const cached = publishedAssets.get(sourceName);
    if (cached) return cached;
    try {
      const decrypted = decryptImage(fs.readFileSync(path.join(assetDir, sourceName)));
      const extension: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4" };
      const suffix = extension[decrypted.mime] || "bin";
      const isImage = decrypted.mime.startsWith("image/");
      const publishedData = isImage
        ? Buffer.from(decrypted.data.map(byte => byte ^ 0x88))
        : decrypted.data;
      const filename = `${createHash("sha256").update(publishedData).digest("hex").slice(0, 32)}.${suffix}${isImage ? ".xor" : ""}`;
      const output = path.join(staticAssetDir, filename);
      if (!fs.existsSync(output)) fs.writeFileSync(output, publishedData);
      const url = `/site-data/assets/${filename}`;
      publishedAssets.set(sourceName, url);
      return url;
    } catch (error) {
      console.error(`Static asset publication failed for ${sourceName}`, error);
      return value;
    }
  };
  const staticize = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (typeof value === "string") (node as Record<string, unknown>)[key] = staticAsset(value);
      else staticize(value);
    }
  };
  staticize(content);
  const versionName = `content-${version}.json`;
  const versionTemporary = path.join(publishedDir, `${versionName}.tmp`);
  fs.writeFileSync(versionTemporary, JSON.stringify(content));
  fs.renameSync(versionTemporary, path.join(publishedDir, versionName));
  const currentTemporary = path.join(publishedDir, "current.json.tmp");
  fs.writeFileSync(currentTemporary, JSON.stringify(content));
  fs.renameSync(currentTemporary, path.join(publishedDir, "current.json"));
  const manifestTemporary = path.join(publishedDir, "version.json.tmp");
  fs.writeFileSync(manifestTemporary, JSON.stringify({ version, content: `/site-data/${versionName}`, publishedAt: new Date().toISOString() }));
  fs.renameSync(manifestTemporary, path.join(publishedDir, "version.json"));
  return { version, content: `/site-data/${versionName}`, staticAssets: publishedAssets.size };
}

type RankedMetric = { impressions:number; clicks:number };
const SMART_RECOMMENDED_SIZE = 25;
// Public navigation is a versioned static snapshot.  The admin publish action
// refreshes it immediately; this timer is only a safety net for missed pushes.
const SMART_REPUBLISH_INTERVAL = 10 * 60 * 1000;

function recentDays(count:number) {
  const current = beijingNow().day;
  return Array.from({length:count},(_,index)=>{
    const date=new Date(`${current}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate()-index);
    return date.toISOString().slice(0,10);
  });
}

function stableExploration(id:string) {
  const bucket=Math.floor(Date.now()/SMART_REPUBLISH_INTERVAL);
  const value=createHash("sha256").update(`${bucket}|${id}|smart-rank-v1`).digest().readUInt32BE(0);
  return value/0xffffffff;
}

function smartScore(metric:RankedMetric,totalImpressions:number,priorCtr:number,createdAt?:string,identity="") {
  const priorWeight=100;
  const smoothed=(metric.clicks+priorCtr*priorWeight)/(metric.impressions+priorWeight);
  const exploration=0.12*Math.sqrt(Math.log(totalImpressions+2)/(metric.impressions+20));
  const age=createdAt?Date.now()-Date.parse(createdAt):Number.POSITIVE_INFINITY;
  const freshBonus=age>=0&&age<48*60*60*1000?0.08*(1-age/(48*60*60*1000)):0;
  return smoothed+exploration+freshBonus+stableExploration(`${identity}:${metric.impressions}:${metric.clicks}:${createdAt||""}`)*0.012;
}

function buildSmartPublishedContent(db:Database,version:string) {
  const days=new Set(recentDays(7)),analytics=db.analytics!;
  const recommendedIndex=(db.categories||[]).findIndex(category=>category.name==="站长推荐");
  const candidates=new Map<string,NonNullable<Database["categories"]>[number]["links"][number]>();
  const candidateNames=new Set<string>();
  for(const [index,category] of (db.categories||[]).entries()){
    if(index===recommendedIndex||category.name==="站长推荐")continue;
    for(const link of category.links){
      const nameKey=link.name.trim().toLocaleLowerCase("zh-CN").replace(/\s+/g,"");
      if(link.enabled===false||candidates.has(link.id)||candidateNames.has(nameKey))continue;
      candidates.set(link.id,link);
      candidateNames.add(nameKey);
    }
  }
  const iconMetrics=new Map<string,RankedMetric>();let iconImpressions=0,iconClicks=0;
  for(const day of days)for(const [id,value] of Object.entries(analytics.iconDaily[day]||{})){
    const metric=iconMetrics.get(id)||{impressions:0,clicks:0};metric.impressions+=value.impressions;metric.clicks+=value.clicks;iconMetrics.set(id,metric);iconImpressions+=value.impressions;iconClicks+=value.clicks;
  }
  const iconPrior=iconImpressions?iconClicks/iconImpressions:0.02;
  const creativeCreated=(id:string)=>{const creativeId=id.startsWith("ad-")?id.slice(3):"";const creative=db.adCenter?.creatives.find(item=>item.id===creativeId);const product=creative&&db.adCenter?.products.find(item=>item.id===creative.productId);return product?.createdAt||creative?.createdAt;};
  const recommended=[...candidates.values()].map(link=>({link,score:smartScore(iconMetrics.get(link.id)||{impressions:0,clicks:0},iconImpressions,iconPrior,creativeCreated(link.id),link.id)})).sort((a,b)=>b.score-a.score).slice(0,SMART_RECOMMENDED_SIZE).map(item=>item.link);
  // Ads and editorial links are baked into the static snapshot.  The public
  // page must never depend on the advertising SDK or a live serving request.
  const categories=(db.categories||[]).filter(category=>category.name!=="站长推荐").map(category=>({...category,links:category.links.filter(link=>link.enabled!==false)}));
  categories.unshift({id:"reference-2",name:"站长推荐",links:recommended});

  const bannerMetrics=new Map<string,RankedMetric>();let bannerImpressions=0,bannerClicks=0;
  for(const day of days)for(const [id,value] of Object.entries(analytics.elementDaily[day]?.banner||{})){
    const metric=bannerMetrics.get(id)||{impressions:0,clicks:0};metric.impressions+=value.impressions;metric.clicks+=value.clicks;bannerMetrics.set(id,metric);bannerImpressions+=value.impressions;bannerClicks+=value.clicks;
  }
  const bannerPrior=bannerImpressions?bannerClicks/bannerImpressions:0.015;
  const banners=[...(db.site.banners||[])].filter(item=>item.enabled!==false).sort((a,b)=>smartScore(bannerMetrics.get(b.id)||{impressions:0,clicks:0},bannerImpressions,bannerPrior,creativeCreated(b.id),b.id)-smartScore(bannerMetrics.get(a.id)||{impressions:0,clicks:0},bannerImpressions,bannerPrior,creativeCreated(a.id),a.id));
  const popups=(db.site.popups||[]).filter(item=>item.enabled!==false);
  const floatingAds=(db.site.floatingAds||[]).filter(item=>item.enabled!==false);
  return {...db.site,banners,popups,floatingAds,categories,profiles:db.profiles,version,smartRecommendation:{algorithm:"static-snapshot-v2",windowDays:7,generatedAt:new Date().toISOString(),candidateCount:candidates.size,recommendedCount:recommended.length}};
}
publishSiteContent();
if(process.env.NAVIGATION_BACKGROUND_JOBS!=='false'){
  void optimizeOversizedNavigationIcons().catch(error => console.error("Navigation icon optimization failed", error));
  setInterval(()=>{void syncAndPublishNavigation().catch(error=>console.error("Navigation catalog refresh failed",error));},SMART_REPUBLISH_INTERVAL).unref();
}
app.use("/api/v1/static-site", express.static(publishedDir, {
  etag: true,
  setHeaders: (res, filePath) => {
    if (/content-[a-z0-9]+\.json$/i.test(filePath) || /[\\/]assets[\\/][a-f0-9]{32}\.(?:jpg|png|webp|gif)(?:\.xor)?$/i.test(filePath) || /[\\/]assets[\\/][a-f0-9]{32}\.mp4$/i.test(filePath)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    else res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  },
}));
app.get("/api/v1/assets/client-key", (_req, res) => {
  res.set("Cache-Control", "public, max-age=2592000, immutable");
  return res.json({ data: { key: clientAssetKey.toString("base64") } });
});
app.get("/api/v1/assets/:name", (req, res) => {
  const name = path.basename(req.params.name);
  if (name !== req.params.name || !name.endsWith(".enc")) return res.sendStatus(404);
  try {
    const image = decryptImage(fs.readFileSync(path.join(assetDir, name)));
    const encrypted = encryptImageWithKey(image.data, image.mime, clientAssetKey);
    // The URL contains a client cache generation (`?v=...`).  The client-side
    // ciphertext is safe to cache for that generation and avoids paying the
    // cross-server decrypt/re-encrypt cost every time an icon enters view.
    res.set({ "Content-Type": "application/octet-stream", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
    return res.send(encrypted);
  } catch {
    return res.sendStatus(404);
  }
});
// Persist a host-independent URL. Both public and admin domains expose /api,
// so domain/CDN/path changes can never leak into stored navigation records.
const publicAssetUrl = (_req: express.Request, name: string) =>
  `/api/v1/assets/${encodeURIComponent(name)}`;
const jwtSecret = process.env.JWT_SECRET || "navigation-development-secret";
const adminSessionTtl = "30d";
type AdminRequest = express.Request & { admin?: { id: string }; agent?: { id: string; channelCode: string } };
const authenticateAdmin: express.RequestHandler = (req: AdminRequest, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token)
    return res.status(401).json({ error: { message: "请先登录导航后台" } });
  try {
    const payload = jwt.verify(token, jwtSecret) as { id: string; role?: string; exp?: number };
    const admin = readDb().admins?.find(
      (item) => item.id === payload.id && item.status === "active",
    );
    if (!admin) throw new Error("disabled");
    req.admin = { id: admin.id };
    // Keep an actively used admin session alive. The browser dashboard polls
    // regularly, so a fresh token is returned before the current one expires;
    // abandoned sessions still expire normally.
    const secondsRemaining = (payload.exp || 0) - Math.floor(Date.now() / 1000);
    if (secondsRemaining < 7 * 24 * 60 * 60) {
      res.setHeader("X-Navigation-Admin-Token", jwt.sign({ id: admin.id, role: payload.role || "admin" }, jwtSecret, { expiresIn: adminSessionTtl }));
    }
    next();
  } catch {
    return res.status(401).json({ error: { message: "登录已过期" } });
  }
};
const authenticateAdCenterIntegration: express.RequestHandler = (req, res, next) => {
  const expected = process.env.AD_CENTER_INTEGRATION_KEY || "";
  if (!expected || req.headers["x-integration-key"] !== expected)
    return res.status(401).json({ error: { message: "广告中心联动凭证无效" } });
  next();
};

function clientIp(req: express.Request) {
  const cloudflare = String(req.headers["cf-connecting-ip"] || "").trim();
  if (cloudflare) return cloudflare;
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",").map((item) => item.trim()).filter(Boolean);
  if (forwarded.length) return forwarded[0];
  return String(req.headers["x-real-ip"] || req.socket.remoteAddress || req.ip || "unknown");
}

function rateLimit(limit: number, windowMs: number): express.RequestHandler {
  // Each route has its own budget: impressions must not exhaust performance/login limits.
  const attempts = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of attempts) if (record.resetAt <= now) attempts.delete(key);
  }, windowMs).unref();
  return (req, res, next) => {
    const key = clientIp(req);
    const now = Date.now();
    let record = attempts.get(key);
    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
      attempts.set(key, record);
    }
    record.count += 1;
    if (record.count > limit) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((record.resetAt - now) / 1000))));
      return res.status(429).json({ error: { message: "请求过于频繁，请稍后重试" } });
    }
    next();
  };
}

app.get("/health", (_req, res) =>
  res.json({ status: "ok", service: "5k-navigation-api", storage: { engine: "sqlite", lastCommit: incrementalStore?.lastCommit }, analyticsV2: { enabled:analyticsV2Settings.enabled,dualWrite:analyticsV2Settings.dualWrite,...analyticsV2Database?.status() } }),
);
const analyticsV2EventSchema=z.object({
  id:z.string().uuid(),occurredAt:z.string().datetime(),
  eventType:z.enum(['page_view','category_view','content_impression','content_click','search','landing_view','download_click','download_start','app_install','app_launch','load_error']),
  visitorId:z.string().min(8).max(100).optional(),sessionId:z.string().min(8).max(100).optional(),navChannelCode:z.string().max(30).optional(),firstNavChannelCode:z.string().max(30).optional(),adChannelCode:z.string().max(30).optional(),
  contentType:z.string().max(40).optional(),contentId:z.string().max(100).optional(),categoryId:z.string().max(100).optional(),placementId:z.string().max(100).optional(),productId:z.string().max(100).optional(),
  searchKeyword:z.string().max(120).optional(),referrer:z.string().max(1000).optional(),pagePath:z.string().max(1000).optional(),deviceType:z.string().max(30).optional(),platform:z.string().max(30).optional(),metadata:z.record(z.string(),z.unknown()).optional(),
});
type AnalyticsV2Event=z.infer<typeof analyticsV2EventSchema>;
function mirrorLegacyAnalytics(host:string,events:AnalyticsV2Event[]) {
  if(!analyticsV2Settings.dualWrite||!analyticsV2Ingestion||events.length===0)return;
  try{analyticsV2Ingestion.ingest(host,events);}catch(error){console.error('Analytics V2 legacy mirror failed',error);}
}
app.get('/api/v2/analytics/context',rateLimit(120,60_000),(req,res)=>{
  if(!analyticsV2Attribution)return res.status(503).json({error:{message:'统计 V2 尚未启用'}});
  const site=analyticsV2Attribution.resolveSite(req.hostname) as {id:string;code:string;domain:string}|undefined;
  if(!site)return res.status(404).json({error:{message:'站点尚未登记'}});
  const channel=analyticsV2Attribution.resolveNavChannel(req.query.cid||req.query.channel) as {id:string;code:string;attribution_days:number}|undefined;
  return res.json({data:{siteId:site.id,siteCode:site.code,domain:site.domain,navChannelId:channel?.id,navChannelCode:channel?.code,attributionDays:channel?.attribution_days||30}});
});
app.post('/api/v2/events/batch',rateLimit(300,60_000),(req,res)=>{
  if(!analyticsV2Settings.dualWrite||!analyticsV2Ingestion)return res.status(503).json({error:{message:'统计 V2 双写尚未启用'}});
  const input=z.object({events:z.array(analyticsV2EventSchema).min(1).max(50)}).safeParse(req.body);
  if(!input.success)return res.status(400).json({error:{message:'事件批次格式错误'}});
  const eventHost=String(req.headers['x-navigation-site']||req.hostname).trim().toLowerCase();
  const result=analyticsV2Ingestion.ingest(eventHost,input.data.events,clientIp(req));
  return res.status(result.accepted.length?202:400).json({data:result});
});
app.get("/api/v1/admin/storage-status",authenticateAdmin,(_req,res)=>res.json({data:{...incrementalStore!.stats(),lastCommit:incrementalStore!.lastCommit,maintenanceDay}}));
app.post("/api/v1/admin/storage-maintenance",authenticateAdmin,(_req,res)=>{runStorageMaintenance(true);return res.json({data:{maintained:true,day:maintenanceDay,...incrementalStore!.stats()}});});
let navigationPresentationCache: Database["categories"] | undefined;
let navigationPresentationExpiresAt = 0;
let navigationPresentationRefresh: Promise<void> | undefined;
function buildNavigationPresentation(db: Database, recommendationByLink: Map<string, boolean>) {
  const base = process.env.AD_CENTER_INTERNAL_URL || "", key = process.env.AD_CENTER_INTEGRATION_KEY || "";
  const now = new Date();
  const days = new Set(Array.from({length:7},(_,offset)=>beijingNow(new Date(now.getTime()-offset*86400000)).day));
  const categories = (db.categories || []).map((category) => {
    const metrics = category.links.map((link) => {
      const uniqueImpressions = new Set<string>(), uniqueClicks = new Set<string>();
      for (const [day, records] of Object.entries(db.analytics?.iconDaily || {})) {
        if (!days.has(day) || !records[link.id]) continue;
        records[link.id].uniqueImpressions.forEach((id)=>uniqueImpressions.add(id));
        records[link.id].uniqueClicks.forEach((id)=>uniqueClicks.add(id));
      }
      return {id:link.id,uniqueImpressions:uniqueImpressions.size,uniqueClicks:uniqueClicks.size,adjustedCtr:(uniqueClicks.size+3)/(uniqueImpressions.size+30)};
    });
    const eligible=metrics.filter((item)=>item.uniqueImpressions>=100&&item.uniqueClicks>=5);
    const maxClicks=Math.max(1,...eligible.map((item)=>item.uniqueClicks)),maxCtr=Math.max(0.0001,...eligible.map((item)=>item.adjustedCtr));
    const hotIds=new Set(eligible.sort((a,b)=>(.7*b.uniqueClicks/maxClicks+.3*b.adjustedCtr/maxCtr)-(.7*a.uniqueClicks/maxClicks+.3*a.adjustedCtr/maxCtr)).slice(0,Math.min(3,Math.ceil(category.links.length*.2))).map((item)=>item.id));
    return {...category,links:category.links.map((link)=>{
      const recommended=recommendationByLink.has(link.id)?recommendationByLink.get(link.id)!:Boolean(link.recommended||(link.recommendedUntil&&Date.parse(link.recommendedUntil)>Date.now()));
      return {...link,recommended,hot:!recommended&&hotIds.has(link.id)};
    })};
  });
  navigationPresentationCache=categories;
  navigationPresentationExpiresAt=Date.now()+3*60*60*1000;
  return categories;
}
function refreshNavigationPresentation(db: Database) {
  const base = process.env.AD_CENTER_INTERNAL_URL || "", key = process.env.AD_CENTER_INTEGRATION_KEY || "";
  if (!base || !key || navigationPresentationRefresh) return;
  navigationPresentationRefresh = (async () => {
    try {
      const response = await fetch(`${base.replace(/\/$/, "")}/v1/integrations/navigation/catalog?type=icon`, {headers:{"x-integration-key":key},signal:AbortSignal.timeout(3000)});
      const payload = await response.json();
      if (!response.ok) return;
      const recommendationByLink = new Map<string, boolean>();
      for (const item of payload.data?.creatives || []) recommendationByLink.set(`ad-${item.id}`, Boolean(item.recommended));
      buildNavigationPresentation(readDb(), recommendationByLink);
    } catch { /* The local recommendation state remains immediately available. */ }
    finally { navigationPresentationRefresh = undefined; }
  })();
}
function navigationPresentation(db: Database) {
  if (!navigationPresentationCache || navigationPresentationExpiresAt <= Date.now()) {
    buildNavigationPresentation(db, new Map());
    refreshNavigationPresentation(db);
  }
  return navigationPresentationCache!;
}
app.get("/api/v1/site", (_req, res) => {
  const db = readDb();
  res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=86400");
  res.json({ data: { ...db.site, categories: navigationPresentation(db), profiles: db.profiles } });
});

const appPackageSchema=z.object({
  key:z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,38}$/),name:z.string().trim().min(1).max(40),
  androidPackage:z.string().trim().regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){1,8}$/i),
  iosIdentifier:z.string().trim().regex(/^[a-z0-9.-]{3,120}$/i),icon:z.string().trim().max(1000),
  navigationUrl:z.string().url(),landingOrigin:z.string().trim().url().optional().or(z.literal("")),apkUrl:z.string().trim().max(1000),status:z.enum(["active","disabled"])
});
const validAppChannel=(db:Database,value:unknown)=>{const channel=String(value||"natural").trim().toUpperCase();return channel==="NATURAL"||db.agents!.some(item=>item.status==="active"&&item.channelCode===channel)?channel:"NATURAL";};
const appAttributionKey=(req:express.Request,packageKey:string)=>createHash("sha256").update(`${clientIp(req)}|${packageKey}|app-download`).digest("hex").slice(0,32);
const attributedAppChannel=(db:Database,req:express.Request,packageKey:string,requested:unknown)=>{const direct=validAppChannel(db,requested);if(direct!=="NATURAL")return direct;const record=db.appDownloadAttribution?.[appAttributionKey(req,packageKey)];return record&&Date.now()-Date.parse(record.downloadedAt)<7*86400000?record.channel:"NATURAL";};
const appOrigin=(req:express.Request)=>`${req.protocol}://${req.get("host")}`;
const appPublicOrigin=()=>String(process.env.APP_PUBLIC_ORIGIN||"https://daohang1.wflhc.cn").replace(/\/+$/g,"");
const webClipIconCache=new Map<string,string>();
async function webClipIconData(item:NonNullable<Database["appPackages"]>[number]){
  const source=item.key==="91mf"?`local:91mf:${item.configVersion}`:item.icon;
  if(!source)return "";
  const cached=webClipIconCache.get(source);if(cached)return cached;
  try{
    let bytes:Buffer;
    if(item.key==="91mf")bytes=fs.readFileSync(path.resolve("assets/91mf-icon.png"));
    else{const response=await fetch(source,{signal:AbortSignal.timeout(6_000)});if(!response.ok)return "";bytes=Buffer.from(await response.arrayBuffer());}
    const icon=await sharp(bytes).resize(180,180,{fit:"cover"}).png({compressionLevel:9}).toBuffer();
    const encoded=icon.toString("base64");webClipIconCache.set(source,encoded);return encoded;
  }catch{return "";}
}
const packagePublic=(req:express.Request,item:NonNullable<Database["appPackages"]>[number])=>({
  ...item,landingUrl:item.landingOrigin?item.landingOrigin.replace(/\/+$/g,""):`${appPublicOrigin()}/app/${item.key}`,
  configUrl:`${appPublicOrigin()}/api/v1/app-config/${item.key}/android.json`,
  androidDownloadUrl:`${appPublicOrigin()}/api/v1/app-download/${item.key}/android`,
  iosDownloadUrl:`${appPublicOrigin()}/api/v1/app-download/${item.key}/ios`
});
const recordPackageEvent=(packageKey:string,channel:string,event:"downloads"|"launches",req:express.Request,platform:string)=>updateDb(db=>{
  const day=beijingNow().day;db.appPackageDaily ||= {};db.appPackageDaily[day] ||= {};db.appPackageDaily[day][packageKey] ||= {};
  const channelPlatform=`${channel}:${platform}`,metric=db.appPackageDaily[day][packageKey][channelPlatform] ||= {downloads:0,launches:0,devices:[]};metric[event]+=1;
  const device=createHash("sha256").update(`${clientIp(req)}|${req.headers["user-agent"]||""}|${packageKey}`).digest("hex").slice(0,20);if(!metric.devices.includes(device))metric.devices.push(device);
  if(event==="launches"){
    metric.activeDevices ||= [];if(!metric.activeDevices.includes(device))metric.activeDevices.push(device);
    db.appDeviceFirstSeen ||= {};db.appDeviceFirstSeen[packageKey] ||= {};db.appDeviceFirstSeen[packageKey][channelPlatform] ||= {};
    db.appDeviceFirstSeen[packageKey][channelPlatform][device] ||= day;
    db.appInstallDevices ||= {};db.appInstallDevices[packageKey] ||= {};db.appInstallDevices[packageKey][channel] ||= [];
    if(!db.appInstallDevices[packageKey][channel].includes(device)){db.appInstallDevices[packageKey][channel].push(device);metric.installs=(metric.installs||0)+1;}
  }
});
const landingEventSchema=z.object({event:z.enum(["landing_view","button_click","app_launch"]),channel:z.string().trim().max(80).optional(),visitorId:z.string().trim().min(8).max(120),platform:z.string().trim().max(20).optional()});
app.post("/api/v1/app-events/:key",rateLimit(300,60_000),(req,res)=>{const input=landingEventSchema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"事件参数无效"}});const db=readDb(),item=db.appPackages!.find(value=>value.key===req.params.key&&value.status==="active");if(!item)return res.status(404).json({error:{message:"应用包不存在或已停用"}});const channel=validAppChannel(db,input.data.channel),platform=String(input.data.platform||"web").toLowerCase();if(input.data.event==="app_launch"){recordPackageEvent(item.key,channel,"launches",req,platform);return res.status(204).end();}const visitor=createHash("sha256").update(`${input.data.visitorId}|${item.key}|landing`).digest("hex").slice(0,20);updateDb(value=>{const day=beijingNow().day;value.appPackageDaily ||= {};value.appPackageDaily[day] ||= {};value.appPackageDaily[day][item.key] ||= {};const metric=value.appPackageDaily[day][item.key][`${channel}:${platform}`] ||= {downloads:0,launches:0,devices:[]};if(input.data.event==="landing_view"){metric.landingViews=(metric.landingViews||0)+1;metric.landingVisitors ||= [];if(!metric.landingVisitors.includes(visitor))metric.landingVisitors.push(visitor);}else{metric.buttonClicks=(metric.buttonClicks||0)+1;metric.buttonVisitors ||= [];if(!metric.buttonVisitors.includes(visitor))metric.buttonVisitors.push(visitor);}});return res.status(204).end();});
app.get("/api/v1/app-config/:key/android.json",rateLimit(120,60_000),(req,res)=>{const db=readDb(),item=db.appPackages!.find(value=>value.key===req.params.key&&value.status==="active");if(!item)return res.status(404).json({error:{message:"应用包不存在或已停用"}});const channel=attributedAppChannel(db,req,item.key,req.query.channel);res.set("Cache-Control","no-store");return res.json({data:{packageId:item.id,packageKey:item.key,name:item.name,androidPackage:item.androidPackage,channel,navigationUrl:`${appPublicOrigin()}/api/v1/app-launch/${item.key}?channel=${encodeURIComponent(channel)}&platform=android`,configVersion:item.configVersion,enabled:true}});});
app.get("/api/v1/app-launch/:key",rateLimit(300,60_000),(req,res)=>{const db=readDb(),item=db.appPackages!.find(value=>value.key===req.params.key&&value.status==="active");if(!item)return res.status(404).send("应用包不存在或已停用");const channel=validAppChannel(db,req.query.channel),platform=String(req.query.platform||"web").slice(0,20);recordPackageEvent(item.key,channel,"launches",req,platform);const target=new URL(item.navigationUrl);if(channel!=="NATURAL")target.searchParams.set("channel",channel);target.searchParams.set("app_package",item.key);return res.redirect(302,target.toString());});
app.get("/api/v1/app-download/:key/:platform",rateLimit(120,60_000),async(req,res)=>{const db=readDb(),item=db.appPackages!.find(value=>value.key===req.params.key&&value.status==="active");if(!item)return res.status(404).send("应用包不存在或已停用");const platform=String(req.params.platform).toLowerCase(),channel=validAppChannel(db,req.query.channel);if(platform!=="android"&&platform!=="ios")return res.status(400).send("平台无效");recordPackageEvent(item.key,channel,"downloads",req,platform);const vid=String(req.query.vid||'').slice(0,100);if(analyticsV2Settings.dualWrite&&analyticsV2Ingestion&&vid.length>=8)analyticsV2Ingestion.ingest(req.hostname,[{id:randomUUID(),occurredAt:new Date().toISOString(),eventType:'download_start',visitorId:vid,navChannelCode:channel,contentType:'app_package',contentId:item.key,productId:item.key,platform}]);if(platform==="android"){if(channel!=="NATURAL")updateDb(value=>{value.appDownloadAttribution ||= {};value.appDownloadAttribution[appAttributionKey(req,item.key)]={packageKey:item.key,channel,downloadedAt:new Date().toISOString()};});if(!item.apkUrl)return res.status(404).send("APK 尚未生成");return res.redirect(302,item.apkUrl);}const escape=(value:string)=>value.replace(/[<>&'\"]/g,char=>({"<":"&lt;",">":"&gt;","&":"&amp;","'":"&apos;",'"':"&quot;"}[char]!));const launch=`${appPublicOrigin()}/?channel=${encodeURIComponent(channel)}&app_package=${encodeURIComponent(item.key)}&platform=ios&app_launch=1`;const icon=await webClipIconData(item);const iconPayload=icon?`<key>Icon</key><data>${icon}</data>`:"";const profile=`<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>PayloadContent</key><array><dict><key>FullScreen</key><true/><key>IsRemovable</key><true/>${iconPayload}<key>Label</key><string>${escape(item.name)}</string><key>PayloadDisplayName</key><string>${escape(item.name)}</string><key>PayloadIdentifier</key><string>${escape(item.iosIdentifier)}.webclip.fullscreen2.${channel.toLowerCase()}</string><key>PayloadType</key><string>com.apple.webClip.managed</string><key>PayloadUUID</key><string>${randomUUID().toUpperCase()}</string><key>PayloadVersion</key><integer>1</integer><key>Precomposed</key><true/><key>URL</key><string>${escape(launch)}</string></dict></array><key>PayloadDisplayName</key><string>${escape(item.name)}</string><key>PayloadIdentifier</key><string>${escape(item.iosIdentifier)}.profile.fullscreen2.${channel.toLowerCase()}</string><key>PayloadOrganization</key><string>${escape(item.name)}</string><key>PayloadRemovalDisallowed</key><false/><key>PayloadType</key><string>Configuration</string><key>PayloadUUID</key><string>${randomUUID().toUpperCase()}</string><key>PayloadVersion</key><integer>1</integer></dict></plist>`;res.set({"Content-Type":"application/x-apple-aspen-config","Content-Disposition":`attachment; filename="${item.key}-${channel.toLowerCase()}-fullscreen2.mobileconfig"`,"Cache-Control":"no-store"});return res.send(profile);});

app.post("/api/v1/admin/auth/captcha", rateLimit(30, 60_000), (_req, res) => {
  res.set({ "Cache-Control": "no-store, no-cache, must-revalidate, private", Pragma: "no-cache", Expires: "0" });
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const code = Array.from({ length: 4 }, () => alphabet[randomBytes(1)[0] % alphabet.length]).join("");
  const token = jwt.sign({ type: "captcha", answer: createHash("sha256").update(`${code}|${jwtSecret}`).digest("hex") }, jwtSecret, { expiresIn: "5m" });
  const noise = Array.from({ length: 6 }, (_, index) => `<line x1="${index * 24}" y1="${randomBytes(1)[0] % 48}" x2="${index * 24 + 35}" y2="${randomBytes(1)[0] % 48}" stroke="#${["e91e63","596275","7c3aed"][index % 3]}" opacity=".45"/>`).join("");
  const letters = [...code].map((letter, index) => `<text x="${20 + index * 32}" y="37" transform="rotate(${(randomBytes(1)[0] % 17) - 8} ${20 + index * 32} 37)" fill="#f4f4f5" font-size="28" font-weight="700" font-family="Arial">${letter}</text>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="52" viewBox="0 0 150 52"><rect width="150" height="52" rx="8" fill="#20232b"/>${noise}${letters}</svg>`;
  return res.json({ data: { token, image: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` } });
});

app.post("/api/v1/admin/auth/login", rateLimit(10, 60_000), (req, res) => {
  const input = z
    .object({ account: z.string().trim().min(1), password: z.string().min(1), captchaToken: z.string().min(20), captchaCode: z.string().trim().length(4) })
    .safeParse(req.body);
  if (!input.success) {
    const fields = new Set(input.error.issues.map((issue) => String(issue.path[0] || "")));
    if (fields.has("account")) return res.status(400).json({ error: { message: "请输入账号", field: "account" } });
    if (fields.has("password")) return res.status(400).json({ error: { message: "请输入密码", field: "password" } });
    return res.status(400).json({ error: { message: "请输入4位验证码，或点击验证码图片刷新", field: "captchaCode" } });
  }
  try {
    const captcha = jwt.verify(input.data.captchaToken, jwtSecret) as { type: string; answer: string };
    const answer = createHash("sha256").update(`${input.data.captchaCode.toUpperCase()}|${jwtSecret}`).digest("hex");
    if (captcha.type !== "captcha" || captcha.answer !== answer) throw new Error("captcha");
  } catch { return res.status(400).json({ error: { message: "验证码错误或已过期，请重新输入", field: "captchaCode" } }); }
  const db = readDb();
  const admin = db.admins?.find((item) => item.account === input.data.account);
  if (!admin) {
    const agent = db.agents?.find((item) => item.account === input.data.account);
    if (!agent) return res.status(401).json({ error: { message: "账号不存在", field: "account" } });
    if (agent.status !== "active") return res.status(403).json({ error: { message: "账号已停用", field: "account" } });
    if (!bcrypt.compareSync(input.data.password, agent.passwordHash)) return res.status(401).json({ error: { message: "密码错误", field: "password" } });
    return res.json({ data: { token: jwt.sign({ id: agent.id, role: "agent" }, jwtSecret, { expiresIn: adminSessionTtl }), role: "agent", admin: { id: agent.id, account: agent.account, name: agent.name } } });
  }
  if (admin.status !== "active") return res.status(403).json({ error: { message: "账号已停用", field: "account" } });
  if (!bcrypt.compareSync(input.data.password, admin.passwordHash)) return res.status(401).json({ error: { message: "密码错误", field: "password" } });
  return res.json({
    data: {
      token: jwt.sign({ id: admin.id, role: "admin" }, jwtSecret, { expiresIn: adminSessionTtl }), role: "admin",
      admin: { id: admin.id, account: admin.account, name: admin.name },
    },
  });
});

app.post("/api/v1/admin/auth/sso", rateLimit(30, 60_000), (req, res) => {
  const input = z.object({ assertion: z.string().min(20) }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { message: "单点登录凭证无效" } });
  const integrationKey = process.env.AD_CENTER_INTEGRATION_KEY || "";
  if (!integrationKey) return res.status(503).json({ error: { message: "导航单点登录尚未配置" } });
  try {
    const assertion = jwt.verify(input.data.assertion, integrationKey, {
      issuer: "5k-ad-platform",
      audience: "5k-navigation-admin",
    }) as { sub?: string; type?: string };
    if (!assertion.sub || assertion.type !== "navigation-sso") throw new Error("invalid assertion");
    const admin = readDb().admins?.find((item) => item.status === "active");
    if (!admin) return res.status(403).json({ error: { message: "导航管理员账号不可用" } });
    return res.json({ data: {
      token: jwt.sign({ id: admin.id, role: "admin", source: "ad-sso", adAdminId: assertion.sub }, jwtSecret, { expiresIn: adminSessionTtl }),
      role: "admin",
      admin: { id: admin.id, account: admin.account, name: admin.name },
    } });
  } catch {
    return res.status(401).json({ error: { message: "广告后台登录已失效，请重新登录" } });
  }
});

const authenticateAgent: express.RequestHandler = (req: AdminRequest, res, next) => {
  try {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    const payload = jwt.verify(token || "", jwtSecret) as { id: string; role?: string };
    const agent = readDb().agents?.find((item) => item.id === payload.id && item.status === "active");
    if (!agent || payload.role !== "agent") throw new Error("invalid");
    req.agent = { id: agent.id, channelCode: agent.channelCode };
    next();
  } catch { return res.status(401).json({ error: { message: "代理登录已过期" } }); }
};

app.get("/api/v1/agent/dashboard", authenticateAgent, (req: AdminRequest, res) => {
  const db = readDb(), agent = db.agents!.find((item) => item.id === req.agent!.id)!, stats = db.channels![agent.channelCode] || { pv: 0, visitors: [], outboundClicks: 0, daily: {} };
  return res.json({ data: { agent: { name: agent.name, account: agent.account, channelCode: agent.channelCode }, promotionUrl: `${(process.env.NAVIGATION_PUBLIC_ORIGIN||"https://daohang.wflhc.cn").replace(/\/+$/g,"")}/?channel=${agent.channelCode}`, totals: { pv: stats.pv, uv: stats.visitors.length, outboundClicks: stats.outboundClicks, ctr: stats.pv ? Number((stats.outboundClicks / stats.pv * 100).toFixed(2)) : 0 }, daily: Object.entries(stats.daily).sort(([a],[b])=>b.localeCompare(a)).map(([day,item])=>({ day, pv:item.pv, uv:item.visitors.length, outboundClicks:item.outboundClicks })) } });
});

app.post("/api/v1/admin/agents", authenticateAdmin, (req, res) => {
  const input = z.object({ account:z.string().trim().min(3).max(40), password:z.string().min(8).max(100), name:z.string().trim().min(1).max(40) }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error:{ message:"代理资料格式错误，密码至少 8 位" } });
  const account=input.data.account.toLowerCase();
  const current=readDb();
  if(current.agents!.some(item=>item.account.toLowerCase()===account))return res.status(409).json({error:{message:"代理账号已存在，请更换账号"}});
  let created!: NonNullable<Database["agents"]>[number];
  updateDb((db)=>{let channelCode="";do{channelCode=`CH${randomBytes(4).toString("hex").toUpperCase()}`;}while(db.agents!.some(item=>item.channelCode===channelCode));created={ id:randomUUID(), account:input.data.account, passwordHash:bcrypt.hashSync(input.data.password,10), name:input.data.name, channelCode, status:"active", createdAt:new Date().toISOString() }; db.agents!.push(created); });
  return res.status(201).json({ data:{ ...created!, passwordHash:undefined } });
});

app.patch("/api/v1/admin/agents/:id/status", authenticateAdmin, (req,res)=>{
  const input=z.object({status:z.enum(["active","disabled"])}).safeParse(req.body); if(!input.success)return res.status(400).json({error:{message:"状态无效"}});
  updateDb((db)=>{const agent=db.agents!.find((item)=>item.id===req.params.id);if(agent)agent.status=input.data.status;}); return res.json({data:{updated:true}});
});

app.get("/api/v1/admin/app-packages",authenticateAdmin,(req,res)=>{
  const db=readDb(),allDaily=db.appPackageDaily||{},today=beijingNow().day;
  const addDays=(day:string,offset:number)=>{const value=new Date(`${day}T00:00:00Z`);value.setUTCDate(value.getUTCDate()+offset);return value.toISOString().slice(0,10);};
  const daily=Object.entries(allDaily).sort(([a],[b])=>b.localeCompare(a)).slice(0,30).map(([day,packages])=>{
    const enrichedPackages=Object.fromEntries(Object.entries(packages).map(([packageKey,channels])=>{
      const enrichedChannels=Object.fromEntries(Object.entries(channels).map(([channelPlatform,metric])=>{
        const active=new Set(metric.activeDevices||[]),firstSeen=db.appDeviceFirstSeen?.[packageKey]?.[channelPlatform]||{};
        const cohort=Object.entries(firstSeen).filter(([,firstDay])=>firstDay===day).map(([device])=>device);
        const retention=(offset:number)=>{const target=addDays(day,offset),eligible=target<=today,targetActive=new Set(allDaily[target]?.[packageKey]?.[channelPlatform]?.activeDevices||[]),users=eligible?cohort.filter(device=>targetActive.has(device)).length:0;return {users,rate:eligible&&cohort.length?Number((users/cohort.length*100).toFixed(2)):null};};
        const r1=retention(1),r3=retention(3),r7=retention(7);
        return [channelPlatform,{...metric,dau:active.size,newUsers:cohort.length,retention1Users:r1.users,retention1Rate:r1.rate,retention3Users:r3.users,retention3Rate:r3.rate,retention7Users:r7.users,retention7Rate:r7.rate}];
      }));
      return [packageKey,enrichedChannels];
    }));
    return {day,packages:enrichedPackages};
  });
  return res.json({data:{packages:db.appPackages!.map(item=>packagePublic(req,item)),channels:db.agents!.map(item=>({id:item.id,name:item.name,channelCode:item.channelCode,status:item.status})),daily}});
});
app.post("/api/v1/admin/app-packages",authenticateAdmin,(req,res)=>{const input=appPackageSchema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"应用包资料格式错误，请检查包标识、包名和导航链接"}});let created!:NonNullable<Database["appPackages"]>[number];try{updateDb(db=>{if(db.appPackages!.some(item=>item.key===input.data.key||item.androidPackage===input.data.androidPackage))throw new Error("duplicate");const now=new Date().toISOString();created={id:randomUUID(),...input.data,configVersion:1,createdAt:now,updatedAt:now};db.appPackages!.push(created);});}catch{return res.status(409).json({error:{message:"包 ID 或 Android 包名已经存在"}});}return res.status(201).json({data:packagePublic(req,created)});});
app.put("/api/v1/admin/app-packages/:id",authenticateAdmin,(req,res)=>{const input=appPackageSchema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"应用包资料格式错误，请检查包标识、包名和导航链接"}});let updated:NonNullable<Database["appPackages"]>[number]|undefined;try{updateDb(db=>{const item=db.appPackages!.find(value=>value.id===req.params.id);if(!item)throw new Error("missing");if(db.appPackages!.some(value=>value.id!==item.id&&(value.key===input.data.key||value.androidPackage===input.data.androidPackage)))throw new Error("duplicate");Object.assign(item,input.data,{configVersion:item.configVersion+1,updatedAt:new Date().toISOString()});updated=item;});}catch(error){return res.status(error instanceof Error&&error.message==="duplicate"?409:404).json({error:{message:error instanceof Error&&error.message==="duplicate"?"包 ID 或 Android 包名已经存在":"应用包不存在"}});}return res.json({data:packagePublic(req,updated!)});});
app.delete("/api/v1/admin/app-packages/:id",authenticateAdmin,(req,res)=>{let found=false;updateDb(db=>{found=db.appPackages!.some(item=>item.id===req.params.id);db.appPackages=db.appPackages!.filter(item=>item.id!==req.params.id);});if(!found)return res.status(404).json({error:{message:"应用包不存在"}});return res.json({data:{deleted:true}});});

app.use('/api/v1/admin/reporting',(req,res,next)=>{const started=performance.now();res.once('finish',()=>{const duration=performance.now()-started,threshold=Number(process.env.ANALYTICS_SLOW_QUERY_MS||500);if(duration>=threshold&&analyticsV2Database)try{analyticsV2Database.sql.prepare('INSERT INTO slow_queries(query_name,duration_ms,filter_json,created_at) VALUES(?,?,?,?)').run(req.path,duration,JSON.stringify(req.query).slice(0,2000),new Date().toISOString());}catch{/* Observability must never fail a request. */}});next();});
const reportFilterSchema=z.object({
  from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  siteId:z.string().max(100).optional(),channelId:z.string().max(100).optional(),platform:z.string().max(30).optional(),
  attribution:z.enum(['first','last']).default('last'),page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20),
}).refine(value=>value.from<=value.to,{message:'日期范围无效'});
app.get('/api/v1/admin/reporting/meta',authenticateAdmin,(_req,res)=>analyticsV2Reporting?res.json({data:analyticsV2Reporting.meta()}):res.status(503).json({error:{message:'统计 V2 尚未启用'}}));
app.get('/api/v1/admin/reporting/overview',authenticateAdmin,(req,res)=>{const input=reportFilterSchema.safeParse(req.query);if(!input.success)return res.status(400).json({error:{message:'报表筛选条件无效'}});if(!analyticsV2Reporting)return res.status(503).json({error:{message:'统计 V2 尚未启用'}});const {page:_page,pageSize:_pageSize,...filter}=input.data;return res.json({data:{summary:analyticsV2Reporting.overview(filter),trend:analyticsV2Reporting.trend(filter)}});});
app.get('/api/v1/admin/reporting/navigation-funnel',authenticateAdmin,async(req,res)=>{
  const input=z.object({from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).refine(value=>value.from<=value.to).safeParse(req.query);
  if(!input.success)return res.status(400).json({error:{message:'漏斗筛选日期无效'}});
  const key=process.env.NAVIGATION_JOURNEY_ADMIN_KEY||'',base=process.env.NAVIGATION_JOURNEY_INTERNAL_URL||'http://navigation-journey:4325';
  if(!key)return res.status(503).json({error:{message:'导航到达漏斗尚未配置'}});
  try{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8_000);
    const response=await fetch(`${base}/admin/funnel?from=${encodeURIComponent(input.data.from)}&to=${encodeURIComponent(input.data.to)}&route=navigation&bot_scope=exclude`,{headers:{'x-admin-key':key},signal:controller.signal});
    clearTimeout(timer);if(!response.ok)throw new Error(`journey_${response.status}`);
    const payload=await response.json() as {target_origin?:string;summary?:Record<string,unknown>;trend?:Array<Record<string,unknown>>};
    const map=(row:Record<string,unknown>={})=>{const attempted=Number(row.assigned||row.eligible||0),arrived=Number(row.attached||0),loaded=Number(row.rendered||0);return {attempted,arrived,loaded,arrivalRate:attempted?Number((arrived/attempted*100).toFixed(2)):0,loadRate:arrived?Number((loaded/arrived*100).toFixed(2)):0,completionRate:attempted?Number((loaded/attempted*100).toFixed(2)):0};};
    return res.json({data:{targetOrigin:payload.target_origin||process.env.NAVIGATION_PUBLIC_ORIGIN||'https://daohang.wflhc.cn',summary:map(payload.summary),trend:(payload.trend||[]).map(row=>({day:String(row.day||''),...map(row)}))}});
  }catch(error){console.error('navigation_funnel_failed',error);return res.status(502).json({error:{message:'导航到达漏斗暂时不可用'}});}
});
app.get('/api/v1/admin/reporting/content',authenticateAdmin,(req,res)=>{const input=reportFilterSchema.safeParse(req.query);if(!input.success)return res.status(400).json({error:{message:'报表筛选条件无效'}});if(!analyticsV2Reporting)return res.status(503).json({error:{message:'统计 V2 尚未启用'}});const {page,pageSize,...filter}=input.data;return res.json({data:analyticsV2Reporting.content(filter,page,pageSize)});});
app.get('/api/v1/admin/reporting/sources',authenticateAdmin,(req,res)=>{const input=reportFilterSchema.safeParse(req.query);if(!input.success)return res.status(400).json({error:{message:'报表筛选条件无效'}});if(!analyticsV2Reporting)return res.status(503).json({error:{message:'统计 V2 尚未启用'}});const {page,pageSize,...filter}=input.data;return res.json({data:analyticsV2Reporting.sources(filter,page,pageSize)});});
app.get('/api/v1/admin/reporting/searches',authenticateAdmin,(req,res)=>{const input=reportFilterSchema.safeParse(req.query);if(!input.success)return res.status(400).json({error:{message:'报表筛选条件无效'}});if(!analyticsV2Reporting)return res.status(503).json({error:{message:'统计 V2 尚未启用'}});const {page,pageSize,...filter}=input.data;return res.json({data:analyticsV2Reporting.searches(filter,page,pageSize)});});
app.get('/api/v1/admin/reporting/slow-queries',authenticateAdmin,(_req,res)=>analyticsV2Reporting?res.json({data:analyticsV2Reporting.slowQueries(50)}):res.status(503).json({error:{message:'统计 V2 尚未启用'}}));
app.get('/api/v1/admin/rollout/status',authenticateAdmin,(req:AdminRequest,res)=>{if(!analyticsV2Rollout)return res.status(503).json({error:{message:'统计 V2 尚未启用'}});const status=analyticsV2Rollout.status(),bucket=parseInt(createHash('sha1').update(req.admin?.id||'unknown').digest('hex').slice(0,8),16)%100,useV2=status.mode==='v2'||(status.mode==='canary'&&bucket<status.canaryPercent);return res.json({data:{...status,useV2,audits:analyticsV2Rollout.audits(20)}});});
app.patch('/api/v1/admin/rollout/status',authenticateAdmin,(req:AdminRequest,res)=>{const input=z.object({mode:z.enum(['legacy','shadow','canary','v2']),canaryPercent:z.number().int().min(1).max(100).default(10),reason:z.string().max(500).default('')}).safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:'灰度参数无效'}});if(!analyticsV2Rollout)return res.status(503).json({error:{message:'统计 V2 尚未启用'}});try{return res.json({data:analyticsV2Rollout.setMode(input.data.mode,input.data.canaryPercent,req.admin?.id||'unknown',input.data.reason)});}catch(error){return res.status(409).json({error:{message:error instanceof Error?error.message:'暂时不能切换'}});}});
app.get('/api/v1/admin/bootstrap',authenticateAdmin,(_req,res)=>{const db=readDb(),agents=(db.agents||[]).map(item=>{const stats=db.channels?.[item.channelCode];return {id:item.id,account:item.account,name:item.name,channelCode:item.channelCode,promotionUrl:`${(process.env.NAVIGATION_PUBLIC_ORIGIN||'https://daohang.wflhc.cn').replace(/\/+$/,'')}/?channel=${item.channelCode}`,status:item.status,createdAt:item.createdAt,stats:{pv:stats?.pv||0,uv:stats?.visitors.length||0,outboundClicks:stats?.outboundClicks||0}};});return res.json({data:{site:db.site,categories:db.categories||[],profiles:db.profiles||[],clicks:[],analytics:{linkStats:[],profileStats:[],categoryViews:{},bannerImpressions:0,bannerClicks:0,bannerStats:[],popupStats:[],daily:{}},traffic:{channel:'',totalPv:0,totalUv:0,uniqueIps:0,daily:[],today:{day:beijingNow().day,pv:0,uv:0,uniqueIps:0,sessions:0,impressions:0,clicks:0},yesterday:{day:recentDays(2)[1],pv:0,uv:0,uniqueIps:0,sessions:0,impressions:0,clicks:0},hourlyUv:[],sources:[],ipRecords:[],searchKeywords:[],environment:{day:beijingNow().day,sampleSize:0,devices:[],browsers:[],operatingSystems:[],screens:[],networks:[],languages:[],displayModes:[]}},performance:{botFiltered:0,daily:[]},messages:[],totals:{clicks:0,impressions:0,bannerImpressions:0,bannerClicks:0,profileImpressions:0,profileClicks:0,messages:0},agents}});});

app.get("/api/v1/admin/dashboard", authenticateAdmin, (req, res) => {
  const requestedChannel=String(req.query.channel||"").trim();
  const channel=requestedChannel==="natural"?"natural":/^[A-Z0-9]{4,30}$/.test(requestedChannel)?requestedChannel:"";
  const db = readDb();
  const clicks = Object.entries(db.clickCounts)
    .map(([linkId, count]) => ({ linkId, count }))
    .sort((a, b) => b.count - a.count);
  const analytics = db.analytics!;
  const traffic = db.traffic!,channelDaily=traffic.channelDaily||{},selectedDaily:Record<string,{pv:number;visitors:string[];ips:string[];sessions:string[]}>=channel?Object.fromEntries(Object.entries(channelDaily).map(([day,channels])=>[day,channels[channel]]).filter((entry)=>Boolean(entry[1]))):traffic.daily;
  const selectedVisitors=channel?(traffic.channelVisitors?.[channel]||{}):traffic.visitors;
  // Build cohorts once. The previous implementation scanned every visitor for
  // every day (days × visitors), which made the first dashboard request take
  // more than 15 seconds on the production dataset.
  const cohortsByFirstDay = new Map<string, Array<{ days: string[] }>>();
  for (const visitor of Object.values(selectedVisitors)) {
    const cohort = cohortsByFirstDay.get(visitor.firstDay) || [];
    cohort.push(visitor);
    cohortsByFirstDay.set(visitor.firstDay, cohort);
  }
  const trafficDaily = Object.entries(selectedDaily).sort(([a], [b]) => b.localeCompare(a)).map(([day, item]) => {
    const cohort = cohortsByFirstDay.get(day) || [];
    const nextDay = new Date(`${day}T00:00:00Z`); nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const day7 = new Date(`${day}T00:00:00Z`); day7.setUTCDate(day7.getUTCDate() + 7);
    const nextKey = nextDay.toISOString().slice(0, 10), day7Key = day7.toISOString().slice(0, 10);
    const retained1 = cohort.filter((visitor) => visitor.days.includes(nextKey)).length;
    const retained7 = cohort.filter((visitor) => visitor.days.includes(day7Key)).length;
    const dayAnalytics=channel?Object.values(analytics.iconDaily[day]||{}).reduce((total,value)=>{const metric=value.channels[channel];if(metric){total.impressions+=metric.impressions;total.clicks+=metric.clicks;}return total;},{impressions:0,clicks:0}):analytics.daily[day];
    return { day, pv: item.pv, uv: item.visitors.length, uniqueIps: item.ips.length, sessions: item.sessions.length,
      newUsers: cohort.length, retention1: cohort.length ? Number((retained1 / cohort.length * 100).toFixed(2)) : 0,
      retention7: cohort.length ? Number((retained7 / cohort.length * 100).toFixed(2)) : 0,
      impressions:dayAnalytics?.impressions||0,clicks:dayAnalytics?.clicks||0,ctr:dayAnalytics?.impressions?Number(((dayAnalytics.clicks/dayAnalytics.impressions)*100).toFixed(2)):0 };
  });
  const linkStats = (db.categories || []).flatMap((category) => category.links.map((link) => {
    const clickCount = db.clickCounts[link.id] || 0;
    const impressions = analytics.linkImpressions[link.id] || 0;
    return { linkId: link.id, name: link.name, image: link.image, category: category.name, impressions, uniqueImpressions:analytics.linkUniqueImpressions[link.id]?.length||0, clicks: clickCount, uniqueClicks:analytics.linkUniqueClicks[link.id]?.length||0,
      ctr: impressions ? Number(((clickCount / impressions) * 100).toFixed(2)) : 0 };
  })).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
  const profileStats = (db.profiles || []).map((profile) => ({ profileId: profile.id, name: profile.name,
    impressions: analytics.profileImpressions[profile.id] || 0, clicks: analytics.profileClicks[profile.id] || 0,
    ctr: analytics.profileImpressions[profile.id] ? Number((((analytics.profileClicks[profile.id] || 0) / analytics.profileImpressions[profile.id]) * 100).toFixed(2)) : 0,
  })).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
  const contentStat=(value?:{impressions:number;uniqueImpressions:string[];clicks:number;uniqueClicks:string[]})=>({impressions:value?.impressions||0,uniqueImpressions:value?.uniqueImpressions.length||0,clicks:value?.clicks||0,uniqueClicks:value?.uniqueClicks.length||0,ctr:value?.impressions?Number((value.clicks/value.impressions*100).toFixed(2)):0});
  const bannerStats=(db.site.banners||[]).map(item=>({id:item.id,...contentStat(analytics.bannerStats[item.id])}));
  const popupStats=(db.site.popups||[]).map(item=>({id:item.id,...contentStat(analytics.popupStats[item.id])}));
  const performanceDaily = Object.entries(db.performance!.daily).sort(([a],[b])=>b.localeCompare(a)).map(([day,item])=>({
    day, samples:item.samples,
    lcp:Math.round(item.lcpTotal/item.samples), inp:Math.round(item.inpTotal/item.samples),
    ttfb:Math.round(item.ttfbTotal/item.samples), load:Math.round(item.loadTotal/item.samples),
    config:Math.round(item.configTotal/item.samples), cls:Number((item.clsTotal/item.samples).toFixed(3)),
  }));
  const today = beijingNow().day, yesterdayDate = new Date(`${today}T00:00:00Z`); yesterdayDate.setUTCDate(yesterdayDate.getUTCDate()-1); const yesterday = yesterdayDate.toISOString().slice(0,10);
  const channelIcons=(day:string)=>Object.values(analytics.iconDaily[day]||{}).reduce((total,value)=>{const metric=value.channels[channel];if(metric){total.impressions+=metric.impressions;total.clicks+=metric.clicks;}return total;},{impressions:0,clicks:0});
  const daySummary=(day:string)=>{const item=selectedDaily[day],icons=channel?channelIcons(day):analytics.daily[day];return {day,pv:item?.pv||0,uv:item?.visitors.length||0,uniqueIps:item?.ips.length||0,sessions:item?.sessions.length||0,impressions:icons?.impressions||0,clicks:icons?.clicks||0};};
  const hourlyUv=Array.from({length:24},(_,index)=>{const hour=String(index).padStart(2,"0"),read=(day:string)=>channel?traffic.channelHourly?.[day]?.[hour]?.[channel]:traffic.hourly?.[day]?.[hour];return {hour:`${hour}:00`,today:(read(today)?.visitors||[]).length,yesterday:(read(yesterday)?.visitors||[]).length};});
  const environmentValues=Object.values(channel?(traffic.channelDaily?.[today]?.[channel]?.environments||{}):(traffic.environmentDaily?.[today]||{}));
  const sourceValues=channel?(traffic.channelDaily?.[today]?.[channel]?.referrers||{}):(traffic.referrerDaily?.[today]||{});
  const sources=Object.entries(sourceValues).map(([site,value])=>({site,pv:value.pv,uv:value.visitors.length,uniqueIps:value.ips.length,clicks:value.clicks||0})).sort((a,b)=>b.pv-a.pv||b.clicks-a.clicks);
  const ipRecords=Object.entries(traffic.rawIpDaily?.[today]||{}).filter(([,value])=>!channel||value.channels.includes(channel)).map(([ip,value])=>({ip,pv:value.pv,uv:value.visitors.length,sources:value.sources})).sort((a,b)=>b.pv-a.pv);
  const linkNames=new Map((db.categories||[]).flatMap(category=>category.links.map(link=>[link.id,link.name] as const)));
  const searchKeywords=Object.entries(db.searchAnalytics?.[today]||{}).filter(([,value])=>!channel||value.channels.includes(channel)).map(([keyword,value])=>{const clicks=Object.entries(value.clicks).reduce((sum,[,item])=>sum+item.count,0),top=Object.entries(value.clicks).sort(([,a],[,b])=>b.count-a.count)[0];return {keyword,pv:value.pv,uv:value.visitors.length,uniqueIps:value.ips.length,clicks,topTarget:top?(linkNames.get(top[0])||top[0]):"—"};}).sort((a,b)=>b.pv-a.pv||b.clicks-a.clicks);
  const environmentGroup=(key:"device"|"browser"|"os"|"screen"|"network"|"language"|"displayMode")=>{const counts=new Map<string,number>();for(const item of environmentValues)counts.set(item[key],(counts.get(item[key])||0)+1);return [...counts.entries()].map(([name,count])=>({name,count,percent:environmentValues.length?Number((count/environmentValues.length*100).toFixed(1)):0})).sort((a,b)=>b.count-a.count);};
  return res.json({
    data: {
      site: db.site,
      categories: db.categories,
      profiles: db.profiles,
      clicks,
      analytics: { categoryViews:analytics.categoryViews, bannerImpressions:analytics.bannerImpressions, bannerClicks:analytics.bannerClicks, bannerStats, popupStats, profileImpressions:analytics.profileImpressions, profileClicks:analytics.profileClicks, daily:analytics.daily, linkStats, profileStats },
      traffic: { channel, totalPv: channel?Object.values(selectedDaily).reduce((sum,item)=>sum+item.pv,0):traffic.totalPv, totalUv:Object.keys(selectedVisitors).length, uniqueIps:channel?new Set(Object.values(selectedDaily).flatMap(item=>item.ips)).size:Object.keys(traffic.ips).length, daily: trafficDaily, today:daySummary(today), yesterday:daySummary(yesterday), hourlyUv, sources, ipRecords, searchKeywords, environment:{day:today,sampleSize:environmentValues.length,devices:environmentGroup("device"),browsers:environmentGroup("browser"),operatingSystems:environmentGroup("os"),screens:environmentGroup("screen"),networks:environmentGroup("network"),languages:environmentGroup("language"),displayModes:environmentGroup("displayMode")} },
      performance: { botFiltered: db.performance!.botFiltered, daily: performanceDaily },
      messages: db.messages,
      agents: db.agents!.map(({ passwordHash: _passwordHash, ...agent }) => ({ ...agent, promotionUrl:`${(process.env.NAVIGATION_PUBLIC_ORIGIN||"https://daohang.wflhc.cn").replace(/\/+$/g,"")}/?channel=${agent.channelCode}`, stats: { pv: db.channels![agent.channelCode]?.pv || 0, uv: db.channels![agent.channelCode]?.visitors.length || 0, outboundClicks: db.channels![agent.channelCode]?.outboundClicks || 0 } })),
      totals: {
        clicks: clicks.reduce((sum, item) => sum + item.count, 0),
        impressions: Object.values(analytics.linkImpressions).reduce((sum, count) => sum + count, 0),
        bannerImpressions: analytics.bannerImpressions,
        bannerClicks: analytics.bannerClicks,
        profileImpressions: Object.values(analytics.profileImpressions).reduce((sum, count) => sum + count, 0),
        profileClicks: Object.values(analytics.profileClicks).reduce((sum, count) => sum + count, 0),
        messages: db.messages.length,
      },
    },
  });
});

app.get("/api/v1/admin/icon-stats", authenticateAdmin, (req, res) => {
  const today=beijingNow().day;
  const input=z.object({from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(today),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(today),channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional()}).refine(value=>value.from<=value.to).safeParse(req.query);
  if(!input.success)return res.status(400).json({error:{message:"统计筛选条件无效"}});
  const db=readDb(),daily=db.analytics!.iconDaily;
  const linkStats=(db.categories||[]).flatMap(category=>category.links.map(link=>{
    let impressions=0,clicks=0;const uniqueImpressions=new Set<string>(),uniqueClicks=new Set<string>();
    for(const [day,items] of Object.entries(daily)){if(day<input.data.from||day>input.data.to)continue;const base=items[link.id];if(!base)continue;const metric=input.data.channel?base.channels[input.data.channel]:base;if(!metric)continue;impressions+=metric.impressions;clicks+=metric.clicks;metric.uniqueImpressions.forEach(id=>uniqueImpressions.add(id));metric.uniqueClicks.forEach(id=>uniqueClicks.add(id));}
    return {linkId:link.id,name:link.name,image:link.image,category:category.name,impressions,uniqueImpressions:uniqueImpressions.size,clicks,uniqueClicks:uniqueClicks.size,ctr:impressions?Number((clicks/impressions*100).toFixed(2)):0};
  })).sort((a,b)=>b.clicks-a.clicks||b.uniqueClicks-a.uniqueClicks||b.impressions-a.impressions);
  return res.json({data:{from:input.data.from,to:input.data.to,channel:input.data.channel||"",linkStats}});
});

app.get("/api/v1/admin/element-stats", authenticateAdmin, (req,res)=>{
  const today=beijingNow().day;
  const input=z.object({type:z.enum(["profile","banner","popup"]),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(today),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(today),channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional()}).refine(value=>value.from<=value.to).safeParse(req.query);
  if(!input.success)return res.status(400).json({error:{message:"统计筛选条件无效"}});
  const db=readDb(),daily=db.analytics!.elementDaily;
  const source=input.data.type==="profile"?(db.profiles||[]).map(item=>({id:item.id,name:item.name,image:item.image})):input.data.type==="banner"?(db.site.banners||[]).map((item,index)=>({id:item.id,name:`Banner ${index+1}`,image:item.image})):(db.site.popups||[]).map((item,index)=>({id:item.id,name:item.title||`首页弹窗 ${index+1}`,image:item.image}));
  const stats=source.map(item=>{let impressions=0,clicks=0;const uniqueImpressions=new Set<string>(),uniqueClicks=new Set<string>();for(const [day,types] of Object.entries(daily)){if(day<input.data.from||day>input.data.to)continue;const base=types[input.data.type]?.[item.id],metric=input.data.channel?base?.channels[input.data.channel]:base;if(!metric)continue;impressions+=metric.impressions;clicks+=metric.clicks;metric.uniqueImpressions.forEach(id=>uniqueImpressions.add(id));metric.uniqueClicks.forEach(id=>uniqueClicks.add(id));}return {...item,impressions,uniqueImpressions:uniqueImpressions.size,clicks,uniqueClicks:uniqueClicks.size,ctr:impressions?Number((clicks/impressions*100).toFixed(2)):0};}).sort((a,b)=>b.clicks-a.clicks||b.impressions-a.impressions);
  return res.json({data:{type:input.data.type,from:input.data.from,to:input.data.to,channel:input.data.channel||"",stats}});
});

app.get("/api/v1/admin/icon-stats/:linkId/detail", authenticateAdmin, (req, res) => {
  const today=beijingNow().day;
  const input=z.object({from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(today),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(today),channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional()}).refine(value=>value.from<=value.to).safeParse(req.query);
  if(!input.success)return res.status(400).json({error:{message:"统计筛选条件无效"}});
  const db=readDb(),category=(db.categories||[]).find(item=>item.links.some(link=>link.id===req.params.linkId)),link=category?.links.find(item=>item.id===req.params.linkId);
  if(!link)return res.status(404).json({error:{message:"图标不存在"}});
  const daily: Array<{day:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}>=[];
  const channelTotals=new Map<string,{impressions:number;uniqueImpressions:Set<string>;clicks:number;uniqueClicks:Set<string>}>();
  const totalUniqueImpressions=new Set<string>(),totalUniqueClicks=new Set<string>();let totalImpressions=0,totalClicks=0;
  for(const [day,items] of Object.entries(db.analytics!.iconDaily).sort(([a],[b])=>a.localeCompare(b))){if(day<input.data.from||day>input.data.to)continue;const base=items[link.id];if(!base)continue;const metric=input.data.channel?base.channels[input.data.channel]:base;if(metric){totalImpressions+=metric.impressions;totalClicks+=metric.clicks;metric.uniqueImpressions.forEach(id=>totalUniqueImpressions.add(id));metric.uniqueClicks.forEach(id=>totalUniqueClicks.add(id));daily.push({day,impressions:metric.impressions,uniqueImpressions:metric.uniqueImpressions.length,clicks:metric.clicks,uniqueClicks:metric.uniqueClicks.length,ctr:metric.impressions?Number((metric.clicks/metric.impressions*100).toFixed(2)):0});}
    if(!input.data.channel)for(const [code,value] of Object.entries(base.channels)){const target=channelTotals.get(code)||{impressions:0,uniqueImpressions:new Set<string>(),clicks:0,uniqueClicks:new Set<string>()};target.impressions+=value.impressions;target.clicks+=value.clicks;value.uniqueImpressions.forEach(id=>target.uniqueImpressions.add(id));value.uniqueClicks.forEach(id=>target.uniqueClicks.add(id));channelTotals.set(code,target);}
  }
  const channels=input.data.channel?[{channelCode:input.data.channel,name:db.agents!.find(item=>item.channelCode===input.data.channel)?.name||input.data.channel,impressions:totalImpressions,uniqueImpressions:totalUniqueImpressions.size,clicks:totalClicks,uniqueClicks:totalUniqueClicks.size,ctr:totalImpressions?Number((totalClicks/totalImpressions*100).toFixed(2)):0}]:[...channelTotals.entries()].map(([channelCode,value])=>({channelCode,name:db.agents!.find(item=>item.channelCode===channelCode)?.name||channelCode,impressions:value.impressions,uniqueImpressions:value.uniqueImpressions.size,clicks:value.clicks,uniqueClicks:value.uniqueClicks.size,ctr:value.impressions?Number((value.clicks/value.impressions*100).toFixed(2)):0})).sort((a,b)=>b.impressions-a.impressions);
  return res.json({data:{link:{id:link.id,name:link.name,image:link.image,category:category!.name},from:input.data.from,to:input.data.to,channel:input.data.channel||"",totals:{impressions:totalImpressions,uniqueImpressions:totalUniqueImpressions.size,clicks:totalClicks,uniqueClicks:totalUniqueClicks.size,ctr:totalImpressions?Number((totalClicks/totalImpressions*100).toFixed(2)):0},daily,channels}});
});

app.get("/api/v1/admin/icon-stats/:linkId/day-comparison", authenticateAdmin, (req,res)=>{
  const today=beijingNow().day,input=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(today),channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional()}).safeParse(req.query);
  if(!input.success)return res.status(400).json({error:{message:"日期条件无效"}});
  const db=readDb(),category=(db.categories||[]).find(item=>item.links.some(link=>link.id===req.params.linkId)),link=category?.links.find(item=>item.id===req.params.linkId);if(!link)return res.status(404).json({error:{message:"图标不存在"}});
  const previous=new Date(`${input.data.date}T00:00:00Z`);previous.setUTCDate(previous.getUTCDate()-1);const previousDay=previous.toISOString().slice(0,10);
  const points=Array.from({length:24},(_,index)=>{const hour=String(index).padStart(2,"0"),read=(day:string)=>{const base=db.analytics!.iconHourly[day]?.[hour]?.[link.id],metric=input.data.channel?base?.channels[input.data.channel]:base;return {uniqueVisits:metric?.uniqueImpressions.length||0,clicks:metric?.clicks||0,uniqueClicks:metric?.uniqueClicks.length||0};};const current=read(input.data.date),before=read(previousDay);return {hour:`${hour}:00`,todayUniqueVisits:current.uniqueVisits,yesterdayUniqueVisits:before.uniqueVisits,todayClicks:current.clicks,yesterdayClicks:before.clicks,todayUniqueClicks:current.uniqueClicks,yesterdayUniqueClicks:before.uniqueClicks};});
  const sum=(key:keyof typeof points[number])=>points.reduce((total,item)=>total+(typeof item[key]==="number"?Number(item[key]):0),0);
  return res.json({data:{link:{id:link.id,name:link.name,image:link.image,category:category!.name},date:input.data.date,previousDay,channel:input.data.channel||"",channels:db.agents!.filter(agent=>agent.status==="active").map(agent=>({channelCode:agent.channelCode,name:agent.name})),points,totals:{todayUniqueVisits:sum("todayUniqueVisits"),yesterdayUniqueVisits:sum("yesterdayUniqueVisits"),todayClicks:sum("todayClicks"),yesterdayClicks:sum("yesterdayClicks"),todayUniqueClicks:sum("todayUniqueClicks"),yesterdayUniqueClicks:sum("yesterdayUniqueClicks")}}});
});

const botPattern = /bot|spider|crawler|slurp|baiduspider|googlebot|bingbot|sogou|360spider|yandex|duckduckbot|bytespider|petalbot|facebookexternalhit|twitterbot|telegrambot|discordbot|whatsapp|preview|headless|lighthouse|pagespeed|monitor|uptime|curl|wget|python-requests|httpclient/i;
app.use("/api/v1/events", (req, res, next) => {
  const userAgent = String(req.headers["user-agent"] || "");
  if (!userAgent || botPattern.test(userAgent)) {
    updateDb((db) => { db.performance!.botFiltered += 1; });
    return res.json({ data: { accepted: true, filtered: true } });
  }
  next();
});
app.post("/api/v1/events/performance", rateLimit(30, 60_000), (req,res)=>{
  const input=z.object({lcp:z.number().min(0).max(120000),cls:z.number().min(0).max(10),inp:z.number().min(0).max(120000),ttfb:z.number().min(0).max(120000),load:z.number().min(0).max(120000),config:z.number().min(0).max(120000)}).safeParse(req.body);
  if(!input.success)return res.status(400).json({error:{message:"性能数据无效"}});
  const day=beijingNow().day;
  updateDb((db)=>{const item=db.performance!.daily[day] ||= {samples:0,lcpTotal:0,clsTotal:0,inpTotal:0,ttfbTotal:0,loadTotal:0,configTotal:0};item.samples+=1;item.lcpTotal+=input.data.lcp;item.clsTotal+=input.data.cls;item.inpTotal+=input.data.inp;item.ttfbTotal+=input.data.ttfb;item.loadTotal+=input.data.load;item.configTotal+=input.data.config;});
  res.json({data:{accepted:true}});
});

app.post("/api/v1/events/visit", rateLimit(300, 60_000), (req, res) => {
  const input = z.object({ visitorId: z.string().min(8).max(100), sessionId: z.string().min(8).max(100), channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional(), referrer:z.string().max(1000).optional(), searchKeyword:z.string().trim().max(120).optional(), environment:z.object({screenWidth:z.number().int().min(0).max(20000),language:z.string().max(24),network:z.string().max(20),displayMode:z.enum(["browser","standalone"])}).optional() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { message: "访问数据无效" } });
  const { day, hour } = beijingNow();
  const visitor = createHash("sha256").update(`${input.data.visitorId}|navigation`).digest("hex").slice(0, 24);
  const session = createHash("sha256").update(`${input.data.sessionId}|navigation`).digest("hex").slice(0, 24);
  const rawIp=clientIp(req).slice(0,64),ip = createHash("sha256").update(`${rawIp}|navigation-ip`).digest("hex").slice(0, 24);
  const ua=String(req.headers["user-agent"]||"");
  const device=/ipad|tablet|playbook|silk/i.test(ua)?"平板":/mobile|iphone|ipod|android/i.test(ua)?"手机":"PC";
  const browser=/micromessenger/i.test(ua)?"微信":/edg\//i.test(ua)?"Edge":/samsungbrowser/i.test(ua)?"Samsung Internet":/firefox|fxios/i.test(ua)?"Firefox":/crios|chrome/i.test(ua)?"Chrome":/safari/i.test(ua)?"Safari":"其他";
  const os=/android/i.test(ua)?"Android":/iphone|ipad|ipod/i.test(ua)?"iOS":/windows/i.test(ua)?"Windows":/mac os x|macintosh/i.test(ua)?"macOS":/linux/i.test(ua)?"Linux":"其他";
  const width=input.data.environment?.screenWidth||0,screen=width===0?"未知":width<=375?"≤375":width<=430?"376–430":width<=768?"431–768":width<=1440?"769–1440":"＞1440";
  const rawNetwork=input.data.environment?.network.toLowerCase()||"unknown",network=["slow-2g","2g","3g","4g","5g"].includes(rawNetwork)?rawNetwork.toUpperCase():"未知";
  const language=(input.data.environment?.language||"未知").replace("_","-").slice(0,16);
  const displayMode=input.data.environment?.displayMode==="standalone"?"PWA/主屏幕":"普通浏览器";
  let source="直接访问";try{const value=input.data.referrer||String(req.headers.referer||"");if(value){const url=new URL(value);url.hash="";source=url.toString().slice(0,1000)||"直接访问";}}catch{source="其他来源";}
  const channel=input.data.channel&&readDb().agents!.some(item=>item.channelCode===input.data.channel)?input.data.channel:"natural";
  mirrorLegacyAnalytics(req.hostname,[{id:randomUUID(),occurredAt:new Date().toISOString(),eventType:"page_view",visitorId:input.data.visitorId,sessionId:input.data.sessionId,navChannelCode:channel,searchKeyword:input.data.searchKeyword,referrer:input.data.referrer||String(req.headers.referer||""),deviceType:device,platform:os,metadata:{screen,network,language,displayMode}}]);
  if(analyticsV2Settings.dualWrite&&analyticsV2Rollout?.mode()==='v2')return res.json({data:{accepted:true,legacyWrite:false,v2Write:true}});
  updateDb((db) => { const t = db.traffic!; t.totalPv += 1; t.ips[ip] = true;
    t.daily[day] ||= { pv: 0, visitors: [], ips: [], sessions: [] }; const d = t.daily[day]; d.pv += 1;
    if (!d.visitors.includes(visitor)) d.visitors.push(visitor); if (!d.ips.includes(ip)) d.ips.push(ip); if (!d.sessions.includes(session)) d.sessions.push(session);
    t.hourly ||= {};t.hourly[day] ||= {};const hourly=t.hourly[day][hour] ||= {visitors:[],pv:0};hourly.pv+=1;if(!hourly.visitors.includes(visitor))hourly.visitors.push(visitor);
    t.visitors[visitor] ||= { firstDay: day, lastDay: day, days: [] }; const v = t.visitors[visitor]; v.lastDay = day; if (!v.days.includes(day)) v.days.push(day);
    t.environmentDaily ||= {};t.environmentDaily[day] ||= {};t.environmentDaily[day][visitor]={device,browser,os,screen,network,language,displayMode};
    t.referrerDaily ||= {};t.referrerDaily[day] ||= {};const sourceMetric=t.referrerDaily[day][source] ||= {pv:0,visitors:[],ips:[],rawIps:[]};sourceMetric.rawIps ||= [];sourceMetric.pv+=1;if(!sourceMetric.visitors.includes(visitor))sourceMetric.visitors.push(visitor);if(!sourceMetric.ips.includes(ip))sourceMetric.ips.push(ip);if(!sourceMetric.rawIps.includes(rawIp))sourceMetric.rawIps.push(rawIp);
    t.channelDaily ||= {};t.channelDaily[day] ||= {};const cd=t.channelDaily[day][channel] ||= {pv:0,visitors:[],ips:[],rawIps:[],sessions:[],environments:{},referrers:{}};cd.rawIps ||= [];cd.pv+=1;if(!cd.visitors.includes(visitor))cd.visitors.push(visitor);if(!cd.ips.includes(ip))cd.ips.push(ip);if(!cd.rawIps.includes(rawIp))cd.rawIps.push(rawIp);if(!cd.sessions.includes(session))cd.sessions.push(session);cd.environments[visitor]={device,browser,os,screen,network,language,displayMode};const cr=cd.referrers[source] ||= {pv:0,visitors:[],ips:[],rawIps:[]};cr.rawIps ||= [];cr.pv+=1;if(!cr.visitors.includes(visitor))cr.visitors.push(visitor);if(!cr.ips.includes(ip))cr.ips.push(ip);if(!cr.rawIps.includes(rawIp))cr.rawIps.push(rawIp);
    t.rawIpDaily ||= {};t.rawIpDaily[day] ||= {};const raw=t.rawIpDaily[day][rawIp] ||= {pv:0,visitors:[],channels:[],sources:[]};raw.pv+=1;if(!raw.visitors.includes(visitor))raw.visitors.push(visitor);if(!raw.channels.includes(channel))raw.channels.push(channel);if(!raw.sources.includes(source))raw.sources.push(source);
    const keyword=input.data.searchKeyword?.replace(/\s+/g," ").slice(0,120);if(keyword){db.searchAnalytics ||= {};db.searchAnalytics[day] ||= {};const search=db.searchAnalytics[day][keyword] ||= {pv:0,visitors:[],ips:[],channels:[],sources:[],clicks:{}};search.pv+=1;if(!search.visitors.includes(visitor))search.visitors.push(visitor);if(!search.ips.includes(ip))search.ips.push(ip);if(!search.channels.includes(channel))search.channels.push(channel);if(!search.sources.includes(source))search.sources.push(source);}
    t.channelVisitors ||= {};t.channelVisitors[channel] ||= {};t.channelVisitors[channel][visitor] ||= {firstDay:day,lastDay:day,days:[]};const cv=t.channelVisitors[channel][visitor];cv.lastDay=day;if(!cv.days.includes(day))cv.days.push(day);
    t.channelHourly ||= {};t.channelHourly[day] ||= {};t.channelHourly[day][hour] ||= {};const ch=t.channelHourly[day][hour][channel] ||= {visitors:[],pv:0};ch.pv+=1;if(!ch.visitors.includes(visitor))ch.visitors.push(visitor);
    if(input.data.channel && db.agents!.some((item)=>item.channelCode===input.data.channel)){const c=db.channels![input.data.channel] ||= {pv:0,visitors:[],outboundClicks:0,daily:{}};c.pv+=1;if(!c.visitors.includes(visitor))c.visitors.push(visitor);c.daily[day] ||= {pv:0,visitors:[],outboundClicks:0};c.daily[day].pv+=1;if(!c.daily[day].visitors.includes(visitor))c.daily[day].visitors.push(visitor);}
  });
  res.json({ data: { accepted: true } });
});

const assetLocationSchema = z.string().max(2000).refine((value) => {
  if (/^\/api\/v1\/assets\/[a-z0-9._-]+(?:\?media=video)?$/i.test(value)) return true;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}, "资源地址格式不正确");
const clickLocationSchema = z.string().max(2000).refine((value) => {
  if (value === "" || /^\/ads\/api\/static\/go\/[A-Za-z0-9._~-]+$/.test(value)) return true;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}, "点击地址格式不正确");

const adProductSchema=z.object({name:z.string().trim().min(1).max(80),category:z.string().trim().max(50).default(""),logo:assetLocationSchema.or(z.literal("")),targetUrl:z.string().url().max(2000),description:z.string().max(1000).default(""),owner:z.string().trim().max(60).default(""),status:z.enum(["active","disabled"])});
const adCreativeSchema=z.object({productId:z.string().uuid(),name:z.string().trim().min(1).max(100),type:z.enum(["icon","banner","popup","feed"]),image:assetLocationSchema,title:z.string().trim().max(160).default(""),description:z.string().max(500).default(""),buttonText:z.string().trim().max(30).default("立即查看"),targetUrl:z.string().url().max(2000).or(z.literal("")),status:z.enum(["active","disabled"])});
const adPlacementSchema=z.object({siteId:z.string().min(1).max(80),code:z.string().regex(/^[A-Z0-9_]{3,80}$/),name:z.string().trim().min(1).max(80),page:z.string().trim().max(80),allowedTypes:z.array(z.enum(["icon","banner","popup","feed"])).min(1),recommendedSize:z.string().trim().max(40),maxItems:z.number().int().min(1).max(100),strategy:z.enum(["fixed","random","weighted"]),enabled:z.boolean(),fallbackCreativeId:z.string().uuid().or(z.literal(""))});
const adDeliverySchema=z.object({name:z.string().trim().min(1).max(120),productId:z.string().uuid(),creativeId:z.string().uuid(),placementId:z.string().min(1).max(80),status:z.enum(["draft","active","paused","ended"]),startAt:z.string().datetime().or(z.literal("")),endAt:z.string().datetime().or(z.literal("")),channels:z.array(z.string().regex(/^[A-Z0-9]{4,30}$/)).max(100),devices:z.array(z.enum(["all","mobile","pc","tablet"])).min(1),weight:z.number().int().min(1).max(10000),dailyImpressionLimit:z.number().int().min(0).max(100000000),userDailyFrequency:z.number().int().min(0).max(1000)});
type AdMetric=NonNullable<Database["adCenter"]>["daily"][string][string];
const newAdMetric=():AdMetric=>({requests:0,fills:0,impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[],conversions:0,channels:{}});
const adVisitor=(value:string)=>createHash("sha256").update(`${value}|5k-ad`).digest("hex").slice(0,24);
const adDevice=(ua:string):"mobile"|"pc"|"tablet"=>/ipad|tablet|playbook|silk/i.test(ua)?"tablet":/mobile|iphone|ipod|android/i.test(ua)?"mobile":"pc";
const adMetricSummary=(value?:AdMetric)=>({requests:value?.requests||0,fills:value?.fills||0,impressions:value?.impressions||0,uniqueImpressions:value?.uniqueImpressions.length||0,clicks:value?.clicks||0,uniqueClicks:value?.uniqueClicks.length||0,conversions:value?.conversions||0,fillRate:value?.requests?Number(((value.fills/value.requests)*100).toFixed(2)):0,ctr:value?.impressions?Number(((value.clicks/value.impressions)*100).toFixed(2)):0,conversionRate:value?.clicks?Number(((value.conversions/value.clicks)*100).toFixed(2)):0});

app.get("/api/v1/ads/serve",rateLimit(600,60_000),(req,res)=>{const input=z.object({placement:z.string().regex(/^[A-Z0-9_]{3,80}$/),visitorId:z.string().min(8).max(100).optional(),channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional()}).safeParse(req.query);if(!input.success)return res.status(400).json({error:{message:"广告位参数无效"}});const db=readDb(),center=db.adCenter!,placement=center.placements.find(item=>item.code===input.data.placement&&item.enabled),day=beijingNow().day;if(!placement)return res.status(404).json({error:{message:"广告位不存在或已关闭"}});const device=adDevice(String(req.headers["user-agent"]||"")),visitor=input.data.visitorId?adVisitor(input.data.visitorId):"";const now=Date.now();let candidates=center.deliveries.filter(delivery=>{if(delivery.placementId!==placement.id||delivery.status!=="active")return false;if(delivery.startAt&&Date.parse(delivery.startAt)>now)return false;if(delivery.endAt&&Date.parse(delivery.endAt)<now)return false;if(input.data.channel&&delivery.channels.length&&!delivery.channels.includes(input.data.channel))return false;if(!delivery.devices.includes("all")&&!delivery.devices.includes(device))return false;const creative=center.creatives.find(item=>item.id===delivery.creativeId&&item.status==="active"),product=center.products.find(item=>item.id===delivery.productId&&item.status==="active");if(!creative||!product||!placement.allowedTypes.includes(creative.type))return false;const metric=center.daily[day]?.[delivery.id];if(delivery.dailyImpressionLimit&&((metric?.impressions||0)>=delivery.dailyImpressionLimit))return false;if(visitor&&delivery.userDailyFrequency&&metric?.uniqueImpressions.includes(visitor)){const count=metric.channels[`visitor:${visitor}`]?.impressions||0;if(count>=delivery.userDailyFrequency)return false;}return true;});
  updateDb(value=>{const daily=value.adCenter!.daily[day] ||= {};const metric=daily[`placement:${placement.id}`] ||= newAdMetric();metric.requests+=1;if(candidates.length)metric.fills+=1;});
  if(!candidates.length){const fallback=center.creatives.find(item=>item.id===placement.fallbackCreativeId&&item.status==="active");return res.json({data:fallback?{deliveryId:"",creativeId:fallback.id,placementId:placement.id,type:fallback.type,image:fallback.image,title:fallback.title,description:fallback.description,buttonText:fallback.buttonText,clickUrl:fallback.targetUrl}:null});}
  candidates=candidates.sort((a,b)=>b.weight-a.weight);let selected=candidates[0];if(placement.strategy!=="fixed"){const total=candidates.reduce((sum,item)=>sum+item.weight,0);let point=Math.random()*total;selected=candidates.find(item=>(point-=item.weight)<=0)||candidates[0];}const creative=center.creatives.find(item=>item.id===selected.creativeId)!,product=center.products.find(item=>item.id===selected.productId)!;const query=new URLSearchParams();if(input.data.visitorId)query.set("vid",input.data.visitorId);if(input.data.channel)query.set("channel",input.data.channel);return res.json({data:{deliveryId:selected.id,creativeId:creative.id,placementId:placement.id,productId:product.id,type:creative.type,image:creative.image,title:creative.title||product.name,description:creative.description,buttonText:creative.buttonText,clickUrl:`/api/v1/ads/click/${selected.id}?${query}`,recommendedSize:placement.recommendedSize}});
});
app.post("/api/v1/ads/impression",rateLimit(1200,60_000),(req,res)=>{const input=z.object({deliveryId:z.string().uuid(),visitorId:z.string().min(8).max(100),channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional()}).safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"广告展示数据无效"}});const visitor=adVisitor(input.data.visitorId),day=beijingNow().day;updateDb(db=>{if(!db.adCenter!.deliveries.some(item=>item.id===input.data.deliveryId))return;const metric=(db.adCenter!.daily[day] ||= {})[input.data.deliveryId] ||= newAdMetric();metric.impressions+=1;if(!metric.uniqueImpressions.includes(visitor))metric.uniqueImpressions.push(visitor);const channel=input.data.channel||"natural",channelMetric=metric.channels[channel] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[],conversions:0};channelMetric.impressions+=1;if(!channelMetric.uniqueImpressions.includes(visitor))channelMetric.uniqueImpressions.push(visitor);const frequency=metric.channels[`visitor:${visitor}`] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[],conversions:0};frequency.impressions+=1;});return res.json({data:{accepted:true}});});
app.get("/api/v1/ads/click/:deliveryId",rateLimit(300,60_000),(req,res)=>{const input=z.object({vid:z.string().min(8).max(100).optional(),channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional()}).safeParse(req.query);const db=readDb(),delivery=db.adCenter!.deliveries.find(item=>item.id===req.params.deliveryId),creative=delivery&&db.adCenter!.creatives.find(item=>item.id===delivery.creativeId),product=delivery&&db.adCenter!.products.find(item=>item.id===delivery.productId);if(!delivery||!creative||!product)return res.status(404).send("广告不存在");const target=creative.targetUrl||product.targetUrl,visitor=input.success&&input.data.vid?adVisitor(input.data.vid):adVisitor(`${clientIp(req)}|${req.headers["user-agent"]||""}`),day=beijingNow().day;updateDb(value=>{const metric=(value.adCenter!.daily[day] ||= {})[delivery.id] ||= newAdMetric();metric.clicks+=1;if(!metric.uniqueClicks.includes(visitor))metric.uniqueClicks.push(visitor);const channel=input.success?(input.data.channel||"natural"):"natural",channelMetric=metric.channels[channel] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[],conversions:0};channelMetric.clicks+=1;if(!channelMetric.uniqueClicks.includes(visitor))channelMetric.uniqueClicks.push(visitor);});return res.redirect(302,target);});
app.post("/api/v1/ads/conversion",rateLimit(300,60_000),(req,res)=>{const input=z.object({deliveryId:z.string().uuid(),event:z.string().trim().min(1).max(40)}).safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"转化数据无效"}});const day=beijingNow().day;updateDb(db=>{if(!db.adCenter!.deliveries.some(item=>item.id===input.data.deliveryId))return;const metric=(db.adCenter!.daily[day] ||= {})[input.data.deliveryId] ||= newAdMetric();metric.conversions+=1;});return res.json({data:{accepted:true}});});

app.get("/api/v1/admin/ad-center",authenticateAdmin,(_req,res)=>{const db=readDb(),center=db.adCenter!,today=beijingNow().day;const aggregate=(ids:string[])=>{const total=newAdMetric();for(const [day,metrics] of Object.entries(center.daily)){void day;for(const id of ids){const value=metrics[id];if(!value)continue;total.requests+=value.requests;total.fills+=value.fills;total.impressions+=value.impressions;total.clicks+=value.clicks;total.conversions+=value.conversions;value.uniqueImpressions.forEach(visitor=>{if(!total.uniqueImpressions.includes(visitor))total.uniqueImpressions.push(visitor);});value.uniqueClicks.forEach(visitor=>{if(!total.uniqueClicks.includes(visitor))total.uniqueClicks.push(visitor);});}}return adMetricSummary(total);};const deliveryIds=center.deliveries.map(item=>item.id),todayMetric=newAdMetric();for(const id of deliveryIds){const value=center.daily[today]?.[id];if(!value)continue;todayMetric.impressions+=value.impressions;todayMetric.clicks+=value.clicks;todayMetric.conversions+=value.conversions;value.uniqueImpressions.forEach(v=>{if(!todayMetric.uniqueImpressions.includes(v))todayMetric.uniqueImpressions.push(v);});value.uniqueClicks.forEach(v=>{if(!todayMetric.uniqueClicks.includes(v))todayMetric.uniqueClicks.push(v);});}return res.json({data:{...center,overview:{today:adMetricSummary(todayMetric),total:aggregate(deliveryIds),activeProducts:center.products.filter(item=>item.status==="active").length,activeDeliveries:center.deliveries.filter(item=>item.status==="active").length},productStats:center.products.map(item=>({id:item.id,name:item.name,...aggregate(center.deliveries.filter(value=>value.productId===item.id).map(value=>value.id))})).sort((a,b)=>b.clicks-a.clicks),creativeStats:center.creatives.map(item=>({id:item.id,name:item.name,image:item.image,type:item.type,productId:item.productId,...aggregate(center.deliveries.filter(value=>value.creativeId===item.id).map(value=>value.id))})).sort((a,b)=>b.clicks-a.clicks),placementStats:center.placements.map(item=>({id:item.id,name:item.name,code:item.code,siteId:item.siteId,...aggregate(center.deliveries.filter(value=>value.placementId===item.id).map(value=>value.id))})).sort((a,b)=>b.clicks-a.clicks)}});});
const adCrud=(collection:"products"|"creatives"|"placements"|"deliveries",schema:z.ZodTypeAny)=>{app.post(`/api/v1/admin/ad-center/${collection}`,authenticateAdmin,(req,res)=>{const input=schema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"广告资料格式错误，请检查必填项"}});const now=new Date().toISOString();let created:any;updateDb(db=>{created={id:randomUUID(),...(input.data as Record<string,unknown>),...(["products","creatives","deliveries"].includes(collection)?{createdAt:now,updatedAt:now}:{})};(db.adCenter![collection] as any[]).push(created);});return res.status(201).json({data:created});});app.put(`/api/v1/admin/ad-center/${collection}/:id`,authenticateAdmin,(req,res)=>{const input=schema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"广告资料格式错误，请检查必填项"}});let updated:any;updateDb(db=>{const item=(db.adCenter![collection] as any[]).find(value=>value.id===req.params.id);if(item){Object.assign(item,input.data,...(["products","creatives","deliveries"].includes(collection)?[{updatedAt:new Date().toISOString()}]:[]));updated=item;}});if(!updated)return res.status(404).json({error:{message:"记录不存在"}});return res.json({data:updated});});app.delete(`/api/v1/admin/ad-center/${collection}/:id`,authenticateAdmin,(req,res)=>{let blocked=false,found=false;updateDb(db=>{const center=db.adCenter!;found=(center[collection] as any[]).some(value=>value.id===req.params.id);if(collection==="products")blocked=center.creatives.some(value=>value.productId===req.params.id)||center.deliveries.some(value=>value.productId===req.params.id);if(collection==="creatives")blocked=center.deliveries.some(value=>value.creativeId===req.params.id);if(collection==="placements")blocked=center.deliveries.some(value=>value.placementId===req.params.id);if(!blocked)(center[collection] as any[])=(center[collection] as any[]).filter(value=>value.id!==req.params.id);});if(blocked)return res.status(409).json({error:{message:"该记录正在被素材或投放计划使用，不能删除"}});if(!found)return res.status(404).json({error:{message:"记录不存在"}});return res.json({data:{deleted:true}});});};
adCrud("products",adProductSchema);adCrud("creatives",adCreativeSchema);adCrud("placements",adPlacementSchema);adCrud("deliveries",adDeliverySchema);

const newsCategorySchema=z.object({name:z.string().trim().min(1).max(40),slug:z.string().trim().regex(/^[a-z0-9-]{1,60}$/),enabled:z.boolean().default(true),sort:z.number().int().min(0).max(9999).default(0)});
const newsArticleSchema=z.object({title:z.string().trim().min(1).max(180),slug:z.string().trim().regex(/^[a-z0-9-]{1,180}$/),summary:z.string().trim().max(500).default(""),cover:assetLocationSchema.or(z.literal("")),content:z.string().max(200000),source:z.string().trim().max(80).default("5K新闻"),author:z.string().trim().max(80).default(""),categoryId:z.string().uuid().or(z.literal("")),tags:z.array(z.string().trim().min(1).max(30)).max(20).default([]),status:z.enum(["draft","scheduled","published","offline"]),featured:z.boolean().default(false),hot:z.boolean().default(false),sort:z.number().int().min(0).max(999999).default(0),scheduledAt:z.string().datetime().or(z.literal("")).default("")});
const cleanArticleHtml=(value:string)=>value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,"").replace(/javascript:/gi,"");
const publicArticle=(db:Database,item:NonNullable<Database["news"]>["articles"][number],detail=false)=>({id:item.id,title:item.title,slug:item.slug,summary:item.summary,cover:item.cover,content:detail?item.content:undefined,source:item.source,author:item.author,category:db.news!.categories.find(category=>category.id===item.categoryId)||null,tags:item.tagIds.map(id=>db.news!.tags.find(tag=>tag.id===id)).filter(Boolean),featured:item.featured,hot:item.hot,views:item.viewCount,comments:item.commentCount,publishedAt:item.publishedAt});
const isNewsPublished=(item:NonNullable<Database["news"]>["articles"][number])=>item.status==="published"||(item.status==="scheduled"&&Boolean(item.scheduledAt)&&Date.parse(item.scheduledAt)<=Date.now());

app.get("/api/v1/news/config", (_req,res)=>{const db=readDb();return res.json({data:{categories:db.news!.categories.filter(item=>item.enabled).sort((a,b)=>a.sort-b.sort),tags:db.news!.tags}});});
app.get("/api/v1/news/articles", (req,res)=>{const input=z.object({page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(30).default(10),category:z.string().max(60).optional(),tag:z.string().max(40).optional(),q:z.string().trim().max(100).optional()}).safeParse(req.query);if(!input.success)return res.status(400).json({error:{message:"新闻筛选条件无效"}});const db=readDb();let values=db.news!.articles.filter(isNewsPublished);if(input.data.category)values=values.filter(item=>db.news!.categories.find(category=>category.id===item.categoryId)?.slug===input.data.category);if(input.data.tag)values=values.filter(item=>item.tagIds.some(id=>db.news!.tags.find(tag=>tag.id===id)?.slug===input.data.tag));if(input.data.q){const q=input.data.q.toLowerCase();values=values.filter(item=>`${item.title} ${item.summary} ${item.source}`.toLowerCase().includes(q));}values.sort((a,b)=>Number(b.featured)-Number(a.featured)||b.sort-a.sort||Date.parse(b.publishedAt||b.createdAt)-Date.parse(a.publishedAt||a.createdAt));const start=(input.data.page-1)*input.data.pageSize;return res.json({data:{items:values.slice(start,start+input.data.pageSize).map(item=>publicArticle(db,item)),page:input.data.page,pageSize:input.data.pageSize,total:values.length,hasMore:start+input.data.pageSize<values.length}});});
app.get("/api/v1/news/articles/:slug", (req,res)=>{const db=readDb(),item=db.news!.articles.find(article=>(article.slug===req.params.slug||article.id===req.params.slug)&&isNewsPublished(article));if(!item)return res.status(404).json({error:{message:"新闻不存在或尚未发布"}});updateDb(value=>{value.news!.articles.find(article=>article.id===item.id)!.viewCount+=1;});const related=db.news!.articles.filter(article=>article.id!==item.id&&isNewsPublished(article)&&(article.categoryId===item.categoryId||article.tagIds.some(id=>item.tagIds.includes(id)))).slice(0,6).map(article=>publicArticle(db,article));return res.json({data:{article:publicArticle(db,item,true),related}});});

app.get("/api/v1/admin/news",authenticateAdmin,(_req,res)=>{const db=readDb();return res.json({data:{categories:[...db.news!.categories].sort((a,b)=>a.sort-b.sort),tags:db.news!.tags,articles:[...db.news!.articles].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)).map(item=>({...item,tags:item.tagIds.map(id=>db.news!.tags.find(tag=>tag.id===id)?.name).filter(Boolean)}))}});});
app.post("/api/v1/admin/news/categories",authenticateAdmin,(req,res)=>{const input=newsCategorySchema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"分类资料格式错误"}});let created!:NonNullable<Database["news"]>["categories"][number];try{updateDb(db=>{if(db.news!.categories.some(item=>item.slug===input.data.slug))throw new Error("duplicate");created={id:randomUUID(),...input.data};db.news!.categories.push(created);});}catch{return res.status(409).json({error:{message:"分类标识已存在"}});}return res.status(201).json({data:created});});
app.patch("/api/v1/admin/news/categories/:id",authenticateAdmin,(req,res)=>{const input=newsCategorySchema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"分类资料格式错误"}});let updated;try{updateDb(db=>{if(db.news!.categories.some(item=>item.id!==req.params.id&&item.slug===input.data.slug))throw new Error("duplicate");const item=db.news!.categories.find(value=>value.id===req.params.id);if(!item)throw new Error("missing");Object.assign(item,input.data);updated=item;});}catch(error){return res.status(error instanceof Error&&error.message==="duplicate"?409:404).json({error:{message:error instanceof Error&&error.message==="duplicate"?"分类标识已存在":"分类不存在"}});}return res.json({data:updated});});
app.delete("/api/v1/admin/news/categories/:id",authenticateAdmin,(req,res)=>{let used=false;updateDb(db=>{used=db.news!.articles.some(item=>item.categoryId===req.params.id);if(!used)db.news!.categories=db.news!.categories.filter(item=>item.id!==req.params.id);});if(used)return res.status(409).json({error:{message:"该分类下存在文章，不能删除"}});return res.json({data:{deleted:true}});});
app.post("/api/v1/admin/news/articles",authenticateAdmin,(req,res)=>{const input=newsArticleSchema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"文章资料格式错误，请检查标题、路径、分类和发布时间"}});let created;try{updateDb(db=>{if(db.news!.articles.some(item=>item.slug===input.data.slug))throw new Error("duplicate");if(input.data.categoryId&&!db.news!.categories.some(item=>item.id===input.data.categoryId))throw new Error("category");const tagIds=input.data.tags.map(name=>{let tag=db.news!.tags.find(item=>item.name===name);if(!tag){tag={id:randomUUID(),name,slug:`tag-${createHash("sha1").update(name).digest("hex").slice(0,10)}`};db.news!.tags.push(tag);}return tag.id;});const now=new Date().toISOString();created={id:randomUUID(),...input.data,content:cleanArticleHtml(input.data.content),tagIds,viewCount:0,commentCount:0,publishedAt:input.data.status==="published"?now:"",createdAt:now,updatedAt:now};delete (created as Record<string,unknown>).tags;db.news!.articles.push(created as NonNullable<Database["news"]>["articles"][number]);});}catch(error){return res.status(error instanceof Error&&error.message==="duplicate"?409:400).json({error:{message:error instanceof Error&&error.message==="duplicate"?"文章路径已存在":"所选分类不存在"}});}return res.status(201).json({data:created});});
app.put("/api/v1/admin/news/articles/:id",authenticateAdmin,(req,res)=>{const input=newsArticleSchema.safeParse(req.body);if(!input.success)return res.status(400).json({error:{message:"文章资料格式错误，请检查标题、路径、分类和发布时间"}});let updated;try{updateDb(db=>{const item=db.news!.articles.find(value=>value.id===req.params.id);if(!item)throw new Error("missing");if(db.news!.articles.some(value=>value.id!==item.id&&value.slug===input.data.slug))throw new Error("duplicate");const tagIds=input.data.tags.map(name=>{let tag=db.news!.tags.find(value=>value.name===name);if(!tag){tag={id:randomUUID(),name,slug:`tag-${createHash("sha1").update(name).digest("hex").slice(0,10)}`};db.news!.tags.push(tag);}return tag.id;});const wasPublished=isNewsPublished(item);Object.assign(item,input.data,{content:cleanArticleHtml(input.data.content),tagIds,updatedAt:new Date().toISOString()});delete (item as unknown as Record<string,unknown>).tags;if(input.data.status==="published"&&!wasPublished)item.publishedAt=new Date().toISOString();updated=item;});}catch(error){const message=error instanceof Error?error.message:"";return res.status(message==="duplicate"?409:404).json({error:{message:message==="duplicate"?"文章路径已存在":"文章不存在"}});}return res.json({data:updated});});
app.delete("/api/v1/admin/news/articles/:id",authenticateAdmin,(req,res)=>{let found=false;updateDb(db=>{found=db.news!.articles.some(item=>item.id===req.params.id);db.news!.articles=db.news!.articles.filter(item=>item.id!==req.params.id);});if(!found)return res.status(404).json({error:{message:"文章不存在"}});return res.json({data:{deleted:true}});});

app.patch("/api/v1/admin/site", authenticateAdmin, (req, res) => {
  const input = z
    .object({
      navigationDisplayMode: z.enum(["text", "icon"]).default("text"),
      domain: z.string().trim().min(3).max(100),
      topText: z.string().trim().min(1).max(120),
      footerText: z.string().trim().max(300),
      contactTopText: z.string().trim().min(1).max(60).default("商务联系"),
      contactText: z.string().trim().min(1).max(160).default("商务合作 | Telegram : @dahe32123"),
      contactUrl: clickLocationSchema.refine(value=>value!=="","商务合作链接不能为空"),
      title: z.string().trim().min(1).max(80),
      subtitle: z.string().trim().max(160),
      datingPriceText: z.string().max(1000).default(""),
      adSlots:z.array(z.object({id:z.string().regex(/^[a-z0-9-]{1,60}$/i),name:z.string().trim().min(1).max(60),position:z.enum(["popup","below-banner","before-dating","after-dating","bottom-floating"]),enabled:z.boolean(),code:z.string().max(5000)})).length(5),
      bannerImage: assetLocationSchema,
      bannerLink: clickLocationSchema.default(""),
      banners: z.array(z.object({ id:z.string().regex(/^[a-z0-9-]{1,80}$/i), image:assetLocationSchema, link:clickLocationSchema, enabled:z.boolean(),adTrackingToken:z.string().max(1000).optional() })).max(30),
      floatingAds: z.array(z.object({ id:z.string().regex(/^[a-z0-9-]{1,80}$/i), image:assetLocationSchema, link:clickLocationSchema, enabled:z.boolean(),adTrackingToken:z.string().max(1000).optional() })).max(30),
      popups: z.array(z.object({
        id: z.string().regex(/^[a-z0-9-]{1,80}$/i),
        title: z.string().trim().max(100),
        description: z.string().trim().max(500),
        enabled: z.boolean(),
        image: assetLocationSchema.or(z.literal("")),
        link: clickLocationSchema,
        adTrackingToken: z.string().max(1000).optional(),
      })).max(30),
      popup: z.object({
        title: z.string().trim().min(1).max(100),
        description: z.string().trim().max(500),
        enabled: z.boolean(),
        image: assetLocationSchema,
        link: clickLocationSchema,
      }),
    })
    .safeParse(req.body);
  if (!input.success) {
    const issue=input.error.issues[0];
    return res.status(400).json({ error: { message: `站点设置格式错误：${issue?.path.join(".") || "未知字段"} ${issue?.message || "内容无效"}` } });
  }
  updateDb((db) => {
    db.site = { ...input.data, popup: input.data.popups[0] || input.data.popup };
  });
  return res.json({ data: input.data });
});

async function syncTaggedNavigationIcons() {
  const base=process.env.AD_CENTER_INTERNAL_URL||"",key=process.env.AD_CENTER_INTEGRATION_KEY||"";
  if(!base||!key)throw new Error("广告中心集成尚未配置");
  const response=await fetch(`${base.replace(/\/$/,"")}/v1/integrations/navigation/catalog?type=icon`,{headers:{"x-integration-key":key},signal:AbortSignal.timeout(8000)});
  const payload=await response.json();
  if(!response.ok)throw new Error(payload?.error?.message||"广告中心暂时不可用");
  const tagItems=(payload.data?.tags||[]) as Array<{id:string;name:string;enabled?:boolean}>;
  const tags=new Map<string,string>(tagItems.filter(item=>item.enabled!==false).map(item=>[item.id,item.name]));
  const disabledTagNames=new Set(tagItems.filter(item=>item.enabled===false).map(item=>item.name));
  const creatives=(payload.data?.creatives||[]) as Array<{id:string;productId:string;productName:string;name:string;image:string;size?:number;enabled?:boolean;recommended?:boolean;recommendedUntil?:string|null;tagIds:string[]}>;
  const creativeOrder=new Map(creatives.map((item,index)=>[`ad-${item.id}`,index]));
  let applied=0;
  updateDb(db=>{
    const knownTagIds=new Set(tagItems.map(item=>item.id));
    db.categories=(db.categories||[]).filter(category=>{
      const ownedTagId=category.id.startsWith("tag-")?category.id.slice(4):"";
      if(ownedTagId&&knownTagIds.has(ownedTagId)&&!tags.has(ownedTagId))return false;
      return !disabledTagNames.has(category.name);
    });
    for(const [tagId,name] of tags){
      const categoryId=`tag-${tagId}`;
      const existing=db.categories.find(category=>category.id===categoryId);
      if(existing)existing.name=name;
      else if(!db.categories.some(category=>category.name===name))db.categories.push({id:categoryId,name,links:[]});
    }
    for(const category of db.categories||[]){
      const ownedTagId=category.id.startsWith("tag-")?category.id.slice(4):"";
      const tagIds=ownedTagId&&tags.has(ownedTagId)?[ownedTagId]:[...tags].filter(([,name])=>name===category.name).map(([id])=>id);
      if(!tagIds.length)continue;
      const existing=new Map(category.links.filter(link=>link.id.startsWith("ad-")).map(link=>[link.id,link]));
      const products=new Set<string>();
      const matched=creatives.filter(item=>{
        if(item.enabled===false||!item.tagIds?.some(id=>tagIds.includes(id))||products.has(item.productId))return false;
        products.add(item.productId);
        return true;
      });
      // Tagged categories are authoritative: an active creative that was moved
      // to another tag must not remain in its previous category.
      const retained=category.links.filter(link=>!link.id.startsWith("ad-"));
      category.links=[...retained,...matched.map(item=>{
        const id=`ad-${item.id}`,previous=existing.get(id);
        applied+=previous?0:1;
        return {id,name:item.name||item.productName,url:previous?.url||"",image:item.image,imageSize:item.size||0,enabled:true,adTrackingToken:previous?.adTrackingToken,recommended:Boolean(item.recommended),recommendedUntil:item.recommendedUntil||null};
      })];
      category.links.sort((left,right)=>(creativeOrder.get(left.id)??Number.MAX_SAFE_INTEGER)-(creativeOrder.get(right.id)??Number.MAX_SAFE_INTEGER));
    }
    const tagCategorySignatures=new Set(db.categories.filter(category=>category.id.startsWith("tag-")).map(category=>category.links.map(link=>link.id).sort().join("|" )).filter(Boolean));
    db.categories=db.categories.filter(category=>category.id.startsWith("tag-")||category.links.some(link=>!link.id.startsWith("ad-"))||!tagCategorySignatures.has(category.links.map(link=>link.id).sort().join("|")));
    const categoryOrder=new Map([...tags.values()].map((name,index)=>[name,index]));
    db.categories=(db.categories||[]).map((category,index)=>({category,index})).sort((left,right)=>(categoryOrder.get(left.category.name)??Number.MAX_SAFE_INTEGER)-(categoryOrder.get(right.category.name)??Number.MAX_SAFE_INTEGER)||left.index-right.index).map(item=>item.category);
  });
  navigationPresentationCache=undefined;
  navigationPresentationExpiresAt=0;
  return applied;
}

async function syncAndPublishNavigation() {
  const autoApplied=await syncTaggedNavigationIcons();
  await optimizeOversizedNavigationIcons();
  const database=readDb(),requests=new Map<string,"icon"|"banner"|"popup">();
  for(const category of database.categories||[])for(const link of category.links||[])if(link.id.startsWith("ad-"))requests.set(link.id.slice(3),"icon");
  for(const banner of database.site.banners||[])if(banner.id.startsWith("ad-"))requests.set(banner.id.slice(3),"banner");
  for(const item of database.site.floatingAds||[])if(item.id.startsWith("ad-"))requests.set(item.id.slice(3),"banner");
  for(const popup of database.site.popups||[])if(popup.id.startsWith("ad-"))requests.set(popup.id.slice(3),"popup");
  const tracking=new Map<string,{token:string;clickUrl:string;targetUrl:string}>(),base=process.env.AD_CENTER_INTERNAL_URL||"",key=process.env.AD_CENTER_INTEGRATION_KEY||"";
  await Promise.all([...requests].map(async ([id,type])=>{try{const response=await fetch(`${base.replace(/\/$/,"")}/v1/integrations/navigation/tracking`,{method:"POST",headers:{"content-type":"application/json","x-integration-key":key},body:JSON.stringify({productAssetId:id,type}),signal:AbortSignal.timeout(8000)});if(response.ok)tracking.set(id,(await response.json()).data);}catch{/* Keep publishing other valid items. */}}));
  if(tracking.size)updateDb(db=>{for(const category of db.categories||[])for(const link of category.links||[]){const value=link.id.startsWith("ad-")?tracking.get(link.id.slice(3)):undefined;if(value)Object.assign(link,{url:value.targetUrl,adTrackingToken:value.token});}for(const item of db.site.banners||[]){const value=item.id.startsWith("ad-")?tracking.get(item.id.slice(3)):undefined;if(value)Object.assign(item,{link:value.targetUrl,adTrackingToken:value.token});}for(const item of db.site.popups||[]){const value=item.id.startsWith("ad-")?tracking.get(item.id.slice(3)):undefined;if(value)Object.assign(item,{link:value.targetUrl,adTrackingToken:value.token});}for(const item of db.site.floatingAds||[]){const value=item.id.startsWith("ad-")?tracking.get(item.id.slice(3)):undefined;if(value)Object.assign(item,{link:value.targetUrl,adTrackingToken:value.token});}});
  const published=publishSiteContent();
  return {...published,autoApplied,publishedAt:new Date().toISOString()};
}

app.post("/api/v1/admin/publish", authenticateAdmin, async (_req, res) => {
  try{return res.json({data:await syncAndPublishNavigation()});}catch(error){return res.status(502).json({error:{message:`自动同步导航分类失败：${error instanceof Error?error.message:"未知错误"}`}});}
});

if(process.env.NAVIGATION_BACKGROUND_JOBS!=='false')setTimeout(()=>{void syncAndPublishNavigation().catch(error=>console.error("Initial navigation catalog refresh failed",error));},2000).unref();

app.post("/api/v1/integrations/ad-center/remove-product", authenticateAdCenterIntegration, (req, res) => {
  const input = z.object({ productId:z.string().uuid(), productAssetIds:z.array(z.string().uuid()).min(1).max(1000) }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error:{ message:"产品下架参数无效" } });
  const ids = new Set(input.data.productAssetIds.map(id => `ad-${id}`));
  let removed = 0;
  updateDb(db => {
    for (const category of db.categories || []) {
      const before = category.links.length;
      category.links = category.links.filter(item => !ids.has(item.id));
      removed += before - category.links.length;
    }
    const beforeBanners = db.site.banners?.length || 0;
    db.site.banners = (db.site.banners || []).filter(item => !ids.has(item.id));
    removed += beforeBanners - db.site.banners.length;
    const firstBanner = db.site.banners.find(item => item.enabled) || db.site.banners[0];
    db.site.bannerImage = firstBanner?.image || "";
    db.site.bannerLink = firstBanner?.link || "";

    const beforePopups = db.site.popups?.length || 0;
    db.site.popups = (db.site.popups || []).filter(item => !ids.has(item.id));
    removed += beforePopups - db.site.popups.length;
    db.site.popup = db.site.popups[0] || { ...db.site.popup, enabled:false, image:"", link:"" };

    const beforeFloating = db.site.floatingAds?.length || 0;
    db.site.floatingAds = (db.site.floatingAds || []).filter(item => !ids.has(item.id));
    removed += beforeFloating - db.site.floatingAds.length;
  });
  const published = publishSiteContent();
  return res.json({ data:{ removed, productId:input.data.productId, ...published } });
});

app.get("/api/v1/admin/ad-catalog", authenticateAdmin, async (_req, res) => {
  const base = process.env.AD_CENTER_INTERNAL_URL || "";
  const key = process.env.AD_CENTER_INTEGRATION_KEY || "";
  if (!base || !key)
    return res.status(503).json({ error: { message: "广告中心集成尚未配置" } });
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/v1/integrations/navigation/catalog`, {
      headers: { "x-integration-key": key },
      signal: AbortSignal.timeout(8000),
    });
    const payload = await response.json();
    if (!response.ok)
      return res.status(502).json({ error: { message: payload?.error?.message || "广告中心暂时不可用" } });
    return res.json({ data: payload.data });
  } catch {
    return res.status(502).json({ error: { message: "无法连接广告中心，请稍后重试" } });
  }
});

app.post("/api/v1/admin/ad-catalog/apply", authenticateAdmin, async (req, res) => {
  const input = z.object({
    type: z.enum(["icon", "banner", "popup", "floating"]),
    categoryId: z.string().max(80).optional(),
    creative: z.object({
      id: z.string().uuid(),
      productName: z.string().trim().min(1).max(100),
      name: z.string().trim().min(1).max(160),
      image: assetLocationSchema,
      targetUrl: z.string().url().max(2000).or(z.literal("")),
      size: z.number().int().nonnegative().optional(),
      recommended: z.boolean().optional(),
      recommendedUntil: z.string().datetime().nullable().optional(),
    }),
  }).safeParse(req.body);
  if (!input.success)
    return res.status(400).json({ error: { message: "广告素材资料不完整" } });
  const item = input.data.creative;
  const id = `ad-${item.id}`;
  const base=process.env.AD_CENTER_INTERNAL_URL||"",key=process.env.AD_CENTER_INTEGRATION_KEY||"";
  const trackingType=input.data.type==="floating"?"banner":input.data.type;
  const trackingResponse=await fetch(`${base.replace(/\/$/,"")}/v1/integrations/navigation/tracking`,{method:"POST",headers:{"content-type":"application/json","x-integration-key":key},body:JSON.stringify({productAssetId:item.id,type:trackingType})});
  const trackingPayload=await trackingResponse.json();
  if(!trackingResponse.ok)return res.status(502).json({error:{message:trackingPayload?.error?.message||"广告追踪凭证生成失败"}});
  const tracking=trackingPayload.data as {token:string;clickUrl:string;targetUrl:string};
  updateDb((db) => {
    db.categories ||= [];
    db.site.banners ||= [];
    db.site.popups ||= [];
    db.site.floatingAds ||= [];
    if (input.data.type === "icon") {
      const category = db.categories.find((value) => value.id === input.data.categoryId);
      if (!category) throw new Error("target-category-missing");
      for (const value of db.categories)
        value.links = value.links.filter((link) => link.id !== id);
      const link = { id, name: item.productName, url: tracking.targetUrl, image: item.image, imageSize: item.size || 0, enabled: true, adTrackingToken:tracking.token, recommended:Boolean(item.recommended), recommendedUntil:item.recommendedUntil || null };
      category.links.push(link);
    } else if (input.data.type === "banner") {
      const banner = { id, image: item.image, link: tracking.targetUrl, enabled: true, adTrackingToken:tracking.token };
      const index = db.site.banners.findIndex((value) => value.id === id);
      if (index >= 0) db.site.banners[index] = banner; else db.site.banners.push(banner);
    } else if (input.data.type === "popup") {
      const popup = { id, title: item.productName, description: "", image: item.image, link: tracking.targetUrl, enabled: true, adTrackingToken:tracking.token };
      const index = db.site.popups.findIndex((value) => value.id === id);
      if (index >= 0) db.site.popups[index] = popup; else db.site.popups.push(popup);
      db.site.popup = db.site.popups[0] || db.site.popup;
    } else {
      const floating = { id, image: item.image, link: tracking.targetUrl, enabled: true, adTrackingToken:tracking.token };
      const index = db.site.floatingAds.findIndex((value) => value.id === id);
      if (index >= 0) db.site.floatingAds[index] = floating; else db.site.floatingAds.push(floating);
    }
  });
  return res.json({ data: { applied: true, id } });
});

app.post("/api/v1/admin/ad-catalog/remove", authenticateAdmin, (req, res) => {
  const input = z.object({ type:z.enum(["icon","banner","popup","floating"]), creativeId:z.string().uuid(), categoryId:z.string().max(80).optional() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error:{ message:"移除参数无效" } });
  const id=`ad-${input.data.creativeId}`;
  let removed=false;
  updateDb(db=>{
    if(input.data.type==="icon"){
      const category=(db.categories||[]).find(value=>value.id===input.data.categoryId);
      if(!category)return;
      const count=category.links.length;
      category.links=category.links.filter(link=>link.id!==id);
      removed=count!==category.links.length;
    }else if(input.data.type==="banner"){
      const count=db.site.banners?.length||0;
      db.site.banners=(db.site.banners||[]).filter(item=>item.id!==id);
      removed=count!==db.site.banners.length;
    }else if(input.data.type==="popup"){
      const count=db.site.popups?.length||0;
      db.site.popups=(db.site.popups||[]).filter(item=>item.id!==id);
      db.site.popup=db.site.popups[0]||db.site.popup;
      removed=count!==db.site.popups.length;
    }else{
      const count=db.site.floatingAds?.length||0;
      db.site.floatingAds=(db.site.floatingAds||[]).filter(item=>item.id!==id);
      removed=count!==db.site.floatingAds.length;
    }
  });
  return res.json({data:{removed}});
});

app.post("/api/v1/admin/ad-catalog/reorder-icons", authenticateAdmin, (req, res) => {
  const input=z.object({categoryId:z.string().max(80),creativeIds:z.array(z.string().uuid()).max(200)}).safeParse(req.body);
  if(!input.success)return res.status(400).json({error:{message:"图标排序参数无效"}});
  let saved=false;
  updateDb(db=>{
    const category=(db.categories||[]).find(item=>item.id===input.data.categoryId);
    if(!category)return;
    const requested=input.data.creativeIds.map(id=>`ad-${id}`);
    const order=new Map(requested.map((id,index)=>[id,index]));
    const adLinks=category.links.filter(link=>link.id.startsWith("ad-"));
    const otherLinks=category.links.filter(link=>!link.id.startsWith("ad-"));
    adLinks.sort((a,b)=>(order.get(a.id)??Number.MAX_SAFE_INTEGER)-(order.get(b.id)??Number.MAX_SAFE_INTEGER));
    category.links=[...adLinks,...otherLinks];
    saved=true;
  });
  if(!saved)return res.status(404).json({error:{message:"目标分类不存在"}});
  return res.json({data:{saved:true}});
});

const linkSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/i),
  name: z.string().trim().min(1).max(40),
  url: clickLocationSchema.refine((value) => value !== "", "跳转链接不能为空"),
  image: assetLocationSchema.or(z.literal("")),
  imageSize: z.number().int().nonnegative().max(100 * 1024 * 1024).optional(),
  enabled: z.boolean().default(true),
  adTrackingToken: z.string().max(1000).optional(),
});
const categorySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/i),
  name: z.string().trim().min(1).max(30),
  links: z.array(linkSchema).max(100),
});
const profileSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/i),
  name: z.string().trim().min(1).max(40),
  image: assetLocationSchema,
  targetUrl: z.string().url().max(2000).or(z.literal("")),
  likes: z.number().int().min(0),
  distance: z.string().max(30),
  age: z.number().int().min(18).max(99),
  height: z.number().int().min(100).max(250),
  weight: z.number().int().min(20).max(300),
  bust: z.string().max(20),
  description: z.string().max(100),
  priceShort: z.number().min(0),
  priceNight: z.number().min(0),
  priceText: z.string().max(1000).optional().default(""),
});

app.put("/api/v1/admin/content", authenticateAdmin, (req, res) => {
  const input = z
    .object({
      categories: z.array(categorySchema).max(50),
      profiles: z.array(profileSchema).max(200),
    })
    .safeParse(req.body);
  if (!input.success) {
    const issue = input.error.issues[0];
    const path = issue?.path || [];
    const fields: Record<string, string> = { id: "编号", name: "名称", url: "跳转链接", image: "图标", enabled: "启用状态" };
    let location = "提交内容";
    if (path[0] === "categories") {
      const categoryNumber = Number(path[1]) + 1;
      if (path[2] === "links") {
        const linkNumber = Number(path[3]) + 1;
        location = `第${categoryNumber}个分类中的第${linkNumber}个导航的${fields[String(path[4])] || String(path[4] || "内容")}`;
      } else location = `第${categoryNumber}个分类的${fields[String(path[2])] || String(path[2] || "内容")}`;
    } else if (path[0] === "profiles") {
      location = `第${Number(path[1]) + 1}条社交资料的${fields[String(path[2])] || String(path[2] || "内容")}`;
    }
    return res.status(400).json({
      error: { message: `保存失败：${location}格式不正确或内容为空` },
    });
  }
  updateDb((db) => {
    db.categories = input.data.categories;
    db.profiles = input.data.profiles;
  });
  return res.json({ data: input.data });
});

app.put("/api/v1/admin/profiles/:id", authenticateAdmin, (req, res) => {
  const input = profileSchema.safeParse(req.body);
  if (!input.success || input.data.id !== req.params.id)
    return res.status(400).json({ error: { message: "交友资料格式不正确，请检查填写内容" } });
  let saved = false;
  updateDb((db) => {
    const index = (db.profiles || []).findIndex((item) => item.id === req.params.id);
    if (index < 0) return;
    db.profiles![index] = input.data;
    saved = true;
  });
  if (!saved) return res.status(404).json({ error: { message: "要保存的交友资料不存在" } });
  return res.json({ data: input.data });
});

app.post(
  "/api/v1/admin/assets/upload",
  authenticateAdmin,
  imageUpload.single("image"),
  async (req, res) => {
    if (!req.file)
      return res.status(400).json({ error: { message: "请选择 JPG、PNG、WebP、GIF 或 MP4 文件" } });
    const name = `${Date.now()}-${randomUUID()}.enc`, destination = path.join(assetDir, name);
    try {
      const original = fs.readFileSync(req.file.path);
      const purpose = ["profile", "icon", "banner", "popup"].includes(String(req.body.purpose)) ? String(req.body.purpose) : "general";
      const optimized = await optimizeUploadedImage(original, req.file.mimetype, purpose);
      fs.writeFileSync(destination, encryptImage(optimized.bytes, optimized.mime));
      const encryptedSize = fs.statSync(destination).size;
      const mediaHint = optimized.mime === "video/mp4" ? "?media=video" : "";
      return res.status(201).json({ data: { url: `${publicAssetUrl(req, name)}${mediaHint}`, size: encryptedSize, originalSize: original.length } });
    } catch (error) {
      try { if (fs.existsSync(destination)) fs.unlinkSync(destination); } catch { /* Ignore cleanup failure. */ }
      return res.status(400).json({ error: { message: `图片处理失败：${error instanceof Error ? error.message : "不支持的图片格式"}` } });
    } finally {
      try { if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path); } catch { /* Ignore cleanup failure. */ }
    }
  },
);

app.post("/api/v1/admin/profiles/import-images", authenticateAdmin, async (req, res) => {
  const db = readDb();
  let imported = 0;
  for (const profile of db.profiles || []) {
    let source: URL;
    try {
      source = new URL(profile.image);
    } catch {
      continue;
    }
    if (source.hostname !== "readdy.ai") continue;
    const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) continue;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 5 * 1024 * 1024) continue;
    const type = response.headers.get("content-type") || "image/jpeg",
      mime = type.includes("png") ? "image/png" : type.includes("webp") ? "image/webp" : type.includes("gif") ? "image/gif" : "image/jpeg",
      name = `profile-${profile.id}-${randomUUID()}.enc`;
    fs.writeFileSync(path.join(assetDir, name), encryptImage(Buffer.from(bytes), mime));
    const image = publicAssetUrl(req, name);
    updateDb(target => { const current = target.profiles?.find(item => item.id === profile.id); if (current) current.image = image; });
    imported += 1;
  }
  return res.json({ data: { imported, profiles: db.profiles } });
});

app.delete("/api/v1/admin/messages/:id", authenticateAdmin, (req, res) => {
  let removed = false;
  updateDb((db) => {
    const before = db.messages.length;
    db.messages = db.messages.filter((item) => item.id !== req.params.id);
    removed = db.messages.length < before;
  });
  if (!removed)
    return res.status(404).json({ error: { message: "私信记录不存在" } });
  return res.json({ data: { removed: true } });
});

app.post("/api/v1/events/link-click", rateLimit(120, 60_000), (req, res) => {
  const input = z.object({ linkId: z.string().regex(/^[a-z0-9-]{1,40}$/i), visitorId:z.string().min(8).max(100).optional(), channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional(),searchKeyword:z.string().trim().max(120).optional(),referrer:z.string().max(1000).optional() }).safeParse(req.body);
  if (!input.success)
    return res.status(400).json({ error: { message: "导航编号无效" } });
  mirrorLegacyAnalytics(req.hostname,[{id:randomUUID(),occurredAt:new Date().toISOString(),eventType:"content_click",visitorId:input.data.visitorId,navChannelCode:input.data.channel,contentType:"navigation_link",contentId:input.data.linkId,searchKeyword:input.data.searchKeyword,referrer:input.data.referrer||String(req.headers.referer||"")}]);
  if(analyticsV2Settings.dualWrite&&analyticsV2Rollout?.mode()==='v2')return res.json({data:{accepted:true,legacyWrite:false,v2Write:true}});
  updateDb((db) => {
    db.clickCounts[input.data.linkId] = (db.clickCounts[input.data.linkId] || 0) + 1;
    const { day, hour } = beijingNow();
    db.analytics ||= { linkImpressions: {}, linkUniqueImpressions:{}, linkUniqueClicks:{}, iconDaily:{}, iconHourly:{}, categoryViews: {}, bannerImpressions: 0, bannerClicks: 0, bannerStats:{}, popupStats:{}, elementDaily:{}, profileImpressions: {}, profileClicks: {}, daily: {} };
    const visitor=input.data.visitorId?createHash("sha256").update(`${input.data.visitorId}|link-stat`).digest("hex").slice(0,24):"";
    if(visitor){db.analytics.linkUniqueClicks[input.data.linkId] ||= [];if(!db.analytics.linkUniqueClicks[input.data.linkId].includes(visitor))db.analytics.linkUniqueClicks[input.data.linkId].push(visitor);}
    db.analytics.iconDaily[day] ||= {};const metric=db.analytics.iconDaily[day][input.data.linkId] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[],channels:{}};metric.clicks+=1;if(visitor&&!metric.uniqueClicks.includes(visitor))metric.uniqueClicks.push(visitor);if(input.data.channel){const channel=metric.channels[input.data.channel] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[]};channel.clicks+=1;if(visitor&&!channel.uniqueClicks.includes(visitor))channel.uniqueClicks.push(visitor);}
    db.analytics.iconHourly[day] ||= {};db.analytics.iconHourly[day][hour] ||= {};const hourly=db.analytics.iconHourly[day][hour][input.data.linkId] ||= {uniqueImpressions:[],clicks:0,uniqueClicks:[],channels:{}};hourly.clicks+=1;if(visitor&&!hourly.uniqueClicks.includes(visitor))hourly.uniqueClicks.push(visitor);if(input.data.channel){const channel=hourly.channels[input.data.channel] ||= {uniqueImpressions:[],clicks:0,uniqueClicks:[]};channel.clicks+=1;if(visitor&&!channel.uniqueClicks.includes(visitor))channel.uniqueClicks.push(visitor);}
    db.analytics.daily[day] ||= { impressions: 0, clicks: 0 };
    db.analytics.daily[day].clicks += 1;
    let source="直接访问";try{const value=input.data.referrer||"";if(value){const url=new URL(value);url.hash="";source=url.toString().slice(0,1000)||"直接访问";}}catch{source="其他来源";}
    db.traffic ||= {totalPv:0,visitors:{},ips:{},daily:{}};db.traffic.referrerDaily ||= {};db.traffic.referrerDaily[day] ||= {};const sourceMetric=db.traffic.referrerDaily[day][source] ||= {pv:0,visitors:[],ips:[],rawIps:[]};sourceMetric.clicks=(sourceMetric.clicks||0)+1;
    if(input.data.channel){db.traffic.channelDaily ||= {};db.traffic.channelDaily[day] ||= {};const channelTraffic=db.traffic.channelDaily[day][input.data.channel] ||= {pv:0,visitors:[],ips:[],rawIps:[],sessions:[],environments:{},referrers:{}};const channelSource=channelTraffic.referrers[source] ||= {pv:0,visitors:[],ips:[],rawIps:[]};channelSource.clicks=(channelSource.clicks||0)+1;}
    if(input.data.channel && db.agents!.some((item)=>item.channelCode===input.data.channel)){const c=db.channels![input.data.channel] ||= {pv:0,visitors:[],outboundClicks:0,daily:{}};c.outboundClicks+=1;c.daily[day] ||= {pv:0,visitors:[],outboundClicks:0};c.daily[day].outboundClicks+=1;}
    const keyword=input.data.searchKeyword?.replace(/\s+/g," ").slice(0,120);if(keyword){db.searchAnalytics ||= {};db.searchAnalytics[day] ||= {};const search=db.searchAnalytics[day][keyword] ||= {pv:0,visitors:[],ips:[],channels:[],sources:[],clicks:{}};const click=search.clicks[input.data.linkId] ||= {count:0,visitors:[]};click.count+=1;if(visitor&&!click.visitors.includes(visitor))click.visitors.push(visitor);}
  });
  return res.json({ data: { accepted: true } });
});

app.post("/api/v1/events/link-impressions", rateLimit(240, 60_000), (req, res) => {
  const input = z.object({ categoryId: z.string().max(40), linkIds: z.array(z.string().max(40)).max(100), visitorId:z.string().min(8).max(100).optional(), channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { message: "展示数据无效" } });
  const occurredAt=new Date().toISOString();
  mirrorLegacyAnalytics(req.hostname,[...new Set(input.data.linkIds)].map(linkId=>({id:randomUUID(),occurredAt,eventType:"content_impression" as const,visitorId:input.data.visitorId,navChannelCode:input.data.channel,contentType:"navigation_link",contentId:linkId,categoryId:input.data.categoryId})));
  if(analyticsV2Settings.dualWrite&&analyticsV2Rollout?.mode()==='v2')return res.json({data:{accepted:true,legacyWrite:false,v2Write:true}});
  updateDb((db) => {
    const a = db.analytics!; a.categoryViews[input.data.categoryId] = (a.categoryViews[input.data.categoryId] || 0) + 1;
    const { day, hour } = beijingNow(); a.daily[day] ||= { impressions: 0, clicks: 0 };
    const visitor=input.data.visitorId?createHash("sha256").update(`${input.data.visitorId}|link-stat`).digest("hex").slice(0,24):"";
    a.iconDaily[day] ||= {};
    for (const id of [...new Set(input.data.linkIds)]) {a.linkImpressions[id] = (a.linkImpressions[id] || 0) + 1;if(visitor){a.linkUniqueImpressions[id] ||= [];if(!a.linkUniqueImpressions[id].includes(visitor))a.linkUniqueImpressions[id].push(visitor);}const metric=a.iconDaily[day][id] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[],channels:{}};metric.impressions+=1;if(visitor&&!metric.uniqueImpressions.includes(visitor))metric.uniqueImpressions.push(visitor);if(input.data.channel){const channel=metric.channels[input.data.channel] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[]};channel.impressions+=1;if(visitor&&!channel.uniqueImpressions.includes(visitor))channel.uniqueImpressions.push(visitor);}}
    a.iconHourly[day] ||= {};a.iconHourly[day][hour] ||= {};for(const id of [...new Set(input.data.linkIds)]){const hourly=a.iconHourly[day][hour][id] ||= {uniqueImpressions:[],clicks:0,uniqueClicks:[],channels:{}};if(visitor&&!hourly.uniqueImpressions.includes(visitor))hourly.uniqueImpressions.push(visitor);if(input.data.channel){const channel=hourly.channels[input.data.channel] ||= {uniqueImpressions:[],clicks:0,uniqueClicks:[]};if(visitor&&!channel.uniqueImpressions.includes(visitor))channel.uniqueImpressions.push(visitor);}}
    a.daily[day].impressions += new Set(input.data.linkIds).size;
  });
  res.json({ data: { accepted: true } });
});

app.post("/api/v1/events/element", rateLimit(240, 60_000), (req, res) => {
  const input = z.object({ type: z.enum(["banner-impression", "banner-click", "popup-impression", "popup-click", "profile-impression", "profile-click"]), id: z.string().max(80).optional(), visitorId:z.string().max(100).optional(), channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { message: "统计数据无效" } });
  const [elementType,elementAction]=input.data.type.split("-");
  mirrorLegacyAnalytics(req.hostname,[{id:randomUUID(),occurredAt:new Date().toISOString(),eventType:elementAction==="click"?"content_click":"content_impression",visitorId:input.data.visitorId&&input.data.visitorId.length>=8?input.data.visitorId:undefined,navChannelCode:input.data.channel,contentType:elementType,contentId:input.data.id,placementId:input.data.id}]);
  if(analyticsV2Settings.dualWrite&&analyticsV2Rollout?.mode()==='v2')return res.json({data:{accepted:true,legacyWrite:false,v2Write:true}});
  updateDb((db) => { const a = db.analytics!; const { type, id } = input.data;const visitor=input.data.visitorId?createHash("sha256").update(`${input.data.visitorId}|element-stat`).digest("hex").slice(0,24):"";
    if (type === "banner-impression") a.bannerImpressions += 1;
    if (type === "banner-click") a.bannerClicks += 1;
    if ((type.startsWith("banner-")||type.startsWith("popup-"))&&id){const collection=type.startsWith("banner-")?a.bannerStats:a.popupStats;const metric=collection[id] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[]};if(type.endsWith("impression")){metric.impressions+=1;if(visitor&&!metric.uniqueImpressions.includes(visitor))metric.uniqueImpressions.push(visitor);}else{metric.clicks+=1;if(visitor&&!metric.uniqueClicks.includes(visitor))metric.uniqueClicks.push(visitor);}}
    if (type === "profile-impression" && id) a.profileImpressions[id] = (a.profileImpressions[id] || 0) + 1;
    if (type === "profile-click" && id) a.profileClicks[id] = (a.profileClicks[id] || 0) + 1;
    if(id){const kind=type.split("-")[0] as "profile"|"banner"|"popup",action=type.endsWith("impression")?"impression":"click",day=beijingNow().day;a.elementDaily[day] ||= {profile:{},banner:{},popup:{}};const metric=a.elementDaily[day][kind][id] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[],channels:{}};if(action==="impression"){metric.impressions+=1;if(visitor&&!metric.uniqueImpressions.includes(visitor))metric.uniqueImpressions.push(visitor);}else{metric.clicks+=1;if(visitor&&!metric.uniqueClicks.includes(visitor))metric.uniqueClicks.push(visitor);}if(input.data.channel){const channel=metric.channels[input.data.channel] ||= {impressions:0,uniqueImpressions:[],clicks:0,uniqueClicks:[]};if(action==="impression"){channel.impressions+=1;if(visitor&&!channel.uniqueImpressions.includes(visitor))channel.uniqueImpressions.push(visitor);}else{channel.clicks+=1;if(visitor&&!channel.uniqueClicks.includes(visitor))channel.uniqueClicks.push(visitor);}}}
    if ((type === "banner-click" || type === "popup-click" || type === "profile-click") && input.data.channel && db.agents!.some((item)=>item.channelCode===input.data.channel)){const day=beijingNow().day,c=db.channels![input.data.channel] ||= {pv:0,visitors:[],outboundClicks:0,daily:{}};c.outboundClicks+=1;c.daily[day] ||= {pv:0,visitors:[],outboundClicks:0};c.daily[day].outboundClicks+=1;}
  });
  res.json({ data: { accepted: true } });
});

app.post("/api/v1/messages", rateLimit(8, 60_000), (req, res) => {
  const input = z
    .object({
      profileId: z.string().regex(/^[a-z0-9-]{1,40}$/i),
      message: z.string().trim().min(1).max(200),
      website: z.string().max(0).optional(),
    })
    .safeParse(req.body);
  if (!input.success)
    return res.status(400).json({ error: { message: "私信内容无效" } });
  const createdAt = new Date().toISOString(), id = randomUUID();
  updateDb((db) => {
    db.messages.unshift({
      id,
      profileId: input.data.profileId,
      message: input.data.message,
      visitorHash: createHash("sha256").update(`${clientIp(req)}|navigation`).digest("hex").slice(0, 16),
      createdAt,
    });
    db.messages = db.messages.slice(0, 10_000);
  });
  return res.status(201).json({ data: { id, createdAt } });
});

async function migrateRemoteAssets() {
  const db = readDb();
  const localPrefix = `${process.env.PUBLIC_PATH || "/dahang"}/api/v1/assets/`;
  const origin = `https://${db.site.domain || "5k.ag"}`;
  const imported = new Map<string, string>();
  let count = 0;
  async function localize(value: string) {
    if (!/^https?:\/\//i.test(value) || value.includes(localPrefix)) return value;
    const cached = imported.get(value);
    if (cached) return cached;
    try {
      const source = new URL(value);
      if (["localhost", "127.0.0.1", "::1"].includes(source.hostname)) return value;
      const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) return value;
      const rawType = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
      const mime = rawType === "image/png" ? "image/png" : rawType === "image/webp" ? "image/webp" : rawType === "image/gif" ? "image/gif" : rawType === "image/jpeg" || rawType === "image/jpg" ? "image/jpeg" : rawType === "video/mp4" ? "video/mp4" : "";
      if (!mime) return value;
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 5 * 1024 * 1024) return value;
      const name = `import-${Date.now()}-${randomUUID()}.enc`;
      fs.writeFileSync(path.join(assetDir, name), encryptImage(bytes, mime));
      const result = `${origin}${localPrefix}${encodeURIComponent(name)}${mime === "video/mp4" ? "?media=video" : ""}`;
      imported.set(value, result);
      count += 1;
      return result;
    } catch {
      return value;
    }
  }
  const source = structuredClone({ site: db.site, categories: db.categories, profiles: db.profiles });
  const bannerImage = await localize(source.site.bannerImage);
  if (bannerImage !== source.site.bannerImage) updateDb(target => { if (target.site.bannerImage === source.site.bannerImage) target.site.bannerImage = bannerImage; });
  const popupImage = await localize(source.site.popup.image);
  if (popupImage !== source.site.popup.image) updateDb(target => { if (target.site.popup.image === source.site.popup.image) target.site.popup.image = popupImage; });
  for (const field of ['banners', 'floatingAds', 'popups'] as const) for (const old of source.site[field] || []) {
    const image = await localize(old.image);
    if (image !== old.image) updateDb(target => { const item = target.site[field]?.find(item => item.id === old.id); if (item?.image === old.image) item.image = image; });
  }
  for (const category of source.categories || []) for (const old of category.links) {
    const image = await localize(old.image);
    if (image !== old.image) updateDb(target => { const item = target.categories?.flatMap(c => c.links).find(item => item.id === old.id); if (item?.image === old.image) item.image = image; });
  }
  for (const old of source.profiles || []) {
    const image = await localize(old.image);
    if (image !== old.image) updateDb(target => { const item = target.profiles?.find(item => item.id === old.id); if (item?.image === old.image) item.image = image; });
  }
  console.log(`Encrypted and localized ${count} remote image assets`);
}

app.use(((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    const message = error.code === "LIMIT_FILE_SIZE" ? "上传失败：文件不能超过100 MB" : `上传失败：${error.message}`;
    return res.status(400).json({ error: { message } });
  }
  if (error instanceof SyntaxError) return res.status(400).json({ error: { message: "请求内容不是有效的数据格式" } });
  console.error(error);
  return res.status(500).json({ error: { message: "服务器处理失败，请稍后重试" } });
}) as express.ErrorRequestHandler);
app.use((_req, res) => res.status(404).json({ error: { message: "接口不存在" } }));

const port = Number(process.env.PORT || 4020);
let analyticsV2DailyRun='';
let analyticsV2CleanupRun='';
let analyticsV2ReconciliationRun='';
let analyticsV2OptimizeRun='';
function runAnalyticsV2Aggregation() {
  if(!analyticsV2Aggregation)return;
  const now=new Date(),recentStart=new Date(now.getTime()-15*60_000);
  analyticsV2Aggregation.recompute(recentStart.toISOString(),now.toISOString(),'analytics-v2-incremental');
  analyticsV2Reporting?.cache.invalidate();
  const local=beijingNow(now),minute=Number(new Date(now.getTime()+BEIJING_OFFSET_MS).toISOString().slice(14,16));
  if(local.hour==='00'&&minute>=10&&analyticsV2DailyRun!==local.day) {
    const currentLocalMidnight=Date.parse(`${local.day}T00:00:00Z`)-BEIJING_OFFSET_MS;
    analyticsV2Aggregation.recompute(new Date(currentLocalMidnight-86400_000).toISOString(),new Date(currentLocalMidnight).toISOString(),'analytics-v2-daily');
    analyticsV2DailyRun=local.day;
  }
  if(local.hour==='03'&&analyticsV2CleanupRun!==local.day) {
    analyticsV2Aggregation.cleanup(Number(process.env.ANALYTICS_V2_EVENT_RETENTION_DAYS||30),Number(process.env.ANALYTICS_V2_HOURLY_RETENTION_DAYS||90));
    analyticsV2CleanupRun=local.day;
  }
  if(local.hour==='00'&&minute>=15&&analyticsV2ReconciliationRun!==local.day&&analyticsV2Rollout&&analyticsV2Database) {
    const previousDay=new Date(Date.parse(`${local.day}T00:00:00Z`)-86400_000).toISOString().slice(0,10),legacy=readDb(),site=analyticsV2Database.sql.prepare('SELECT id FROM sites WHERE domain=? ORDER BY created_at LIMIT 1').get(legacy.site.domain)||analyticsV2Database.sql.prepare('SELECT id FROM sites ORDER BY created_at LIMIT 1').get();
    if(site?.id)analyticsV2Rollout.reconcile(legacy,previousDay,String(site.id));
    analyticsV2ReconciliationRun=local.day;
  }
  if(local.hour==='04'&&analyticsV2OptimizeRun!==local.day&&analyticsV2Database) {
    analyticsV2Database.maintain();analyticsV2OptimizeRun=local.day;
  }
}
// Do not report ready until the authoritative database has been loaded.
const authoritativeDb=readDb();
initializeAnalyticsV2(authoritativeDb);
app.listen(port, "0.0.0.0", () => {
  console.log(`Navigation API listening on ${port}`);
  if(process.env.NAVIGATION_BACKGROUND_JOBS!=='false')void migrateRemoteAssets();
  setInterval(()=>{try{runStorageMaintenance();}catch(error){console.error('Navigation storage maintenance failed',error);}},60*60*1000).unref();
  if(analyticsV2Aggregation&&process.env.ANALYTICS_V2_AUTO_AGGREGATION!=='false')setInterval(()=>{try{runAnalyticsV2Aggregation();}catch(error){console.error('Analytics V2 aggregation failed',error);}},5*60*1000).unref();
});

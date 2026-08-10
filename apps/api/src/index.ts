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

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

function beijingNow(date = new Date()) {
  const value = new Date(date.getTime() + BEIJING_OFFSET_MS).toISOString();
  return { day: value.slice(0, 10), hour: value.slice(11, 13) };
}

interface Database {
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
    links: Array<{ id: string; name: string; url: string; image: string; imageSize?: number; enabled?: boolean }>;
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
  site: {
    domain: string;
    topText?: string;
    footerText?: string;
    title: string;
    subtitle: string;
    datingPriceText?: string;
    thirdPartyAds?: { scriptUrl:string; bannerKey:string; bannerEnabled:boolean; bottomKey:string; bottomEnabled:boolean; popKey:string; popEnabled:boolean };
    adSlots?: Array<{id:string;name:string;position:"popup"|"below-banner"|"before-dating"|"after-dating"|"bottom-floating";enabled:boolean;code:string}>;
    bannerImage: string;
    bannerLink?: string;
    banners?: Array<{ id: string; image: string; link: string; enabled: boolean }>;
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
    domain: "5k.ag",
    topText: "永久域名：5k.ag",
    footerText: "",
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
  ensureDb();
  const db = JSON.parse(fs.readFileSync(dataFile, "utf8")) as Database;
  db.admins ||= [];
  db.agents ||= [];
  db.channels ||= {};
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
  db.messages ||= [];
  db.performance ||= { botFiltered: 0, daily: {} };
  db.site.bannerLink ||= "";
  db.site.bannerImage = normalizeAssetUrl(db.site.bannerImage);
  for (const banner of db.site.banners || []) banner.image = normalizeAssetUrl(banner.image);
  if (db.site.popup) db.site.popup.image = normalizeAssetUrl(db.site.popup.image);
  if (!db.site.popups?.length && db.site.popup?.image) db.site.popups = [{ id: "popup-legacy", ...db.site.popup }];
  db.site.popups ||= [];
  for (const popup of db.site.popups) popup.image = normalizeAssetUrl(popup.image);
  if (!db.site.banners?.length && db.site.bannerImage) db.site.banners = [{ id: "banner-legacy", image: db.site.bannerImage, link: db.site.bannerLink, enabled: true }];
  db.site.topText ??= `永久域名：${db.site.domain}`;
  db.site.footerText ??= "";
  db.site.datingPriceText ??= "";
  if(!db.site.adSlots?.length){const legacy=db.site.thirdPartyAds;const script=legacy?.scriptUrl||"https://adservercdn.54ads.com/7db20370.js";const code=(key:string)=>`<ins class="5a165732" data-key="${key}"></ins>\n<script async src="${script}"></script>`;db.site.adSlots=[
    {id:"ad-popup",name:"首屏弹窗",position:"popup",enabled:legacy?.popEnabled??true,code:code(legacy?.popKey||"76198e6853543414f303dc1d08494f1a")},
    {id:"ad-below-banner",name:"顶部 Banner 下方",position:"below-banner",enabled:legacy?.bannerEnabled??false,code:code(legacy?.bannerKey||"f89bcc74fe7a78263585881134ab0384")},
    {id:"ad-before-dating",name:"交友模块上方",position:"before-dating",enabled:false,code:""},{id:"ad-after-dating",name:"交友模块下方",position:"after-dating",enabled:false,code:""},
    {id:"ad-bottom-floating",name:"底部悬浮",position:"bottom-floating",enabled:legacy?.bottomEnabled??false,code:code(legacy?.bottomKey||"1cb496259d07772e126693460c951e72")},
  ];}
  db.site.popup.image ||= db.site.bannerImage;
  db.site.popup.link ||= "";
  return db;
}
function updateDb(mutator: (db: Database) => void) {
  const db = readDb();
  mutator(db);
  const temporary = `${dataFile}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(db, null, 2));
  fs.renameSync(temporary, dataFile);
}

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
  if (purpose === "profile") image = image.resize(750, 1000, { fit: "cover", position: "attention" });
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
  let database = fs.readFileSync(dataFile, "utf8");
  for (const [oldName, newName] of replacements) database = database.split(oldName).join(newName);
  const temporary = `${dataFile}.asset-migration.tmp`;
  fs.writeFileSync(temporary, database);
  fs.renameSync(temporary, dataFile);
  for (const oldPath of migrated) fs.unlinkSync(oldPath);
  console.log(`Encrypted ${migrated.length} legacy image assets`);
}
migratePlainAssets();
function backfillAssetSizes() {
  const db = readDb();
  let changed = false;
  for (const category of db.categories || []) {
    for (const link of category.links) {
      const actualSize = localAssetSize(link.image);
      if (actualSize !== undefined && link.imageSize !== actualSize) {
        link.imageSize = actualSize;
        changed = true;
      }
    }
  }
  if (!changed) return;
  const temporary = `${dataFile}.asset-size-migration.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(db, null, 2));
  fs.renameSync(temporary, dataFile);
  console.log("Backfilled encrypted asset sizes in database");
}
backfillAssetSizes();
function publishSiteContent() {
  const db = readDb();
  const version = Date.now().toString(36);
  const content = { ...db.site, categories: db.categories, profiles: db.profiles, version };
  const versionName = `content-${version}.json`;
  const versionTemporary = path.join(publishedDir, `${versionName}.tmp`);
  fs.writeFileSync(versionTemporary, JSON.stringify(content));
  fs.renameSync(versionTemporary, path.join(publishedDir, versionName));
  const currentTemporary = path.join(publishedDir, "current.json.tmp");
  fs.writeFileSync(currentTemporary, JSON.stringify(content));
  fs.renameSync(currentTemporary, path.join(publishedDir, "current.json"));
  fs.writeFileSync(path.join(publishedDir, "version.json"), JSON.stringify({ version, content: `/site-data/${versionName}` }));
  return { version, content: `/site-data/${versionName}` };
}
if (!fs.existsSync(path.join(publishedDir, "current.json"))) publishSiteContent();
app.use("/api/v1/static-site", express.static(publishedDir, {
  etag: true,
  setHeaders: (res, filePath) => {
    if (/content-[a-z0-9]+\.json$/i.test(filePath)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    else res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=86400");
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
    res.set({ "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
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
type AdminRequest = express.Request & { admin?: { id: string }; agent?: { id: string; channelCode: string } };
const authenticateAdmin: express.RequestHandler = (req: AdminRequest, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token)
    return res.status(401).json({ error: { message: "请先登录导航后台" } });
  try {
    const payload = jwt.verify(token, jwtSecret) as { id: string };
    const admin = readDb().admins?.find(
      (item) => item.id === payload.id && item.status === "active",
    );
    if (!admin) throw new Error("disabled");
    req.admin = { id: admin.id };
    next();
  } catch {
    return res.status(401).json({ error: { message: "登录已过期" } });
  }
};

const attempts = new Map<string, { count: number; resetAt: number }>();
function clientIp(req: express.Request) {
  const cloudflare = String(req.headers["cf-connecting-ip"] || "").trim();
  if (cloudflare) return cloudflare;
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",").map((item) => item.trim()).filter(Boolean);
  if (forwarded.length) return forwarded[0];
  return String(req.headers["x-real-ip"] || req.socket.remoteAddress || req.ip || "unknown");
}

function rateLimit(limit: number, windowMs: number): express.RequestHandler {
  return (req, res, next) => {
    const key = clientIp(req);
    const now = Date.now();
    let record = attempts.get(key);
    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
      attempts.set(key, record);
    }
    record.count += 1;
    if (record.count > limit)
      return res.status(429).json({ error: { message: "请求过于频繁，请稍后重试" } });
    next();
  };
}

app.get("/health", (_req, res) =>
  res.json({ status: "ok", service: "5k-navigation-api" }),
);
app.get("/api/v1/site", (_req, res) => {
  const db = readDb();
  res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=86400");
  res.json({ data: { ...db.site, categories: db.categories, profiles: db.profiles } });
});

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
    return res.json({ data: { token: jwt.sign({ id: agent.id, role: "agent" }, jwtSecret, { expiresIn: "7d" }), role: "agent", admin: { id: agent.id, account: agent.account, name: agent.name } } });
  }
  if (admin.status !== "active") return res.status(403).json({ error: { message: "账号已停用", field: "account" } });
  if (!bcrypt.compareSync(input.data.password, admin.passwordHash)) return res.status(401).json({ error: { message: "密码错误", field: "password" } });
  return res.json({
    data: {
      token: jwt.sign({ id: admin.id, role: "admin" }, jwtSecret, { expiresIn: "7d" }), role: "admin",
      admin: { id: admin.id, account: admin.account, name: admin.name },
    },
  });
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
  return res.json({ data: { agent: { name: agent.name, account: agent.account, channelCode: agent.channelCode }, promotionUrl: `https://${db.site.domain}/dahang/?channel=${agent.channelCode}`, totals: { pv: stats.pv, uv: stats.visitors.length, outboundClicks: stats.outboundClicks, ctr: stats.pv ? Number((stats.outboundClicks / stats.pv * 100).toFixed(2)) : 0 }, daily: Object.entries(stats.daily).sort(([a],[b])=>b.localeCompare(a)).map(([day,item])=>({ day, pv:item.pv, uv:item.visitors.length, outboundClicks:item.outboundClicks })) } });
});

app.post("/api/v1/admin/agents", authenticateAdmin, (req, res) => {
  const input = z.object({ account:z.string().trim().min(3).max(40), password:z.string().min(8).max(100), name:z.string().trim().min(1).max(40) }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error:{ message:"代理资料格式错误，密码至少 8 位" } });
  let created!: NonNullable<Database["agents"]>[number];
  updateDb((db)=>{ if (db.agents!.some((item)=>item.account===input.data.account)) throw new Error("duplicate"); const channelCode=`CH${randomBytes(4).toString("hex").toUpperCase()}`; created={ id:randomUUID(), account:input.data.account, passwordHash:bcrypt.hashSync(input.data.password,10), name:input.data.name, channelCode, status:"active", createdAt:new Date().toISOString() }; db.agents!.push(created); });
  return res.status(201).json({ data:{ ...created!, passwordHash:undefined } });
});

app.patch("/api/v1/admin/agents/:id/status", authenticateAdmin, (req,res)=>{
  const input=z.object({status:z.enum(["active","disabled"])}).safeParse(req.body); if(!input.success)return res.status(400).json({error:{message:"状态无效"}});
  updateDb((db)=>{const agent=db.agents!.find((item)=>item.id===req.params.id);if(agent)agent.status=input.data.status;}); return res.json({data:{updated:true}});
});

app.get("/api/v1/admin/dashboard", authenticateAdmin, (_req, res) => {
  const db = readDb();
  const clicks = Object.entries(db.clickCounts)
    .map(([linkId, count]) => ({ linkId, count }))
    .sort((a, b) => b.count - a.count);
  const analytics = db.analytics!;
  const traffic = db.traffic!;
  const trafficDaily = Object.entries(traffic.daily).sort(([a], [b]) => b.localeCompare(a)).map(([day, item]) => {
    const cohort = Object.entries(traffic.visitors).filter(([, visitor]) => visitor.firstDay === day);
    const nextDay = new Date(`${day}T00:00:00Z`); nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const day7 = new Date(`${day}T00:00:00Z`); day7.setUTCDate(day7.getUTCDate() + 7);
    const nextKey = nextDay.toISOString().slice(0, 10), day7Key = day7.toISOString().slice(0, 10);
    const retained1 = cohort.filter(([, visitor]) => visitor.days.includes(nextKey)).length;
    const retained7 = cohort.filter(([, visitor]) => visitor.days.includes(day7Key)).length;
    const dayAnalytics=analytics.daily[day];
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
  const daySummary=(day:string)=>{const item=traffic.daily[day],icons=analytics.daily[day];return {day,pv:item?.pv||0,uv:item?.visitors.length||0,uniqueIps:item?.ips.length||0,sessions:item?.sessions.length||0,impressions:icons?.impressions||0,clicks:icons?.clicks||0};};
  const hourlyUv=Array.from({length:24},(_,index)=>{const hour=String(index).padStart(2,"0");return {hour:`${hour}:00`,today:(traffic.hourly?.[today]?.[hour]?.visitors||[]).length,yesterday:(traffic.hourly?.[yesterday]?.[hour]?.visitors||[]).length};});
  return res.json({
    data: {
      site: db.site,
      categories: db.categories,
      profiles: db.profiles,
      clicks,
      analytics: { categoryViews:analytics.categoryViews, bannerImpressions:analytics.bannerImpressions, bannerClicks:analytics.bannerClicks, bannerStats, popupStats, profileImpressions:analytics.profileImpressions, profileClicks:analytics.profileClicks, daily:analytics.daily, linkStats, profileStats },
      traffic: { totalPv: traffic.totalPv, totalUv: Object.keys(traffic.visitors).length, uniqueIps: Object.keys(traffic.ips).length, daily: trafficDaily, today:daySummary(today), yesterday:daySummary(yesterday), hourlyUv },
      performance: { botFiltered: db.performance!.botFiltered, daily: performanceDaily },
      messages: db.messages,
      agents: db.agents!.map(({ passwordHash: _passwordHash, ...agent }) => ({ ...agent, stats: { pv: db.channels![agent.channelCode]?.pv || 0, uv: db.channels![agent.channelCode]?.visitors.length || 0, outboundClicks: db.channels![agent.channelCode]?.outboundClicks || 0 } })),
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
  return res.json({data:{link:{id:link.id,name:link.name,image:link.image,category:category!.name},date:input.data.date,previousDay,channel:input.data.channel||"",points,totals:{todayUniqueVisits:sum("todayUniqueVisits"),yesterdayUniqueVisits:sum("yesterdayUniqueVisits"),todayClicks:sum("todayClicks"),yesterdayClicks:sum("yesterdayClicks"),todayUniqueClicks:sum("todayUniqueClicks"),yesterdayUniqueClicks:sum("yesterdayUniqueClicks")}}});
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
  const input = z.object({ visitorId: z.string().min(8).max(100), sessionId: z.string().min(8).max(100), channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { message: "访问数据无效" } });
  const { day, hour } = beijingNow();
  const visitor = createHash("sha256").update(`${input.data.visitorId}|navigation`).digest("hex").slice(0, 24);
  const session = createHash("sha256").update(`${input.data.sessionId}|navigation`).digest("hex").slice(0, 24);
  const ip = createHash("sha256").update(`${clientIp(req)}|navigation-ip`).digest("hex").slice(0, 24);
  updateDb((db) => { const t = db.traffic!; t.totalPv += 1; t.ips[ip] = true;
    t.daily[day] ||= { pv: 0, visitors: [], ips: [], sessions: [] }; const d = t.daily[day]; d.pv += 1;
    if (!d.visitors.includes(visitor)) d.visitors.push(visitor); if (!d.ips.includes(ip)) d.ips.push(ip); if (!d.sessions.includes(session)) d.sessions.push(session);
    t.hourly ||= {};t.hourly[day] ||= {};const hourly=t.hourly[day][hour] ||= {visitors:[],pv:0};hourly.pv+=1;if(!hourly.visitors.includes(visitor))hourly.visitors.push(visitor);
    t.visitors[visitor] ||= { firstDay: day, lastDay: day, days: [] }; const v = t.visitors[visitor]; v.lastDay = day; if (!v.days.includes(day)) v.days.push(day);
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

app.patch("/api/v1/admin/site", authenticateAdmin, (req, res) => {
  const input = z
    .object({
      domain: z.string().trim().min(3).max(100),
      topText: z.string().trim().min(1).max(120),
      footerText: z.string().trim().max(300),
      title: z.string().trim().min(1).max(80),
      subtitle: z.string().trim().max(160),
      datingPriceText: z.string().max(1000).default(""),
      adSlots:z.array(z.object({id:z.string().regex(/^[a-z0-9-]{1,60}$/i),name:z.string().trim().min(1).max(60),position:z.enum(["popup","below-banner","before-dating","after-dating","bottom-floating"]),enabled:z.boolean(),code:z.string().max(5000)})).length(5),
      bannerImage: assetLocationSchema,
      bannerLink: z.string().url().max(2000).or(z.literal("")).default(""),
      banners: z.array(z.object({ id:z.string().regex(/^[a-z0-9-]{1,80}$/i), image:assetLocationSchema, link:z.string().url().max(2000).or(z.literal("")), enabled:z.boolean() })).max(30),
      popups: z.array(z.object({
        id: z.string().regex(/^[a-z0-9-]{1,80}$/i),
        title: z.string().trim().max(100),
        description: z.string().trim().max(500),
        enabled: z.boolean(),
        image: assetLocationSchema.or(z.literal("")),
        link: z.string().url().max(2000).or(z.literal("")),
      })).max(30),
      popup: z.object({
        title: z.string().trim().min(1).max(100),
        description: z.string().trim().max(500),
        enabled: z.boolean(),
        image: assetLocationSchema,
        link: z.string().url().max(2000).or(z.literal("")),
      }),
    })
    .safeParse(req.body);
  if (!input.success)
    return res.status(400).json({ error: { message: "站点设置格式错误" } });
  updateDb((db) => {
    db.site = { ...input.data, popup: input.data.popups[0] || input.data.popup };
  });
  return res.json({ data: input.data });
});

app.post("/api/v1/admin/publish", authenticateAdmin, (_req, res) => {
  const published = publishSiteContent();
  return res.json({ data: { ...published, publishedAt: new Date().toISOString() } });
});

const linkSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/i),
  name: z.string().trim().min(1).max(40),
  url: z.string().url().max(2000),
  image: assetLocationSchema.or(z.literal("")),
  imageSize: z.number().int().nonnegative().max(100 * 1024 * 1024).optional(),
  enabled: z.boolean().default(true),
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
    profile.image = publicAssetUrl(req, name);
    imported += 1;
  }
  updateDb((target) => {
    target.profiles = db.profiles;
  });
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
  const input = z.object({ linkId: z.string().regex(/^[a-z0-9-]{1,40}$/i), visitorId:z.string().min(8).max(100).optional(), channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional() }).safeParse(req.body);
  if (!input.success)
    return res.status(400).json({ error: { message: "导航编号无效" } });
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
    if(input.data.channel && db.agents!.some((item)=>item.channelCode===input.data.channel)){const c=db.channels![input.data.channel] ||= {pv:0,visitors:[],outboundClicks:0,daily:{}};c.outboundClicks+=1;c.daily[day] ||= {pv:0,visitors:[],outboundClicks:0};c.daily[day].outboundClicks+=1;}
  });
  return res.json({ data: { accepted: true } });
});

app.post("/api/v1/events/link-impressions", rateLimit(240, 60_000), (req, res) => {
  const input = z.object({ categoryId: z.string().max(40), linkIds: z.array(z.string().max(40)).max(100), visitorId:z.string().min(8).max(100).optional(), channel:z.string().regex(/^[A-Z0-9]{4,30}$/).optional() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { message: "展示数据无效" } });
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
  db.site.bannerImage = await localize(db.site.bannerImage);
  for (const banner of db.site.banners || []) banner.image = await localize(banner.image);
  db.site.popup.image = await localize(db.site.popup.image);
  for (const popup of db.site.popups || []) popup.image = await localize(popup.image);
  for (const category of db.categories || []) for (const link of category.links) link.image = await localize(link.image);
  for (const profile of db.profiles || []) profile.image = await localize(profile.image);
  if (count) updateDb((target) => {
    target.site = db.site;
    target.categories = db.categories;
    target.profiles = db.profiles;
  });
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
app.listen(port, "0.0.0.0", () => {
  console.log(`Navigation API listening on ${port}`);
  void migrateRemoteAssets();
});

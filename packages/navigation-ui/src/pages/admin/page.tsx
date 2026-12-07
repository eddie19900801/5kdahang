import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  adminLogin,
  adminSsoLogin,
  getAdminDashboard,
  getAdminBootstrap,
  removeAdminMessage,
  saveAdminContent,
  saveAdminProfile,
  saveSiteConfig,
  publishSite,
  uploadAdminImage,
  importProfileImages,
  getAgentDashboard,
  createAgent,
  setAgentStatus,
  getLoginCaptcha,
  getAdminIconStats,
  getAdminElementStats,
  type ElementStat,
  getAdminIconDetail,
  type IconDetail,
  type AgentDashboard,
  type AdminDashboard,
  type SiteConfig,
  getAdminNews,
  createNewsCategory,
  updateNewsCategory,
  deleteNewsCategory,
  saveNewsArticle,
  deleteNewsArticle,
  type AdminNewsData,
  type AdminNewsArticle,
  getAdCenter,
  saveAdCenterRecord,
  deleteAdCenterRecord,
  type AdCenterData,
  type AdProduct,
  type AdCreative,
  type AdDelivery,
  getAppPackages,
  saveAppPackage,
  deleteAppPackage,
  type AppPackageData,
  type AppPackage,
  getReportingMeta,
  getReportingOverview,
  getNavigationFunnel,
  type NavigationFunnel,
  type ReportingMeta,
  type ReportingOverview,
  type ReportingFilter,
  getRolloutStatus,
  setRolloutStatus as updateRolloutStatus,
  type RolloutStatus,
} from "@/lib/api";
import { navCategories } from "@/mocks/navLinks";
import { datingProfiles } from "@/mocks/datingProfiles";
import "./style.css";
import "./content.css";
import "./captcha.css";
import "./banner.css";
import "./icon-detail.css";
import "./package-links.css";
import { routeBase } from "../../lib/runtime-path";
import EncryptedImage, { EncryptedVideo } from "@/components/EncryptedImage";
import { AdminMenu } from "@/features/admin-shell/AdminMenu";
import type { AdminPageId } from "@/features/admin-shell/model";
import { CreativePicker } from "@/features/advertising/CreativePicker";
import type { NavigationCreativeType } from "@/features/advertising/model";
const IconTrendChart = lazy(() => import("./IconTrendChart"));
const RealtimeUvChart = lazy(() => import("./RealtimeUvChart"));

const beijingDay = (offset = 0) => {
  const date = new Date(Date.now() + 8 * 60 * 60 * 1000);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

function AssetSize({ source, savedSize }: { source: string; savedSize?: number }) {
  const [size, setSize] = useState(savedSize);
  useEffect(() => {
    setSize(savedSize);
    if (savedSize || !source) return;
    const controller = new AbortController();
    void fetch(source, { method: "HEAD", cache: "force-cache", signal: controller.signal })
      .then((response) => Number(response.headers.get("content-length")) || undefined)
      .then((value) => value && setSize(value))
      .catch(() => undefined);
    return () => controller.abort();
  }, [source, savedSize]);
  return (
    <div className={`nav-admin-image-size ${size && size > 200 * 1024 ? "oversize" : ""}`} title="图片大小（超过 200 KB 标红）">
      <span>{size ? size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(2)} MB` : `${Math.ceil(size / 1024)} KB` : "--"}</span>
    </div>
  );
}

function ContentStats({stat}:{stat?:{impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}}){
  return <div className="nav-content-stats"><span>展示 <b>{stat?.impressions||0}</b></span><span>独立展示 <b>{stat?.uniqueImpressions||0}</b></span><span>点击 <b>{stat?.clicks||0}</b></span><span>独立点击 <b>{stat?.uniqueClicks||0}</b></span><span>点击率 <b>{(stat?.ctr||0).toFixed(2)}%</b></span></div>;
}

export default function AdminPage() {
  const [token, setToken] = useState(
    () => localStorage.getItem("navigation_admin_token") || "",
  );
  const [ssoChecking, setSsoChecking] = useState(() => !localStorage.getItem("navigation_admin_token") && Boolean(localStorage.getItem("ad_admin_token")));
  const ssoAttempted = useRef(false);
  const [role, setRole] = useState<"admin" | "agent">(() =>
    localStorage.getItem("navigation_admin_role") === "agent"
      ? "agent"
      : "admin",
  );
  const [account, setAccount] = useState(
    () => localStorage.getItem("navigation_last_account") || "",
  );
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [captcha, setCaptcha] = useState({ token: "", image: "" });
  const [captchaCode, setCaptchaCode] = useState("");
  const [dashboard, setDashboard] = useState<AdminDashboard>();
  const [config, setConfig] = useState<SiteConfig>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [savingProfileId, setSavingProfileId] = useState("");
  const [activePage, setActivePage] = useState<AdminPageId>(()=>{
    const requested=new URLSearchParams(location.search).get('section') as AdminPageId|null;
    return !requested||requested==='ads'||requested==='news'||requested==='releases'?"overview":requested;
  });
  const [dailyPage, setDailyPage] = useState(1);
  const [dashboardChannel,setDashboardChannel]=useState("");
  const [reportingMeta,setReportingMeta]=useState<ReportingMeta>();
  const [reportingOverview,setReportingOverview]=useState<ReportingOverview>();
  const [navigationFunnel,setNavigationFunnel]=useState<NavigationFunnel>();
  const [rolloutStatus,setRolloutStatus]=useState<RolloutStatus>();
  const [reportFilter,setReportFilter]=useState<ReportingFilter>(()=>{const query=new URLSearchParams(location.search);return {from:query.get('from')||beijingDay(-29),to:query.get('to')||beijingDay(),siteId:query.get('siteId')||'',channelId:query.get('channelId')||'',platform:query.get('platform')||'all',attribution:query.get('attribution')==='first'?'first':'last'};});
  const [sourcePage,setSourcePage]=useState(1);
  const [searchKeywordPage,setSearchKeywordPage]=useState(1);
  const [activeCategoryId, setActiveCategoryId] = useState("");
  const [draggingCategoryId, setDraggingCategoryId] = useState("");
  const [dragTargetCategoryId, setDragTargetCategoryId] = useState("");
  const [previewCategoryId, setPreviewCategoryId] = useState("");
  const [iconSortEditing, setIconSortEditing] = useState(false);
  const [draggingLinkId, setDraggingLinkId] = useState("");
  const [draggingBannerId, setDraggingBannerId] = useState("");
  const [draggingPopupId, setDraggingPopupId] = useState("");
  const pendingCategoryOrder = useRef<AdminDashboard["categories"] | null>(
    null,
  );
  const savedCategoriesFingerprint = useRef("");
  const [iconSearch, setIconSearch] = useState("");
  const [iconStatsFrom, setIconStatsFrom] = useState(() =>
    beijingDay(),
  );
  const [iconStatsTo, setIconStatsTo] = useState(() =>
    beijingDay(),
  );
  const [iconAgent, setIconAgent] = useState("");
  const [appliedIconFilter, setAppliedIconFilter] = useState(() => ({
    from: beijingDay(),
    to: beijingDay(),
    agent: "",
  }));
  const [iconStats, setIconStats] = useState<
    AdminDashboard["analytics"]["linkStats"]
  >([]);
  const [iconDetail, setIconDetail] = useState<IconDetail | null>(null);
  const [iconDetailLoading, setIconDetailLoading] = useState(false);
  const [iconDetailLoadingId, setIconDetailLoadingId] = useState("");
  const [iconPage, setIconPage] = useState(1);
  const [statsTab,setStatsTab]=useState<'icons'|'profile'|'banner'|'popup'>('icons');
  const [elementStats,setElementStats]=useState<ElementStat[]>([]);
  const [agentDashboard, setAgentDashboard] = useState<AgentDashboard>();
  const [newAgent, setNewAgent] = useState({
    name: "",
    account: "",
    password: "",
  });
  const [creativePickerType,setCreativePickerType]=useState<NavigationCreativeType|null>(null);
  const [newsData,setNewsData]=useState<AdminNewsData>();
  const [newsEditor,setNewsEditor]=useState<Partial<AdminNewsArticle>|null>(null);
  const [newsLoading,setNewsLoading]=useState(false);
  const [newNewsCategory,setNewNewsCategory]=useState({name:'',slug:''});
  const [adCenter,setAdCenter]=useState<AdCenterData>();
  const [adTab,setAdTab]=useState<'overview'|'products'|'creatives'|'placements'|'deliveries'|'analytics'>('overview');
  const [adEditor,setAdEditor]=useState<{kind:'product'|'creative'|'delivery';value:Record<string,unknown>|AdProduct|AdCreative|AdDelivery}|null>(null);
  const [appPackages,setAppPackages]=useState<AppPackageData>();
  const [appPackageChannel,setAppPackageChannel]=useState("");
  const emptyAppPackage={key:'',name:'',androidPackage:'',iosIdentifier:'',icon:'',navigationUrl:'',landingOrigin:'',apkUrl:'',status:'active' as 'active'|'disabled'};
  const [appPackageEditor,setAppPackageEditor]=useState<(typeof emptyAppPackage)&{id?:string}>({...emptyAppPackage});

  const refreshCaptcha = async () => {
    try {
      setCaptcha(await getLoginCaptcha());
      setCaptchaCode("");
    } catch {
      setNotice("验证码加载失败，请刷新页面");
    }
  };
  useEffect(() => {
    if (!notice || !token) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice, token]);
  useEffect(() => {
    if (token || ssoAttempted.current) return;
    const adToken = localStorage.getItem("ad_admin_token") || "";
    if (!adToken) {
      setSsoChecking(false);
      void refreshCaptcha();
      return;
    }
    ssoAttempted.current = true;
    setSsoChecking(true);
    void adminSsoLogin()
      .then((result) => {
        localStorage.setItem("navigation_admin_token", result.token);
        localStorage.setItem("navigation_admin_role", result.role);
        localStorage.setItem("navigation_last_account", result.admin.account);
        setRole(result.role);
        setToken(result.token);
        setNotice(`欢迎，${result.admin.name}`);
      })
      .catch((error) => {
        setNotice((error as Error).message);
        void refreshCaptcha();
      })
      .finally(() => setSsoChecking(false));
  }, [token]);
  useEffect(() => {
    const handleUnauthorized = () => {
      ssoAttempted.current = false;
      setToken("");
      setDashboard(undefined);
      setAgentDashboard(undefined);
      setConfig(undefined);
      setNotice("登录已过期，请重新登录");
    };
    window.addEventListener("navigation:admin-unauthorized", handleUnauthorized);
    return () => window.removeEventListener("navigation:admin-unauthorized", handleUnauthorized);
  }, []);
  useEffect(() => {
    if (!token || role !== "admin" || !dashboard) return;
    void getAdminIconStats(
      appliedIconFilter.from,
      appliedIconFilter.to,
      appliedIconFilter.agent,
    )
      .then((result) => setIconStats(result.linkStats))
      .catch((error) => setNotice((error as Error).message));
  }, [token, role, dashboard?.agents.length, appliedIconFilter]);
  useEffect(()=>{if(!token||role!=="admin"||statsTab==='icons')return;void getAdminElementStats(statsTab,appliedIconFilter.from,appliedIconFilter.to,appliedIconFilter.agent).then(result=>setElementStats(result.stats)).catch(error=>setNotice((error as Error).message));},[token,role,statsTab,appliedIconFilter]);

  const load = async () => {
    try {
      if (role === "agent") {
        setAgentDashboard(await getAgentDashboard());
        return;
      }
      let data:AdminDashboard;
      if(activePage==='overview'){
        try{const rollout=await getRolloutStatus();setRolloutStatus(rollout);if(!rollout.useV2)throw new Error('legacy-rollout');const meta=await getReportingMeta();setReportingMeta(meta);data=await getAdminBootstrap();}
        catch{data=await getAdminDashboard(dashboardChannel);}
      }else data=await getAdminDashboard(dashboardChannel);
      if (!data.categories.length && !data.profiles.length) {
        await saveAdminContent(
          navCategories,
          datingProfiles.map((profile) => ({ ...profile, targetUrl: "" })),
        );
        data = await getAdminDashboard(dashboardChannel);
      }
      setDashboard(data);
      savedCategoriesFingerprint.current = JSON.stringify(data.categories);
      setConfig(data.site);
      setActiveCategoryId((current) =>
        data.categories.some((item) => item.id === current)
          ? current
          : data.categories[0]?.id || "",
      );
    } catch (error) {
      setNotice((error as Error).message);
      if ((error as Error).message.includes("登录已过期")) {
        localStorage.removeItem("navigation_admin_token");
        localStorage.removeItem("navigation_admin_role");
        setToken("");
      }
    }
  };
  useEffect(() => {
    if (token) void load();
  }, [token, role, dashboardChannel, activePage]);
  useEffect(()=>{
    const query=new URLSearchParams(location.search);query.set('section',activePage);
    for(const [key,value] of Object.entries(reportFilter)){if(value&&value!=='all')query.set(key,value);else query.delete(key);}
    history.replaceState(null,'',`${location.pathname}?${query.toString()}`);
  },[activePage,reportFilter]);
  useEffect(()=>{if(!token||role!=='admin')return;void getRolloutStatus().then(status=>{setRolloutStatus(status);if(status.useV2)return getReportingMeta().then(setReportingMeta);setReportingMeta(undefined);}).catch(()=>{setRolloutStatus(undefined);setReportingMeta(undefined);});},[token,role]);
  useEffect(()=>{
    if(!token||role!=='admin'||!["overview","daily","traffic","icons"].includes(activePage))return;
    void getReportingOverview(reportFilter).then(setReportingOverview).catch(()=>setReportingOverview(undefined));
  },[token,role,activePage,reportFilter]);
  useEffect(()=>{
    if(!token||role!=='admin'||activePage!=="overview")return;
    void getNavigationFunnel({from:reportFilter.from,to:reportFilter.to}).then(setNavigationFunnel).catch(()=>setNavigationFunnel(undefined));
  },[token,role,activePage,reportFilter.from,reportFilter.to]);
  const refreshOverview = async () => {
    if (role !== "admin") return;
    try {
      if(reportingMeta){const [overview,funnel]=await Promise.all([getReportingOverview(reportFilter),getNavigationFunnel({from:reportFilter.from,to:reportFilter.to}).catch(()=>undefined)]);setReportingOverview(overview);setNavigationFunnel(funnel);return;}
      const fresh = await getAdminDashboard(dashboardChannel);
      setDashboard((current) => current ? {
        ...current,
        analytics: fresh.analytics,
        traffic: fresh.traffic,
        performance: fresh.performance,
        totals: fresh.totals,
        clicks: fresh.clicks,
        agents: fresh.agents,
      } : fresh);
    } catch (error) {
      setNotice((error as Error).message);
    }
  };
  useEffect(() => {
    if (!token || role !== "admin" || activePage !== "overview") return;
    const timer = window.setInterval(() => void refreshOverview(), 30_000);
    return () => window.clearInterval(timer);
  }, [token, role, activePage, dashboardChannel, reportingMeta, reportFilter]);
  const loadNews=async()=>{setNewsLoading(true);try{setNewsData(await getAdminNews());}catch(error){setNotice((error as Error).message);}finally{setNewsLoading(false);}};
  useEffect(()=>{if(token&&role==='admin'&&activePage==='news'&&!newsData)void loadNews();},[token,role,activePage,newsData]);

  const emptyNewsArticle=():Partial<AdminNewsArticle>=>({title:'',slug:'',summary:'',cover:'',content:'',source:'5K新闻',author:'',categoryId:newsData?.categories[0]?.id||'',tags:[],status:'draft',featured:false,hot:false,sort:0,scheduledAt:''});
  const submitNewsArticle=async()=>{if(!newsEditor)return;setBusy(true);try{const saved=await saveNewsArticle({title:newsEditor.title||'',slug:newsEditor.slug||'',summary:newsEditor.summary||'',cover:newsEditor.cover||'',content:newsEditor.content||'',source:newsEditor.source||'5K新闻',author:newsEditor.author||'',categoryId:newsEditor.categoryId||'',tags:newsEditor.tags||[],status:newsEditor.status||'draft',featured:Boolean(newsEditor.featured),hot:Boolean(newsEditor.hot),sort:Number(newsEditor.sort)||0,scheduledAt:newsEditor.status==='scheduled'&&newsEditor.scheduledAt?new Date(newsEditor.scheduledAt).toISOString():''},newsEditor.id);setNotice(newsEditor.id?'文章保存成功':'文章创建成功');setNewsEditor(saved);await loadNews();}catch(error){setNotice((error as Error).message);}finally{setBusy(false);}};
  const loadAdCenter=async()=>{try{setAdCenter(await getAdCenter());}catch(error){setNotice((error as Error).message);}};
  useEffect(()=>{if(token&&role==='admin'&&activePage==='ads'&&!adCenter)void loadAdCenter();},[token,role,activePage,adCenter]);
  useEffect(()=>{if(token&&role==='admin'&&activePage==='packages'&&!appPackages)void getAppPackages().then(setAppPackages).catch(error=>setNotice((error as Error).message));},[token,role,activePage,appPackages]);
  const saveAdEditor=async()=>{if(!adEditor)return;setBusy(true);try{const collection=adEditor.kind==='product'?'products':adEditor.kind==='creative'?'creatives':'deliveries';const value=adEditor.value as {id?:string};await saveAdCenterRecord(collection,value as never,value.id);setNotice(value.id?'广告资料保存成功':'广告资料创建成功');setAdEditor(null);await loadAdCenter();}catch(error){setNotice((error as Error).message);}finally{setBusy(false);}};

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await adminLogin(
        account,
        password,
        captcha.token,
        captchaCode,
      );
      localStorage.setItem("navigation_admin_token", result.token);
      localStorage.setItem("navigation_admin_role", result.role);
      localStorage.setItem("navigation_last_account", account.trim());
      setRole(result.role);
      setToken(result.token);
      setPassword("");
      setNotice(`欢迎，${result.admin.name}`);
    } catch (error) {
      setNotice((error as Error).message);
      void refreshCaptcha();
    } finally {
      setBusy(false);
    }
  };

  if (!token && ssoChecking)
    return <div className="nav-admin-login"><div className="nav-admin-logo">5K</div><p>正在验证后台登录状态…</p></div>;

  if (!token)
    return (
      <div className="nav-admin-login">
        <form onSubmit={login}>
          <div className="nav-admin-logo">5K</div>
          <h1>导航站管理后台</h1>
          <p>独立账号登录</p>
          <input
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            placeholder="管理员账号"
          />
          <div className="nav-password-field">
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type={showPassword ? "text" : "password"}
              placeholder="密码"
            />
            <button
              type="button"
              aria-label={showPassword ? "隐藏密码" : "显示密码"}
              onClick={() => setShowPassword(!showPassword)}
            >
              <i className={showPassword ? "ri-eye-off-line" : "ri-eye-line"} />
            </button>
          </div>
          <div className="nav-captcha-field">
            <input
              value={captchaCode}
              maxLength={4}
              onChange={(e) => setCaptchaCode(e.target.value.toUpperCase())}
              placeholder="验证码"
            />
            <button
              type="button"
              title="点击刷新验证码"
              onClick={() => void refreshCaptcha()}
            >
              {captcha.image ? (
                <img src={captcha.image} alt="验证码" />
              ) : (
                "加载中"
              )}
            </button>
          </div>
          {notice && <div className="nav-admin-notice">{notice}</div>}
          <button disabled={busy}>{busy ? "登录中..." : "登录后台"}</button>
        </form>
      </div>
    );

  if (role === "agent") {
    if (!agentDashboard)
      return <div className="nav-admin-loading">正在加载渠道数据...</div>;
    return (
      <div className="nav-admin-shell">
        <header>
          <div>
            <b>5K 代理中心</b>
            <span>
              {agentDashboard.agent.name} · {agentDashboard.agent.channelCode}
            </span>
          </div>
          <div className="nav-admin-actions">
            <button
              onClick={() => {
                localStorage.removeItem("navigation_admin_token");
                localStorage.removeItem("navigation_admin_role");
                setToken("");
              }}
            >
              退出
            </button>
          </div>
        </header>
        <main>
          <section className="nav-admin-card">
            <h2>我的推广链接</h2>
            <div className="nav-agent-link">
              <input readOnly value={agentDashboard.promotionUrl} />
              <button
                onClick={() =>
                  void navigator.clipboard
                    .writeText(agentDashboard.promotionUrl)
                    .then(() => setNotice("推广链接已复制"))
                }
              >
                复制链接
              </button>
            </div>
            {notice && <div className="nav-admin-banner">{notice}</div>}
          </section>
          <section className="nav-admin-stats">
            <article>
              <span>渠道访问 PV</span>
              <strong>{agentDashboard.totals.pv}</strong>
            </article>
            <article>
              <span>独立访客 UV</span>
              <strong>{agentDashboard.totals.uv}</strong>
            </article>
            <article>
              <span>导出点击</span>
              <strong>{agentDashboard.totals.outboundClicks}</strong>
            </article>
            <article>
              <span>点击率</span>
              <strong>{agentDashboard.totals.ctr}%</strong>
            </article>
          </section>
          <section className="nav-admin-card">
            <h2>每日渠道数据</h2>
            <div className="nav-analytics-table">
              <div className="head">
                <span>日期</span>
                <span>PV</span>
                <span>UV</span>
                <span>导出点击</span>
              </div>
              {agentDashboard.daily.map((item) => (
                <div key={item.day}>
                  <span>{item.day}</span>
                  <span>{item.pv}</span>
                  <span>{item.uv}</span>
                  <b>{item.outboundClicks}</b>
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (!dashboard || !config)
    return <div className="nav-admin-loading">正在加载导航后台...</div>;

  const contentDirty = JSON.stringify(dashboard.categories) !== savedCategoriesFingerprint.current;
  const comparedWithYesterday = (today: number, yesterday: number) => {
    if (!yesterday) return today ? "昨日 0 · 今日新增" : "较昨日 0";
    const percent = ((today - yesterday) / yesterday * 100).toFixed(1);
    return `较昨日 ${Number(percent) >= 0 ? "+" : ""}${percent}%`;
  };
  const v2Daily = reportingOverview?.trend.map(item=>({day:item.day,pv:item.pv,uv:item.uv,uniqueIps:item.uniqueIps,sessions:item.sessions,newUsers:item.newVisitors,retention1:0,retention7:0,impressions:item.impressions,clicks:item.clicks,ctr:item.impressions?item.clicks/item.impressions*100:0}))||[];
  // The reporting API already applies the selected date range. Keep one source
  // of truth for the filters and show the newest day first in the paged table.
  const filteredDaily = [...(reportingOverview?v2Daily:dashboard.traffic.daily)].sort((a,b)=>b.day.localeCompare(a.day));
  const dailyPageCount = Math.max(1, Math.ceil(filteredDaily.length / 20));
  const currentDailyPage = Math.min(dailyPage, dailyPageCount);
  const pagedDaily = filteredDaily.slice((currentDailyPage - 1) * 20, currentDailyPage * 20);
  const dailyTotals = filteredDaily.reduce((total,item)=>({pv:total.pv+item.pv,uv:total.uv+item.uv,uniqueIps:total.uniqueIps+item.uniqueIps,sessions:total.sessions+item.sessions,newUsers:total.newUsers+item.newUsers,impressions:total.impressions+item.impressions,clicks:total.clicks+item.clicks}),{pv:0,uv:0,uniqueIps:0,sessions:0,newUsers:0,impressions:0,clicks:0});
  const sourcePageCount=Math.max(1,Math.ceil(dashboard.traffic.sources.length/20)),currentSourcePage=Math.min(sourcePage,sourcePageCount),pagedSources=dashboard.traffic.sources.slice((currentSourcePage-1)*20,currentSourcePage*20);
  const searchKeywordPageCount=Math.max(1,Math.ceil(dashboard.traffic.searchKeywords.length/20)),currentSearchKeywordPage=Math.min(searchKeywordPage,searchKeywordPageCount),pagedSearchKeywords=dashboard.traffic.searchKeywords.slice((currentSearchKeywordPage-1)*20,currentSearchKeywordPage*20);
  const cancelContentChanges = () => {
    if (!savedCategoriesFingerprint.current) return;
    setDashboard({
      ...dashboard,
      categories: JSON.parse(savedCategoriesFingerprint.current) as AdminDashboard["categories"],
    });
    setNotice("已取消未保存的导航修改");
  };

  const save = async () => {
    setBusy(true);
    try {
      const saved = await saveSiteConfig(config);
      setConfig(saved);
      setDashboard({ ...dashboard, site: saved });
      setNotice("站点设置已保存为草稿，请点击顶部“发布”更新首页");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const removeMessage = async (id: string) => {
    if (!window.confirm("确定删除这条私信记录吗？")) return;
    await removeAdminMessage(id);
    await load();
  };
  const saveContent = async () => {
    setBusy(true);
    try {
      const saved = await saveAdminContent(
        dashboard.categories,
        dashboard.profiles,
      );
      savedCategoriesFingerprint.current = JSON.stringify(saved.categories);
      setDashboard({ ...dashboard, ...saved });
      setNotice("导航分类、图标、链接和社交资料已保存");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const saveProfile = async (profileIndex: number) => {
    const profile = dashboard.profiles[profileIndex];
    if (!profile || savingProfileId) return;
    setSavingProfileId(profile.id);
    try {
      const saved = await saveAdminProfile(profile);
      const profiles = [...dashboard.profiles];
      profiles[profileIndex] = saved;
      setDashboard({ ...dashboard, profiles });
      setNotice(`“${saved.name}”已保存为草稿，请点击顶部“发布”更新首页`);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setSavingProfileId("");
    }
  };
  const uploadImage = async (file: File, apply: (url: string) => void, purpose = "general") => {
    setBusy(true);
    try {
      apply((await uploadAdminImage(file, undefined, purpose)).url);
      setNotice("文件已上传，请选择保存或取消");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const filteredLinkStats = iconStats
    .filter((item) =>
      `${item.category} ${item.name}`
        .toLocaleLowerCase()
        .includes(iconSearch.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      b.clicks - a.clicks ||
      b.uniqueClicks - a.uniqueClicks ||
      b.impressions - a.impressions,
    );
  const iconPageCount = Math.max(1, Math.ceil(filteredLinkStats.length / 20));
  const visibleLinkStats = filteredLinkStats.slice(
    (Math.min(iconPage, iconPageCount) - 1) * 20,
    Math.min(iconPage, iconPageCount) * 20,
  );
  const exportIconStats = () => {
    const quote = (value: string | number) =>
      `"${String(value).replaceAll('"', '""')}"`;
    const rows = [
      [
        "分类",
        "图标名称",
        "展示次数",
        "独立展示",
        "点击次数",
        "独立点击",
        "点击率",
      ],
      ...filteredLinkStats.map((item) => [
        item.category,
        item.name,
        item.impressions,
        item.uniqueImpressions,
        item.clicks,
        item.uniqueClicks,
        `${item.ctr.toFixed(2)}%`,
      ]),
    ];
    const blob = new Blob(
      [`\uFEFF${rows.map((row) => row.map(quote).join(",")).join("\r\n")}`],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `5k-图标统计-${beijingDay()}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const openIconDetail = async (linkId: string) => {
    setIconDetailLoading(true);
    setIconDetailLoadingId(linkId);
    try {
      setIconDetail(
        await getAdminIconDetail(
          linkId,
          appliedIconFilter.from,
          appliedIconFilter.to,
          appliedIconFilter.agent,
        ),
      );
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setIconDetailLoading(false);
      setIconDetailLoadingId("");
    }
  };
  const reorderCategory = (sourceId: string, targetId: string) => {
    if (!sourceId || sourceId === targetId) return;
    const categories = [...dashboard.categories];
    const sourceIndex = categories.findIndex((item) => item.id === sourceId);
    if (sourceIndex < 0 || !categories.some((item) => item.id === targetId))
      return;
    const [source] = categories.splice(sourceIndex, 1);
    const targetIndex = categories.findIndex((item) => item.id === targetId);
    categories.splice(
      targetIndex < 0 ? categories.length : targetIndex,
      0,
      source,
    );
    pendingCategoryOrder.current = categories;
    setDashboard({ ...dashboard, categories });
  };
  const saveCategoryOrder = async () => {
    const categories = pendingCategoryOrder.current;
    if (!categories) return;
    pendingCategoryOrder.current = null;
    try {
      const saved = await saveAdminContent(categories, dashboard.profiles);
      setDashboard((current) => (current ? { ...current, ...saved } : current));
      setNotice("分类排序已自动保存，首页顺序已同步");
    } catch (error) {
      pendingCategoryOrder.current = categories;
      setNotice((error as Error).message);
    }
  };
  const reorderLink = (
    categoryIndex: number,
    sourceId: string,
    targetId: string,
  ) => {
    if (!sourceId || sourceId === targetId) return;
    const categories = structuredClone(dashboard.categories);
    const links = categories[categoryIndex].links;
    const sourceIndex = links.findIndex((item) => item.id === sourceId);
    if (sourceIndex < 0 || !links.some((item) => item.id === targetId)) return;
    const [source] = links.splice(sourceIndex, 1);
    const targetIndex = links.findIndex((item) => item.id === targetId);
    links.splice(targetIndex < 0 ? links.length : targetIndex, 0, source);
    setDashboard({ ...dashboard, categories });
  };

  const publish = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await publishSite();
      setNotice(`发布成功，版本 ${result.version}；前端将在同步后自动读取最新版本`);
    } catch (error) {
      setNotice(`发布失败：${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const appPackageDailyRows = appPackages?.daily.flatMap(({day,packages}) =>
    Object.entries(packages).flatMap(([packageKey,channels]) => {
      const matched = Object.entries(channels).filter(([channelPlatform]) =>
        !appPackageChannel || channelPlatform.split(":")[0] === appPackageChannel,
      );
      if (!matched.length) return [];
      const visitors = new Set<string>();
      const totals = matched.reduce(
        (result,[,metric]) => {
          metric.landingVisitors?.forEach(visitor => visitors.add(visitor));
          result.landingViews += metric.landingViews || 0;
          result.buttonClicks += metric.buttonClicks || 0;
          result.downloads += metric.downloads || 0;
          result.installs += metric.installs || 0;
          result.launches += metric.launches || 0;
          result.dau += metric.dau || 0;
          result.newUsers += metric.newUsers || 0;
          result.retention1Users += metric.retention1Users || 0;
          result.retention3Users += metric.retention3Users || 0;
          result.retention7Users += metric.retention7Users || 0;
          if(metric.retention1Rate!==null)result.retention1Available=true;
          if(metric.retention3Rate!==null)result.retention3Available=true;
          if(metric.retention7Rate!==null)result.retention7Available=true;
          return result;
        },
        {landingViews:0,buttonClicks:0,downloads:0,installs:0,launches:0,dau:0,newUsers:0,retention1Users:0,retention3Users:0,retention7Users:0,retention1Available:false,retention3Available:false,retention7Available:false},
      );
      const packageName = appPackages.packages.find(item=>item.key===packageKey)?.name || packageKey;
      const selectedChannel = appPackageChannel === "NATURAL"
        ? "自然流量"
        : appPackages.channels.find(channel=>channel.channelCode===appPackageChannel)?.name;
      const rate=(users:number,available:boolean)=>available&&totals.newUsers?Number((users/totals.newUsers*100).toFixed(2)):null;
      return [{day,packageKey,packageName,channelName:appPackageChannel ? `${selectedChannel||appPackageChannel}（${appPackageChannel}）` : "全部渠道",visitors:visitors.size,...totals,retention1Rate:rate(totals.retention1Users,totals.retention1Available),retention3Rate:rate(totals.retention3Users,totals.retention3Available),retention7Rate:rate(totals.retention7Users,totals.retention7Available)}];
    }),
  ) || [];

  return (
    <div className={`nav-admin-shell ${activePage==='overview'&&reportingOverview?'v2-overview':''}`}>
      <header>
        <div>
          <b>5K 导航后台</b>
          <span>测试站管理</span>
        </div>
        <div className="nav-admin-actions">
          <button className="nav-admin-publish" disabled={busy} onClick={() => void publish()}>
            {busy ? "处理中..." : "发布"}
          </button>
          <a href="/dahang/" target="_blank">
            打开导航首页
          </a>
          <button
            onClick={() => {
              localStorage.removeItem("navigation_admin_token");
              localStorage.removeItem("navigation_admin_role");
              setToken("");
            }}
          >
            退出
          </button>
        </div>
      </header>
      <main>
        {notice && <div className="nav-admin-banner">{notice}</div>}
        {creativePickerType&&<CreativePicker
          type={creativePickerType}
          targetCategoryId={creativePickerType==='icon'?(activeCategoryId||dashboard.categories[0]?.id):undefined}
          selectedCreativeIds={creativePickerType==='icon'?((dashboard.categories.find(item=>item.id===(activeCategoryId||dashboard.categories[0]?.id))?.links||[]).map(item=>item.id.startsWith('ad-')?item.id.slice(3):'').filter(Boolean)):creativePickerType==='floating'?(config.floatingAds||[]).map(item=>item.id.startsWith('ad-')?item.id.slice(3):'').filter(Boolean):[]}
          onClose={()=>setCreativePickerType(null)}
          onNotice={setNotice}
          onApplied={load}
        />}
        <AdminMenu activePage={activePage} onChange={setActivePage} />
        {(["overview","daily","traffic","icons"] as string[]).includes(activePage)&&<section className="nav-report-filters"><div className="nav-report-filter-title"><b>统一数据筛选</b><span>{reportingMeta?'V2 聚合数据':'兼容统计数据'}</span></div><label>开始日期<input type="date" value={reportFilter.from} onChange={event=>setReportFilter(value=>({...value,from:event.target.value}))}/></label><label>结束日期<input type="date" value={reportFilter.to} onChange={event=>setReportFilter(value=>({...value,to:event.target.value}))}/></label><label>站点<select value={reportFilter.siteId} onChange={event=>setReportFilter(value=>({...value,siteId:event.target.value}))}><option value="">全部站点</option>{reportingMeta?.sites.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select></label><label>导航渠道<select value={reportFilter.channelId} onChange={event=>{const id=event.target.value,code=reportingMeta?.channels.find(item=>item.id===id)?.code||'';setReportFilter(value=>({...value,channelId:id}));setDashboardChannel(code==='NATURAL'?'natural':code);setDailyPage(1);setSourcePage(1);setSearchKeywordPage(1);}}><option value="">全部渠道</option>{reportingMeta?.channels.map(channel=><option key={channel.id} value={channel.id}>{channel.name}（{channel.code}）</option>)}</select></label><label>终端<select value={reportFilter.platform} onChange={event=>setReportFilter(value=>({...value,platform:event.target.value}))}><option value="all">全部终端</option><option value="web_desktop">PC 网页</option><option value="web_mobile">手机网页</option><option value="android">Android</option><option value="ios">iOS</option><option value="unknown">未识别设备</option></select></label><label>归因口径<select value={reportFilter.attribution} onChange={event=>setReportFilter(value=>({...value,attribution:event.target.value as 'first'|'last'}))}><option value="last">最近渠道</option><option value="first">首次渠道</option></select></label></section>}
        {activePage==='overview'&&rolloutStatus&&<section className="nav-rollout-status"><div><b>统计系统灰度</b><span>当前：{rolloutStatus.mode.toUpperCase()} · 已对账 {rolloutStatus.reconciledDays}/{rolloutStatus.requiredDays} 天 · 异常 {rolloutStatus.failures}</span></div><div className={rolloutStatus.qualified?'qualified':'waiting'}>{rolloutStatus.qualified?'已满足切换条件':'尚未满足全量切换条件'}</div><div className="nav-rollout-actions">{(['legacy','shadow','canary','v2'] as const).map(mode=><button key={mode} className={rolloutStatus.mode===mode?'active':''} disabled={(mode==='canary'||mode==='v2')&&!rolloutStatus.qualified} onClick={async()=>{const reason=window.prompt(`切换到 ${mode.toUpperCase()} 的原因`)??'';if(!reason)return;try{const next=await updateRolloutStatus(mode,mode==='canary'?10:100,reason);setRolloutStatus(next);setNotice('灰度状态已更新');await load();}catch(error){setNotice((error as Error).message);}}}>{mode==='legacy'?'旧系统':mode==='shadow'?'影子对账':mode==='canary'?'10% 灰度':'全量 V2'}</button>)}</div></section>}
        {activePage === "ads" && <>
          <div className="nav-admin-title-row"><div><h2>广告投放中心</h2><p>产品、素材、广告位、投放计划和数据分析统一管理。</p></div><button onClick={()=>void loadAdCenter()}>刷新数据</button></div>
          <div className="nav-stat-tabs">{([['overview','投放总览'],['products','产品管理'],['creatives','素材管理'],['placements','站点与广告位'],['deliveries','投放计划'],['analytics','数据分析']] as const).map(([id,label])=><button key={id} className={adTab===id?'active':''} onClick={()=>setAdTab(id)}>{label}</button>)}</div>
          {!adCenter?<section className="nav-admin-card">广告中心加载中...</section>:<>
            {adTab==='overview'&&<><section className="nav-admin-stats">{[['今日展示',adCenter.overview.today.impressions],['今日独立展示',adCenter.overview.today.uniqueImpressions],['今日点击',adCenter.overview.today.clicks],['今日点击率',`${adCenter.overview.today.ctr.toFixed(2)}%`],['活跃产品',adCenter.overview.activeProducts],['活跃投放',adCenter.overview.activeDeliveries]].map(([label,value])=><article key={label}><span>{label}</span><strong>{value}</strong></article>)}</section><section className="nav-admin-card"><h2>累计投放数据</h2><div className="nav-ad-summary">{[['广告请求',adCenter.overview.total.requests],['成功填充',adCenter.overview.total.fills],['填充率',`${adCenter.overview.total.fillRate.toFixed(2)}%`],['展示',adCenter.overview.total.impressions],['点击',adCenter.overview.total.clicks],['转化',adCenter.overview.total.conversions],['点击率',`${adCenter.overview.total.ctr.toFixed(2)}%`],['转化率',`${adCenter.overview.total.conversionRate.toFixed(2)}%`]].map(([label,value])=><div key={label}><span>{label}</span><b>{value}</b></div>)}</div></section></>}
            {adTab==='products'&&<section className="nav-admin-card"><div className="nav-ad-head"><h2>产品管理</h2><button className="nav-admin-primary" onClick={()=>setAdEditor({kind:'product',value:{name:'',category:'',logo:'',targetUrl:'',description:'',owner:'',status:'active'}})}>添加产品</button></div><div className="nav-ad-table"><div className="head"><span>产品</span><span>分类</span><span>负责人</span><span>状态</span><span>操作</span></div>{adCenter.products.map(product=><div key={product.id}><span className="nav-ad-identity">{product.logo?<img src={product.logo}/>:<i/>}<b>{product.name}</b></span><span>{product.category||'—'}</span><span>{product.owner||'—'}</span><span>{product.status==='active'?'启用':'关闭'}</span><span className="actions"><button onClick={()=>setAdEditor({kind:'product',value:product})}>编辑</button><button onClick={async()=>{if(!confirm('确定删除这个产品？'))return;try{await deleteAdCenterRecord('products',product.id);setNotice('产品已删除');await loadAdCenter();}catch(error){setNotice((error as Error).message);}}}>删除</button></span></div>)}</div></section>}
            {adTab==='creatives'&&<section className="nav-admin-card"><div className="nav-ad-head"><h2>广告素材</h2><button className="nav-admin-primary" disabled={!adCenter.products.length} onClick={()=>setAdEditor({kind:'creative',value:{productId:adCenter.products[0]?.id||'',name:'',type:'icon',image:'',title:'',description:'',buttonText:'立即查看',targetUrl:'',status:'active'}})}>添加素材</button></div>{!adCenter.products.length&&<p className="nav-ad-hint">请先添加产品，再创建广告素材。</p>}<div className="nav-ad-table"><div className="head"><span>素材</span><span>产品</span><span>类型</span><span>状态</span><span>操作</span></div>{adCenter.creatives.map(creative=><div key={creative.id}><span className="nav-ad-identity">{creative.image?<img src={creative.image}/>:<i/>}<b>{creative.name}</b></span><span>{adCenter.products.find(item=>item.id===creative.productId)?.name||'未知产品'}</span><span>{{icon:'图标',banner:'Banner',popup:'弹窗',feed:'信息流'}[creative.type]}</span><span>{creative.status==='active'?'启用':'关闭'}</span><span className="actions"><button onClick={()=>setAdEditor({kind:'creative',value:creative})}>编辑</button><button onClick={async()=>{if(!confirm('确定删除这个素材？'))return;try{await deleteAdCenterRecord('creatives',creative.id);setNotice('素材已删除');await loadAdCenter();}catch(error){setNotice((error as Error).message);}}}>删除</button></span></div>)}</div></section>}
            {adTab==='placements'&&<section className="nav-admin-card"><h2>站点与广告位</h2>{adCenter.sites.map(site=><div className="nav-ad-site" key={site.id}><div><b>{site.name}</b><small>{site.domain}</small></div><div className="nav-ad-placement-grid">{adCenter.placements.filter(item=>item.siteId===site.id).map(placement=><article key={placement.id}><div><b>{placement.name}</b><code>{placement.code}</code></div><p>{placement.page} · {placement.recommendedSize} · {placement.allowedTypes.join('/')}</p><div><span>{placement.strategy==='fixed'?'固定排序':placement.strategy==='random'?'随机':'权重分配'}</span><button onClick={async()=>{try{await saveAdCenterRecord('placements',{...placement,enabled:!placement.enabled},placement.id);setNotice('广告位状态已更新');await loadAdCenter();}catch(error){setNotice((error as Error).message);}}}>{placement.enabled?'已启用':'已关闭'}</button></div></article>)}</div></div>)}</section>}
            {adTab==='deliveries'&&<section className="nav-admin-card"><div className="nav-ad-head"><h2>投放计划</h2><button className="nav-admin-primary" disabled={!adCenter.creatives.length} onClick={()=>{const creative=adCenter.creatives[0];setAdEditor({kind:'delivery',value:{name:'',productId:creative?.productId||'',creativeId:creative?.id||'',placementId:adCenter.placements.find(item=>item.allowedTypes.includes(creative?.type||'icon'))?.id||'',status:'draft',startAt:'',endAt:'',channels:[],devices:['all'],weight:100,dailyImpressionLimit:0,userDailyFrequency:0}})}}>新建投放</button></div><div className="nav-ad-deliveries">{adCenter.deliveries.map(delivery=><article key={delivery.id}><div><b>{delivery.name}</b><small>{adCenter.products.find(item=>item.id===delivery.productId)?.name} · {adCenter.placements.find(item=>item.id===delivery.placementId)?.name}</small></div><span className={`status ${delivery.status}`}>{delivery.status==='active'?'投放中':delivery.status==='paused'?'已暂停':delivery.status==='ended'?'已结束':'草稿'}</span><span>权重 {delivery.weight}</span><span className="actions"><button onClick={()=>setAdEditor({kind:'delivery',value:{...delivery,startAt:delivery.startAt?delivery.startAt.slice(0,16):'',endAt:delivery.endAt?delivery.endAt.slice(0,16):''}})}>编辑</button><button onClick={async()=>{if(!confirm('确定删除投放计划？'))return;try{await deleteAdCenterRecord('deliveries',delivery.id);setNotice('投放计划已删除');await loadAdCenter();}catch(error){setNotice((error as Error).message);}}}>删除</button></span></article>)}</div></section>}
            {adTab==='analytics'&&<section className="nav-admin-card"><h2>广告数据分析</h2><div className="nav-stat-tabs nav-ad-analysis-tabs"><button>产品分析</button><button>素材分析</button><button>广告位分析</button></div>{[['产品',adCenter.productStats],['素材',adCenter.creativeStats],['广告位',adCenter.placementStats]].map(([title,raw])=><div className="nav-ad-analysis" key={title as string}><h3>{title as string}</h3><div className="nav-ad-analysis-table"><div className="head"><span>名称</span><span>展示</span><span>独立展示</span><span>点击</span><span>独立点击</span><span>点击率</span><span>转化</span></div>{(raw as AdCenterData['productStats']).map(item=><div key={item.id}><b>{item.name}</b><span>{item.impressions}</span><span>{item.uniqueImpressions}</span><span>{item.clicks}</span><span>{item.uniqueClicks}</span><b>{item.ctr.toFixed(2)}%</b><span>{item.conversions}</span></div>)}</div></div>)}</section>}
          </>}
          {adEditor&&adCenter&&<div className="nav-news-editor-backdrop"><section className="nav-news-editor nav-ad-editor"><div className="nav-news-editor-head"><h2>{adEditor.value.id?'编辑':'新增'}{adEditor.kind==='product'?'产品':adEditor.kind==='creative'?'素材':'投放计划'}</h2><button onClick={()=>setAdEditor(null)}>关闭</button></div><div className="nav-news-form">
            {adEditor.kind==='product'&&<>{([['产品名称','name'],['产品分类','category'],['默认跳转地址','targetUrl'],['负责人','owner']] as const).map(([label,key])=><label key={key}>{label}<input value={String((adEditor.value as Partial<AdProduct>)[key]||'')} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,[key]:event.target.value}}:current)}/></label>)}<label className="wide">产品描述<textarea value={(adEditor.value as Partial<AdProduct>).description||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,description:event.target.value}}:current)}/></label><label>状态<select value={(adEditor.value as Partial<AdProduct>).status||'active'} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,status:event.target.value}}:current)}><option value="active">启用</option><option value="disabled">关闭</option></select></label></>}
            {adEditor.kind==='creative'&&<><label>所属产品<select value={(adEditor.value as Partial<AdCreative>).productId||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,productId:event.target.value}}:current)}>{adCenter.products.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>素材名称<input value={(adEditor.value as Partial<AdCreative>).name||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,name:event.target.value}}:current)}/></label><label>素材类型<select value={(adEditor.value as Partial<AdCreative>).type||'icon'} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,type:event.target.value}}:current)}><option value="icon">图标</option><option value="banner">Banner</option><option value="popup">弹窗</option><option value="feed">信息流</option></select></label><label>标题<input value={(adEditor.value as Partial<AdCreative>).title||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,title:event.target.value}}:current)}/></label><label className="wide">素材图片<div className="nav-news-cover-input"><input value={(adEditor.value as Partial<AdCreative>).image||''} readOnly/><label className="upload">上传图片<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4" onChange={async event=>{const file=event.target.files?.[0];if(!file)return;try{setBusy(true);const result=await uploadAdminImage(file,undefined,'ad');setAdEditor(current=>current?{...current,value:{...current.value,image:result.url}}:current);setNotice('素材上传成功');}catch(error){setNotice((error as Error).message);}finally{setBusy(false);event.target.value='';}}}/></label></div></label><label className="wide">描述<textarea value={(adEditor.value as Partial<AdCreative>).description||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,description:event.target.value}}:current)}/></label><label>按钮文字<input value={(adEditor.value as Partial<AdCreative>).buttonText||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,buttonText:event.target.value}}:current)}/></label><label>独立跳转地址（可空）<input value={(adEditor.value as Partial<AdCreative>).targetUrl||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,targetUrl:event.target.value}}:current)}/></label><label>状态<select value={(adEditor.value as Partial<AdCreative>).status||'active'} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,status:event.target.value}}:current)}><option value="active">启用</option><option value="disabled">关闭</option></select></label></>}
            {adEditor.kind==='delivery'&&<><label>计划名称<input value={(adEditor.value as Partial<AdDelivery>).name||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,name:event.target.value}}:current)}/></label><label>广告素材<select value={(adEditor.value as Partial<AdDelivery>).creativeId||''} onChange={event=>{const creative=adCenter.creatives.find(item=>item.id===event.target.value);setAdEditor(current=>current?{...current,value:{...current.value,creativeId:event.target.value,productId:creative?.productId||''}}:current)}}>{adCenter.creatives.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>投放广告位<select value={(adEditor.value as Partial<AdDelivery>).placementId||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,placementId:event.target.value}}:current)}>{adCenter.placements.filter(item=>{const creative=adCenter.creatives.find(value=>value.id===(adEditor.value as Partial<AdDelivery>).creativeId);return creative&&item.allowedTypes.includes(creative.type)}).map(item=><option key={item.id} value={item.id}>{adCenter.sites.find(site=>site.id===item.siteId)?.name} / {item.name}</option>)}</select></label><label>状态<select value={(adEditor.value as Partial<AdDelivery>).status||'draft'} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,status:event.target.value}}:current)}><option value="draft">草稿</option><option value="active">立即投放</option><option value="paused">暂停</option><option value="ended">结束</option></select></label><label>开始时间<input type="datetime-local" value={(adEditor.value as Partial<AdDelivery>).startAt||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,startAt:event.target.value}}:current)}/></label><label>结束时间<input type="datetime-local" value={(adEditor.value as Partial<AdDelivery>).endAt||''} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,endAt:event.target.value}}:current)}/></label><label>流量权重<input type="number" min="1" max="10000" value={(adEditor.value as Partial<AdDelivery>).weight||100} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,weight:Number(event.target.value)}}:current)}/></label><label>每日展示上限（0不限）<input type="number" min="0" value={(adEditor.value as Partial<AdDelivery>).dailyImpressionLimit||0} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,dailyImpressionLimit:Number(event.target.value)}}:current)}/></label><label>单用户每日频控（0不限）<input type="number" min="0" value={(adEditor.value as Partial<AdDelivery>).userDailyFrequency||0} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,userDailyFrequency:Number(event.target.value)}}:current)}/></label><label>设备<select value={(adEditor.value as Partial<AdDelivery>).devices?.[0]||'all'} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,devices:[event.target.value]}}:current)}><option value="all">全部设备</option><option value="mobile">手机</option><option value="pc">PC</option><option value="tablet">平板</option></select></label><label className="wide">渠道号（逗号分隔，空为全部）<input value={((adEditor.value as Partial<AdDelivery>).channels||[]).join(',')} onChange={event=>setAdEditor(current=>current?{...current,value:{...current.value,channels:event.target.value.split(/[,，]/).map(value=>value.trim().toUpperCase()).filter(Boolean)}}:current)}/></label></>}
          </div><div className="nav-news-editor-footer"><button onClick={()=>setAdEditor(null)}>取消</button><button className="nav-admin-primary" disabled={busy} onClick={()=>void saveAdEditor()}>{busy?'保存中...':'保存'}</button></div></section></div>}
        </>}
        {activePage === "news" && <>
          <div className="nav-admin-title-row"><div><h2>新闻管理</h2><p>管理新闻分类、草稿、定时发布和正式文章。</p></div><button className="nav-admin-primary" onClick={()=>setNewsEditor(emptyNewsArticle())}>新增文章</button></div>
          {newsLoading&&!newsData?<section className="nav-admin-card">新闻数据加载中...</section>:newsData&&<div className="nav-news-layout">
            <section className="nav-admin-card nav-news-sidebar"><h2>新闻分类</h2><div className="nav-news-category-add"><input placeholder="分类名称" value={newNewsCategory.name} onChange={event=>setNewNewsCategory(value=>({...value,name:event.target.value}))}/><input placeholder="英文标识，如 hot-news" value={newNewsCategory.slug} onChange={event=>setNewNewsCategory(value=>({...value,slug:event.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'')}))}/><button onClick={async()=>{try{await createNewsCategory({name:newNewsCategory.name,slug:newNewsCategory.slug,enabled:true,sort:newsData.categories.length});setNewNewsCategory({name:'',slug:''});setNotice('分类添加成功');await loadNews();}catch(error){setNotice((error as Error).message);}}}>添加分类</button></div>
              <div className="nav-news-categories">{newsData.categories.map(category=><article key={category.id}><div><b>{category.name}</b><small>{category.slug}</small></div><button onClick={async()=>{try{await updateNewsCategory({...category,enabled:!category.enabled});await loadNews();}catch(error){setNotice((error as Error).message);}}}>{category.enabled?'已启用':'已关闭'}</button><button className="danger" onClick={async()=>{if(!confirm(`确定删除分类“${category.name}”？`))return;try{await deleteNewsCategory(category.id);setNotice('分类已删除');await loadNews();}catch(error){setNotice((error as Error).message);}}}>删除</button></article>)}</div>
            </section>
            <section className="nav-admin-card nav-news-list"><div className="nav-news-list-head"><h2>文章列表</h2><button onClick={()=>void loadNews()}>刷新</button></div>{newsData.articles.length===0?<p className="nav-news-empty">还没有文章，点击“新增文章”开始创建。</p>:newsData.articles.map(article=><article key={article.id}><div className="nav-news-cover">{article.cover?<img src={article.cover} alt=""/>:<span>无封面</span>}</div><div className="nav-news-main"><b>{article.title}</b><p>{article.summary||'暂无摘要'}</p><small>{article.source} · {article.status==='published'?'已发布':article.status==='scheduled'?'定时发布':article.status==='offline'?'已下线':'草稿'} · {article.viewCount} 阅读</small></div><div className="nav-news-actions"><button onClick={()=>setNewsEditor({...article,scheduledAt:article.scheduledAt?article.scheduledAt.slice(0,16):''})}>编辑</button><button className="danger" onClick={async()=>{if(!confirm('确定删除这篇文章？'))return;try{await deleteNewsArticle(article.id);setNotice('文章已删除');if(newsEditor?.id===article.id)setNewsEditor(null);await loadNews();}catch(error){setNotice((error as Error).message);}}}>删除</button></div></article>)}</section>
          </div>}
          {newsEditor&&<div className="nav-news-editor-backdrop"><section className="nav-news-editor"><div className="nav-news-editor-head"><div><h2>{newsEditor.id?'编辑文章':'新增文章'}</h2><p>正文支持基础 HTML，发布前服务端会过滤危险脚本。</p></div><button onClick={()=>setNewsEditor(null)}>关闭</button></div><div className="nav-news-form">
            <label className="wide">标题<input value={newsEditor.title||''} onChange={event=>setNewsEditor(value=>({...value,title:event.target.value,slug:value?.id?value.slug:event.target.value.trim().toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9-]/g,'').slice(0,160)}))}/></label>
            <label>文章路径<input value={newsEditor.slug||''} onChange={event=>setNewsEditor(value=>({...value,slug:event.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'')}))}/></label><label>来源<input value={newsEditor.source||''} onChange={event=>setNewsEditor(value=>({...value,source:event.target.value}))}/></label>
            <label>分类<select value={newsEditor.categoryId||''} onChange={event=>setNewsEditor(value=>({...value,categoryId:event.target.value}))}><option value="">未分类</option>{newsData?.categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>标签（逗号分隔）<input value={(newsEditor.tags||[]).join(',')} onChange={event=>setNewsEditor(value=>({...value,tags:event.target.value.split(/[,，]/).map(item=>item.trim()).filter(Boolean)}))}/></label>
            <label className="wide">摘要<textarea rows={3} value={newsEditor.summary||''} onChange={event=>setNewsEditor(value=>({...value,summary:event.target.value}))}/></label>
            <label className="wide">封面<div className="nav-news-cover-input"><input value={newsEditor.cover||''} readOnly/><label className="upload">上传封面<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={async event=>{const file=event.target.files?.[0];if(!file)return;try{setBusy(true);const result=await uploadAdminImage(file,undefined,'news');setNewsEditor(value=>({...value,cover:result.url}));setNotice('封面上传成功');}catch(error){setNotice((error as Error).message);}finally{setBusy(false);event.target.value='';}}}/></label></div></label>
            <label className="wide">正文 HTML<textarea className="nav-news-content" value={newsEditor.content||''} onChange={event=>setNewsEditor(value=>({...value,content:event.target.value}))}/></label>
            <label>发布状态<select value={newsEditor.status||'draft'} onChange={event=>setNewsEditor(value=>({...value,status:event.target.value as AdminNewsArticle['status']}))}><option value="draft">草稿</option><option value="published">立即发布</option><option value="scheduled">定时发布</option><option value="offline">下线</option></select></label>{newsEditor.status==='scheduled'&&<label>发布时间<input type="datetime-local" value={newsEditor.scheduledAt||''} onChange={event=>setNewsEditor(value=>({...value,scheduledAt:event.target.value}))}/></label>}
            <label className="nav-news-check"><input type="checkbox" checked={Boolean(newsEditor.featured)} onChange={event=>setNewsEditor(value=>({...value,featured:event.target.checked}))}/>首页推荐</label><label className="nav-news-check"><input type="checkbox" checked={Boolean(newsEditor.hot)} onChange={event=>setNewsEditor(value=>({...value,hot:event.target.checked}))}/>热门标识</label>
          </div><div className="nav-news-editor-footer"><button onClick={()=>setNewsEditor(null)}>取消</button><button className="nav-admin-primary" disabled={busy} onClick={()=>void submitNewsArticle()}>{busy?'保存中...':'保存文章'}</button></div></section></div>}
        </>}
        {activePage === "overview" && (
          <>
            <div className="nav-admin-title-row">
              <div><h2>数据总览</h2><p>数据实时写入，页面每30秒自动刷新。</p></div>
              <button onClick={() => void refreshOverview()}>立即刷新</button>
            </div>
            <section className="nav-admin-stats">
              <article>
                <span>筛选范围独立 IP</span>
                <strong>{reportingOverview?.summary.uniqueIps??0}</strong>
                <small>{reportFilter.from} 至 {reportFilter.to} · V2 哈希去重</small>
              </article>
              <article>
                <span>{reportingOverview?'筛选范围 PV':'今日访问 PV'}</span>
                <strong>{reportingOverview?.summary.pv??dashboard.traffic.today.pv}</strong>
                <small>{reportingOverview?`${reportFilter.from} 至 ${reportFilter.to}`:comparedWithYesterday(dashboard.traffic.today.pv,dashboard.traffic.yesterday.pv)}</small>
              </article>
              <article>
                <span>{reportingOverview?'筛选范围 UV':'今日独立 UV'}</span>
                <strong>{reportingOverview?.summary.uv??dashboard.traffic.today.uv}</strong>
                <small>{reportingOverview?`新增访客 ${reportingOverview.summary.newVisitors}`:comparedWithYesterday(dashboard.traffic.today.uv,dashboard.traffic.yesterday.uv)}</small>
              </article>
              <article>
                <span>{reportingOverview?'筛选范围会话':'今日会话'}</span>
                <strong>{reportingOverview?.summary.sessions??dashboard.traffic.today.sessions}</strong>
                <small>{reportingOverview?`搜索 ${reportingOverview.summary.searches}`:comparedWithYesterday(dashboard.traffic.today.sessions,dashboard.traffic.yesterday.sessions)}</small>
              </article>
              <article>
                <span>{reportingOverview?'筛选范围展示':'今日图标展示'}</span>
                <strong>{reportingOverview?.summary.impressions??dashboard.traffic.today.impressions}</strong>
                <small>{reportingOverview?`下载 ${reportingOverview.summary.downloads}`:comparedWithYesterday(dashboard.traffic.today.impressions,dashboard.traffic.yesterday.impressions)}</small>
              </article>
              <article>
                <span>{reportingOverview?'筛选范围点击':'今日图标点击'}</span>
                <strong>{reportingOverview?.summary.clicks??dashboard.traffic.today.clicks}</strong>
                <small>{reportingOverview?`安装 ${reportingOverview.summary.installs}`:comparedWithYesterday(dashboard.traffic.today.clicks,dashboard.traffic.yesterday.clicks)}</small>
              </article>
              <article>
                <span>{reportingOverview?'筛选范围点击率':'今日点击率'}</span>
                <strong>{reportingOverview?(reportingOverview.summary.impressions?reportingOverview.summary.clicks/reportingOverview.summary.impressions*100:0).toFixed(2):(dashboard.traffic.today.impressions ? (dashboard.traffic.today.clicks/dashboard.traffic.today.impressions*100).toFixed(2) : "0.00")}%</strong>
                <small>{reportingOverview?`错误 ${reportingOverview.summary.errors}`:`昨日 ${dashboard.traffic.yesterday.impressions ? (dashboard.traffic.yesterday.clicks/dashboard.traffic.yesterday.impressions*100).toFixed(2) : "0.00"}%`}</small>
              </article>
            </section>
            <section className="nav-admin-card nav-arrival-funnel">
              <div className="nav-arrival-funnel-title"><div><h2>导航到达漏斗</h2><p>异步统计外层页面决定跳转、浏览器到达导航域名，以及导航内容渲染完成的用户数量。</p></div><code>{navigationFunnel?.targetOrigin||'当前导航域名'}</code></div>
              {navigationFunnel?<div className="nav-arrival-funnel-grid">
                <article><span>① 跳转导航</span><strong>{navigationFunnel.summary.attempted}</strong><small>外层代码已决定加载导航</small></article>
                <i>→</i>
                <article><span>② 到达域名</span><strong>{navigationFunnel.summary.arrived}</strong><small>到达率 {navigationFunnel.summary.arrivalRate.toFixed(2)}%</small></article>
                <i>→</i>
                <article><span>③ 页面完成</span><strong>{navigationFunnel.summary.loaded}</strong><small>到达后加载率 {navigationFunnel.summary.loadRate.toFixed(2)}%</small></article>
                <article className="summary"><span>全链路完成率</span><strong>{navigationFunnel.summary.completionRate.toFixed(2)}%</strong><small>{reportFilter.from} 至 {reportFilter.to}</small></article>
              </div>:<div className="nav-admin-empty">漏斗服务暂时没有返回数据</div>}
            </section>
            <section className="nav-admin-card nav-environment-card">
              <div className="nav-environment-title"><div><h2>访问环境</h2><p>按今日独立访客统计，不保存完整 User-Agent 或设备指纹。</p></div><strong>{dashboard.traffic.environment.sampleSize}<small> 个样本</small></strong></div>
              <div className="nav-environment-grid">
                {([
                  ["设备类型",dashboard.traffic.environment.devices],
                  ["浏览器",dashboard.traffic.environment.browsers],
                  ["操作系统",dashboard.traffic.environment.operatingSystems],
                  ["屏幕宽度",dashboard.traffic.environment.screens],
                  ["网络类型",dashboard.traffic.environment.networks],
                  ["语言",dashboard.traffic.environment.languages],
                  ["运行模式",dashboard.traffic.environment.displayModes],
                ] as const).map(([title,items])=><article key={title}>
                  <h3>{title}</h3>
                  {items.length===0?<p className="nav-environment-empty">暂无数据，新访问产生后自动显示</p>:items.slice(0,6).map(item=><div className="nav-environment-row" key={item.name}>
                    <div><span>{item.name}</span><b>{item.count} · {item.percent.toFixed(1)}%</b></div>
                    <i><em style={{width:`${item.percent}%`}}/></i>
                  </div>)}
                </article>)}
              </div>
            </section>
            <section className="nav-admin-card">
              <h2>来源站点与 IP</h2>
              <p>原始 IP 仅在管理员接口中保存和访问；统计去重仍使用不可逆哈希，为后续国家/地区解析预留。</p>
              <div className="nav-source-table"><div className="head"><span>来源站点完整路径</span><span>PV</span><span>UV</span><span>独立 IP</span><span>图标点击</span></div>{pagedSources.map(item=><div key={item.site}>{/^https?:\/\//i.test(item.site)?<a className="nav-source-url" href={item.site} target="_blank" rel="noreferrer" title={item.site}>{item.site}</a>:<b className="nav-source-url">{item.site}</b>}<span>{item.pv}</span><span>{item.uv}</span><span>{item.uniqueIps}</span><b>{item.clicks}</b></div>)}{!dashboard.traffic.sources.length&&<div className="nav-admin-empty">暂无来源数据，新访问产生后自动显示</div>}</div>
              {dashboard.traffic.sources.length>20&&<div className="nav-icon-pagination"><button disabled={currentSourcePage<=1} onClick={()=>setSourcePage(page=>Math.max(1,page-1))}>上一页</button><span>{currentSourcePage} / {sourcePageCount}（共 {dashboard.traffic.sources.length} 条）</span><button disabled={currentSourcePage>=sourcePageCount} onClick={()=>setSourcePage(page=>Math.min(sourcePageCount,page+1))}>下一页</button></div>}
            </section>
            <section className="nav-admin-card">
              <h2>搜索词用户行为</h2>
              <p>统计 iframe 参数、完整来源地址或父页面 postMessage 提供的搜索词，并关联用户点击的站点。</p>
              <div className="nav-search-keyword-table"><div className="head"><span>搜索词</span><span>PV</span><span>UV</span><span>独立 IP</span><span>点击</span><span>最常点击</span></div>{pagedSearchKeywords.map(item=><div key={item.keyword}><b>{item.keyword}</b><span>{item.pv}</span><span>{item.uv}</span><span>{item.uniqueIps}</span><span>{item.clicks}</span><strong>{item.topTarget}</strong></div>)}{!dashboard.traffic.searchKeywords.length&&<div className="nav-admin-empty">暂无搜索词数据</div>}</div>
              {dashboard.traffic.searchKeywords.length>20&&<div className="nav-icon-pagination"><button disabled={currentSearchKeywordPage<=1} onClick={()=>setSearchKeywordPage(page=>Math.max(1,page-1))}>上一页</button><span>{currentSearchKeywordPage} / {searchKeywordPageCount}（共 {dashboard.traffic.searchKeywords.length} 条）</span><button disabled={currentSearchKeywordPage>=searchKeywordPageCount} onClick={()=>setSearchKeywordPage(page=>Math.min(searchKeywordPageCount,page+1))}>下一页</button></div>}
            </section>
            <section className="nav-admin-card">
              <h2>实时独立 UV（今天 / 昨天）</h2>
              <p>按小时统计，实线为今天，虚线为昨天；每30秒自动刷新。</p>
              <div style={{height:320}}><Suspense fallback={<div className="nav-chart-loading">图表加载中...</div>}><RealtimeUvChart data={dashboard.traffic.hourlyUv}/></Suspense></div>
            </section>
            <section className="nav-admin-card">
              <h2>导航页加载性能</h2>
              <p>已过滤蜘蛛请求：{dashboard.performance.botFiltered}</p>
              <div className="nav-traffic-table">
                <div className="head">
                  <span>日期</span><span>样本</span><span>TTFB</span><span>配置</span><span>加载</span><span>LCP</span><span>INP</span><span>CLS</span>
                </div>
                {dashboard.performance.daily.slice(0,14).map((item)=>(
                  <div key={item.day}>
                    <span>{item.day}</span><span>{item.samples}</span><span>{item.ttfb}ms</span><span>{item.config}ms</span><span>{item.load}ms</span><b>{item.lcp}ms</b><b>{item.inp}ms</b><b>{item.cls}</b>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
        {activePage === "daily" && (
          <section className="nav-admin-card">
            <div className="nav-admin-title-row nav-icon-stat-tools">
              <div><h2>每日整体数据</h2><p>按日期筛选，每页显示 20 条；总计会随筛选范围变化。</p></div>
              <div>
                <label>开始日期<input type="date" value={reportFilter.from} max={reportFilter.to} onChange={(event)=>{setReportFilter(value=>({...value,from:event.target.value}));setDailyPage(1);}} /></label>
                <label>结束日期<input type="date" value={reportFilter.to} min={reportFilter.from} max={beijingDay()} onChange={(event)=>{setReportFilter(value=>({...value,to:event.target.value}));setDailyPage(1);}} /></label>
                <button onClick={()=>{const today=beijingDay();setReportFilter(value=>({...value,from:today,to:today}));setDailyPage(1);}}>今天</button>
                <button onClick={()=>{setReportFilter(value=>({...value,from:beijingDay(-29),to:beijingDay()}));setDailyPage(1);}}>近30天</button>
              </div>
            </div>
            <div className="nav-traffic-table overview-daily">
              <div className="head"><span>日期</span><span>PV</span><span>UV</span><span>独立IP</span><span>会话</span><span>新用户</span><span>次日留存</span><span>7日留存</span><span>图标点击</span><span>点击率</span></div>
              <div><b>总计</b><b>{dailyTotals.pv}</b><b>{dailyTotals.uv}</b><b>{dailyTotals.uniqueIps}</b><b>{dailyTotals.sessions}</b><b>{dailyTotals.newUsers}</b><span>—</span><span>—</span><b>{dailyTotals.clicks}</b><b>{dailyTotals.impressions ? (dailyTotals.clicks/dailyTotals.impressions*100).toFixed(2) : "0.00"}%</b></div>
              {pagedDaily.map((item) => <div key={item.day}><span>{item.day}</span><span>{item.pv}</span><span>{item.uv}</span><span>{item.uniqueIps}</span><span>{item.sessions}</span><span>{item.newUsers}</span><b>{item.retention1.toFixed(2)}%</b><b>{item.retention7.toFixed(2)}%</b><b>{item.clicks}</b><b>{item.ctr.toFixed(2)}%</b></div>)}
              {!pagedDaily.length && <div className="nav-admin-empty">当前日期范围暂无数据</div>}
            </div>
            {filteredDaily.length > 20 && <div className="nav-icon-pagination"><button disabled={currentDailyPage<=1} onClick={()=>setDailyPage((page)=>Math.max(1,page-1))}>上一页</button><span>{currentDailyPage} / {dailyPageCount}（共 {filteredDaily.length} 条）</span><button disabled={currentDailyPage>=dailyPageCount} onClick={()=>setDailyPage((page)=>Math.min(dailyPageCount,page+1))}>下一页</button></div>}
          </section>
        )}
        {activePage === "icons" && <div className="nav-stat-tabs">{([['icons','图标统计'],['profile','交友统计'],['banner','Banner统计'],['popup','首页弹窗统计']] as const).map(([id,label])=><button key={id} className={statsTab===id?'active':''} onClick={()=>setStatsTab(id)}>{label}</button>)}</div>}
        {activePage === "icons" && statsTab === "icons" && (
          <>
            <section className="nav-admin-card">
              <div className="nav-admin-title-row nav-icon-stat-tools">
                <h2>图标展示与点击明细</h2>
                <div>
                  <label>
                    开始日期
                    <input
                      type="date"
                      value={iconStatsFrom}
                      max={iconStatsTo}
                      onChange={(event) => setIconStatsFrom(event.target.value)}
                    />
                  </label>
                  <label>
                    结束日期
                    <input
                      type="date"
                      value={iconStatsTo}
                      min={iconStatsFrom}
                      max={beijingDay()}
                      onChange={(event) => setIconStatsTo(event.target.value)}
                    />
                  </label>
                  <select
                    value={iconAgent}
                    onChange={(event) => setIconAgent(event.target.value)}
                  >
                    <option value="">全部代理与自然流量</option>
                    {dashboard.agents.map((agent) => (
                      <option key={agent.id} value={agent.channelCode}>
                        {agent.name}（{agent.channelCode}）
                      </option>
                    ))}
                  </select>
                  <button
                    className="filter"
                    onClick={() => {
                      setIconPage(1);
                      setAppliedIconFilter({
                        from: iconStatsFrom,
                        to: iconStatsTo,
                        agent: iconAgent,
                      });
                    }}
                  >
                    筛选
                  </button>
                  <input
                    value={iconSearch}
                    onChange={(event) => {
                      setIconSearch(event.target.value);
                      setIconPage(1);
                    }}
                    placeholder="搜索分类或图标名称"
                  />
                  <button onClick={exportIconStats}>导出 CSV</button>
                </div>
              </div>
              <div className="nav-analytics-table icon-detail">
                <div className="head">
                  <span>分类 / 图标</span>
                  <span>展示次数</span>
                  <span>独立展示</span>
                  <span>点击</span>
                  <span>独立点击</span>
                  <span>点击率</span>
                  <span>操作</span>
                </div>
                <div className="total">
                  <strong>总计</strong>
                  <span>
                    {filteredLinkStats.reduce(
                      (sum, item) => sum + item.impressions,
                      0,
                    )}
                  </span>
                  <span>
                    {filteredLinkStats.reduce(
                      (sum, item) => sum + item.uniqueImpressions,
                      0,
                    )}
                  </span>
                  <span>
                    {filteredLinkStats.reduce(
                      (sum, item) => sum + item.clicks,
                      0,
                    )}
                  </span>
                  <span>
                    {filteredLinkStats.reduce(
                      (sum, item) => sum + item.uniqueClicks,
                      0,
                    )}
                  </span>
                  <b>
                    {(() => {
                      const views = filteredLinkStats.reduce(
                          (sum, item) => sum + item.impressions,
                          0,
                        ),
                        clicks = filteredLinkStats.reduce(
                          (sum, item) => sum + item.clicks,
                          0,
                        );
                      return views
                        ? ((clicks / views) * 100).toFixed(2)
                        : "0.00";
                    })()}
                    %
                  </b>
                  <span>—</span>
                </div>
                {visibleLinkStats.map((item) => (
                  <div key={item.linkId}>
                    <span className="nav-icon-stat-name">
                      {/[?&]media=video/i.test(item.image) ? (
                        <EncryptedVideo
                          src={item.image}
                          muted
                          autoPlay
                          loop
                          playsInline
                        />
                      ) : (
                        <EncryptedImage
                          loading="lazy"
                          src={item.image}
                          alt={item.name}
                        />
                      )}
                      <span>
                        <small>{item.category}</small>
                        {item.name}
                      </span>
                    </span>
                    <span>{item.impressions}</span>
                    <span>{item.uniqueImpressions}</span>
                    <span>{item.clicks}</span>
                    <span>{item.uniqueClicks}</span>
                    <b>{item.ctr.toFixed(2)}%</b>
                    <button
                      className="detail"
                      disabled={iconDetailLoadingId === item.linkId}
                      onClick={() => window.open(`${routeBase === '/' ? '' : routeBase}/admin/icon-detail/${encodeURIComponent(item.linkId)}?date=${encodeURIComponent(appliedIconFilter.to)}${appliedIconFilter.agent?`&channel=${encodeURIComponent(appliedIconFilter.agent)}`:''}`,'_blank','noopener,noreferrer')}
                    >
                      {iconDetailLoadingId === item.linkId
                        ? "加载中..."
                        : "数据详情"}
                    </button>
                  </div>
                ))}
                {!filteredLinkStats.length && (
                  <div className="nav-admin-empty">没有匹配的数据</div>
                )}
              </div>
              {filteredLinkStats.length > 20 && (
                <div className="nav-icon-pagination">
                  <button
                    disabled={iconPage <= 1}
                    onClick={() => setIconPage((page) => Math.max(1, page - 1))}
                  >
                    上一页
                  </button>
                  <span>
                    {Math.min(iconPage, iconPageCount)} / {iconPageCount}
                  </span>
                  <button
                    disabled={iconPage >= iconPageCount}
                    onClick={() =>
                      setIconPage((page) => Math.min(iconPageCount, page + 1))
                    }
                  >
                    下一页
                  </button>
                </div>
              )}
            </section>
            <div className="nav-admin-columns">
              <section className="nav-admin-card">
                <h2>最近 7 天趋势</h2>
                <div className="nav-analytics-table compact">
                  <div className="head">
                    <span>日期</span>
                    <span>展示</span>
                    <span>点击</span>
                    <span>点击率</span>
                  </div>
                  {Object.entries(dashboard.analytics.daily)
                    .sort(([a], [b]) => b.localeCompare(a))
                    .slice(0, 7)
                    .map(([day, item]) => (
                      <div key={day}>
                        <span>{day}</span>
                        <span>{item.impressions}</span>
                        <span>{item.clicks}</span>
                        <b>
                          {item.impressions
                            ? ((item.clicks / item.impressions) * 100).toFixed(
                                2,
                              )
                            : "0.00"}
                          %
                        </b>
                      </div>
                    ))}
                </div>
              </section>
              <section className="nav-admin-card">
                <h2>其他入口</h2>
                <p>
                  Banner：{dashboard.totals.bannerImpressions} 次展示 /{" "}
                  {dashboard.totals.bannerClicks} 次点击
                </p>
                <p>
                  交友：{dashboard.totals.profileImpressions} 次展示 /{" "}
                  {dashboard.totals.profileClicks} 次点击
                </p>
              </section>
            </div>
          </>
        )}
        {activePage === "icons" && statsTab !== "icons" && (
          <section className="nav-admin-card">
            <div className="nav-admin-title-row nav-icon-stat-tools">
              <h2>{statsTab==='profile'?'交友展示与点击明细':statsTab==='banner'?'Banner展示与点击明细':'首页弹窗展示与点击明细'}</h2>
              <div>
                <label>开始日期<input type="date" value={iconStatsFrom} max={iconStatsTo} onChange={e=>setIconStatsFrom(e.target.value)}/></label>
                <label>结束日期<input type="date" value={iconStatsTo} min={iconStatsFrom} max={beijingDay()} onChange={e=>setIconStatsTo(e.target.value)}/></label>
                <select value={iconAgent} onChange={e=>setIconAgent(e.target.value)}><option value="">全部代理与自然流量</option>{dashboard.agents.map(agent=><option key={agent.id} value={agent.channelCode}>{agent.name}（{agent.channelCode}）</option>)}</select>
                <button className="filter" onClick={()=>setAppliedIconFilter({from:iconStatsFrom,to:iconStatsTo,agent:iconAgent})}>筛选</button>
              </div>
            </div>
            <div className="nav-analytics-table icon-detail element-stat">
              <div className="head"><span>名称 / 图片</span><span>展示次数</span><span>独立展示</span><span>点击</span><span>独立点击</span><span>点击率</span></div>
              <div className="total"><strong>总计</strong><span>{elementStats.reduce((s,x)=>s+x.impressions,0)}</span><span>{elementStats.reduce((s,x)=>s+x.uniqueImpressions,0)}</span><span>{elementStats.reduce((s,x)=>s+x.clicks,0)}</span><span>{elementStats.reduce((s,x)=>s+x.uniqueClicks,0)}</span><b>{(()=>{const i=elementStats.reduce((s,x)=>s+x.impressions,0),c=elementStats.reduce((s,x)=>s+x.clicks,0);return i?(c/i*100).toFixed(2):'0.00'})()}%</b></div>
              {elementStats.map(item=><div key={item.id}><span className="nav-icon-stat-name"><EncryptedImage loading="lazy" src={item.image} alt={item.name}/><span>{item.name}</span></span><span>{item.impressions}</span><span>{item.uniqueImpressions}</span><span>{item.clicks}</span><span>{item.uniqueClicks}</span><b>{item.ctr.toFixed(2)}%</b></div>)}
              {!elementStats.length&&<div className="nav-admin-empty">当前日期范围暂无数据</div>}
            </div>
          </section>
        )}
        {activePage === "traffic" && (
          <section className="nav-admin-card">
            <h2>访问用户与留存数据</h2>
            <p>
              独立IP采用服务器端哈希去重，不保存原始IP。留存按首次访问用户计算。
            </p>
            <div className="nav-traffic-table">
              <div className="head">
                <span>日期</span>
                <span>PV</span>
                <span>UV</span>
                <span>独立IP</span>
                <span>会话</span>
                <span>新用户</span>
                <span>次日留存</span>
                <span>7日留存</span>
              </div>
              {dashboard.traffic.daily.map((item) => (
                <div key={item.day}>
                  <span>{item.day}</span>
                  <span>{item.pv}</span>
                  <span>{item.uv}</span>
                  <span>{item.uniqueIps}</span>
                  <span>{item.sessions}</span>
                  <span>{item.newUsers}</span>
                  <b>{item.retention1.toFixed(2)}%</b>
                  <b>{item.retention7.toFixed(2)}%</b>
                </div>
              ))}
            </div>
          </section>
        )}
        {activePage === "agents" && (
          <>
            <section className="nav-admin-card">
              <h2>创建代理账号</h2>
              <div className="nav-agent-create">
                <input
                  placeholder="代理名称"
                  value={newAgent.name}
                  onChange={(e) =>
                    setNewAgent({ ...newAgent, name: e.target.value })
                  }
                />
                <input
                  placeholder="登录账号"
                  value={newAgent.account}
                  onChange={(e) =>
                    setNewAgent({ ...newAgent, account: e.target.value })
                  }
                />
                <input
                  type="password"
                  placeholder="登录密码（至少8位）"
                  value={newAgent.password}
                  onChange={(e) =>
                    setNewAgent({ ...newAgent, password: e.target.value })
                  }
                />
                <button
                  onClick={async () => {
                    try {
                      await createAgent(newAgent);
                      setNewAgent({ name: "", account: "", password: "" });
                      await load();
                      setNotice("代理账号和渠道号已创建");
                    } catch (error) {
                      setNotice((error as Error).message);
                    }
                  }}
                >
                  创建代理
                </button>
              </div>
            </section>
            <section className="nav-admin-card">
              <h2>渠道统计与代理管理</h2>
              <div className="nav-agent-table">
                <div className="head">
                  <span>代理 / 账号</span>
                  <span>渠道号</span>
                  <span>渠道链接</span>
                  <span>PV / UV</span>
                  <span>导出点击</span>
                  <span>状态</span>
                </div>
                {dashboard.agents.map((agent) => (
                  <div key={agent.id}>
                    <span>
                      <b>{agent.name}</b>
                      <small>{agent.account}</small>
                    </span>
                    <code>{agent.channelCode}</code>
                    <span className="channel-link-cell">
                      <a href={agent.promotionUrl} target="_blank" rel="noreferrer" title={agent.promotionUrl}>{agent.promotionUrl}</a>
                      <button onClick={async()=>{await navigator.clipboard.writeText(agent.promotionUrl);setNotice("渠道链接已复制");}}>复制</button>
                    </span>
                    <span>
                      {agent.stats.pv} / {agent.stats.uv}
                    </span>
                    <span>{agent.stats.outboundClicks}</span>
                    <button
                      onClick={async () => {
                        await setAgentStatus(
                          agent.id,
                          agent.status === "active" ? "disabled" : "active",
                        );
                        await load();
                      }}
                    >
                      {agent.status === "active" ? "启用中" : "已停用"}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
        {activePage === "packages" && (
          <>
            <section className="nav-admin-card nav-app-package-editor">
              <h2>{appPackageEditor.id?'编辑应用包':'新增应用包'}</h2>
              <div className="nav-admin-form">
                <label>包 ID<input placeholder="例如 91mf" value={appPackageEditor.key} onChange={event=>setAppPackageEditor({...appPackageEditor,key:event.target.value.toLowerCase()})}/></label>
                <label>应用名称<input placeholder="例如 91免费版" value={appPackageEditor.name} onChange={event=>setAppPackageEditor({...appPackageEditor,name:event.target.value})}/></label>
                <label>Android 包名<input placeholder="cn.example.app" value={appPackageEditor.androidPackage} onChange={event=>setAppPackageEditor({...appPackageEditor,androidPackage:event.target.value})}/></label>
                <label>iOS 标识<input placeholder="cn.example.app" value={appPackageEditor.iosIdentifier} onChange={event=>setAppPackageEditor({...appPackageEditor,iosIdentifier:event.target.value})}/></label>
                <label className="wide">导航链接<input placeholder="https://..." value={appPackageEditor.navigationUrl} onChange={event=>setAppPackageEditor({...appPackageEditor,navigationUrl:event.target.value})}/></label>
                <label className="wide">独立落地页域名<input placeholder="例如 https://daohang2.wflhc.cn/" value={appPackageEditor.landingOrigin} onChange={event=>setAppPackageEditor({...appPackageEditor,landingOrigin:event.target.value})}/></label>
                <label>图标地址<input placeholder="https://.../icon.webp" value={appPackageEditor.icon} onChange={event=>setAppPackageEditor({...appPackageEditor,icon:event.target.value})}/></label>
                <label>APK 文件地址<input placeholder="/download/app.apk" value={appPackageEditor.apkUrl} onChange={event=>setAppPackageEditor({...appPackageEditor,apkUrl:event.target.value})}/></label>
                <label>状态<select value={appPackageEditor.status} onChange={event=>setAppPackageEditor({...appPackageEditor,status:event.target.value as 'active'|'disabled'})}><option value="active">启用</option><option value="disabled">停用</option></select></label>
              </div>
              <div className="nav-package-actions"><button className="nav-admin-primary" disabled={busy} onClick={async()=>{try{setBusy(true);const {id,...payload}=appPackageEditor;await saveAppPackage(payload,id);setAppPackageEditor({...emptyAppPackage});setAppPackages(await getAppPackages());setNotice(id?'应用包配置已更新，配置版本已递增':'应用包已创建');}catch(error){setNotice((error as Error).message);}finally{setBusy(false);}}}>{appPackageEditor.id?'保存配置':'新增应用包'}</button>{appPackageEditor.id&&<button onClick={()=>setAppPackageEditor({...emptyAppPackage})}>取消编辑</button>}</div>
            </section>
            <section className="nav-admin-card">
              <h2>应用包与渠道链接</h2>
              {!appPackages&&<p>正在加载应用包...</p>}
              <div className="nav-package-list">{appPackages?.packages.map(item=><article key={item.id}>
                <div className="nav-package-head">{item.icon?<img src={item.icon} alt=""/>:<i>APP</i>}<div><b>{item.name}</b><small>{item.key} · {item.androidPackage} · 配置 v{item.configVersion}</small></div><span className={item.status}>{item.status==='active'?'启用':'停用'}</span></div>
                <p title={item.navigationUrl}>{item.navigationUrl}</p>
                <div className="nav-package-links"><label>落地页<input readOnly value={item.landingUrl}/><button onClick={()=>void navigator.clipboard.writeText(item.landingUrl)}>复制</button></label><label>配置文件<input readOnly value={item.configUrl}/><button onClick={()=>void navigator.clipboard.writeText(item.configUrl)}>复制</button></label><label>Android 下载<input readOnly value={item.androidDownloadUrl}/><button onClick={()=>void navigator.clipboard.writeText(item.androidDownloadUrl)}>复制</button></label><label>iOS 下载<input readOnly value={item.iosDownloadUrl}/><button onClick={()=>void navigator.clipboard.writeText(item.iosDownloadUrl)}>复制</button></label></div>
                <details><summary>渠道落地页链接（{appPackages.channels.filter(channel=>channel.status==='active').length}）</summary><div className="nav-package-channels">{appPackages.channels.filter(channel=>channel.status==='active').map(channel=>{const landingUrl=`${item.landingUrl}?channel=${channel.channelCode}`;return <div key={channel.id}><b>{channel.name}</b><code title={landingUrl}>{landingUrl}</code><button type="button" onClick={()=>void navigator.clipboard.writeText(landingUrl)}>复制落地页</button></div>})}</div></details>
                <div className="nav-package-actions"><button onClick={()=>setAppPackageEditor({id:item.id,key:item.key,name:item.name,androidPackage:item.androidPackage,iosIdentifier:item.iosIdentifier,icon:item.icon,navigationUrl:item.navigationUrl,landingOrigin:item.landingOrigin||'',apkUrl:item.apkUrl,status:item.status})}>编辑</button><button className="danger" onClick={async()=>{if(!confirm(`确定删除 ${item.name}？`))return;try{await deleteAppPackage(item.id);setAppPackages(await getAppPackages());setNotice('应用包已删除');}catch(error){setNotice((error as Error).message);}}}>删除</button></div>
              </article>)}</div>
            </section>
            <section className="nav-admin-card">
              <div className="nav-package-daily-head">
                <div><h2>每日数据</h2><p>按日期查看各应用包的落地页、下载、日活及激活留存数据。</p></div>
                <label>渠道筛选<select value={appPackageChannel} onChange={event=>setAppPackageChannel(event.target.value)}><option value="">全部渠道</option><option value="NATURAL">自然流量</option>{appPackages?.channels.map(channel=><option key={channel.id} value={channel.channelCode}>{channel.name}（{channel.channelCode}）</option>)}</select></label>
              </div>
              <div className="nav-analytics-table nav-package-metrics"><div className="head"><span>日期 / 包 / 渠道</span><span>落地页</span><span>访客</span><span>按钮</span><span>下载</span><span>激活</span><span>启动</span><span>日活</span><span>次留</span><span>3日留</span><span>7日留</span></div>
                {appPackageDailyRows.map(row=><div key={`${row.day}-${row.packageKey}`}><span><b>{row.day}</b><small>{row.packageName} · {row.channelName}</small></span><span>{row.landingViews}</span><span>{row.visitors}</span><span>{row.buttonClicks}</span><span>{row.downloads}</span><span>{row.installs}</span><span>{row.launches}</span><span>{row.dau}</span><span title={`${row.retention1Users}/${row.newUsers}`}>{row.retention1Rate===null?'—':`${row.retention1Rate}%`}</span><span title={`${row.retention3Users}/${row.newUsers}`}>{row.retention3Rate===null?'—':`${row.retention3Rate}%`}</span><span title={`${row.retention7Users}/${row.newUsers}`}>{row.retention7Rate===null?'—':`${row.retention7Rate}%`}</span></div>)}
                {appPackages&&!appPackageDailyRows.length&&<div className="nav-admin-empty">当前渠道暂无每日数据</div>}
              </div>
            </section>
          </>
        )}
        {activePage === "site" && (
          <>
            <section className="nav-admin-card">
              <h2>全局站点配置</h2>
              <div className="nav-display-mode-editor">
                <div>
                  <b>导航展示版本</b>
                  <p>先选择草稿版本并预览；只有保存后再点击顶部“发布”，正式首页才会切换。</p>
                </div>
                <div className="nav-display-mode-options">
                  <button type="button" className={(config.navigationDisplayMode||'text')==='text'?'active':''} onClick={()=>setConfig({...config,navigationDisplayMode:'text'})}><b>文字版</b><span>当前紧凑文字网格</span></button>
                  <button type="button" className={config.navigationDisplayMode==='icon'?'active':''} onClick={()=>setConfig({...config,navigationDisplayMode:'icon'})}><b>图标版</b><span>显示图标与站点名称</span></button>
                </div>
                <div className="nav-display-preview-actions">
                  <button type="button" onClick={()=>window.open('https://daohang.wflhc.cn/?preview=text','_blank','noopener,noreferrer')}>预览文字版</button>
                  <button type="button" onClick={()=>window.open('https://daohang.wflhc.cn/?preview=icon','_blank','noopener,noreferrer')}>预览图标版</button>
                </div>
              </div>
              <div className="nav-admin-form">
                <label>
                  全局永久域名（首页固定置顶）
                  <input
                    value={config.domain}
                    onChange={(e) =>
                      setConfig({ ...config, domain: e.target.value.trim() })
                    }
                    placeholder="例如：5k.ag"
                  />
                </label>
                <label>
                  顶部居中文字
                  <input
                    value={config.topText}
                    onChange={(e) =>
                      setConfig({ ...config, topText: e.target.value })
                    }
                    placeholder="例如：永久域名：5k.ag"
                  />
                </label>
                <label className="wide">
                  首页底部居中文字
                  <textarea
                    rows={3}
                    value={config.footerText}
                    onChange={(e) =>
                      setConfig({ ...config, footerText: e.target.value })
                    }
                    placeholder="留空则不显示，可输入多行文字"
                  />
                </label>
                <label>
                  顶部商务合作按钮文字
                  <input
                    value={config.contactTopText||''}
                    onChange={(e) => setConfig({ ...config, contactTopText: e.target.value })}
                    placeholder="例如：商务联系"
                  />
                </label>
                <label>
                  底部商务合作文字
                  <input
                    value={config.contactText||''}
                    onChange={(e) => setConfig({ ...config, contactText: e.target.value })}
                    placeholder="例如：商务合作 | Telegram : @dahe32123"
                  />
                </label>
                <label className="wide">
                  商务合作跳转链接（顶部和底部共用）
                  <input
                    value={config.contactUrl||''}
                    onChange={(e) => setConfig({ ...config, contactUrl: e.target.value.trim() })}
                    placeholder="例如：https://t.me/dahe32123"
                  />
                </label>
                <label>
                  站点标题
                  <input
                    value={config.title}
                    onChange={(e) =>
                      setConfig({ ...config, title: e.target.value })
                    }
                  />
                </label>
                <label className="wide">
                  站点副标题
                  <input
                    value={config.subtitle}
                    onChange={(e) =>
                      setConfig({ ...config, subtitle: e.target.value })
                    }
                  />
                </label>
              </div>
              <button
                className="nav-admin-primary"
                disabled={busy}
                onClick={save}
              >
                {busy ? "保存中..." : "保存设置"}
              </button>
            </section>
            <section className="nav-admin-card">
              <h2>第三方广告配置</h2>
              <p>在对应位置粘贴完整的 ins + script 广告代码。前端不会写死平台地址或广告 Key，相同脚本只加载一次。</p>
              <div className="nav-ad-slot-list">{config.adSlots.map((slot,index)=><article key={slot.id}><div><b>{slot.name}</b><small>{slot.position}</small></div><textarea rows={4} value={slot.code} placeholder="在这里粘贴完整广告代码" onChange={e=>{const adSlots=[...config.adSlots];adSlots[index]={...slot,code:e.target.value};setConfig({...config,adSlots});}}/><button type="button" onClick={()=>{const adSlots=[...config.adSlots];adSlots[index]={...slot,enabled:!slot.enabled};setConfig({...config,adSlots});}}>{slot.enabled?'已启用':'已关闭'}</button></article>)}</div>
              <button className="nav-admin-primary" disabled={busy} onClick={save}>{busy?'保存中...':'保存第三方广告设置'}</button>
            </section>
          </>
        )}
        {activePage === "popups" && (
          <section className="nav-admin-card">
            <div className="nav-admin-title-row">
              <div>
                <h2>首屏弹窗列表</h2>
                <p>拖动卡片调整展示顺序；前端会在每张图片加载成功后按顺序逐个展示。</p>
              </div>
              <button
                onClick={() => setConfig({
                  ...config,
                  popups: [...config.popups, {
                    id: `popup-${Date.now()}`,
                    title: "",
                    description: "",
                    enabled: true,
                    image: "",
                    link: "",
                  }],
                })}
              >
                新增弹窗
              </button>
              <button className="nav-admin-primary" onClick={()=>setCreativePickerType('popup')}>从广告中心选择</button>
            </div>
            <div className="nav-banner-list">
              {config.popups.map((popup, index) => (
                <article
                  key={popup.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", popup.id);
                    setDraggingPopupId(popup.id);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const sourceId = event.dataTransfer.getData("text/plain") || draggingPopupId;
                    if (sourceId === popup.id) return;
                    const popups = [...config.popups];
                    const sourceIndex = popups.findIndex((item) => item.id === sourceId);
                    if (sourceIndex < 0) return;
                    const [moving] = popups.splice(sourceIndex, 1);
                    const targetIndex = popups.findIndex((item) => item.id === popup.id);
                    popups.splice(targetIndex < 0 ? popups.length : targetIndex, 0, moving);
                    setConfig({ ...config, popups });
                    setDraggingPopupId("");
                  }}
                  onDragEnd={() => setDraggingPopupId("")}
                  className={draggingPopupId === popup.id ? "dragging" : ""}
                >
                  <span className="nav-banner-handle">⋮⋮</span>
                  {popup.image ? (
                    /[?&]media=video(?:&|$)/i.test(popup.image) ? (
                      <EncryptedVideo src={popup.image} muted loop autoPlay playsInline />
                    ) : (
                      <EncryptedImage src={popup.image} alt={popup.title || `弹窗 ${index + 1}`} />
                    )
                  ) : (
                    <div className="nav-banner-empty">请上传图片</div>
                  )}
                  <div className="nav-banner-fields">
                    <b>弹窗 {index + 1}</b>
                    <ContentStats stat={dashboard.analytics.popupStats.find(item=>item.id===popup.id)} />
                    <input
                      value={popup.title}
                      placeholder="弹窗标题（可留空）"
                      onChange={(event) => {
                        const popups = [...config.popups];
                        popups[index] = { ...popup, title: event.target.value };
                        setConfig({ ...config, popups });
                      }}
                    />
                    <input
                      value={popup.link}
                      placeholder="点击链接（可留空）"
                      onChange={(event) => {
                        const popups = [...config.popups];
                        popups[index] = { ...popup, link: event.target.value };
                        setConfig({ ...config, popups });
                      }}
                    />
                    <label className="nav-admin-upload">
                      上传图片
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void uploadImage(file, (url) => {
                            const popups = [...config.popups];
                            popups[index] = { ...popup, image: url };
                            setConfig({ ...config, popups });
                          }, "popup");
                        }}
                      />
                    </label>
                  </div>
                  <button onClick={() => {
                    const popups = [...config.popups];
                    popups[index] = { ...popup, enabled: !popup.enabled };
                    setConfig({ ...config, popups });
                  }}>
                    {popup.enabled ? "已启用" : "已关闭"}
                  </button>
                  <button className="danger" onClick={() => setConfig({
                    ...config,
                    popups: config.popups.filter((_, itemIndex) => itemIndex !== index),
                  })}>
                    删除
                  </button>
                </article>
              ))}
            </div>
            <button
              className="nav-admin-primary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                const first = config.popups[0];
                void saveSiteConfig({ ...config, popup: first || config.popup })
                  .then((saved) => {
                    setConfig(saved);
                    setDashboard({ ...dashboard, site: saved });
                    setNotice("首屏弹窗列表和排序已保存");
                  })
                  .catch((error) => setNotice((error as Error).message))
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? "保存中..." : "保存首屏弹窗设置"}
            </button>
          </section>
        )}
        {activePage === "floating" && (
          <section className="nav-admin-card">
            <div className="nav-admin-title-row">
              <div><h2>底部飘窗广告</h2><p>固定在导航页底部，从下方滑入，用户可以关闭。可从广告中心选择任意素材。</p></div>
              <button className="nav-admin-primary" onClick={()=>setCreativePickerType('floating')}>从广告中心选择素材</button>
            </div>
            <div className="nav-banner-list">
              {(config.floatingAds||[]).map((item,index)=><article key={item.id}>
                {item.image?<EncryptedImage src={item.image} alt={`底部飘窗 ${index+1}`}/>:<div className="nav-banner-empty">暂无图片</div>}
                <div className="nav-banner-fields"><b>底部飘窗 {index+1}</b><input value={item.link} readOnly placeholder="素材跳转链接"/></div>
                <button onClick={()=>{const floatingAds=[...(config.floatingAds||[])];floatingAds[index]={...item,enabled:!item.enabled};setConfig({...config,floatingAds});}}>{item.enabled?'已启用':'已关闭'}</button>
                <button className="danger" onClick={()=>setConfig({...config,floatingAds:(config.floatingAds||[]).filter((_,itemIndex)=>itemIndex!==index)})}>删除</button>
              </article>)}
              {!(config.floatingAds||[]).length&&<div className="nav-admin-empty">尚未配置底部飘窗，请从广告中心选择素材。</div>}
            </div>
            <button className="nav-admin-primary" disabled={busy} onClick={()=>{setBusy(true);void saveSiteConfig(config).then(saved=>{setConfig(saved);setDashboard({...dashboard,site:saved});setNotice('底部飘窗设置已保存，点击发布后前端生效');}).catch(error=>setNotice((error as Error).message)).finally(()=>setBusy(false));}}>{busy?'保存中...':'保存底部飘窗设置'}</button>
          </section>
        )}
        {activePage === "banners" && (
          <section className="nav-admin-card">
            <div className="nav-admin-title-row">
              <div>
                <h2>Banner 列表</h2>
                <p>推荐尺寸 960×360（8:3），拖动卡片可以调整首页轮播顺序。</p>
              </div>
              <button
                onClick={() => {
                  const id = `banner-${Date.now()}`;
                  setConfig({
                    ...config,
                    banners: [
                      ...config.banners,
                      { id, image: "", link: "", enabled: true },
                    ],
                  });
                }}
              >
                新增 Banner
              </button>
              <button className="nav-admin-primary" onClick={()=>setCreativePickerType('banner')}>从广告中心选择</button>
            </div>
            <div className="nav-banner-list">
              {config.banners.map((banner, index) => (
                <article
                  key={banner.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", banner.id);
                    setDraggingBannerId(banner.id);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const sourceId =
                      event.dataTransfer.getData("text/plain") ||
                      draggingBannerId;
                    if (sourceId === banner.id) return;
                    const banners = [...config.banners],
                      sourceIndex = banners.findIndex(
                        (item) => item.id === sourceId,
                      );
                    if (sourceIndex < 0) return;
                    const [moving] = banners.splice(sourceIndex, 1),
                      targetIndex = banners.findIndex(
                        (item) => item.id === banner.id,
                      );
                    banners.splice(
                      targetIndex < 0 ? banners.length : targetIndex,
                      0,
                      moving,
                    );
                    setConfig({ ...config, banners });
                    setDraggingBannerId("");
                  }}
                  onDragEnd={() => setDraggingBannerId("")}
                  className={draggingBannerId === banner.id ? "dragging" : ""}
                >
                  <span className="nav-banner-handle">⋮⋮</span>
                  {banner.image ? (
                    /[?&]media=video(?:&|$)/i.test(banner.image) ? (
                      <EncryptedVideo src={banner.image} muted loop autoPlay playsInline />
                    ) : (
                      <EncryptedImage src={banner.image} alt={`Banner ${index + 1}`} />
                    )
                  ) : (
                    <div className="nav-banner-empty">请上传图片</div>
                  )}
                  <div className="nav-banner-fields">
                    <b>Banner {index + 1}</b>
                    <ContentStats stat={dashboard.analytics.bannerStats.find(item=>item.id===banner.id)} />
                    <input
                      value={banner.link}
                      placeholder="点击链接（可留空）"
                      onChange={(event) => {
                        const banners = [...config.banners];
                        banners[index] = {
                          ...banner,
                          link: event.target.value,
                        };
                        setConfig({ ...config, banners });
                      }}
                    />
                    <label className="nav-admin-upload">
                      上传图片
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file)
                            void uploadImage(file, (url) => {
                              const banners = [...config.banners];
                              banners[index] = { ...banner, image: url };
                              setConfig({
                                ...config,
                                banners,
                                bannerImage: config.bannerImage || url,
                              });
                            }, "banner");
                        }}
                      />
                    </label>
                  </div>
                  <button
                    onClick={() => {
                      const banners = [...config.banners];
                      banners[index] = { ...banner, enabled: !banner.enabled };
                      setConfig({ ...config, banners });
                    }}
                  >
                    {banner.enabled ? "已启用" : "已关闭"}
                  </button>
                  <button
                    className="danger"
                    onClick={() =>
                      setConfig({
                        ...config,
                        banners: config.banners.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      })
                    }
                  >
                    删除
                  </button>
                </article>
              ))}
            </div>
            <button
              className="nav-admin-primary"
              disabled={busy}
              onClick={() => {
                const first = config.banners.find((item) => item.image);
                void saveSiteConfig({
                  ...config,
                  bannerImage: first?.image || config.bannerImage,
                  bannerLink: first?.link || "",
                })
                  .then((saved) => {
                    setConfig(saved);
                    setDashboard({ ...dashboard, site: saved });
                    setNotice("Banner 列表和排序已保存");
                  })
                  .catch((error) => setNotice((error as Error).message));
              }}
            >
              {busy ? "保存中..." : "保存 Banner 设置"}
            </button>
          </section>
        )}
        {activePage === "content" && (
          <>
            <section className="nav-admin-card">
              <div className="nav-admin-title-row">
                <div>
                  <h2>导航分类、图标与链接</h2>
                  <p>图标推荐 256×256 方图，PNG/WebP；首页显示约 56×56。</p>
                </div>
                <button
                  onClick={() => {
                    const id = `cat-${Date.now()}`;
                    setDashboard({
                      ...dashboard,
                      categories: [
                        ...dashboard.categories,
                        { id, name: "新分类", links: [] },
                      ],
                    });
                    setActiveCategoryId(id);
                  }}
                >
                  新增分类
                </button>
                {dashboard.categories.find(item=>item.id===(activeCategoryId||dashboard.categories[0]?.id))?.name!=="站长推荐"&&<button className="nav-admin-primary" onClick={()=>setCreativePickerType('icon')}>从广告中心选择图标</button>}
              </div>
              <div className="nav-admin-category-tabs">
                {dashboard.categories.map((category) => (
                  <button
                    key={category.id}
                    data-category-id={category.id}
                    draggable
                    className={`${(activeCategoryId || dashboard.categories[0]?.id) === category.id ? "active" : ""} ${draggingCategoryId === category.id ? "dragging" : ""} ${dragTargetCategoryId === category.id && draggingCategoryId !== category.id ? "drop-target" : ""}`}
                    onClick={() => setActiveCategoryId(category.id)}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", category.id);
                      setDraggingCategoryId(category.id);
                      setDragTargetCategoryId(category.id);
                    }}
                    onDragEnter={(event) => {
                      event.preventDefault();
                      if (draggingCategoryId !== category.id)
                        setDragTargetCategoryId(category.id);
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const sourceId =
                        event.dataTransfer.getData("text/plain") ||
                        draggingCategoryId;
                      reorderCategory(sourceId, category.id);
                      setDraggingCategoryId("");
                      setDragTargetCategoryId("");
                      window.setTimeout(() => void saveCategoryOrder(), 0);
                    }}
                    onDragEnd={() => {
                      setDraggingCategoryId("");
                      setDragTargetCategoryId("");
                    }}
                    onPointerDown={(event) => {
                      if (event.pointerType !== "mouse")
                        setDraggingCategoryId(category.id);
                    }}
                    onPointerMove={(event) => {
                      if (!draggingCategoryId || event.pointerType === "mouse")
                        return;
                      const target = (
                        document.elementFromPoint(
                          event.clientX,
                          event.clientY,
                        ) as HTMLElement | null
                      )?.closest<HTMLButtonElement>("[data-category-id]");
                      if (target)
                        reorderCategory(
                          draggingCategoryId,
                          target.dataset.categoryId || "",
                        );
                    }}
                    onPointerUp={() => {
                      setDraggingCategoryId("");
                      void saveCategoryOrder();
                    }}
                    onPointerCancel={() => setDraggingCategoryId("")}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
              <div className="nav-admin-category-list">
                {dashboard.categories.map(
                  (category, categoryIndex) =>
                    (activeCategoryId || dashboard.categories[0]?.id) ===
                      category.id && (
                      <article key={category.id}>
                        <div className="nav-admin-category-head">
                          <input
                            value={category.name}
                            readOnly={category.name === "站长推荐"}
                            onChange={(e) => {
                              const categories = [...dashboard.categories];
                              categories[categoryIndex] = {
                                ...category,
                                name: e.target.value,
                              };
                              setDashboard({ ...dashboard, categories });
                            }}
                          />
                          {category.name !== "站长推荐" && <button
                            onClick={() => {
                              const categories = dashboard.categories.filter(
                                (_, i) => i !== categoryIndex,
                              );
                              setDashboard({ ...dashboard, categories });
                              setActiveCategoryId(
                                categories[
                                  Math.min(categoryIndex, categories.length - 1)
                                ]?.id || "",
                              );
                            }}
                          >
                            删除分类
                          </button>}
                        </div>
                        {category.name === "站长推荐" && <div className="nav-ad-hint">此分类由智能推荐算法自动生成：从其他分类的全部启用产品中，根据最近 7 天展示、点击率和新品探索机会，每 30 分钟重新计算 25 个产品（手机端默认 5 行），无需手工添加或排序。</div>}
                        <div style={category.name === "站长推荐" ? {display:"none"} : undefined}>
                        <div className="nav-icon-preview-toolbar">
                          <button
                            onClick={() => {
                              setPreviewCategoryId(
                                previewCategoryId === category.id
                                  ? ""
                                  : category.id,
                              );
                              setIconSortEditing(false);
                            }}
                          >
                            {previewCategoryId === category.id
                              ? "关闭手机预览"
                              : "手机预览"}
                          </button>
                          {previewCategoryId === category.id && (
                            <button
                              className={iconSortEditing ? "active" : ""}
                              onClick={() =>
                                setIconSortEditing(!iconSortEditing)
                              }
                            >
                              {iconSortEditing ? "退出编辑" : "编辑排序"}
                            </button>
                          )}
                          {previewCategoryId === category.id &&
                            iconSortEditing && (
                              <button
                                className="save"
                                onClick={async () => {
                                  await saveContent();
                                  setIconSortEditing(false);
                                  setNotice("图标排序已保存并同步首页");
                                }}
                              >
                                保存排序
                              </button>
                            )}
                        </div>
                        {previewCategoryId === category.id && (
                          <div
                            className={`nav-mobile-icon-preview ${iconSortEditing ? "editing" : ""}`}
                          >
                            <div className="nav-mobile-preview-title">
                              <span>{category.name}</span>
                              <small>
                                {iconSortEditing
                                  ? "按住图标拖动排序"
                                  : "手机端效果预览"}
                              </small>
                            </div>
                            <div className="nav-mobile-preview-grid">
                              {category.links
                                .filter((link) => link.enabled !== false)
                                .map((link) => (
                                  <button
                                    key={link.id}
                                    draggable={iconSortEditing}
                                    className={
                                      draggingLinkId === link.id
                                        ? "dragging"
                                        : ""
                                    }
                                    onDragStart={(event) => {
                                      if (!iconSortEditing) return;
                                      event.dataTransfer.setData(
                                        "text/plain",
                                        link.id,
                                      );
                                      event.dataTransfer.effectAllowed = "move";
                                      setDraggingLinkId(link.id);
                                    }}
                                    onDragOver={(event) => {
                                      if (iconSortEditing)
                                        event.preventDefault();
                                    }}
                                    onDrop={(event) => {
                                      if (!iconSortEditing) return;
                                      event.preventDefault();
                                      reorderLink(
                                        categoryIndex,
                                        event.dataTransfer.getData(
                                          "text/plain",
                                        ) || draggingLinkId,
                                        link.id,
                                      );
                                      setDraggingLinkId("");
                                    }}
                                    onDragEnd={() => setDraggingLinkId("")}
                                    onPointerDown={(event) => {
                                      if (
                                        iconSortEditing &&
                                        event.pointerType !== "mouse"
                                      )
                                        setDraggingLinkId(link.id);
                                    }}
                                    onPointerMove={(event) => {
                                      if (
                                        !iconSortEditing ||
                                        !draggingLinkId ||
                                        event.pointerType === "mouse"
                                      )
                                        return;
                                      const target = (
                                        document.elementFromPoint(
                                          event.clientX,
                                          event.clientY,
                                        ) as HTMLElement | null
                                      )?.closest<HTMLButtonElement>(
                                        "[data-preview-link]",
                                      );
                                      if (target)
                                        reorderLink(
                                          categoryIndex,
                                          draggingLinkId,
                                          target.dataset.previewLink || "",
                                        );
                                    }}
                                    onPointerUp={() => setDraggingLinkId("")}
                                    data-preview-link={link.id}
                                  >
                                    {/\.mp4(?:$|\?)|[?&]media=video/i.test(link.image) ? (
                                      <EncryptedVideo src={link.image} muted loop autoPlay playsInline />
                                    ) : (
                                      <EncryptedImage src={link.image} alt={link.name} />
                                    )}
                                    <span>{link.name}</span>
                                  </button>
                                ))}
                            </div>
                          </div>
                        )}
                        {category.links.map((link, linkIndex) => (
                          <div className="nav-admin-link-row" key={link.id}>
                            <div className="nav-admin-icon-cell">
                              {/\.mp4(?:$|\?)|[?&]media=video/i.test(link.image) ? (
                                <EncryptedVideo src={link.image} muted loop autoPlay playsInline />
                              ) : (
                                <EncryptedImage src={link.image} />
                              )}
                            </div>
                            <AssetSize source={link.image} savedSize={link.imageSize} />
                            <input
                              value={link.name}
                              placeholder="名称"
                              onChange={(e) => {
                                const categories = structuredClone(
                                  dashboard.categories,
                                );
                                categories[categoryIndex].links[
                                  linkIndex
                                ].name = e.target.value;
                                setDashboard({ ...dashboard, categories });
                              }}
                            />
                            <div className="nav-link-editor-trigger">
                              <span title={link.url}>{link.url}</span>
                            </div>
                            <select
                              value={category.id}
                              title="修改所属分类"
                              onChange={(e) => {
                                const categories = structuredClone(
                                  dashboard.categories,
                                );
                                const [moving] = categories[
                                  categoryIndex
                                ].links.splice(linkIndex, 1);
                                const target = categories.find(
                                  (item) => item.id === e.target.value,
                                );
                                target?.links.push(moving);
                                setDashboard({ ...dashboard, categories });
                              }}
                            >
                              {dashboard.categories.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}
                                </option>
                              ))}
                            </select>
                            <button
                              className={
                                link.enabled === false ? "disabled" : ""
                              }
                              onClick={() => {
                                const categories = structuredClone(
                                  dashboard.categories,
                                );
                                categories[categoryIndex].links[
                                  linkIndex
                                ].enabled = link.enabled === false;
                                setDashboard({ ...dashboard, categories });
                              }}
                            >
                              {link.enabled === false ? "已关闭" : "已启用"}
                            </button>
                            <button
                              onClick={() => {
                                const categories = structuredClone(
                                  dashboard.categories,
                                );
                                categories[categoryIndex].links.splice(
                                  linkIndex,
                                  1,
                                );
                                setDashboard({ ...dashboard, categories });
                              }}
                            >
                              删除
                            </button>
                          </div>
                        ))}
                        <button
                          className="nav-admin-add"
                          onClick={() => {
                            const categories = structuredClone(
                              dashboard.categories,
                            );
                            categories[categoryIndex].links.push({
                              id: `link-${Date.now()}`,
                              name: "新导航",
                              url: "https://5k.ag",
                              image: "",
                              enabled: true,
                            });
                            setDashboard({ ...dashboard, categories });
                          }}
                        >
                          ＋ 添加导航链接
                        </button>
                        </div>
                      </article>
                    ),
                )}
              </div>
              {contentDirty && (
                <div className="nav-content-save-actions">
                  <button type="button" onClick={cancelContentChanges}>取消保存</button>
                  <button type="button" className="nav-admin-primary" disabled={busy} onClick={saveContent}>
                    {busy ? "保存中..." : "保存修改"}
                  </button>
                </div>
              )}
            </section>
          </>
        )}
        {activePage === "dating" && (
          <>
            <section className="nav-admin-card">
              <div className="nav-admin-title-row">
                <div>
                  <h2>社交展示图片与链接</h2>
                  <p>图片推荐 600×800，3:4；上传后自动裁切压缩并加密保存。</p>
                </div>
                <button
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const result = await importProfileImages();
                      setDashboard({ ...dashboard, profiles: result.profiles });
                      setNotice(`已加密保存 ${result.imported} 张现有社交图片`);
                    } catch (error) {
                      setNotice((error as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  加密现有远程图片
                </button>
              </div>
              <div className="nav-admin-profile-grid">
                {dashboard.profiles.map((profile, index) => (
                  <article key={profile.id}>
                    <EncryptedImage src={profile.image} />
                    <input
                      value={profile.name}
                      onChange={(e) => {
                        const profiles = structuredClone(dashboard.profiles);
                        profiles[index].name = e.target.value;
                        setDashboard({ ...dashboard, profiles });
                      }}
                    />
                    <input
                      value={profile.targetUrl}
                      placeholder="点击跳转链接（留空打开私信）"
                      onChange={(e) => {
                        const profiles = structuredClone(dashboard.profiles);
                        profiles[index].targetUrl = e.target.value;
                        setDashboard({ ...dashboard, profiles });
                      }}
                    />
                    <textarea
                      rows={5}
                      value={profile.priceText || ""}
                      placeholder="请输入信息"
                      onChange={(e) => {
                        const profiles = structuredClone(dashboard.profiles);
                        profiles[index].priceText = e.target.value;
                        setDashboard({ ...dashboard, profiles });
                      }}
                    />
                    <label className="nav-admin-upload">
                      上传社交图片
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file)
                            void uploadImage(file, (url) => {
                              const profiles = structuredClone(
                                dashboard.profiles,
                              );
                              profiles[index].image = url;
                              setDashboard({ ...dashboard, profiles });
                            }, "profile");
                        }}
                      />
                    </label>
                    <button
                      className="nav-admin-primary"
                      disabled={savingProfileId === profile.id}
                      onClick={() => void saveProfile(index)}
                    >
                      {savingProfileId === profile.id ? "保存中..." : "保存当前资料"}
                    </button>
                  </article>
                ))}
              </div>
            </section>
            <div className="nav-admin-columns">
              <section className="nav-admin-card">
                <h2>交友资料统计</h2>
                <div className="nav-analytics-table compact">
                  <div className="head">
                    <span>资料</span>
                    <span>展示</span>
                    <span>点击</span>
                    <span>点击率</span>
                  </div>
                  {dashboard.analytics.profileStats.map((item) => (
                    <div key={item.profileId}>
                      <span>{item.name}</span>
                      <span>{item.impressions}</span>
                      <span>{item.clicks}</span>
                      <b>{item.ctr.toFixed(2)}%</b>
                    </div>
                  ))}
                </div>
              </section>
              <section className="nav-admin-card">
                <h2>交友私信记录</h2>
                <div className="nav-admin-messages">
                  {dashboard.messages.length ? (
                    dashboard.messages.map((item) => (
                      <article key={item.id}>
                        <div>
                          <b>{item.profileId}</b>
                          <time>
                            {new Date(item.createdAt).toLocaleString()}
                          </time>
                        </div>
                        <p>{item.message}</p>
                        <button onClick={() => void removeMessage(item.id)}>
                          删除
                        </button>
                      </article>
                    ))
                  ) : (
                    <p>暂无私信记录</p>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </main>
      {iconDetail && (
        <div className="nav-icon-detail-modal">
          <button
            className="backdrop"
            aria-label="关闭"
            onClick={() => setIconDetail(null)}
          />
          <div className="panel">
            <header>
              <div className="identity">
                <EncryptedImage src={iconDetail.link.image} />
                <div>
                  <small>{iconDetail.link.category}</small>
                  <h2>{iconDetail.link.name}</h2>
                  <p>
                    {iconDetail.from} 至 {iconDetail.to}
                  </p>
                </div>
              </div>
              <button onClick={() => setIconDetail(null)}>×</button>
            </header>
            <div className="kpis">
              <article>
                <span>展示</span>
                <b>{iconDetail.totals.impressions}</b>
              </article>
              <article>
                <span>独立展示</span>
                <b>{iconDetail.totals.uniqueImpressions}</b>
              </article>
              <article>
                <span>点击</span>
                <b>{iconDetail.totals.clicks}</b>
              </article>
              <article>
                <span>独立点击</span>
                <b>{iconDetail.totals.uniqueClicks}</b>
              </article>
              <article>
                <span>点击率</span>
                <b>{iconDetail.totals.ctr.toFixed(2)}%</b>
              </article>
            </div>
            <section>
              <h3>每日趋势</h3>
              <div className="chart">
                <Suspense fallback={<div className="nav-chart-loading">图表加载中...</div>}>
                  <IconTrendChart data={iconDetail.daily} />
                </Suspense>
              </div>
            </section>
            <section>
              <h3>转化漏斗</h3>
              <div className="funnel">
                {[
                  ["展示", iconDetail.totals.impressions],
                  ["独立展示", iconDetail.totals.uniqueImpressions],
                  ["点击", iconDetail.totals.clicks],
                  ["独立点击", iconDetail.totals.uniqueClicks],
                ].map(([label, value], index) => (
                  <div
                    key={String(label)}
                    style={{ width: `${100 - index * 14}%` }}
                  >
                    <span>{label}</span>
                    <b>{value}</b>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3>渠道贡献</h3>
              <div className="channels">
                <div className="head">
                  <span>渠道</span>
                  <span>展示</span>
                  <span>独立展示</span>
                  <span>点击</span>
                  <span>独立点击</span>
                  <span>点击率</span>
                </div>
                {iconDetail.channels.map((item) => (
                  <div key={item.channelCode}>
                    <span>
                      {item.name}
                      <small>{item.channelCode}</small>
                    </span>
                    <span>{item.impressions}</span>
                    <span>{item.uniqueImpressions}</span>
                    <span>{item.clicks}</span>
                    <span>{item.uniqueClicks}</span>
                    <b>{item.ctr.toFixed(2)}%</b>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
import type React from "react";

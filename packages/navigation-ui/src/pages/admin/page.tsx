import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  adminLogin,
  getAdminDashboard,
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
} from "@/lib/api";
import { navCategories } from "@/mocks/navLinks";
import { datingProfiles } from "@/mocks/datingProfiles";
import "./style.css";
import "./content.css";
import "./captcha.css";
import "./banner.css";
import "./icon-detail.css";
import { routeBase } from "../../lib/runtime-path";
import EncryptedImage, { EncryptedVideo } from "@/components/EncryptedImage";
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
  const [activePage, setActivePage] = useState<
    | "overview"
    | "traffic"
    | "icons"
    | "dating"
    | "content"
    | "site"
    | "banners"
    | "popups"
    | "agents"
  >("overview");
  const [activeCategoryId, setActiveCategoryId] = useState("");
  const [draggingCategoryId, setDraggingCategoryId] = useState("");
  const [dragTargetCategoryId, setDragTargetCategoryId] = useState("");
  const [previewCategoryId, setPreviewCategoryId] = useState("");
  const [iconSortEditing, setIconSortEditing] = useState(false);
  const [draggingLinkId, setDraggingLinkId] = useState("");
  const [draggingBannerId, setDraggingBannerId] = useState("");
  const [draggingPopupId, setDraggingPopupId] = useState("");
  const [linkEditor, setLinkEditor] = useState<{
    categoryIndex: number;
    linkIndex: number;
    name: string;
    value: string;
  } | null>(null);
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
  const [linkUploadProgress, setLinkUploadProgress] = useState<Record<string, number>>({});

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
    if (!token) void refreshCaptcha();
  }, [token]);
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
      let data = await getAdminDashboard();
      if (!data.categories.length && !data.profiles.length) {
        await saveAdminContent(
          navCategories,
          datingProfiles.map((profile) => ({ ...profile, targetUrl: "" })),
        );
        data = await getAdminDashboard();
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
      if ((error as Error).message.includes("401")) {
        localStorage.removeItem("navigation_admin_token");
        setToken("");
      }
    }
  };
  useEffect(() => {
    if (token) void load();
  }, [token, role]);
  const refreshOverview = async () => {
    if (role !== "admin") return;
    try {
      const fresh = await getAdminDashboard();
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
  }, [token, role, activePage]);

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
  const dailyTotals = dashboard.traffic.daily.reduce((total,item)=>({pv:total.pv+item.pv,uv:total.uv+item.uv,uniqueIps:total.uniqueIps+item.uniqueIps,sessions:total.sessions+item.sessions,newUsers:total.newUsers+item.newUsers,impressions:total.impressions+item.impressions,clicks:total.clicks+item.clicks}),{pv:0,uv:0,uniqueIps:0,sessions:0,newUsers:0,impressions:0,clicks:0});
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
  const uploadLinkImage = async (
    file: File,
    categoryIndex: number,
    linkIndex: number,
  ) => {
    setBusy(true);
    try {
      const linkId = dashboard.categories[categoryIndex].links[linkIndex].id;
      setLinkUploadProgress((current) => ({ ...current, [linkId]: 0 }));
      const uploaded = await uploadAdminImage(
        file,
        (percent) =>
          setLinkUploadProgress((current) => ({ ...current, [linkId]: percent })),
        "icon",
      );
      const categories = structuredClone(dashboard.categories);
      categories[categoryIndex].links[linkIndex].image = uploaded.url;
      categories[categoryIndex].links[linkIndex].imageSize = uploaded.size;
      const saved = await saveAdminContent(categories, dashboard.profiles);
      savedCategoriesFingerprint.current = JSON.stringify(saved.categories);
      setDashboard({ ...dashboard, ...saved });
      setNotice("图标已上传并自动保存，列表已更新");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
      const linkId = dashboard.categories[categoryIndex]?.links[linkIndex]?.id;
      if (linkId) setLinkUploadProgress((current) => {
        const next = { ...current };
        delete next[linkId];
        return next;
      });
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
  const confirmLinkChange = async () => {
    if (!linkEditor) return;
    try {
      const parsed = new URL(linkEditor.value);
      if (!["http:", "https:"].includes(parsed.protocol))
        throw new Error("protocol");
    } catch {
      setNotice("请输入正确的 http 或 https 链接");
      return;
    }
    setBusy(true);
    try {
      const categories = structuredClone(dashboard.categories);
      categories[linkEditor.categoryIndex].links[linkEditor.linkIndex].url =
        linkEditor.value.trim();
      const saved = await saveAdminContent(categories, dashboard.profiles);
      setDashboard({ ...dashboard, ...saved });
      setLinkEditor(null);
      setNotice("链接已替换并保存");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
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

  return (
    <div className="nav-admin-shell">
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
        <nav className="nav-admin-menu">
          {(
            [
              ["overview", "数据总览"],
              ["traffic", "流量与留存"],
              ["icons", "数据统计"],
              ["agents", "代理与渠道"],
              ["dating", "交友管理"],
              ["content", "导航内容"],
              ["banners", "Banner管理"],
              ["popups", "首屏弹窗"],
              ["site", "站点配置"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              className={activePage === id ? "active" : ""}
              onClick={() => setActivePage(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        {activePage === "overview" && (
          <>
            <div className="nav-admin-title-row">
              <div><h2>数据总览</h2><p>数据实时写入，页面每30秒自动刷新。</p></div>
              <button onClick={() => void refreshOverview()}>立即刷新</button>
            </div>
            <section className="nav-admin-stats">
              <article>
                <span>独立 IP</span>
                <strong>{dashboard.traffic.today.uniqueIps}</strong>
                <small>{comparedWithYesterday(dashboard.traffic.today.uniqueIps,dashboard.traffic.yesterday.uniqueIps)}</small>
              </article>
              <article>
                <span>今日访问 PV</span>
                <strong>{dashboard.traffic.today.pv}</strong>
                <small>{comparedWithYesterday(dashboard.traffic.today.pv,dashboard.traffic.yesterday.pv)}</small>
              </article>
              <article>
                <span>今日独立 UV</span>
                <strong>{dashboard.traffic.today.uv}</strong>
                <small>{comparedWithYesterday(dashboard.traffic.today.uv,dashboard.traffic.yesterday.uv)}</small>
              </article>
              <article>
                <span>今日会话</span>
                <strong>{dashboard.traffic.today.sessions}</strong>
                <small>{comparedWithYesterday(dashboard.traffic.today.sessions,dashboard.traffic.yesterday.sessions)}</small>
              </article>
              <article>
                <span>今日图标展示</span>
                <strong>{dashboard.traffic.today.impressions}</strong>
                <small>{comparedWithYesterday(dashboard.traffic.today.impressions,dashboard.traffic.yesterday.impressions)}</small>
              </article>
              <article>
                <span>今日图标点击</span>
                <strong>{dashboard.traffic.today.clicks}</strong>
                <small>{comparedWithYesterday(dashboard.traffic.today.clicks,dashboard.traffic.yesterday.clicks)}</small>
              </article>
              <article>
                <span>今日点击率</span>
                <strong>{dashboard.traffic.today.impressions ? (dashboard.traffic.today.clicks/dashboard.traffic.today.impressions*100).toFixed(2) : "0.00"}%</strong>
                <small>昨日 {dashboard.traffic.yesterday.impressions ? (dashboard.traffic.yesterday.clicks/dashboard.traffic.yesterday.impressions*100).toFixed(2) : "0.00"}%</small>
              </article>
            </section>
            <section className="nav-admin-card">
              <h2>实时独立 UV（今天 / 昨天）</h2>
              <p>按小时统计，实线为今天，虚线为昨天；每30秒自动刷新。</p>
              <div style={{height:320}}><Suspense fallback={<div className="nav-chart-loading">图表加载中...</div>}><RealtimeUvChart data={dashboard.traffic.hourlyUv}/></Suspense></div>
            </section>
            <section className="nav-admin-card">
              <h2>每日整体数据</h2>
              <div className="nav-traffic-table overview-daily">
                <div className="head">
                  <span>日期</span>
                  <span>PV</span>
                  <span>UV</span>
                  <span>独立IP</span>
                  <span>会话</span>
                  <span>新用户</span>
                  <span>次日留存</span>
                  <span>7日留存</span>
                  <span>点击率</span>
                </div>
                <div>
                  <b>总计</b><b>{dailyTotals.pv}</b><b>{dailyTotals.uv}</b><b>{dailyTotals.uniqueIps}</b><b>{dailyTotals.sessions}</b><b>{dailyTotals.newUsers}</b><span>—</span><span>—</span><b>{dailyTotals.impressions ? (dailyTotals.clicks/dailyTotals.impressions*100).toFixed(2) : "0.00"}%</b>
                </div>
                {dashboard.traffic.daily.slice(0, 14).map((item) => (
                  <div key={item.day}>
                    <span>{item.day}</span>
                    <span>{item.pv}</span>
                    <span>{item.uv}</span>
                    <span>{item.uniqueIps}</span>
                    <span>{item.sessions}</span>
                    <span>{item.newUsers}</span>
                    <b>{item.retention1.toFixed(2)}%</b>
                    <b>{item.retention7.toFixed(2)}%</b>
                    <b>{item.ctr.toFixed(2)}%</b>
                  </div>
                ))}
              </div>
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
        {activePage === "site" && (
          <>
            <section className="nav-admin-card">
              <h2>全局站点配置</h2>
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
                    <EncryptedImage src={popup.image} alt={popup.title || `弹窗 ${index + 1}`} />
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
                    <EncryptedImage
                      src={banner.image}
                      alt={`Banner ${index + 1}`}
                    />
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
                            onChange={(e) => {
                              const categories = [...dashboard.categories];
                              categories[categoryIndex] = {
                                ...category,
                                name: e.target.value,
                              };
                              setDashboard({ ...dashboard, categories });
                            }}
                          />
                          <button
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
                          </button>
                        </div>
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
                              {linkUploadProgress[link.id] !== undefined ? (
                                <span className="nav-admin-upload-progress">
                                  {linkUploadProgress[link.id]}%
                                </span>
                              ) : null}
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
                              <button
                                onClick={() =>
                                  setLinkEditor({
                                    categoryIndex,
                                    linkIndex,
                                    name: link.name,
                                    value: link.url,
                                  })
                                }
                              >
                                修改链接
                              </button>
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
                            <label className="nav-admin-upload">
                              上传图标
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    void uploadLinkImage(
                                      file,
                                      categoryIndex,
                                      linkIndex,
                                    );
                                    e.currentTarget.value = "";
                                  }
                                }}
                              />
                            </label>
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
                  <p>图片推荐 750×1000，3:4；图片仅允许上传并加密保存。</p>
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
      {linkEditor && (
        <div className="nav-link-modal" role="dialog" aria-modal="true">
          <button
            className="backdrop"
            aria-label="关闭"
            onClick={() => setLinkEditor(null)}
          />
          <div className="panel">
            <h3>修改链接</h3>
            <p>{linkEditor.name}</p>
            <textarea
              rows={4}
              autoFocus
              value={linkEditor.value}
              onChange={(event) =>
                setLinkEditor({ ...linkEditor, value: event.target.value })
              }
              placeholder="请输入 https:// 开头的跳转地址"
            />
            <div>
              <button onClick={() => setLinkEditor(null)}>取消</button>
              <button
                className="confirm"
                disabled={busy}
                onClick={() => void confirmLinkChange()}
              >
                {busy ? "保存中..." : "确认替换"}
              </button>
            </div>
          </div>
        </div>
      )}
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

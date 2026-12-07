import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import "./91mf.css";
import { enqueueAnalyticsEvent } from '@/lib/analytics-v2';
import EncryptedImage from '@/components/EncryptedImage';

const packageKey = "91mf";
const assets = {
  logo: "https://spovhe.cn/v1/assets/landing/2016bcbe-3294-4535-8ac3-a82c87d234ee.enc",
  mobileBackground: "https://spovhe.cn/v1/assets/landing/6c0e5125-f8ae-42c5-a776-2dd7022b655c.enc",
  mobileHero: "https://spovhe.cn/v1/assets/landing/6078f9bc-8855-4756-a5fc-2b75b5dc311e.enc",
  downloadButton: "https://spovhe.cn/v1/assets/landing/1569888b-ceb9-40bf-b38b-6211f871d842.enc",
  contact: "https://spovhe.cn/v1/assets/landing/0f481fba-ab52-4003-bbc4-a7ccfa429d11.enc",
  desktopBackground: "https://spovhe.cn/v1/assets/landing/a34a5754-2c13-4ef0-b00e-6c110170be20.enc",
  desktopHero: "https://spovhe.cn/v1/assets/landing/743ad82f-15ca-4884-bb9b-be88332f55b7.enc",
  desktopTitle: "https://spovhe.cn/v1/assets/landing/c9cee4fb-7ab2-4790-b391-809f8de7ad5f.enc",
} as const;

function channelFromLocation() {
  const query = new URLSearchParams(location.search);
  return (query.get("channel") || query.get("cid") || query.get("ch") || "NATURAL").trim();
}

function landingVisitorId() {
  const key = "app_landing_visitor_id";
  try {
    const saved = localStorage.getItem(key);
    if (saved) return saved;
    const created = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(key, created);
    return created;
  } catch { return `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}

export default function Landing91mf() {
  const qrRef = useRef<HTMLCanvasElement>(null);
  const [contactUrl, setContactUrl] = useState("");
  const channel = useMemo(channelFromLocation, []);
  const visitorId = useMemo(landingVisitorId, []);
  const platform = useMemo(() => /iPhone|iPad|iPod/i.test(navigator.userAgent) ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "web", []);
  const downloadUrl = useMemo(() => {
    const platform = /iPhone|iPad|iPod/i.test(navigator.userAgent) ? "ios" : "android";
    return `/api/v1/app-download/${packageKey}/${platform}?channel=${encodeURIComponent(channel)}&vid=${encodeURIComponent(visitorId)}`;
  }, [channel,visitorId]);

  useEffect(() => {
    document.title = "91免费版";
    const landing = new URL(location.href);
    void QRCode.toCanvas(qrRef.current, landing.toString(), {
      width: 180,
      margin: 1,
      color: { dark: "#111111", light: "#ffffff" },
    });
    fetch(`/api/v1/site?landing_contact=${Date.now()}`, { cache: "no-store", headers: { Accept: "application/json" } })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((payload) => setContactUrl(String(payload?.data?.contactUrl || "")))
      .catch(() => setContactUrl(""));
    void fetch(`/api/v1/app-events/${packageKey}`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event:"landing_view",channel,visitorId,platform}),keepalive:true}).catch(()=>undefined);
    enqueueAnalyticsEvent('landing_view',{visitorId,navChannelCode:channel,contentType:'app_package',contentId:packageKey,productId:packageKey,platform});
  }, [channel, platform, visitorId]);

  useEffect(() => {
    if (platform !== "android" && platform !== "ios") return;
    const timer = window.setTimeout(() => { location.href = downloadUrl; }, 900);
    return () => window.clearTimeout(timer);
  }, [downloadUrl, platform]);

  const download = () => {
    enqueueAnalyticsEvent('download_click',{visitorId,navChannelCode:channel,contentType:'app_package',contentId:packageKey,productId:packageKey,platform});
    void fetch(`/api/v1/app-events/${packageKey}`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event:"button_click",channel,visitorId,platform}),keepalive:true}).catch(()=>undefined);
    location.href = downloadUrl;
  };

  return (
    <div className="mf91-landing">
      <EncryptedImage className="mf91-page-background mf91-page-background-mobile" src={assets.mobileBackground} alt="" />
      <EncryptedImage className="mf91-page-background mf91-page-background-desktop" src={assets.desktopBackground} alt="" />
      <header className="mf91-header">
        <div className="mf91-brand">
          <EncryptedImage src={assets.logo} alt="91免费版" />
          <div><strong>91免费版</strong><span>懂你的猎奇 更懂你的性癖</span></div>
        </div>
        {contactUrl && (
          <button className="mf91-contact" type="button" onClick={() => window.open(contactUrl, "_blank", "noopener,noreferrer")}>
            <EncryptedImage src={assets.contact} alt="" />
            <span>商务合作</span>
          </button>
        )}
      </header>

      <main className="mf91-mobile">
        <EncryptedImage className="mf91-mobile-poster" src={assets.mobileHero} alt="91免费版看片神器" />
      </main>

      <main className="mf91-desktop">
        <section className="mf91-desktop-visual">
          <EncryptedImage src={assets.desktopHero} alt="91免费版" />
        </section>
        <section className="mf91-desktop-action">
          <EncryptedImage className="mf91-title-image" src={assets.desktopTitle} alt="91免费版" />
          <div className="mf91-qr"><canvas ref={qrRef} width="180" height="180" /></div>
          <b>扫码下载APP</b>
          <p>由于行业原因，本APP可能会被部分安全软件提示风险<br />应用不包含恶意程序，请放心安装使用</p>
        </section>
      </main>

      <footer className="mf91-download-bar">
        <button type="button" onClick={download} aria-label="立即下载">
          <EncryptedImage src={assets.downloadButton} alt="立即下载" />
        </button>
      </footer>
    </div>
  );
}

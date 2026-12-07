import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import "./vlog.css";
import { enqueueAnalyticsEvent } from '@/lib/analytics-v2';
import EncryptedImage from '@/components/EncryptedImage';

const packageKey="pjvlog";
const assets={
  background:"https://spovhe.cn/v1/assets/landing/8f1d7ff7-bfaa-4da6-a494-b0a337d42e90.enc",
  logo:"https://spovhe.cn/v1/assets/landing/9a4d6ac0-66a1-4675-8704-245ac3b8f57d.enc",
  wordmark:"https://spovhe.cn/v1/assets/landing/85426320-f4cf-43c3-b7eb-08b880d6643e.enc",
  contact:"https://spovhe.cn/v1/assets/landing/43f993d4-3e09-4525-b011-650833b5b45f.enc",
  content:"https://spovhe.cn/v1/assets/landing/cf9517e6-5ea3-4594-a2ff-a1085d389306.enc",
  panelWordmark:"https://spovhe.cn/v1/assets/landing/ddf8a5b4-6b0d-425a-88bf-5267b535cddb.enc",
  downloadTitle:"https://spovhe.cn/v1/assets/landing/2630faae-2021-47b6-be71-4135e3c0dda5.enc",
  androidIcon:"https://spovhe.cn/v1/assets/landing/05ea59aa-479e-40d0-827d-0d78b8dfb01a.enc",
  iosIcon:"https://spovhe.cn/v1/assets/landing/e6f8b987-b684-41b5-a326-f9ead3eff074.enc",
  disclaimer:"https://spovhe.cn/v1/assets/landing/e0256063-2c4c-4ab4-830d-46402f253a13.enc",
  androidGuide:"https://spovhe.cn/v1/assets/landing/31e74a15-6845-44bd-94ec-a39cf3bd2e79.enc",
} as const;

function channelFromLocation(){
  const query=new URLSearchParams(location.search);
  return (query.get("channel")||query.get("c")||query.get("cid")||query.get("ch")||"NATURAL").trim();
}

function visitorId(){
  const key="app_landing_visitor_id";
  try{const saved=localStorage.getItem(key);if(saved)return saved;const value=crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;localStorage.setItem(key,value);return value;}catch{return `${Date.now()}-${Math.random().toString(36).slice(2)}`;}
}

export default function LandingVlog(){
  const qrRef=useRef<HTMLCanvasElement>(null);
  const [guide,setGuide]=useState(false);
  const [copied,setCopied]=useState(false);
  const [contactUrl,setContactUrl]=useState("");
  const channel=useMemo(channelFromLocation,[]);
  const visitor=useMemo(visitorId,[]);
  const platform=useMemo(()=>/iPhone|iPad|iPod/i.test(navigator.userAgent)?"ios":/Android/i.test(navigator.userAgent)?"android":"web",[]);
  const downloadUrl=useMemo(()=>`/api/v1/app-download/${packageKey}/${platform==="ios"?"ios":"android"}?channel=${encodeURIComponent(channel)}&vid=${encodeURIComponent(visitor)}`,[channel,platform,visitor]);

  useEffect(()=>{
    document.title="破解VLOG - 官方下载";
    document.documentElement.style.background="#080b12";
    void QRCode.toCanvas(qrRef.current,location.href,{width:170,margin:1,color:{dark:"#17191f",light:"#ffffff"}});
    fetch(`/api/v1/site?landing_contact=${Date.now()}`,{cache:"no-store",headers:{Accept:"application/json"}})
      .then(response=>response.ok?response.json():Promise.reject())
      .then(payload=>setContactUrl(String(payload?.data?.contactUrl||"")))
      .catch(()=>setContactUrl(""));
    void fetch(`/api/v1/app-events/${packageKey}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event:"landing_view",channel,visitorId:visitor,platform}),keepalive:true}).catch(()=>undefined);
    enqueueAnalyticsEvent('landing_view',{visitorId:visitor,navChannelCode:channel,contentType:'app_package',contentId:packageKey,productId:packageKey,platform});
  },[channel,platform,visitor]);

  const download=()=>{
    enqueueAnalyticsEvent('download_click',{visitorId:visitor,navChannelCode:channel,contentType:'app_package',contentId:packageKey,productId:packageKey,platform});
    void fetch(`/api/v1/app-events/${packageKey}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event:"button_click",channel,visitorId:visitor,platform}),keepalive:true}).catch(()=>undefined);
    setGuide(true);
    location.href=downloadUrl;
  };

  const copyAddress=async()=>{
    try{await navigator.clipboard.writeText(location.href);setCopied(true);window.setTimeout(()=>setCopied(false),1800);}catch{setCopied(false);}
  };

  return <div className="vlog-landing">
    <EncryptedImage className="vlog-page-background" src={assets.background} alt="" />
    <div className="vlog-shell">
      <header className="vlog-header">
        <div className="vlog-brand"><EncryptedImage className="vlog-logo" src={assets.logo} alt="破解VLOG"/><EncryptedImage className="vlog-wordmark" src={assets.wordmark} alt="破解VLOG 全网最全 免费看片"/></div>
        {contactUrl&&<button className="vlog-contact" type="button" onClick={()=>window.open(contactUrl,"_blank","noopener,noreferrer")}><EncryptedImage src={assets.contact} alt="商务联系"/></button>}
      </header>

      <main className="vlog-content">
        <section className="vlog-preview"><EncryptedImage src={assets.content} alt="破解VLOG 热门内容"/></section>
        <section className="vlog-download-panel">
          <div className="vlog-panel-brand"><EncryptedImage className="vlog-logo" src={assets.logo} alt=""/><EncryptedImage className="vlog-wordmark" src={assets.panelWordmark} alt="破解VLOG"/></div>
          <EncryptedImage className="vlog-download-title" src={assets.downloadTitle} alt="下载APP"/>
          <button className="vlog-mobile-download" type="button" onClick={download}>立即下载</button>
          <div className="vlog-qr"><canvas ref={qrRef}/></div>
          <div className="vlog-platforms"><span><EncryptedImage src={assets.androidIcon} alt=""/>Android</span><span><EncryptedImage src={assets.iosIcon} alt=""/>IOS</span></div>
          <button className="vlog-guide-button" type="button" onClick={()=>setGuide(true)}>安装遇到问题？查看安装引导</button>
        </section>
      </main>
      <footer className="vlog-disclaimer"><EncryptedImage src={assets.disclaimer} alt="长期稳定的盈利方式，绝不包含任何恶意程序"/></footer>
    </div>
    {guide&&<div className="vlog-modal" onClick={()=>setGuide(false)}><div className={platform==="ios"?"ios-guide":""} onClick={event=>event.stopPropagation()}><button onClick={()=>setGuide(false)}>×</button><EncryptedImage src={assets.logo} alt=""/><h3>{platform==="ios"?"iOS 安装引导":"应用正在下载中…"}</h3>{platform==="ios"?<><p className="ios-tip">下载描述文件后，请不要关闭本页，按照下面步骤完成安装。</p><ol><li><span>1</span><div><b>点击“允许”</b><small>Safari 弹出下载描述文件提示时选择允许</small></div></li><li><span>2</span><div><b>打开系统“设置”</b><small>点击顶部的“已下载描述文件”</small></div></li><li><span>3</span><div><b>点击右上角“安装”</b><small>输入锁屏密码并再次确认安装</small></div></li></ol><p className="safari-note">如果你正在微信、Telegram 或其他内置浏览器中，请复制本页地址，再使用 Safari 打开。</p><button className="copy" onClick={copyAddress}>{copied?"网页地址已复制":"复制网页地址"}</button></>:<><p>若没有自动开始，请再次点击下载按钮。安卓用户需要允许浏览器安装应用。</p><EncryptedImage className="android-step" src={assets.androidGuide} alt="允许浏览器安装应用"/></>}<button className="primary" onClick={download}>重新下载</button></div></div>}
  </div>;
}

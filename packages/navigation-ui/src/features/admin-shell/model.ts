export type AdminPageId =
  | "overview"
  | "daily"
  | "traffic"
  | "icons"
  | "agents"
  | "packages"
  | "dating"
  | "content"
  | "banners"
  | "popups"
  | "floating"
  | "site"
  | "releases"
  // Hidden legacy pages kept temporarily so historical data can be migrated safely.
  | "ads"
  | "news";

export interface AdminMenuItem {
  id: AdminPageId;
  label: string;
}

export interface AdminMenuGroup { id:string;label:string;items:AdminMenuItem[] }
export const adminMenuGroups:AdminMenuGroup[]=[
  {id:'overview',label:'数据总览',items:[{id:'overview',label:'综合总览'}]},
  {id:'navigation',label:'导航分析',items:[{id:'daily',label:'每日趋势'},{id:'traffic',label:'来源与留存'},{id:'icons',label:'内容分析'}]},
  {id:'channels',label:'渠道管理',items:[{id:'agents',label:'导航推广渠道'}]},
  {id:'content',label:'内容管理',items:[{id:'content',label:'分类与图标'},{id:'dating',label:'交友内容'},{id:'banners',label:'Banner'},{id:'popups',label:'首屏弹窗'},{id:'floating',label:'底部飘窗'}]},
  {id:'applications',label:'应用与站点',items:[{id:'packages',label:'应用包'},{id:'site',label:'站点配置'}]},
];

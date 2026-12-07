import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { getAdminIconDayComparison, type IconDayComparison } from '@/lib/api';
import EncryptedImage from '@/components/EncryptedImage';
import IconDayComparisonChart from './IconDayComparisonChart';
import './style.css';
import './icon-detail.css';
import './icon-detail-page.css';

const beijingDay=()=>new Date(Date.now()+8*60*60*1000).toISOString().slice(0,10);

export default function IconDetailPage(){
  const {linkId=''}=useParams();const [params,setParams]=useSearchParams();
  const [date,setDate]=useState(params.get('date')||beijingDay());
  const [channel,setChannel]=useState(params.get('channel')||'');
  const [data,setData]=useState<IconDayComparison>();const [error,setError]=useState('');
  useEffect(()=>{setData(undefined);setError('');void getAdminIconDayComparison(linkId,date,channel).then(setData).catch(reason=>setError((reason as Error).message));},[linkId,date,channel]);
  const updateFilters=(nextDate:string,nextChannel:string)=>{setDate(nextDate);setChannel(nextChannel);const next=new URLSearchParams(params);next.set('date',nextDate);if(nextChannel)next.set('channel',nextChannel);else next.delete('channel');setParams(next,{replace:true});};
  if(error)return <div className="nav-admin-loading">{error}，请重新登录后台后再打开详情。</div>;
  if(!data)return <div className="nav-admin-loading">正在加载图标数据...</div>;
  const change=(current:number,previous:number)=>previous?`${((current-previous)/previous*100).toFixed(1)}%`:(current?'新增':'0%');
  const channelName=data.channels.find(item=>item.channelCode===channel)?.name;
  return <div className="nav-icon-detail-page"><header><div className="identity"><EncryptedImage src={data.link.image}/><div><small>{data.link.category}</small><h1>{data.link.name}</h1><p>{channel?`渠道：${channelName||channel}`:'全部渠道'}</p></div></div><div className="detail-filters"><label>渠道<select value={channel} onChange={event=>updateFilters(date,event.target.value)}><option value="">全部渠道</option>{data.channels.map(item=><option key={item.channelCode} value={item.channelCode}>{item.name}（{item.channelCode}）</option>)}</select></label><label>统计日期（北京时间）<input type="date" value={date} max={beijingDay()} onChange={event=>updateFilters(event.target.value,channel)}/></label></div></header><main><section className="comparison-kpis"><article><span>今日独立访问</span><b>{data.totals.todayUniqueVisits}</b><small>较昨日 {change(data.totals.todayUniqueVisits,data.totals.yesterdayUniqueVisits)}</small></article><article><span>昨日独立访问</span><b>{data.totals.yesterdayUniqueVisits}</b><small>{data.previousDay}</small></article><article><span>今日点击</span><b>{data.totals.todayClicks}</b><small>较昨日 {change(data.totals.todayClicks,data.totals.yesterdayClicks)}</small></article><article><span>昨日点击</span><b>{data.totals.yesterdayClicks}</b><small>{data.previousDay}</small></article><article><span>今日独立点击</span><b>{data.totals.todayUniqueClicks}</b><small>昨日 {data.totals.yesterdayUniqueClicks}</small></article></section><section className="comparison-chart"><h2>24 小时独立访问与点击趋势（北京时间）</h2><p>实线为所选日期，虚线为前一天</p><div><IconDayComparisonChart data={data.points}/></div></section></main></div>;
}

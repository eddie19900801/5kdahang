import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import type { IconDetail } from '@/lib/api';

export default function IconTrendChart({data}:{data:IconDetail['daily']}){
  return <ResponsiveContainer width="100%" height="100%"><LineChart data={data}><CartesianGrid stroke="#292d37"/><XAxis dataKey="day" stroke="#858b99" fontSize={11}/><YAxis stroke="#858b99" fontSize={11}/><Tooltip contentStyle={{background:'#15171d',border:'1px solid #343844'}}/><Legend/><Line type="monotone" dataKey="impressions" name="展示" stroke="#e91e63" strokeWidth={2}/><Line type="monotone" dataKey="clicks" name="点击" stroke="#7c3aed" strokeWidth={2}/><Line type="monotone" dataKey="uniqueImpressions" name="独立展示" stroke="#22c55e"/><Line type="monotone" dataKey="uniqueClicks" name="独立点击" stroke="#f59e0b"/></LineChart></ResponsiveContainer>;
}

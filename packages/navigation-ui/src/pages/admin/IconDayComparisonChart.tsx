import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import type { IconDayComparison } from '@/lib/api';

export default function IconDayComparisonChart({data}:{data:IconDayComparison['points']}){
  return <ResponsiveContainer width="100%" height="100%"><LineChart data={data}><CartesianGrid stroke="#292d37"/><XAxis dataKey="hour" stroke="#858b99" fontSize={11}/><YAxis stroke="#858b99" fontSize={11}/><Tooltip contentStyle={{background:'#15171d',border:'1px solid #343844'}}/><Legend/><Line type="monotone" dataKey="todayUniqueVisits" name="今日独立访问" stroke="#e91e63" strokeWidth={3}/><Line type="monotone" dataKey="yesterdayUniqueVisits" name="昨日独立访问" stroke="#f48fb1" strokeDasharray="5 4"/><Line type="monotone" dataKey="todayClicks" name="今日点击" stroke="#7c3aed" strokeWidth={3}/><Line type="monotone" dataKey="yesterdayClicks" name="昨日点击" stroke="#b39ddb" strokeDasharray="5 4"/></LineChart></ResponsiveContainer>;
}

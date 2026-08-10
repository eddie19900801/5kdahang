import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import type { AdminDashboard } from '@/lib/api';

export default function RealtimeUvChart({data}:{data:AdminDashboard['traffic']['hourlyUv']}){
  return <ResponsiveContainer width="100%" height="100%"><LineChart data={data}><CartesianGrid stroke="#292d37"/><XAxis dataKey="hour" stroke="#858b99" fontSize={10} interval={2}/><YAxis stroke="#858b99" fontSize={11} allowDecimals={false}/><Tooltip contentStyle={{background:'#15171d',border:'1px solid #343844'}}/><Legend/><Line type="monotone" dataKey="today" name="今天独立UV" stroke="#e91e63" strokeWidth={3} dot={false}/><Line type="monotone" dataKey="yesterday" name="昨天独立UV" stroke="#7c3aed" strokeWidth={2} strokeDasharray="6 5" dot={false}/></LineChart></ResponsiveContainer>;
}

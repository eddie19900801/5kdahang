# 第一阶段：导航与广告统计系统审计报告

> 审计日期：2026-10-22  
> 阶段：1/6——代码与数据审计  
> 审计方式：代码静态检查、生产服务器只读检查、SQLite 只读统计  
> 生产服务：`5k-navigation-api`  

## 1. 阶段结论

第一阶段确认：现有系统已经把持久化方式从频繁重写大型 JSON 改为“SQLite 不可变基线 + 增量覆盖”，单次写入性能得到改善，但业务模型仍然是大型 JSON 文档，统计数据依然通过访客数组和多层对象保存。

当前最主要的问题不是 SQLite 本身，而是：

1. 唯一展示、唯一点击、UV、会话和 IP 使用数组保存。
2. 同一份统计同时存在总量、每日、小时、渠道等多套副本。
3. `channel` 同时表示导航来源渠道和广告投放渠道。
4. 图标与 Banner、弹窗、交友使用不同统计结构。
5. 后台总览查询需要扫描大量历史对象并在请求时合并唯一访客。

因此第二阶段不能继续扩展当前 JSON 文档，必须建立规范化业务表、事件表和每日聚合表。

## 2. 生产部署现状

```text
897kg.cc / dhang API
        ↓
Apache 反向代理
        ↓
127.0.0.1:4020
        ↓
Docker: 5k-navigation-api
        ↓
/opt/5k-middle-platform/navigation
        ↓
db.json.sqlite + assets + published-site
```

生产服务状态：

- Docker 服务：`5k-navigation-api`
- 数据挂载：`/opt/5k-middle-platform/navigation` → `/app/data`
- API 监听：`127.0.0.1:4020`
- 外部入口：Apache 80/443
- 当前存储：`db.json.sqlite`
- 当前存储 Schema：版本 1
- 写入模式：单进程单写者

## 3. 生产数据库容量

2026-10-22 只读检查结果：

| 项目 | 数值 |
|---|---:|
| 当前 SQLite 主文件 | 约 376 MB |
| 当前 WAL | 约 592 MB |
| 压缩前历史备份 | 约 1.4 GB |
| SQLite 逻辑页容量 | 394,260,480 bytes |
| 不可变基线 JSON | 344,061,171 bytes |
| 增量覆盖记录 | 173,537 条 |
| 增量覆盖路径 | 约 15.8 MB |
| 增量覆盖值 | 约 5.2 MB |
| 当前修订号 | 360,326 |

说明：当前主文件已经做过一次压缩，但 WAL 仍然较大。WAL 大小不是唯一问题，基线中的业务统计结构已经超过 344 MB，并会随着访客数组继续增长。

## 4. 数据空间主要来源

基线中占用最大的根对象：

| 根对象 | 大小 | 结论 |
|---|---:|---|
| `analytics` | 约 272.2 MB | 最大增长来源 |
| `traffic` | 约 71.5 MB | 第二增长来源 |
| `channels` | 约 1.9 MB | 存在重复渠道汇总 |

最大的业务分支：

| 数据分支 | 大小 | 问题 |
|---|---:|---|
| `analytics.iconDaily` | 约 115.0 MB | 每图标、每日、渠道均保存访客数组 |
| `analytics.linkUniqueImpressions` | 约 92.5 MB | 全历史唯一展示数组无上限增长 |
| `analytics.iconHourly` | 约 50.1 MB | 与每日统计重复保存访客数组 |
| `traffic.visitors` | 约 16.0 MB | 全量访客访问日列表持续增长 |
| `traffic.daily` | 约 13.0 MB | 每日访客、IP、会话数组 |
| `traffic.channelDaily` | 约 12.9 MB | 渠道维度重复保存数组 |
| `traffic.environmentDaily` | 约 11.8 MB | 每访客保存环境对象 |
| `analytics.elementDaily` | 约 8.7 MB | Banner、弹窗、交友的另一套结构 |
| `traffic.rawIpDaily` | 约 3.9 MB | 与“不保存原始 IP”的要求冲突 |
| `traffic.referrerDaily` | 约 3.7 MB | 来源内再次保存访客和 IP 数组 |
| `analytics.bannerStats` | 约 3.6 MB | 与 `elementDaily` 重复 |
| `traffic.channelVisitors` | 约 3.5 MB | 与 `traffic.visitors` 重复 |

第二阶段迁移优先级：

1. `linkUniqueImpressions`
2. `iconDaily`
3. `iconHourly`
4. `traffic.daily` 与 `traffic.channelDaily`
5. `elementDaily`、`bannerStats`、`popupStats`
6. `rawIpDaily` 和重复来源结构

## 5. 现有统计调用链

### 导航访问

```text
导航前端
→ POST /api/v1/events/visit
→ traffic.daily
→ traffic.visitors
→ traffic.hourly
→ traffic.environmentDaily
→ traffic.referrerDaily
→ traffic.channelDaily / channelVisitors / channelHourly
```

### 图标展示与点击

```text
分类内容进入可视区
→ POST /api/v1/events/link-impressions
→ analytics.linkImpressions
→ analytics.linkUniqueImpressions
→ analytics.iconDaily
→ analytics.iconHourly

用户点击图标
→ POST /api/v1/events/link-click
→ clickCounts
→ analytics.linkUniqueClicks
→ analytics.iconDaily
→ analytics.iconHourly
→ traffic.referrerDaily.clicks
→ channels.outboundClicks
→ searchAnalytics.clicks
```

### Banner、弹窗和交友

```text
前端内容行为
→ POST /api/v1/events/element
→ bannerImpressions / bannerClicks
→ bannerStats / popupStats
→ profileImpressions / profileClicks
→ analytics.elementDaily
```

### 广告中心

```text
广告 SDK
→ GET /api/v1/ads/serve
→ POST /api/v1/ads/impression
→ GET /api/v1/ads/click/:deliveryId
→ POST /api/v1/ads/conversion
→ adCenter.daily[day][deliveryId]
```

当前广告请求中的 `channel` 与导航事件中的 `channel` 命名相同，但业务含义没有在模型层强制区分。

### 应用包归因

```text
落地页
→ POST /api/v1/app-events/:key
→ GET /api/v1/app-download/:key/:platform
→ GET /api/v1/app-launch/:key
→ appPackageDaily
→ appDownloadAttribution
→ appInstallDevices
```

## 6. 旧字段到新字段映射

| 旧字段 | 新模型 | 迁移方式 |
|---|---|---|
| `traffic.daily` | `analytics_daily` | 按日期写入站点总量 |
| `traffic.channelDaily` | `channel_daily` | `channel` 解释为 `nav_channel_id` |
| `traffic.visitors` | `visitors` | 只迁移哈希标识和首次/最近访问日期 |
| `traffic.channelVisitors` | `visitor_attributions` | 转换首次/最近渠道关系 |
| `traffic.hourly` | `analytics_hourly` | 迁移 90 天范围 |
| `traffic.environmentDaily` | `analytics_daily` 环境维度 | 仅迁移聚合，不迁移完整指纹 |
| `traffic.referrerDaily` | `source_daily` | 迁移来源路径聚合 |
| `traffic.rawIpDaily` | 不迁移原值 | 只用于旧数据对账后删除 |
| `analytics.iconDaily` | `content_daily` | `content_type=icon` |
| `analytics.iconHourly` | `analytics_hourly` | 仅迁移 90 天范围 |
| `analytics.elementDaily.profile` | `content_daily` | `content_type=profile` |
| `analytics.elementDaily.banner` | `content_daily` | `content_type=banner` |
| `analytics.elementDaily.popup` | `content_daily` | `content_type=popup` |
| `adCenter.daily` | `ad_delivery_daily` | 独立保存 `ad_channel_id` |
| `searchAnalytics` | `search_daily` | 搜索词、渠道和点击目标聚合 |
| `appPackageDaily` | `app_daily` | 包、渠道和平台作为维度 |
| `channels` | `nav_channels` + `channel_daily` | 配置和统计拆开 |
| `agents` | `accounts` + 渠道授权关系 | 账号与渠道不再一对一 |

## 7. 当前后台重复点

以下页面读取相同或高度重叠的数据：

- 数据总览
- 每日整体数据
- 流量与留存
- 数据统计
- 代理与渠道中的渠道统计
- 广告中心数据分析

现有后台 `/api/v1/admin/dashboard` 在单次请求中组装流量、留存、来源、搜索、设备、内容统计和渠道数据，职责过重。第二阶段后应拆成按页面查询、服务端分页的独立报表接口。

## 8. 风险清单

### 高风险

- 唯一访客数组继续扩大，基线压缩只能暂时降低文件体积。
- WAL 快速增长会增加备份、恢复和磁盘占用风险。
- 后台请求时合并历史数组，数据越多打开越慢。
- 原始 IP 仍存在生产统计结构中。
- 两类渠道共用字段，后续数据无法可靠拆分。

### 中风险

- 当前 SQLite 增量存储要求单写者，不能直接水平扩容多个 API 写实例。
- 图标和其他内容使用不同统计接口，新增内容类型需要继续复制逻辑。
- 广告投放计划仍参与广告候选计算，与“上架即投放”的业务要求不一致。

### 低风险

- 部分总量字段可以通过每日聚合重新计算。
- 历史来源和搜索数据可按日迁移，不要求保留完整行为路径。

## 9. 第一阶段新增工具

新增只读审计脚本：

```text
scripts/audit-analytics-baseline.mjs
```

使用方法：

```bash
node scripts/audit-analytics-baseline.mjs /path/to/db.json.sqlite > audit.json
```

生产容器只读执行：

```bash
cat scripts/audit-analytics-baseline.mjs |
  docker exec -i 5k-navigation-api \
  node --input-type=module - /app/data/db.json.sqlite
```

脚本不会输出原始 IP；涉及原始 IP 的路径末段会替换成不可逆摘要。

## 10. 第一阶段完成情况

- [x] 代码调用关系说明。
- [x] 当前数据库字段与统计结构审计。
- [x] 旧字段到新字段映射表。
- [x] 生产数据量与增长风险报告。
- [x] 线上部署拓扑。
- [x] 只读自动审计脚本。
- [x] 确认生产环境存在改造前备份与压缩前备份。
- [ ] 在第二阶段开始前额外生成一次带时间戳的正式数据库备份。

## 11. 第二阶段入口条件

第二阶段可以开始，但必须遵守：

1. 不在现有 `Database` 接口上继续增加新的大型统计数组。
2. 新表使用独立 Schema 版本，不直接覆盖旧基线。
3. 先实现新表、Repository 和迁移框架，再开启双写。
4. 双写默认由环境变量控制，发生问题可以立即关闭。
5. 新库完成验证前，现有后台继续读取旧数据。

下一阶段首先实施数据库 Schema、迁移版本表、站点表、两类渠道表、事件表和每日聚合表。

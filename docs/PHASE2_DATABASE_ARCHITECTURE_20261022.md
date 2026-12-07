# 第二阶段：Analytics V2 数据库架构实施报告

> 实施日期：2026-10-22  
> 阶段：2/6——数据库架构重构  
> 状态：代码完成、测试通过、默认关闭、尚未切换线上读写  

## 1. 本阶段目标

建立独立于旧大型 JSON 文档的规范化统计数据库，为下一阶段统一事件双写提供基础。

本阶段严格遵守：

- 不修改旧统计口径。
- 不把后台查询切换到新库。
- 不迁移或删除历史数据。
- 新数据库通过环境变量显式启用。
- 双写开关与数据库启用开关分离。

## 2. 新增代码

```text
apps/api/src/analytics-v2/schema.ts
apps/api/src/analytics-v2/database.ts
apps/api/src/analytics-v2/repositories.ts
apps/api/scripts/verify-analytics-v2.mjs
```

API 主程序已接入初始化入口，但默认不创建、不启用新库。

## 3. 功能开关

```text
ANALYTICS_V2_ENABLED=false
ANALYTICS_V2_DUAL_WRITE=false
ANALYTICS_V2_SQLITE_FILE=/app/data/analytics-v2.sqlite
```

规则：

- `ANALYTICS_V2_ENABLED=true`：初始化新数据库并执行迁移。
- `ANALYTICS_V2_DUAL_WRITE=true`：仅在 V2 已启用时生效，供第三阶段事件双写使用。
- 默认文件位于旧数据目录旁边，但与 `db.json.sqlite` 完全分离。

## 4. 数据库模块

### 基础配置

- `sites`
- `accounts`
- `nav_channels`
- `site_nav_channels`
- `publishers`
- `ad_channels`

### 访客归因

- `visitor_attributions`

该表以 `visitor_hash + site_id` 为主键，分别保存：

- 首次导航渠道。
- 最近导航渠道。
- 首次访问时间。
- 最近访问时间。
- 渠道有效期。

更新最近渠道不会覆盖首次渠道。

### 行为明细

- `analytics_events`
- `aggregation_runs`

`analytics_events.id` 是幂等键，同一个事件重复上报不会重复插入。

### 统计聚合

- `analytics_daily`
- `analytics_hourly`
- `content_daily`
- `channel_daily`
- `source_daily`
- `search_daily`
- `app_daily`

这些表只保存数值结果，不保存无限增长的访客数组。

## 5. 渠道架构

### 导航渠道

```text
nav_channels
```

表示用户从哪个推广入口进入导航。

### 广告渠道

```text
ad_channels
```

表示广告投放给哪个媒体或合作渠道。

### 站点与渠道

```text
site_nav_channels
```

控制一个导航渠道可以使用哪些导航站点，避免渠道参数在所有域名上无条件生效。

## 6. 关键约束

- 站点代码、域名唯一。
- 导航渠道代码唯一。
- 广告渠道代码唯一。
- 事件类型使用数据库 CHECK 约束。
- 站点、渠道、媒体主使用外键约束。
- 每日与小时聚合使用联合主键。
- 数据库开启 `foreign_keys`。
- 数据库使用 WAL。
- `busy_timeout=5000`。
- Schema 使用 `STRICT` 表。

## 7. 索引

事件表已建立：

- 日期、站点、导航渠道索引。
- 日期、内容类型、内容 ID 索引。
- 日期、产品 ID 索引。
- 访客、发生时间索引。

内容每日表已建立：

- 日期、产品、站点、渠道索引。
- 日期、分类、站点、渠道索引。

这些索引对应后台最常见的渠道、产品和分类分析请求。

## 8. Repository 架构

已建立：

- `SiteRepository`
- `AccountRepository`
- `NavChannelRepository`
- `PublisherRepository`
- `AdChannelRepository`
- `VisitorAttributionRepository`
- `AnalyticsEventRepository`

HTTP 路由不需要直接书写 SQL。第三阶段的渠道归因和事件服务将通过这些 Repository 写入数据库。

## 9. Schema 迁移

新增：

```text
schema_migrations
```

迁移行为：

1. 按版本号顺序执行。
2. 每个迁移使用独立事务。
3. 成功后记录版本、名称和时间。
4. 失败自动回滚当前迁移。
5. 服务重新启动时不会重复执行已完成迁移。

当前 Schema 版本：`1`。

## 10. 自动验证

执行：

```bash
npm --prefix apps/api run verify:analytics-v2
```

测试内容：

- TypeScript 编译。
- 首次创建数据库。
- Schema 版本检查。
- 站点写入。
- 自然渠道和未知渠道写入。
- 媒体主和广告渠道写入。
- 首次/最近渠道归因。
- 事件 ID 幂等。
- 外键拒绝非法站点。
- 数据库重新打开时迁移不重复执行。

当前测试结果：

```json
{
  "ok": true,
  "schemaVersion": 1,
  "eventIdempotency": true,
  "foreignKeys": true,
  "attribution": true
}
```

## 11. 生产备份

进入本阶段前，已使用 SQLite Online Backup API 创建一致性备份：

```text
/opt/5k-middle-platform/navigation/backups/db.json.sqlite.phase2-20261022
```

结果：

- 文件大小：394,383,360 bytes。
- `PRAGMA integrity_check`：`ok`。
- 备份过程未停止生产 API。
- 没有使用不安全的活跃 WAL 文件直接复制。

## 12. 旧库与新库边界

```text
db.json.sqlite
  继续负责现有线上配置和统计

analytics-v2.sqlite
  负责新事件、归因和聚合
```

第二阶段结束时：

- 旧库仍是生产权威来源。
- 新库默认未启用。
- 后台仍读取旧接口。
- 新库没有历史数据。
- 第三阶段启用双写后才开始产生新事件。

## 13. 第二阶段完成情况

- [x] 独立 Analytics V2 数据库。
- [x] 数据库迁移版本表。
- [x] 站点表。
- [x] 账号和媒体主表。
- [x] 导航渠道与站点关系表。
- [x] 广告渠道表。
- [x] 访客首次/最近渠道归因表。
- [x] 幂等事件表。
- [x] 聚合任务记录表。
- [x] 小时和每日聚合表。
- [x] 来源、搜索和应用聚合表。
- [x] Repository 数据访问层。
- [x] 启用与双写功能开关。
- [x] Schema 自动验证脚本。
- [x] 生产一致性备份和完整性检查。

## 14. 第三阶段入口

下一阶段实现：

1. `AttributionService`。
2. `EventIngestionService`。
3. 前端统一事件队列。
4. `/api/v2/events/batch`。
5. 旧接口到新事件的双写适配器。
6. 广告 SDK 同时传递导航渠道与广告渠道。
7. 自然渠道、未知渠道和站点初始化。

第三阶段上线初期只开启 `ANALYTICS_V2_ENABLED`，验证数据库创建和健康状态后，再单独开启 `ANALYTICS_V2_DUAL_WRITE`。

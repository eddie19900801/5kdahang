# 第四阶段：历史数据迁移与聚合系统

完成日期：2026-10-23  
代码目录：`E:\5kvideo\DAOHANG`  
状态：本地开发与验证完成，尚未执行生产历史数据写入

## 已完成

- Schema 升级到 v2，增加聚合游标、迁移账本和对账报告表。
- 增量聚合每 5 分钟重算最近 15 分钟涉及的完整自然日。
- 每天北京时间 00:10 后重算上一日，吸收延迟事件。
- 原始事件保留 30 天、小时聚合保留 90 天；日报长期保留。
- 聚合采用“按天删除后从事件明细完整重建”，重复执行不会翻倍。
- 运行记录具有 running/completed/failed 状态，30 分钟陈旧锁自动释放。
- 历史迁移支持访问、渠道、图标内容及应用包统计。
- 历史库使用只读模式打开；迁移命令默认只预演，只有 `--apply` 才写入。
- 使用来源文件、旧库 revision 和截止日期生成导入指纹，防止同一批次重复导入。
- 单批迁移事务提交；中途失败完整回滚，不留下半批数据。
- 导入后按日期和渠道生成 PV、UV、会话对账记录。
- 增加带 TTL 与统一失效代数的报表查询缓存组件，供第五阶段查询 API 使用。

## 关键文件

- `apps/api/src/analytics-v2/schema.ts`
- `apps/api/src/analytics-v2/aggregation.ts`
- `apps/api/src/analytics-v2/legacy-migration.ts`
- `apps/api/src/analytics-v2/reporting-cache.ts`
- `apps/api/scripts/migrate-analytics-v2.mjs`
- `apps/api/scripts/verify-analytics-v2.mjs`

## 安全迁移流程

先构建并执行默认预演：

```powershell
npm run migrate:analytics-v2 -- `
  --legacy=D:\backup\db.json.sqlite `
  --target=D:\data\analytics-v2.sqlite `
  --site-id=<sites.id> `
  --natural-channel-id=<NATURAL渠道ID> `
  --cutoff=2026-10-22
```

检查预演输出中的 `days`、`dailyRows`、`contentRows`、`appRows` 和 `unknownChannels`。确认备份与映射后，追加 `--apply` 才会写入：

```powershell
npm run migrate:analytics-v2 -- --legacy=... --target=... --site-id=... --natural-channel-id=... --cutoff=2026-10-22 --apply
```

要求截止日早于 V2 正式双写切换日，避免历史汇总覆盖新事件聚合。

## 数据口径说明

- 有渠道明细时使用 `traffic.channelDaily`，避免再叠加站点总量造成重复。
- 没有渠道明细的站点总量归入 NATURAL。
- 识别不到的渠道会列入 `unknownChannels`，不静默误归因；生产执行前必须完成映射。
- 历史 UV 只使用旧库已有访客数组长度，不伪造访客事件。
- 图标历史数据进入 `content_daily`，类型为 `navigation_icon`。
- 应用包键按 `渠道:平台` 拆分后进入 `app_daily`。

## 验证结果

`npm run verify:analytics-v2` 已通过：

- Schema v2 可重复迁移。
- 事件 ID 幂等。
- 聚合重复重算不翻倍。
- 历史迁移预演不写库。
- 同一历史指纹再次执行会跳过。
- 外键、渠道回退、来源脱敏继续有效。
- API TypeScript 构建通过。
- 导航 Web 生产构建通过。

## 上线前步骤

1. 对生产旧库创建 SQLite 在线备份并验证 integrity check。
2. 部署代码但保持 `ANALYTICS_V2_ENABLED=false`。
3. 在生产备份副本上执行预演，处理全部 unknownChannels。
4. 对预演结果抽查至少 7 个日期及所有渠道。
5. 执行正式历史迁移并导出 reconciliation_reports。
6. 开启 V2，再开启双写；连续对账 7 天后才进入第六阶段切换。

本阶段没有删除旧库、旧字段或旧统计入口，也没有直接修改生产历史数据。

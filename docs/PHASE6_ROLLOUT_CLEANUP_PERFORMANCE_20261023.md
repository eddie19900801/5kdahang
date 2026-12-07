# 第六阶段：灰度切换、旧数据清理和性能优化

实施日期：2026-10-23  
代码目录：`E:\5kvideo\DAOHANG`  
状态：灰度能力开发完成；生产全量切换必须等待连续 7 天对账

## 已完成的系统能力

- Schema 升级至 v3，增加灰度审计和慢查询记录。
- 默认模式为 `shadow`，V2 接收、聚合和对账，但后台仍使用旧统计。
- 每日 00:10 重算前一天，00:15 自动执行新旧数据对账。
- 对账标准：PV 误差不超过 2%、UV 不超过 3%、点击不超过 1%。
- 必须是连续 7 个自然日；中间缺一天会重新计算连续周期。
- 未达标时，服务端拒绝切换到 canary 或 V2，前端按钮也会禁用。
- canary 按管理员 ID 稳定分桶，同一管理员不会反复切换版本。
- 所有灰度变更记录操作者、前后模式、比例、原因和时间。
- 进入全量 V2 且双写正常后，旧事件接口停止写旧统计数组，但继续返回兼容响应。
- 报表请求超过默认 500ms 自动写入慢查询表。
- 每日 04:00 执行 `PRAGMA optimize` 和增量空间回收。
- 提供旧统计归档工具：默认预演，正式执行要求全量 V2、7 天达标、完整备份及确认串。

## 灰度状态

```text
legacy  只使用旧统计
shadow  V2 双写、聚合、对账，页面仍使用旧统计
canary  固定比例管理员使用 V2
v2      全量使用 V2，停止旧行为统计写入
```

管理接口：

- `GET /api/v1/admin/rollout/status`
- `PATCH /api/v1/admin/rollout/status`
- `GET /api/v1/admin/reporting/slow-queries`

后台数据总览页面已增加“统计系统灰度”控制区。

## 安全归档

先预演：

```powershell
npm run archive:legacy-analytics -- `
  --legacy=D:\data\db.json.sqlite `
  --v2=D:\data\analytics-v2.sqlite `
  --cutoff=2026-09-01
```

正式归档必须在维护窗口执行：

```powershell
npm run archive:legacy-analytics -- `
  --legacy=D:\data\db.json.sqlite `
  --v2=D:\data\analytics-v2.sqlite `
  --cutoff=2026-09-01 `
  --backup=D:\backup\db-before-legacy-archive.sqlite `
  --apply `
  --confirm=ARCHIVE_LEGACY_ANALYTICS
```

工具会依次检查：

1. V2 是否已全量切换。
2. 是否连续 7 天对账合格。
3. 备份目标是否为新文件。
4. 通过 SQLite `VACUUM INTO` 创建一致性备份。
5. 备份 `integrity_check` 是否为 `ok`。
6. 删除截止日前旧统计日期分片并压缩旧库。

任一条件失败都不会清理数据。

## 回滚

- V2 页面异常：切回 `legacy` 或 `shadow`，旧统计仍保留。
- canary 异常：将模式切回 `shadow`，管理员立即恢复旧报表。
- API 版本异常：使用上一版本容器和原环境变量恢复。
- 归档异常：停止服务后从工具生成的 integrity-check 合格备份恢复。

## 验证

- Schema v3 可重复迁移。
- 默认 shadow 模式验证通过。
- 未满 7 天切换 V2 会被服务端拒绝。
- 单日对账 PV、UV、点击验证通过。
- API 自动测试、前端类型检查和 Admin 生产构建通过。

## 生产灰度进度（2026-10-23）

- 已部署镜像 `5k-navigation-api:analytics-shadow-v4-20261023`。
- 已开启 `ANALYTICS_V2_ENABLED=true` 与 `ANALYTICS_V2_DUAL_WRITE=true`。
- 当前模式为 `shadow`，灰度比例为 `0%`，前台和后台报表仍读取旧统计。
- 已补充 V1 事件的服务端兼容双写：访问、图标展示、图标点击、横幅、弹窗及交友元素无需前端升级即可镜像进入 V2。
- 生产冒烟验证已通过：V1 访问同时写入 V2，设备、系统、来源、自然渠道归因正确；即时聚合生成 PV、UV、会话日报。
- 已将截至 2026-10-22 的旧聚合数据回填到 V2：覆盖 65 天、写入 5967 行，无未知渠道；V2 日报现覆盖 2026-08-04 至今。
- Schema V4 将历史迁移对账标记为 `historical`、上线后自动对账标记为 `live`；Canary 资格只计算连续 `live` 对账，历史回填不能提前解锁灰度。
- 当前真实 Shadow 对账进度为 `0/7` 天，`qualified=false`。
- 部署前旧库一致性备份：`/opt/5k-middle-platform/navigation/backups/db.json.sqlite.pre-shadow-20261023`，完整性检查为 `ok`。
- 历史回填前 V2 一致性备份：`/opt/5k-middle-platform/navigation/backups/analytics-v2.pre-history-20261023.sqlite`，完整性检查为 `ok`。
- 保留两个容器回滚点：旧生产版 `5k-navigation-api-legacy-20261023` 和首版灰度 `5k-navigation-api-backup-display-preview`。

## 强制全量切换与旧数据清理（2026-10-23）

用户明确确认跳过 7 天观察期，执行“强制切换全量 V2，并清理截至 2026-10-22 的旧统计数据”。执行结果：

- 灰度模式已从 `shadow` 强制切换为 `v2`，比例 100%；审计表保留操作者、原因和时间。
- 状态仍如实保留 `qualified=false`、实时对账 `0/7`，没有伪造合格记录。
- 清理前 V2 备份：`/opt/5k-middle-platform/navigation/backups/analytics-v2.pre-force-v2-20261023.sqlite`，完整性 `ok`。
- 清理前旧库完整备份：`/opt/5k-middle-platform/navigation/backups/db.json.sqlite.pre-force-cleanup-20261023.sqlite`，约 416MB，完整性 `ok`。
- 已清理 14 类旧统计中日期早于 2026-10-23 的分片；旧库仅保留 2026-10-23 当日分片及业务配置。
- 旧库压缩后约 123MB，压缩结果 SHA-256：`f553e4b1f41c881e7dd10077df3d1d385e91034261bd784f3be099b88c286b85`。
- 修复全量模式兼容链路：旧静态前端继续发送 V1 事件时，服务端先写 V2，再返回 `legacyWrite=false`；不会继续膨胀旧统计。
- 生产验证：V1 冒烟请求使 V2 事件数递增，响应为 `legacyWrite:false, v2Write:true`；导航和后台公网入口返回 200。

若必须回退，需同时恢复旧 API 容器和清理前旧库备份；仅切换容器无法恢复已删除的旧库分片。

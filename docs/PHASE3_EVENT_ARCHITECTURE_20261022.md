# 第三阶段：代码架构与统一事件系统实施报告

> 实施日期：2026-10-22  
> 阶段：3/6——代码架构与统一事件系统  
> 状态：代码完成、验证通过、双写默认关闭

## 1. 本阶段完成内容

- 新增 `AttributionService`，统一处理站点和导航渠道。
- 新增 `EventIngestionService`，统一写入 Analytics V2 事件。
- 新增 `/api/v2/analytics/context`。
- 新增 `/api/v2/events/batch`。
- 新增浏览器事件队列和批量上报。
- 导航访问、图标、Banner、弹窗和交友行为接入统一事件。
- 两个应用落地页接入落地页与下载点击事件。
- APP 启动和实际下载开始事件接入统一事件。
- 广告 SDK 拆分 `navChannel` 与 `adChannel`。
- 广告请求表新增 `nav_channel` 字段。

旧 V1 统计接口仍然保留，新事件系统由双写开关控制。

## 2. 新增服务

### AttributionService

职责：

- 根据域名解析站点。
- 校验导航渠道。
- 无渠道时归入 `NATURAL`。
- 非法或不存在的合法格式渠道归入 `UNKNOWN`。
- 对访客 ID 做 SHA-256 哈希。
- 保存首次渠道和最近渠道。
- 更新渠道归因有效期。

客户端传入的首次渠道只用于上下文参考，服务端最终以归因表为准，避免前端伪造首次渠道。

### EventIngestionService

职责：

- 验证站点。
- 验证事件时间。
- 解析导航渠道和广告渠道。
- 生成业务时区下的日期和小时。
- 对访客和会话标识做哈希。
- 清理来源地址中的 Token、密钥和密码参数。
- 规范化搜索词。
- 通过事件 ID 保证幂等。
- 单条失败不影响同批其他事件。

## 3. 新接口

### 获取统计上下文

```http
GET /api/v2/analytics/context?cid=CHANNEL_CODE
```

返回站点、渠道和归因有效期。

### 批量上报事件

```http
POST /api/v2/events/batch
Content-Type: application/json
```

限制：

- 每批 1～50 条。
- 事件 ID 必须是 UUID。
- 事件时间最多允许偏离服务器时间 7 天。
- 接口每 IP 每分钟最多 300 次。
- 双写未开启时返回 503，不影响旧统计。

## 4. 浏览器事件队列

新增：

```text
packages/navigation-ui/src/lib/analytics-v2.ts
```

行为：

- 每 2 秒批量发送。
- 累计 20 条时立即发送。
- 单批最多 50 条。
- 页面离开时使用 `sendBeacon`。
- 普通发送使用 `fetch keepalive`。
- 临时失败最多重试 3 次。
- V2 未开启时静默失败，不阻塞旧事件和页面操作。

## 5. 已接入事件

| 页面行为 | V2事件 |
|---|---|
| 导航首页访问 | `page_view` |
| 图标进入统计范围 | `content_impression` |
| 图标点击 | `content_click` |
| Banner展示/点击 | `content_impression` / `content_click` |
| 弹窗展示/点击 | `content_impression` / `content_click` |
| 交友卡片展示/点击 | `content_impression` / `content_click` |
| 91免费落地页 | `landing_view` |
| 破解VLOG落地页 | `landing_view` |
| 下载按钮点击 | `download_click` |
| APK/描述文件实际下载 | `download_start` |
| APP或书签启动 | `app_launch` |

## 6. 渠道兼容

导航前端同时识别：

```text
?cid=CHANNEL_CODE
?channel=CHANNEL_CODE
```

本地保存：

- `navigation_first_channel`
- `navigation_channel`
- `navigation_channel_updated_at`

最近渠道有效期为 30 天。服务端仍会重新校验渠道，不直接信任本地存储。

## 7. 广告 SDK 渠道拆分

SDK 新配置：

```js
window.FiveKAdsConfig = {
  apiBase: 'https://897kg.cc/ads/api',
  navChannel: 'NAV_A001',
  adChannel: 'AD_MEDIA_01'
};
```

兼容规则：

- `navChannel`：导航访问来源渠道。
- `adChannel`：广告中心投放渠道。
- 原有 `channel` 暂时作为 `adChannel` 兼容字段。
- 未显式填写 `navChannel` 时，SDK 自动从 `cid`、`channel` 或 `navigation_channel` 读取。

广告数据库新增迁移：

```text
db/migrations/020_channel_dimensions.sql
```

`ad_requests.channel` 明确表示广告渠道，`ad_requests.nav_channel` 表示导航来源渠道。

## 8. 安全处理

- 不保存原始 IP。
- 访客 ID 与会话 ID 只保存哈希。
- 来源 URL 删除 hash。
- 以下查询参数写入前替换为 `[redacted]`：
  - token
  - auth
  - password/passwd
  - secret
  - api_key/apikey
  - signature
- 搜索词合并连续空白并限制为 120 字符。
- 未登记域名拒绝写入。

## 9. 验证结果

导航项目：

- TypeScript 检查通过。
- API 编译通过。
- Web 构建通过。
- Analytics V2 自动测试通过。
- 事件幂等通过。
- 外键校验通过。
- 首次/最近渠道归因通过。
- NATURAL/UNKNOWN 回退通过。
- 来源敏感参数清理通过。

广告平台：

- 全工作区 TypeScript 检查通过。
- SDK 构建通过。
- API 构建通过。

## 10. 功能开关与上线顺序

本阶段代码不会自动启用双写。

推荐灰度顺序：

1. 部署新 API，保持两个开关关闭。
2. 开启 `ANALYTICS_V2_ENABLED=true`，只创建 Schema 和系统渠道。
3. 检查 `/health` 中 V2 状态。
4. 部署带事件队列的前端。
5. 开启 `ANALYTICS_V2_DUAL_WRITE=true`。
6. 观察事件接收错误、数据库增长和旧页面可用性。

环境变量：

```text
ANALYTICS_V2_ENABLED=true
ANALYTICS_V2_DUAL_WRITE=true
ANALYTICS_V2_SQLITE_FILE=/app/data/analytics-v2.sqlite
ANALYTICS_V2_SITE_DOMAINS=daohang.wflhc.cn,daohang1.wflhc.cn,daohang2.wflhc.cn
ANALYTICS_TIMEZONE=Asia/Shanghai
```

## 11. 第三阶段完成情况

- [x] 渠道归因服务。
- [x] 统一事件接收服务。
- [x] 站点和系统渠道初始化。
- [x] 批量事件 API。
- [x] 前端事件队列。
- [x] 导航内容事件接入。
- [x] 应用落地页事件接入。
- [x] 下载开始和启动事件接入。
- [x] 广告 SDK 双渠道透传。
- [x] 敏感来源参数清理。
- [x] 编译和自动验证。

## 12. 下一阶段

第四阶段将实现：

- 增量聚合任务。
- 日终重算。
- 历史旧数据迁移。
- 新旧数据自动对账。
- 30天事件清理。
- 90天小时数据清理。
- 聚合查询缓存。

在第四阶段聚合结果验证前，后台仍然读取旧统计。

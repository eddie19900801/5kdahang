# 第五阶段：管理后台重构

完成日期：2026-10-23  
代码目录：`E:\5kvideo\DAOHANG`  
状态：代码重构与本地验证完成，等待和 V2 数据一起灰度部署

## 本阶段结果

- 原十多个平级入口收拢为六个一级分组：数据总览、导航分析、广告中心、渠道管理、内容管理、应用与站点。
- 原有内容编辑、Banner、弹窗、交友、应用包和广告管理页面继续复用，避免重写造成数据管理回归。
- 增加统一报表筛选：日期范围、站点、导航渠道、终端和首次/最近渠道归因。
- 筛选条件和当前后台栏目同步写入 URL，刷新、前进后退及复制地址后可以恢复。
- 增加独立 V2 Reporting Service，不再由页面直接拼接旧数据对象。
- 增加报表元数据、总览、趋势、内容、来源和搜索词接口。
- 内容、来源和搜索接口使用服务端分页，默认 20 条，最大 100 条。
- 总览缓存 60 秒，趋势和内容缓存 3 分钟；每次聚合成功后统一失效。
- 增加轻量 `/admin/bootstrap` 接口。默认打开总览时不再计算旧库所有留存、来源和内容历史。
- V2 未启用或不可用时保留旧 Dashboard 回退，不阻断现有后台。

## 新接口

- `GET /api/v1/admin/bootstrap`
- `GET /api/v1/admin/reporting/meta`
- `GET /api/v1/admin/reporting/overview`
- `GET /api/v1/admin/reporting/content`
- `GET /api/v1/admin/reporting/sources`
- `GET /api/v1/admin/reporting/searches`

统一参数：

```text
from=YYYY-MM-DD
to=YYYY-MM-DD
siteId=<sites.id>
channelId=<nav_channels.id>
platform=all|web|android|ios
attribution=first|last
page=1
pageSize=20
```

## 代码位置

- `apps/api/src/analytics-v2/reporting.ts`
- `apps/api/src/analytics-v2/reporting-cache.ts`
- `apps/api/src/index.ts`
- `packages/navigation-ui/src/features/admin-shell/model.ts`
- `packages/navigation-ui/src/features/admin-shell/AdminMenu.tsx`
- `packages/navigation-ui/src/pages/admin/page.tsx`
- `packages/navigation-ui/src/pages/admin/content.css`
- `packages/navigation-ui/src/lib/api.ts`

## 性能变化

过去默认总览请求 `/admin/dashboard`，服务端需要读取和计算访问、留存、来源、环境、图标及内容管理数据。现在 V2 模式默认只请求：

1. 轻量后台配置 `bootstrap`。
2. 60 秒缓存的聚合总览。
3. 当前页面实际需要的报表。

切换到内容管理或旧兼容分析页面时，才按需加载原功能数据。

## 验证结果

- API TypeScript 构建通过。
- 前端 TypeScript 类型检查通过。
- Web 生产构建通过。
- Admin 生产构建通过。
- V2 数据库、事件、聚合、历史迁移和 Reporting 自动测试通过。
- Reporting 已验证按站点、渠道和日期返回正确 PV 与点击。

## 灰度要求

本阶段不直接删除旧菜单代码和旧 Dashboard API。部署后需：

1. 开启 V2 与双写。
2. 先由管理员灰度使用新总览。
3. 连续七天核对总览、趋势、内容、来源和搜索词。
4. 第六阶段确认误差达标后，再隐藏旧统计入口并停止旧结构写入。

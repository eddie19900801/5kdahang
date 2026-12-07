# 导航后台架构

导航后台只负责导航产品自身的内容编排、广告素材选择和静态发布。产品、素材文件与投放数据归独立广告中心管理；新闻系统保持独立。

## 前端领域

- `features/admin-shell`：后台菜单、页面标识和后台外壳。
- `features/advertising`：广告中心素材目录、图标/Banner/弹窗选择及适配接口。
- `features/publication`：发布草稿、版本列表、静态发布和回滚接口。
- `pages/admin`：只组合各领域页面，不再承载跨领域业务规则。

## 数据边界

导航数据库仅保存广告中心的 `creativeId`、类型、排序和启用状态，不复制产品资料，也不保存带域名的素材绝对地址。发布时由服务端批量解析所选素材，生成不可变静态快照。

## 发布产物

每次发布生成独立版本：

```text
releases/{version}/index.html
releases/{version}/site-config.{hash}.json
releases/{version}/assets/*
```

构建成功后原子切换 `current`；失败继续使用上一版本。静态配置引用内容哈希资源，CDN 可长期缓存。访问、展示、点击和性能埋点独立异步上报，不阻塞首屏。

## 后续拆分顺序

1. 将 Banner 与首屏弹窗编辑器抽成 `features/advertising/components`。
2. 接通广告中心只读素材目录接口及批量解析接口。
3. 导航 API 增加草稿、发布记录与回滚端点。
4. 发布成功后逐步移除导航数据库中的旧图片和跳转地址字段。

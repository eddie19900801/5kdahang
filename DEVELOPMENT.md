# 5K 导航站开发说明

## 内容发布

管理后台中的站点设置、导航内容、Banner、首屏弹窗、交友资料和第三方广告保存后只写入草稿数据。管理员确认全部修改后，点击后台顶部的“发布”，API 才会生成带唯一版本号的静态内容文件并更新版本指针。前端静态节点按同步任务获取新版本，通常在一分钟内生效。

带版本号的内容文件使用长期不可变缓存，版本指针使用短缓存和查询版本校验。因此普通配置发布不需要 CDN 预热，也不应覆盖同名的长期缓存文件。

## 项目结构

- `src/`：React 手机端前端
- `server/`：独立 TypeScript API
- `out/`：前端构建产物

## 已实现功能

- Banner 和成年访问提示从服务端动态读取
- 分类导航与站点跳转
- 导航点击量统计
- 交友卡片滑动与私信提交
- 私信频率限制、输入校验和匿名访客标识
- API 不可用时前端自动使用默认站点配置
- 独立导航管理后台与 JWT 登录认证
- 后台编辑站点、Banner 和成年提示
- 后台查看点击排行、查看及删除私信记录

## 本地开发

前端：

```powershell
npm install
npm run dev
```

服务端：

```powershell
cd server
npm install
npm run dev
```

生产环境使用 `/dahang/` 作为前端基础路径，API 地址为 `/dahang/api/v1/`。

导航管理后台地址为 `/dahang/admin/`。导航后台账号独立存储，不能使用视频后台账号登录。
# 导航平台开发与部署文档

## Monorepo 目录

```text
DAOHANG/
├─ apps/
│  ├─ web/                  # ikumep.cn 首页，base=/
│  ├─ admin/                # 897kg.cc 管理后台，base=/dhang/
│  └─ api/                  # Node.js/TypeScript API
├─ packages/
│  └─ navigation-ui/src/    # 前台、后台共享组件、类型与 API 客户端
├─ dist/
│  ├─ web/                  # 前台构建产物
│  └─ admin/                # 后台构建产物
└─ deploy/                  # Nginx、CDN 和发布脚本
```

前端和后端在同一仓库统一管理，但源码、构建和部署目标彼此独立。

## 常用命令

```powershell
npm install
npm run type-check
npm run build:web
npm run build:admin
npm run build:api
npm run build
```

## 发布与回滚

正式前端发布只允许执行：

```powershell
.\deploy\deploy-226.ps1
```

脚本会分别检查 `/assets/` 和 `/dhang/assets/`，上传到带时间戳的版本目录，再原子切换：

```text
/www/wwwroot/ikumep-releases/<版本>/web
/www/wwwroot/ikumep-releases/<版本>/admin
/www/wwwroot/ikumep.cn-current-web
/www/wwwroot/ikumep.cn-current-admin
```

回滚时只需把两个 `current` 软链接切回同一个旧版本，不需要覆盖或删除线上文件。

## 路径约束

- web 静态资源只能使用 `/assets/`。
- admin 静态资源只能使用 `/dhang/assets/`。
- web 不包含后台路由；admin 不使用 web 入口文件。
- API 固定走当前域名的 `/api/v1`，不再跟随页面路径拼接。
- 不允许手工复制 `dist` 文件到线上目录。

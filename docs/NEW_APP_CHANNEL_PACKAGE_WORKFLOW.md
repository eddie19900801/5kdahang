# 新增导航应用包与渠道落地页完整流程

> 适用项目：`E:\5kvideo\DAOHANG`  
> 当前生产架构：130 中台 API/数据库 + 226 静态前端  
> 最后核对日期：2026-10-20  
> 本文以已经上线的 `91免费版（91mf）` 和 `破解VLOG（pjvlog）` 为基准，说明如何新增第三个应用包。文档不保存密码、Token 或私钥。

## 1. 先理解一个应用包由哪些部分组成

一个新的渠道应用包不是只增加一条后台记录，完整交付至少包含以下内容：

1. 独立包 ID，例如 `newapp`。
2. 应用名称，例如 `新应用`。
3. Android 唯一包名，例如 `cn.wflhc.newapp`。
4. IOS 描述文件唯一标识，例如 `cn.wflhc.newapp`。
5. 应用图标。
6. 落地页及落地页静态素材。
7. 落地页前端路由。
8. Android APK 壳。
9. 后台应用包记录。
10. 渠道落地页链接。
11. 下载、安装、启动和落地页统计。
12. 前端、后台和 API 的生产发布。

当前线上两个包的正确关系如下：

| 应用 | 包 ID | 落地页 | Android 包名 |
| --- | --- | --- | --- |
| 91免费版 | `91mf` | `https://daohang1.wflhc.cn/app/91mf` | `cn.yilihui.mf91` |
| 破解VLOG | `pjvlog` | `https://daohang2.wflhc.cn/app/pjvlog` | `cn.wflhc.pjvlog` |

对应的 APP 导航目标也必须相互独立：`91mf` 使用 `https://daohang1.wflhc.cn/`，`pjvlog` 使用 `https://daohang2.wflhc.cn/`。不要只修改落地页域名而遗漏后台的“导航链接”或 Android 的 `fallbackUrl`。

渠道链接是在落地页后增加 `channel` 参数：

```text
https://daohang1.wflhc.cn/app/91mf?channel=CHXXXXXXXX
https://daohang2.wflhc.cn/app/pjvlog?channel=CHXXXXXXXX
```

## 2. 目录和服务器位置

### 2.1 本地源码

```text
E:\5kvideo\DAOHANG
├─ apps/web/                              # Web 入口、路由和初始 Loading
├─ apps/api/                              # 应用包、下载、IOS 描述文件和统计 API
├─ packages/navigation-ui/src/pages/
│  └─ landing/                            # 各应用落地页 React 和 CSS
├─ public/landing/                        # 落地页图片等静态素材
├─ public/download/                       # 对外发布的 APK
├─ android-91mf/                          # 91免费版 Android 壳
├─ android-pjvlog/                        # 破解VLOG Android 壳
├─ deploy/                                # 构建、数据修正、检查和发布脚本
└─ docs/                                  # 项目文档
```

### 2.2 生产服务器

| 角色 | IP | SSH 端口 | 主要内容 |
| --- | --- | --- | --- |
| 226 静态服务器 | `156.224.147.194` | `11870` | 落地页、图片、APK、导航前端 |
| 130 中台服务器 | `154.91.16.130` | `43771` | 导航 API、数据库、管理前端 |

130 上的导航 API 容器：

```text
5k-navigation-api
```

导航数据库位于容器内：

```text
/app/data/db.json.sqlite
```

130 管理前端当前链接：

```text
/opt/5k-middle-platform/admin/ikumep.cn-current-admin
```

不要把密钥、后台密码、Cloudflare Token 或签名文件提交到 Git。

## 3. 新建前必须先确定的资料

开始前建立一张配置表，避免做到一半才发现名称或域名冲突。

| 字段 | 示例 | 规则 |
| --- | --- | --- |
| 包 ID | `newapp` | 2–39 位，只能用小写字母、数字、短横线；创建后尽量不要修改 |
| 应用名称 | `新应用` | 用户看到的名称，最多40字符 |
| Android 包名 | `cn.wflhc.newapp` | 必须全局唯一；不能与已有 APK 相同 |
| IOS 标识 | `cn.wflhc.newapp` | 必须稳定且唯一 |
| 落地域名 | `https://daohang3.wflhc.cn` | 先确认 DNS 和 HTTPS |
| 落地页路径 | `/app/newapp` | 推荐统一使用 `/app/{包ID}` |
| 导航链接 | `https://daohang1.wflhc.cn/` | APP 安装后真正打开的导航地址 |
| APK 地址 | `https://daohang3.wflhc.cn/download/newapp.apk` | 必须可直接下载 APK，不能返回 HTML |
| 图标地址 | `https://daohang3.wflhc.cn/landing/newapp/logo.webp` | 建议使用本地托管的 HTTPS 地址 |

建议以后统一使用以下规则：

```text
落地页：https://{独立域名}/app/{包ID}
APK：   https://{独立域名}/download/{包ID}.apk
素材：  https://{独立域名}/landing/{包ID}/...
```

独立落地页配置必须包含完整路径。例如：

```text
正确：https://daohang3.wflhc.cn/app/newapp
错误：https://daohang3.wflhc.cn/
错误：https://daohang3.wflhc.cn/app/91mf
```

后台就是使用“独立落地页域名”生成渠道链接。路径填错，所有渠道链接都会一起错。

## 4. 如何复制和制作落地页

### 4.1 选择模板

当前有两个可复制模板：

```text
packages/navigation-ui/src/pages/landing/91mf.tsx
packages/navigation-ui/src/pages/landing/91mf.css

packages/navigation-ui/src/pages/landing/vlog.tsx
packages/navigation-ui/src/pages/landing/vlog.css
```

- 如果新页面以一张完整手机海报为主，复制 `91mf`。
- 如果新页面有 PC 二栏布局、二维码、宣传图和安装引导，复制 `vlog`。

不要直接修改旧包文件来做新包，否则会同时改变已经上线的旧落地页。

推荐复制成：

```text
packages/navigation-ui/src/pages/landing/newapp.tsx
packages/navigation-ui/src/pages/landing/newapp.css
public/landing/newapp/
```

### 4.2 下载和整理参考页素材

如果需要参考第三方落地页，只下载用户明确要求复用、且有权使用的素材。建议按用途命名，不要长期保留随机哈希文件名：

```text
public/landing/newapp/
├─ logo.webp
├─ logo.png
├─ hero.webp
├─ background.webp
├─ install-guide.webp
├─ android-step.webp
└─ manifest.webmanifest
```

基本要求：

- 图标至少准备 `512 × 512` 的无损 PNG。
- Web 图标可另存为 WebP，减少体积。
- Banner/海报保持原始比例，不要用 CSS 强行拉伸。
- 所有生产图片必须放到自己的静态站，不能长期引用对方域名。
- 图片 URL 加版本参数，例如 `?v=20261020-1`，防止缓存旧图片。
- 下载后检查文件实际类型，不能只看扩展名。

### 4.3 修改落地页组件

复制 TSX 后至少修改以下位置：

```ts
const packageKey = "newapp";
```

同时替换：

- 页面标题。
- 应用名称。
- 图标路径。
- Banner/背景/安装引导图片路径。
- CSS 类名前缀，防止不同落地页样式互相污染。
- 下载提示文案。
- IOS 安装引导文案。

必须保留以下渠道参数读取逻辑：

```ts
const query = new URLSearchParams(location.search);
const channel = (
  query.get("channel") ||
  query.get("c") ||
  query.get("cid") ||
  query.get("ch") ||
  "NATURAL"
).trim();
```

后台生成的正式链接使用 `channel`。兼容 `c/cid/ch` 是为了接收旧渠道链接。

### 4.4 下载地址必须走统计接口

落地页不能直接把按钮指向 APK 文件。正确地址是：

```ts
const downloadUrl = `/api/v1/app-download/${packageKey}/${platform}?channel=${encodeURIComponent(channel)}`;
```

原因：

1. 接口会记录下载量。
2. Android 下载会保存渠道归因。
3. IOS 会动态生成带渠道号的 `.mobileconfig`。
4. 后台停用应用包后，下载接口会自动停止。

如果直接链接 `/download/newapp.apk`，下载可能成功，但渠道和下载统计会丢失。

### 4.5 必须保留落地页事件

页面展示时发送：

```text
POST /api/v1/app-events/newapp
event = landing_view
```

用户点击下载时发送：

```text
POST /api/v1/app-events/newapp
event = button_click
```

事件体至少包含：

```json
{
  "event": "landing_view",
  "channel": "CHXXXXXXXX",
  "visitorId": "浏览器本地生成并持久化的访客ID",
  "platform": "android"
}
```

`platform` 当前取值通常为：

```text
android
ios
web
```

不要每次刷新都生成新的 visitorId。应优先从 `localStorage` 读取，否则独立访客会被放大。

### 4.6 商务合作链接不要写死

落地页应从后台站点配置读取：

```text
GET /api/v1/site
```

读取字段：

```text
data.contactUrl
```

建议强制不缓存：

```ts
fetch(`/api/v1/site?landing_contact=${Date.now()}`, {
  cache: "no-store",
  headers: { Accept: "application/json" }
});
```

这样后台修改商务联系方式后，所有落地页会自动使用新地址。

### 4.7 增加前端路由

修改：

```text
apps/web/src/main.tsx
```

增加新包路由：

```tsx
location.pathname === "/app/newapp" ||
location.pathname === "/app/newapp/"
  ? <LandingNewApp />
  : ...
```

如果一个域名只服务一个落地页，也可以增加域名识别：

```ts
const newAppHost = location.hostname.toLowerCase() === "daohang3.wflhc.cn";
```

即使域名根目录会自动展示该落地页，也仍建议后台保存完整路径：

```text
https://daohang3.wflhc.cn/app/newapp
```

这样后台渠道链接清晰，不会把不同应用包混淆。

### 4.8 修改初始 Loading

React 加载前显示的内容位于：

```text
apps/web/index.html
```

这里必须根据域名或路径切换：

- 图标。
- 应用名称。
- Loading 文案。
- 背景颜色。
- `apple-mobile-web-app-title`。
- `apple-touch-icon`。
- Web App manifest。
- HTML `<title>`。

不能把 Loading 固定写成某个旧应用，否则用户打开新包时会先看到旧名称。

### 4.9 CSS 检查重点

至少检查以下尺寸：

```text
360 × 800
390 × 844
430 × 932
768 × 1024
1365 × 768
1920 × 1080
```

重点检查：

- 页面是否出现横向滚动。
- 左右间距是否一致。
- Banner 是否变形。
- 图标是否被拉伸或裁切。
- IOS Safari 安全区域。
- Telegram/微信内置浏览器提示。
- 下载按钮是否在首屏容易找到。
- 二维码是否包含当前渠道参数。

## 5. 制作 Android APK 壳

### 5.1 复制 Android 模板

建议复制：

```text
android-pjvlog/
```

成为：

```text
android-newapp/
```

复制后必须修改：

1. `app/build.gradle.kts` 中的 `namespace`。
2. `app/build.gradle.kts` 中的 `applicationId`。
3. `versionCode` 和 `versionName`。
4. `AndroidManifest.xml` 中的应用名称。
5. Kotlin 文件中的 `package` 声明。
6. Kotlin 文件实际目录，建议与包名一致。
7. `configUrl` 的包 ID 和域名。
8. `fallbackUrl`。
9. User-Agent 中的应用标识。
10. 全套 launcher 图标。

示例：

```kotlin
private val configUrl =
    "https://daohang3.wflhc.cn/api/v1/app-config/newapp/android.json?channel=NATURAL"

private val fallbackUrl = "https://daohang1.wflhc.cn/"
```

APK 不应把最终导航地址永久写死。它先请求配置文件，后台以后更换 `navigationUrl` 后，旧 APK 也能打开新导航地址。

### 5.2 生成 Android 图标

至少生成以下目录：

```text
mipmap-mdpi       48 × 48
mipmap-hdpi       72 × 72
mipmap-xhdpi      96 × 96
mipmap-xxhdpi    144 × 144
mipmap-xxxhdpi   192 × 192
drawable         512 × 512
```

同时生成：

```text
ic_launcher.png
ic_launcher_round.png
ic_launcher_foreground.png
```

可参考脚本：

```text
deploy/build-pjvlog-icons.mjs
```

图标生成后要实际安装检查。只替换一个 `drawable/app_icon.png` 不够，Android 桌面可能仍然显示旧图标或白色方块。

### 5.3 构建 APK

在新 Android 工程目录执行：

```powershell
.\gradlew.bat assembleRelease --rerun-tasks
```

构建产物通常位于：

```text
android-newapp\app\build\outputs\apk\release\app-release.apk
```

复制到：

```text
public\download\newapp.apk
```

正式生产包不应长期使用 debug 签名。每次升级必须：

- 保持相同 `applicationId`。
- 保持相同正式签名证书。
- 增加 `versionCode`。
- 通常同时更新 `versionName`。

否则 Android 会把它当成不同应用，或者拒绝覆盖安装。

## 6. IOS 书签/描述文件

IOS 文件不需要为每个渠道手工生成。当前 API 会在用户访问时动态生成：

```text
GET /api/v1/app-download/{包ID}/ios?channel={渠道号}
```

API 会把以下信息写入 `.mobileconfig`：

- 应用名称。
- IOS 标识。
- 180 × 180 PNG 图标。
- 渠道号。
- 全屏 Web Clip 配置。
- 启动统计参数。

所以后台“图标地址”必须能够被130服务器直接访问。如果图标 URL 无法访问，IOS 描述文件可能没有图标。

IOS 测试流程：

1. 必须使用 Safari 打开落地页。
2. 点击下载。
3. Safari 提示下载描述文件时选择允许。
4. 打开“设置”。
5. 点击“已下载描述文件”。
6. 点击安装。
7. 检查桌面名称和图标。
8. 打开书签，确认全屏、导航地址、渠道和启动统计。

微信、Telegram 等内置浏览器通常不能直接完成描述文件安装，落地页应提示用户复制地址到 Safari。

## 7. 后台如何新增应用包

后台入口：

```text
https://897kg.cc/ads/admin?module=navigation
```

进入：

```text
导航管理 → 应用包管理
```

填写字段：

| 后台字段 | 填写内容 |
| --- | --- |
| 包 ID | `newapp` |
| 应用名称 | `新应用` |
| Android 包名 | `cn.wflhc.newapp` |
| IOS 标识 | `cn.wflhc.newapp` |
| 导航链接 | APP 安装后打开的导航，例如 `https://daohang1.wflhc.cn/` |
| 独立落地页域名 | 完整落地页，例如 `https://daohang3.wflhc.cn/app/newapp` |
| 图标地址 | 本地托管的 HTTPS 图标地址 |
| APK 文件地址 | 完整 APK 地址或同源 `/download/newapp.apk` |
| 状态 | 测试完成后设为“启用” |

点击“新增应用包”后，后台自动产生：

- 落地页链接。
- Android 配置文件链接。
- Android 下载链接。
- IOS 下载链接。
- 每个已启用渠道的落地页链接。

新增完成后立即核对：

```text
落地页必须包含 /app/newapp
渠道链接必须包含 ?channel=CH...
APK 地址不能返回 HTML
配置接口中的 packageKey 必须是 newapp
```

## 8. 后台如何新增渠道

进入：

```text
导航管理 → 代理与渠道
```

创建代理/渠道时填写：

- 代理登录账号。
- 初始密码。
- 渠道名称。

保存后系统自动生成唯一渠道号，例如：

```text
CHBCE4AA0C
```

不要手工复用别人的渠道号。

回到：

```text
应用包管理 → 对应应用 → 渠道落地页链接
```

新启用渠道会自动出现在每个应用包下面。点击“复制落地页”发给渠道方。

示例：

```text
https://daohang3.wflhc.cn/app/newapp?channel=CHBCE4AA0C
```

不要发送以下地址给渠道方：

```text
https://daohang3.wflhc.cn/download/newapp.apk
```

直接发送 APK 地址会绕过落地页展示、按钮点击和部分渠道归因。

## 9. 当前渠道归因是如何工作的

### 9.1 落地页

用户打开：

```text
/app/newapp?channel=CHXXXXXXXX
```

前端记录：

- 落地页展示。
- 独立访客。
- 平台类型。
- 渠道号。

### 9.2 Android 下载与首次启动

用户点击下载后请求：

```text
/api/v1/app-download/newapp/android?channel=CHXXXXXXXX
```

服务端会：

1. 记录一次下载。
2. 按 IP + 包 ID 保存下载归因。
3. 归因有效期为7天。
4. 重定向到真实 APK 文件。

APK 第一次启动时即使请求配置接口使用 `channel=NATURAL`，服务端仍会尝试根据之前的下载归因恢复渠道号。配置接口返回的 `navigationUrl` 实际指向：

```text
/api/v1/app-launch/newapp?channel=CHXXXXXXXX&platform=android
```

该接口记录启动；设备第一次启动时计为安装激活。

注意：当前 Android 归因依赖下载和首次打开时的公网 IP。如果用户下载后切换网络、使用代理或很久以后才打开，可能回落到 `NATURAL`。如果未来需要更强归因，应改为每渠道独立 APK 或在安装包内写入渠道标识。

### 9.3 IOS

IOS 下载接口直接把渠道号写进描述文件启动 URL。因此只要用户从正确渠道落地页安装，IOS 启动时能够携带渠道号。

## 10. 每日数据如何查看

进入：

```text
导航管理 → 应用包管理 → 每日数据
```

可按渠道筛选。当前主要字段：

| 字段 | 含义 |
| --- | --- |
| 落地页展示 | `landing_view` 次数 |
| 独立访客 | 落地页 visitorId 去重数 |
| 按钮点击 | `button_click` 次数 |
| 下载 | 下载接口被调用次数 |
| 安装激活 | 当前包+渠道下首次出现的新设备数 |
| 启动 | `app-launch` 次数 |

同一天可能有多个包、多个渠道和多个平台。后台选择“全部渠道”时会按日期和应用包聚合；选择具体渠道时会显示该渠道聚合结果。

如果“图标点击有数据，但应用包每日数据没有数据”，先检查图标跳转是否使用了带渠道号的应用落地页，而不是直接 APK 或其他页面。

## 11. 构建和发布顺序

### 11.1 本地检查

在项目根目录执行：

```powershell
npm run type-check
npm run build:web
```

必须确保两条命令都成功。

检查构建目录：

```text
dist/web/
```

确认包含：

- 新落地页使用的所有图片。
- `download/newapp.apk`。
- 新 manifest。
- 最新 JS 和 CSS。

### 11.2 发布226用户端静态站

建议每次创建独立发布目录，例如：

```text
/www/wwwroot/daohang1-releases/20261020-newapp-v1
```

上传 `dist/web/*`，完成后再原子切换对应域名的 `*-current-web` 软链接。不要直接覆盖正在使用的目录。

如果多个域名共用同一套构建文件，需要分别确认各域名软链接指向新版发布目录。

切换后执行：

```text
nginx -t
systemctl reload nginx
```

Nginx 现有其他站点可能产生重复 `server_name` 警告；只有语法检查成功后才能 reload。

### 11.3 发布130管理前端

用户端发布不会自动更新后台。管理页面有改动时，还要上传到130：

```text
/opt/5k-middle-platform/admin/releases/navigation-{版本名}
```

然后切换：

```text
/opt/5k-middle-platform/admin/ikumep.cn-current-admin
```

如果只更新226，后台“应用包管理”仍可能显示旧界面。

### 11.4 发布或更新130 API

只有在 API 源码发生变化时才重新构建和部署导航 API。单纯通过后台增加应用包，不需要重新部署 API。

如果使用脚本直接修改 `/app/data/db.json.sqlite`，运行中的 API 可能仍持有旧数据。修改后需要：

```text
docker restart 5k-navigation-api
```

重启后要等日志出现：

```text
Navigation API listening on 4020
```

当前服务没有 `/api/v1/health` 路由，不能用该地址的404判断服务失败。

## 12. 上线验证清单

### 12.1 页面和静态资源

- [ ] 落地页返回 `200`。
- [ ] 手机和 PC 均无横向溢出。
- [ ] 初始 Loading 显示新应用名称和图标。
- [ ] 图标、背景、Banner、安装引导全部来自自己的域名。
- [ ] 商务合作跳转到后台最新配置地址。
- [ ] 二维码保留当前渠道参数。

### 12.2 Android

- [ ] APK 返回 `200`。
- [ ] `Content-Type` 不是 `text/html`。
- [ ] 文件大小合理，不是几 KB 的错误页面。
- [ ] 能正常安装。
- [ ] 桌面图标正确，不是白色方块。
- [ ] 应用名称正确。
- [ ] 启动后打开 `navigationUrl`，不是落地页。
- [ ] 外部 APK 下载能调起系统浏览器。
- [ ] WebView 内可以返回上一页。

### 12.3 IOS

- [ ] IOS 下载接口返回 `200`。
- [ ] `Content-Type` 为 `application/x-apple-aspen-config`。
- [ ] 描述文件名称包含正确包 ID 和渠道号。
- [ ] 安装后的桌面图标正确。
- [ ] 打开后为全屏 Web Clip。
- [ ] 打开地址是导航页，不是安装落地页。
- [ ] 首次打开记录安装激活和启动。

### 12.4 后台

- [ ] 包 ID 正确。
- [ ] Android 包名唯一。
- [ ] 独立落地页包含正确 `/app/{包ID}` 路径。
- [ ] 每个渠道链接都属于当前应用包。
- [ ] 91免费版不会出现 `/app/pjvlog`。
- [ ] 破解VLOG不会出现 `/app/91mf`。
- [ ] 新包配置版本正确递增。
- [ ] 每日数据能按渠道筛选。

## 13. 推荐的接口验证

假设新包为 `newapp`、渠道为 `CHXXXXXXXX`：

```text
落地页：
https://daohang3.wflhc.cn/app/newapp?channel=CHXXXXXXXX

Android 配置：
https://daohang3.wflhc.cn/api/v1/app-config/newapp/android.json?channel=CHXXXXXXXX

Android 下载：
https://daohang3.wflhc.cn/api/v1/app-download/newapp/android?channel=CHXXXXXXXX

IOS 下载：
https://daohang3.wflhc.cn/api/v1/app-download/newapp/ios?channel=CHXXXXXXXX

APK：
https://daohang3.wflhc.cn/download/newapp.apk
```

Android 配置响应中必须核对：

```json
{
  "packageKey": "newapp",
  "androidPackage": "cn.wflhc.newapp",
  "channel": "CHXXXXXXXX",
  "enabled": true
}
```

## 14. 常见错误和处理方法

### 14.1 后台渠道链接仍显示旧路径

依次检查：

1. 应用包的“独立落地页域名”是否包含正确路径。
2. 数据库是否已经更新。
3. 导航 API 是否重启并重新加载数据库。
4. 130 管理前端是否已经发布新版。
5. 浏览器是否需要 `Ctrl + F5`。

### 14.2 打开 APK 下载地址却下载 HTML

说明 APK 路径被 SPA fallback 接管，或者 APK 文件不存在。检查：

- `public/download/newapp.apk` 是否进入 `dist/web/download/`。
- Nginx 是否先匹配静态文件再 fallback 到 `index.html`。
- 响应 `Content-Length` 是否符合 APK 实际大小。

### 14.3 APP 安装后打开落地页

检查 APK 中的 `configUrl`、后台的 `navigationUrl` 和配置接口响应。APP 应加载配置接口返回的 `navigationUrl`，不能把 landingUrl 当作导航地址。

### 14.4 IOS 图标为空或白色

检查：

- 后台图标 URL 是否可公开访问。
- 图片是否为有效 WebP/PNG。
- 130服务器能否访问图标 URL。
- 描述文件是否包含 `<key>Icon</key><data>...`。
- 删除旧书签后重新安装，IOS可能缓存旧图标。

### 14.5 新渠道没有数据

检查渠道是否启用，以及用户实际打开的链接是否包含正确：

```text
?channel=CHXXXXXXXX
```

还要确认下载按钮走 `/api/v1/app-download/...`，不能直连 APK。

### 14.6 初始 Loading 显示旧应用名

修改 `apps/web/index.html` 的启动识别逻辑，让它按域名或 `/app/{包ID}` 路径切换应用名称、图标和 manifest，然后重新构建并发布226静态站。

## 15. 回滚方法

前端和管理端都采用版本目录加软链接，回滚时不要删除新版目录，先把软链接切回上一个确认正常的发布目录。

回滚226后：

```text
nginx -t
systemctl reload nginx
```

回滚130管理端只需把：

```text
/opt/5k-middle-platform/admin/ikumep.cn-current-admin
```

重新指向上一个 release。

数据库修改前应备份 `/app/data/db.json.sqlite`。不要在没有备份的情况下删除应用包、渠道或每日统计。

## 16. 最终标准流程（简版）

1. 确定包 ID、应用名、包名、IOS 标识、域名和导航地址。
2. 配置 DNS、HTTPS 和226 Nginx。
3. 复制一个落地页模板，不修改旧包页面。
4. 下载并本地化图标、背景、Banner 和安装引导素材。
5. 修改 packageKey、渠道参数、统计事件和下载接口。
6. 在 `main.tsx` 增加 `/app/{包ID}` 路由。
7. 在 `index.html` 增加该包的初始 Loading 识别。
8. 复制 Android 工程并修改唯一包名、名称、配置地址和图标。
9. 构建 APK，放入 `public/download/`。
10. 在后台新增应用包，独立落地页填写完整 `/app/{包ID}`。
11. 在后台创建或启用渠道。
12. 检查后台自动生成的每条渠道落地页链接。
13. 执行 TypeScript 检查和 Web 构建。
14. 发布226用户端静态文件。
15. 如管理页面有改动，再发布130管理前端。
16. 如 API 有改动，再发布并重启130导航 API。
17. 分别验证落地页、APK、IOS描述文件、安装、启动和每日渠道统计。

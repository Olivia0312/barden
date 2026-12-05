<p align="center">
  <img src="ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png" width="112" alt="Barden：书本与花" />
</p>

# Barden

**Book + Garden. 一间可以阅读、听音乐，也可以按自己心意布置的私人书房。**

Barden 是一个面向手机的 3D 阅读空间原型。你可以摆放家具、把喜欢的书放到桌上、给相框换照片，再打开一本书安静地读一会儿。

![Barden 书房](assets/room-home.png)

当前版本：**0.36.6 · 实验性开源版本**。仓库提供网页应用、可选账号服务和 iOS 工程，不提供已签名的通用 iPhone 安装包。

## 可以做什么

- **布置书房**：拖动家具、调整视角并锁定，切换灯光、窗外景色和个人场景，陪伴小猫走动与休息。
- **设计书架**：切换书脊与封面展示，移动书本和摆件，为相框换上自己的照片。
- **阅读与记录**：登录自己的 Z-Library 账号连接书源，或导入 TXT / 未加密 EPUB；支持目录、阅读进度、主题、笔记、随想、阅读时长和日历。
- **听音乐**：环境音，以及可选的网易云音乐个人账号连接；支持顺序、随机和单曲循环。
- **保存书房**：本机存储、手动备份与恢复；也可以运行自己的账号服务，在不同设备登录同一个账号。

影视功能暂时撤下，观影入口和电视新增选项已移除。已有片单仍随书房保存、同步和备份；已摆放的电视保留为可移动、可收纳的普通装饰。

## 网页试用与部署

**[打开 Barden](https://barden.vercel.app)** · iPhone 用 Safari 打开后，分享 → 添加到主屏幕，即可像网页 App 一样使用。它与自己的 Xcode 私人安装版独立，不会覆盖手机上的 App 或数据。

当前试用站已部署，使用 Vercel Hobby、Render Free 和 Neon Free，暂定 20 个注册名额、每个账号 16 MB 云端书房容量。账号同步和在线找书入口已接通；**网易云云端连接目前受平台限制**，可先使用环境音。真实第三方内容需要用户自己的账号权限。

完整网页采用 **Vercel 前端 + Render 后端 + Neon PostgreSQL 数据库**。GitHub 保存代码；账号、书房和阅读记录保存在独立数据库。在线书源与网易云通过后端连接，私人数据和第三方凭据不会进入前端发布包或 GitHub。

### 免费方案：部署自己的完整版本

1. Fork 仓库，在 Vercel 导入，使用 Hobby 套餐。仓库的 `vercel.json` 已配置构建，无需设置 Output Directory。首次可以先不填环境变量，记下最终网址，例如 `https://your-barden.vercel.app`。
2. 在 [Neon](https://console.neon.tech) 的 Free 套餐中新建 PostgreSQL 项目，建议与后端同区域（模板为新加坡）。复制启用 TLS 的 **pooled connection string**，只保存到后端的秘密环境变量中。
3. 在 [Render](https://dashboard.render.com) 新建 Blueprint，选择自己的仓库，使用 `render.yaml`。模板指定 **Free** 单实例 Docker 服务，不创建收费磁盘或 30 天后到期的免费数据库。填写：

   | 后端变量 | 内容 |
   | --- | --- |
   | `BARDEN_PUBLIC_ORIGIN` | 最终 Vercel HTTPS 网址，不带路径 |
   | `BARDEN_DATABASE_URL` | Neon PostgreSQL 连接串，保密 |
   | `BARDEN_MAX_USERS` | 默认 `20`，本轮试用注册名额 |
   | `BARDEN_MAX_STUDY_MB` | 默认 `16`，单个账号书房快照上限 |

   Render 的后台域名会自动读取 `RENDER_EXTERNAL_HOSTNAME`。若部署在其他容器平台，需要另设 `BARDEN_BACKEND_HOSTS` 为精确后台域名。云端启动时缺少数据库会报错，**不会退回临时 SQLite 而丢失数据**。只公开账号 API 的端口，音乐进程仅监听容器内部 4174。
4. 后端部署成功后，在 Vercel 的 **Production** 环境设置 `BARDEN_BACKEND_ORIGIN=https://你的服务.onrender.com`，然后重新部署。浏览器统一请求 `/api/*`，由 Vercel 转发，登录 cookie、书籍格式与下载响应均保留，API 不进入 CDN 或离线缓存。数据库密码不应放在 Vercel 的前端变量中。
5. 用测试账号完成注册、退出、重新登录、导入与跨设备同步，再连接自己的书源或网易云账号。第三方真实播放和下载还受账号权限、平台与部署网络影响。

[Render Free](https://render.com/docs/free) 在闲置约 15 分钟后休眠，首次请求通常需要约一分钟唤醒；第三方书源和网易云连接保存在进程内存里，休眠或更新后可能需要重新连接。账号、书房与登录会话存于 Neon，不随 Render 重启消失。遇到首次连接超时，可稍等再试，不需要重新注册。

免费额度适合小范围试用。模板先限制 20 个账号、每人 16 MB，以约束书房与恢复点的容量；这不是云平台的费用上限。免费额度与规则以 [Vercel](https://vercel.com/pricing)、[Render](https://render.com/pricing)、[Neon](https://neon.com/pricing) 当时页面为准，不要在未经确认时升级套餐或添加自动付费。Render 在没有支付方式且额度用完时会暂停服务；外部 API 流量过大也可能受限。

### GitHub 更新如何同步上线

- Vercel 项目连接自己的 GitHub 仓库，Production Branch 选择 `main`。推送代码后自动构建前端，环境变量由 Vercel 保留。
- 通过 GitHub 授权连接的 Render Blueprint 设置为检查通过后自动部署后端。如果只是填写公开仓库 URL（没有 GitHub 连接），Render 不会自动部署，需要在服务页选择 **Manual Deploy → Deploy latest commit**。更新会重启后端，但不会删除 Neon 数据库；第三方连接需要重新建立。
- Preview 环境不设置 `BARDEN_BACKEND_ORIGIN`，保持独立本机体验，不连接生产账号。需要联网预览时，使用单独测试后台与匹配的前端 origin。
- 发布前可在本地执行下面的验证命令；iPhone 私人安装版仍需自己通过 Xcode 更新，不随 GitHub 推送自动覆盖。

### 只部署前端

不设置 `BARDEN_BACKEND_ORIGIN` 时，部署的是本机书房：装修、相框、TXT/EPUB 导入、阅读、笔记、环境音和备份可使用；账号同步、在线找书与网易云入口隐藏。数据在当前浏览器 IndexedDB 中，清除网站数据、换设备或系统回收存储都可能影响记录，请定期导出书房备份。

```sh
npm ci
npm run build:web
npm run preview:web
# http://localhost:4182
```

### 本地预览完整网页

先按下文安装依赖并 `npm start` 启动后台，再在另一终端执行：

```sh
npm run preview:web -- --backend http://127.0.0.1:4180
# http://localhost:4182
```

联网预览单独输出到 `.web-preview/`，不会把本机后台地址写入 Vercel 发布包。若此前用过离线预览，保存并关闭该网址的所有页面后重新打开。登录不会自动上传本机内容，需要时可在账号页选择「从本机书房导入」。

### 自带服务器或其他容器平台

`Dockerfile` 只打包后端依赖与服务，不包含私人数据库、`.env`、iOS 签名或前端素材。设置上述变量以及 `BARDEN_BACKEND_HOSTS`，将 `PORT`（默认 10000）接在平台的 HTTPS 反向代理后；`/api/health` 为无私人信息的进程健康检查。不要同时启动多个实例，书源与音乐会话目前仍在内存中。

本地自建仍可直接 `npm start` 使用 SQLite；通过 `BARDEN_DATABASE_PATH` 指向持久磁盘。也可设置 `BARDEN_DATABASE_URL` 改用 PostgreSQL，并先安装 `server/requirements-cloud.txt`。数据库不会自动迁移已有手机或本机书房；用产品内导出/导入功能转移内容。

### 缓存与更新

- 首次联网完整缓存应用脚本后，本机书房可离线重新打开，已导入本机的书可继续读。装饰缩略图等公共素材按访问缓存；未缓存的素材、音乐、账号同步和在线找书仍需网络。
- Service Worker 只缓存发布包里的公共文件，不缓存登录接口、账号书房、图书下载、私人照片或第三方音视频。
- 新版本完整准备后等待所有旧页面关闭，不强制刷新阅读器或未保存的装修。个人页可检查更新；保存并关闭所有 Barden 页面/桌面窗口，再打开使用新版。
- Service Worker 不在开发服务或 iPhone 原生安装版注册。缓存清理只删除 Barden 自己的旧网页缓存，不删除 IndexedDB、本机备份或其他站点数据。
- 浏览器与系统可能回收缓存；本次不承诺完整账号离线同步、后台连续播放或推送通知。

## 先在电脑上运行

需要 **Node.js 22+、Python 3.10+ 和 Git**。也可以通过 GitHub 的 **Code → Download ZIP** 下载并解压，再在项目文件夹打开终端。

```sh
git clone https://github.com/Olivia0312/barden.git
cd barden
npm ci
npm run setup
npm start
```

打开 **http://localhost:4180**。选择「继续使用本机书房」即可试用；也可以在自己的服务上创建账号。

`setup` 会在项目内创建 Python 虚拟环境并安装依赖。账号服务会自动创建 SQLite 数据库，**不需要另行安装 MySQL、PostgreSQL 或购买数据库服务**。

如果系统的 `python3` 还是旧版本，先安装 Python 3.10+，或通过 `BARDEN_PYTHON` 环境变量指定已安装的 Python 路径，再运行 `npm run setup`。

如果端口已被占用：

```sh
npm start -- --port 4181
```

### 可选：网易云音乐

```sh
npm run setup:music
npm start
```

然后在音乐页连接自己的账号。网页账号模式通过同一服务代理音乐请求；内置音乐进程只监听本机端口 4174。第三方接口属于非官方集成，是否可用受平台、账号权限和网络环境影响；不绕过会员、地区或内容权限。

**0.36.6 短信发送接口对照**：用户反馈原接口返回受理成功但收不到短信，而官方入口能收到。网页改用上游已提供的 `/api/middle/captcha/sent/v1`（eapi、`scene: 0`）进行单次发送；保留频率限制和安全验证，不自动尝试多个接口或补发。这个差异将问题收窄到第三方接入链路，但尚不能断定是接口兼容性、部署网络还是风控策略。新接口的真实送达与登录仍待验证。

**0.36.5 短信回执修正**：接口 `code: 200` 不等于短信已送达。明确返回发送失败时拒绝进入成功状态；其余情况分别提示「网易云已受理」或「暂未确认发送结果」，不会承诺短信已经发出或到达手机。目前尚未确认云端真实短信送达与登录可用。

**0.36.4 新增网页短信登录**：音乐 → 网易云默认显示「手机号登录」，输入中国大陆手机号（+86），点击「获取验证码」，填写网易云发送的验证码后连接。也可切换到扫码登录。只有主动点击才会发送短信；提供 60 秒重发间隔、服务端发送频率限制及验证码重试次数限制。手机号与登录过程仅在当前用户的后端音乐会话内处理，验证码不写入数据库、日志或浏览器存储；若触发安全验证，原请求会短期保存在内存中用于手动续接。私人 iOS 直连版仍保留原扫码流程。**短信入口不代表云端风控已解除，真实收码、登录与播放仍需用户实测。**

2026-12-05 实测：公开试用站能生成二维码，但查询扫码状态时网易云返回 `-462`；同一代码在本机返回正常等待状态。补充匿名对照：原始请求、补齐设备标识及一致客户端信息的请求，在本机均返回 `801`，Render 新加坡均返回 `-462 / verifyType=40 / verifyId=1007602`，并提供验证入口。限制发生在用户授权前，属于额外安全验证；尚不能确认触发它的具体规则，也不能据此断定更换国内服务器一定有效；**当前云端网易云连接未恢复**，不会将二维码显示成功视为完整接通。

遇到 `-460 / -462` 会停止自动轮询；若授权已经确认、只有资料加载失败，页面会保留短期连接状态，可稍后点「继续连接」。从 **0.36.3** 起，网页收到受支持的官方验证入口时，会显示「安全验证」卡片：用网易云音乐 App 扫描验证二维码，或打开官方验证页，亲自完成验证后返回 Barden 点击「已完成，继续连接」。手机也可保存二维码后用网易云扫一扫识别。官方页面要求在网易云 App 内完成验证，Barden 不内嵌或代做验证码，也不把点击「已完成」视为验证成功。

验证入口只提供给当前 Barden 账号，临时保存在后端音乐会话中，最多保留 10 分钟（上游可能提前失效）；关闭音乐面板再打开可恢复。后端重新请求原操作，以网易云返回结果为准；如果登录二维码已过期，会在同一会话中重新生成。无可用入口、过期或验证后仍受限时会显示对应状态，**尚需真实用户完成云端验证来确认整个登录、歌单与播放流程，不能保证验证后一定放行**。Render 服务重启会清除临时音乐会话，需要重新连接；不会清除书房数据。后端日志只记录失败步骤、错误码、允许的验证类型和规则编号，不记录账号、cookie、验证链接、令牌或二维码内容。环境音仍可使用；云端接入不保证与本机或 iOS 直连有相同的可用性。

维护者可手动运行 `node server/music/diagnose.mjs baseline` 与 `node server/music/diagnose.mjs coherent` 做低频匿名对照。每组只生成一次二维码并查询一次状态；不会登录账号，不会输出二维码或凭据。不要频繁运行，`801` 仅表示等待扫码，不等于账号连接或播放成功。

可选音乐包存在上游依赖的已知审计告警，范围与限制记录在 [第三方依赖说明](THIRD_PARTY_NOTICES.md#known-dependency-issue-2026-12-04)。

在线书源同样是可选的第三方集成，不是 Barden 的内置图书目录。没有第三方账号也可以使用本地导入和阅读。只导入、下载或播放自己有权使用的内容；仓库不包含电子书、音乐文件或任何人的登录凭证。

## 安装到自己的 iPhone

需要一台 **Mac、Xcode，以及自己的 Apple 账号**。Windows / Linux 可以运行网页版本，但不能在本机用 Xcode 构建 iOS。

1. 按上面的步骤执行 `npm ci`。只构建 iOS 本机版时不需要 Python 服务。
2. 执行：

   ```sh
   npm run ios:sync
   npm run ios:open
   ```

3. 在 Xcode 的 **App → Signing & Capabilities** 中选择自己的 Team，启用自动签名，把 Bundle Identifier 改成自己的唯一标识，例如 `com.yourname.barden`。同时更新 `capacitor.config.json` 的 `appId`。
4. 连接 iPhone，信任电脑，按 Xcode / iPhone 的提示开启开发者模式，选择这台手机并点击 Run。
5. 如手机提示未信任开发者，在系统设置的「通用 → VPN 与设备管理」中按提示验证。

免费 Personal Team 签名有期限，通常需要每 7 天重新构建安装；以 Xcode 和 Apple 账号显示的信息为准。不要把自己签名的安装包当成所有 iPhone 都能直接安装的包。

iOS 本机版的数据保存在自己的设备上。联网书源和音乐使用原生连接；跨设备书房同步需要你另外运行账号服务，并在 App 的账号页面填写服务的 HTTPS 地址。仓库中没有预设任何私人服务器。

**升级前先从 App 导出书房备份；使用同一 Team 和 Bundle Identifier 覆盖安装，避免卸载或更换应用身份。**

## 数据在哪里

| 使用方式 | 保存位置 | 跨设备 |
| --- | --- | --- |
| 本机书房 | 浏览器 / App 的 IndexedDB | 手动导出、导入备份 |
| 本地账号服务 | `server/.data/accounts.sqlite3`，或自己的 PostgreSQL | 登录同一个服务的账号 |
| 云端账号服务 | Neon PostgreSQL（账号、书房、会话） | 登录同一个云端账号 |
| 第三方连接 | 网页服务会话或本机原生存储 | 可能需要分别登录 |

本机模式与账号模式的数据分开。登录不会自动把本机藏书上传；需要时在账号页面选择「从本机书房导入」。备份文件可能包含图书、笔记和照片，请自己妥善保存。

## 自建服务

GitHub 负责分发源码。**GitHub Pages 不能运行本项目的 Python / Node 后端**，完整账号同步和网页第三方连接需要你自己的服务器。

最小的单机部署沿用 `npm start`，在它前面配置 HTTPS 反向代理。复制 `.env.example` 为 `.env`，将 `BARDEN_PUBLIC_ORIGIN` 设置为实际的 HTTPS 站点 origin。反向代理需要保留 Host，转发到本机 `127.0.0.1:4180`；不要把 4174 音乐端口直接暴露到公网。

当前账号服务支持用户数据隔离、登录、同步和冲突检测，**尚无邮箱验证、密码找回、后台管理和完整的公网运营设施**。当前以限制名额的小范围试用为主；扩大公开运营前仍需完善这些能力。SQLite 本地账号服务默认 64 MB，云端模板默认每个书房 16 MB。

备份数据库时先停止服务，复制整个 `server/.data/`，或使用 SQLite 在线备份机制。数据库、`.env`、照片、登录会话和手机备份都不应提交到 GitHub。

## 开发与验证

技术栈：原生 JavaScript / CSS、Three.js、Capacitor + Swift、Python / SQLite 或 PostgreSQL，以及独立的 Node 音乐适配服务。

```sh
npm run check          # JavaScript 语法检查
npm run setup:music    # 音乐适配器测试需要其依赖
npm test              # Node 单元测试
npm run test:python   # 后端、书源和账号测试，使用隔离的测试数据
npm run build:native  # 生成 dist-native/，不进行签名安装
npx playwright install chromium
npm run test:smoke     # 开书动效、书架封面与摆件的独立浏览器回归
npm run build:web
npm run test:web       # 网页部署、离线阅读、更新与账号代理回归
# CI 还使用独立 PostgreSQL 17 验证持久化、隔离和并发保存
```

浏览器测试默认使用 Playwright Chromium，也可通过环境变量 `BARDEN_CHROME_PATH` 指向自己的 Chrome 可执行文件。`tests/` 中其余浏览器脚本包含不同历史迭代的交互回归，部分依赖端口 4173 的预览服务或旧版界面，不属于默认 CI；运行前阅读对应脚本。

| 目录 | 内容 |
| --- | --- |
| `src/`、根目录 CSS | 页面、3D 小屋、阅读器和交互逻辑 |
| `assets/`、`vendor/` | 随项目提供的素材与保留许可证的运行库 |
| `server/` | 可选的账号与书源服务；`server/music/` 为音乐适配器 |
| `ios/` | 不含个人签名信息的 iOS 工程 |
| `scripts/`、`tests/` | 构建、素材工具、测试 |

家具模型多由程序化几何生成；部分插画与雕像图像由 AI 生成。书架里的雕像是透明渲染图，不是可旋转的雕塑网格。精细模型的批量使用和移动端性能仍需继续优化。

欢迎提交 Issue 或 Pull Request。报告问题时附上复现步骤、系统版本和不含私人内容的截图；不要提交密码、第三方登录凭证、数据库或个人书房备份。

## 许可

Barden 原创代码与随仓库发布的自制素材采用 [MIT](LICENSE)。第三方组件保留原有许可与署名，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。第三方平台提供的图书、音乐、视频和用户上传内容不因本仓库开源而获得再分发许可。

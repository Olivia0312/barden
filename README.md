<p align="center">
  <img src="ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png" width="112" alt="Barden：书本与花" />
</p>

# Barden

**Book + Garden. 一间可以阅读、听音乐，也可以按自己心意布置的私人书房。**

Barden 是一个面向手机的 3D 阅读空间原型。你可以摆放家具、把喜欢的书放到桌上、给相框换照片，再打开一本书安静地读一会儿。

![Barden 书房](assets/room-home.png)

当前版本：**0.34.3 · 本机优先的开源版本**。仓库提供本地运行的网页应用、可选自建账号服务和 iOS 工程，不提供已签名的通用 iPhone 安装包。

0.34.3 修复阅读器底部布局：工具栏展开时正文自动让出空间，收起后恢复阅读面积；保留文字位置与阅读进度，并修正原生阅读页可能出现的底部空带。更新已有 iPhone 安装时，请保持原 Bundle Identifier 和签名团队，先备份再覆盖安装，不要卸载旧 App。

目前采用两种使用方式：**自己运行源码**，或**用 Xcode 安装到自己的 iPhone**。官方云端试用已暂停，无需注册 Vercel、Render 或 Neon 账号。主分支恢复到云端改造前的 0.34.0 基础，保留影视功能停用和既有数据兼容处理；云端实验代码保存在 [archive/cloud-v0.36.8-20261206](https://github.com/Olivia0312/barden/tree/archive/cloud-v0.36.8-20261206)，供以后参考。

## 可以做什么

- **布置书房**：拖动家具、调整视角并锁定，切换灯光、窗外景色和个人场景，陪伴小猫走动与休息。
- **设计书架**：切换书脊与封面展示，移动书本和摆件，为相框换上自己的照片。
- **阅读与记录**：登录自己的 zlibrary，直连图书资源，或导入 TXT / 未加密 EPUB，目录、阅读进度、主题、笔记、随想、阅读时长和日历。
- **听音乐**：环境音，以及可选的网易云音乐个人账号连接；支持顺序、随机和单曲循环。
- **保存书房**：本机存储、手动备份与恢复；也可以运行自己的账号服务，在不同设备登录同一个账号。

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

可选音乐包存在上游依赖的已知审计告警，范围与限制记录在 [第三方依赖说明](THIRD_PARTY_NOTICES.md#known-dependency-issue-2026-12-04)。

在线书源同样是可选的第三方集成，不是 Barden 的内置图书目录。没有第三方账号也可以使用本地导入和阅读。只导入、下载或播放自己有权使用的内容；仓库不包含电子书、音乐文件或任何人的登录凭证。

影视入口暂时停用。已有房间中的电视和片单数据会保留，电视仅作为装饰，不会打开播放器。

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

网易云扫码登录时，切回 App 后会继续检查登录状态。短暂断网后可点「重试连接」继续本次登录；二维码过期后才需要重新生成。第三方平台的安全限制不会自动反复重试。

**升级前先从 App 导出书房备份；使用同一 Team 和 Bundle Identifier 覆盖安装，避免卸载或更换应用身份。**

## 数据在哪里

| 使用方式 | 保存位置 | 跨设备 |
| --- | --- | --- |
| 本机书房 | 浏览器 / App 的 IndexedDB | 手动导出、导入备份 |
| 自建账号服务 | `server/.data/accounts.sqlite3` | 登录同一个自建服务的账号 |
| 第三方连接 | 网页服务会话或本机原生存储 | 可能需要分别登录 |

本机模式与账号模式的数据分开。登录不会自动把本机藏书上传；需要时在账号页面选择「从本机书房导入」。备份文件可能包含图书、笔记和照片，请自己妥善保存。

## 自建服务

GitHub 负责分发源码。**GitHub Pages 不能运行本项目的 Python / Node 后端**，完整账号同步和网页第三方连接需要你自己的服务器。

最小的单机部署沿用 `npm start`，在它前面配置 HTTPS 反向代理。复制 `.env.example` 为 `.env`，将 `BARDEN_PUBLIC_ORIGIN` 设置为实际的 HTTPS 站点 origin。反向代理需要保留 Host，转发到本机 `127.0.0.1:4180`；不要把 4174 音乐端口直接暴露到公网。

当前账号服务支持用户数据隔离、登录、同步和冲突检测，**尚无邮箱验证、密码找回、后台管理和完整的公网运营设施**。适合个人自建和小范围技术试用，不应直接作为面向陌生用户的公共服务。同步书房大小目前上限为 64 MB。

备份数据库时先停止服务，复制整个 `server/.data/`，或使用 SQLite 在线备份机制。数据库、`.env`、照片、登录会话和手机备份都不应提交到 GitHub。

## 开发与验证

技术栈：原生 JavaScript / CSS、Three.js、Capacitor + Swift、Python / SQLite，以及独立的 Node 音乐适配服务。

```sh
npm run check          # JavaScript 语法检查
npm run setup:music    # 音乐适配器测试需要其依赖
npm test              # Node 单元测试
npm run test:python   # 后端、书源和账号测试，使用隔离的测试数据
npm run build:native  # 生成 dist-native/，不进行签名安装
npx playwright install chromium
npm run test:smoke    # 开书动效、书架封面与摆件的独立浏览器回归
npm run test:music-login # 扫码切换 App、断网恢复、重试上限与二维码过期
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

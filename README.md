# 简校园 Simple University

精简版「PU 口袋校园」跨端客户端（React Native / Expo，支持 Web、Android 与 iOS），去除广告与冗余入口，保留校园活动参与、活动管理与学分查询等核心功能。

- 在线体验（GitHub Pages）：<https://xiguac.github.io/simpleuniversity/>
- 安装包下载（GitHub Releases）：<https://github.com/xiguac/simpleuniversity/releases>
- 开源仓库：<https://github.com/xiguac/simpleuniversity>

## 核心功能

| 模块 | 说明 |
| --- | --- |
| 登录与多账号 | 选择学校并输入学号密码登录；支持保存多个账号一键切换与静默续期，凭据在移动端通过系统安全存储（iOS Keychain / Android Keystore）保存 |
| 发现活动 | 活动列表、关键词搜索（活动 / 部落）、活动详情、报名与取消报名，首页列表支持本地缓存优先渲染 |
| 活动管理中心 | 仅对具备 `createActivity` 权限的账号开放；支持发起活动（封面/分类/组织/部落/审核人/附件/时间选择）、修改活动时间、成员列表与报名审核、申请完结与完结记录查看 |
| 学分与认定 | 实践学分、诚信度、劳育成绩查询，学分明细与学分认定申请进度查看 |
| 部落与我的活动 | 我的部落列表、部落详情与部落活动、已参与活动记录 |
| 身份码与签到 | 10 秒自动刷新的加密身份二维码（进入自动调亮、离开恢复），以及活动签到/签退（扫码与相册识别） |
| 性能与更新 | 全局 URL 哈希媒体缓存、次级页面按需分包、应用内自动检查 GitHub Release 新版本 |

## 跨端体验

- **三端视觉统一**：以 Web 端为基准统一卡片、间距、弹窗宽度与响应式布局，禁用横向滚动与页面误缩放。
- **原生导航动效**：使用 `@react-navigation/native-stack` 原生栈切换，列表滚动与转场互不阻塞。
- **首屏优化**：按需导入 `Ionicons` 图标字体，次级页面采用 `React.lazy` 分包加载。

## 目录结构

```text
App.js                               # 导航栈、底部 Tab、懒加载路由与全局配置
src/api/puApi.js                     # 基础活动与部落接口
src/api/puExtra.js                   # 学分、附件上传与扩展接口
src/api/puManage.js                  # 活动管理、成员审核、权限校验与完结接口
src/context/AuthContext.js           # 登录态、多账号切换与 401 静默续期
src/context/ActivityOverlayContext.js# 活动详情浮层与路由桥接
src/components/                      # 账号切换、图片缓存、日期/搜索选择器、更新检查等组件
src/screens/                         # 登录、活动、活动管理、发起活动、成员审核、学分、身份码、我的
src/utils/accountStore.js            # 多账号本地存储与凭据管理
src/utils/mediaCache.js              # 全局媒体 URL 哈希缓存
.github/workflows/                   # 手动触发的 Android APK / iOS IPA / GitHub Pages 构建流水线
```

## 本地运行与构建

```bash
# 安装依赖
npm install

# 本地开发（Expo）
npx expo start

# 导出 Web 静态产物
npx expo export --platform web --output-dir dist-web

# 本地构建 Android Release APK
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
```

## GitHub Actions 手动发布

仓库内的构建流水线均配置为手动触发（`workflow_dispatch`）：

- **Android APK**（`.github/workflows/android-apk.yml`）：默认构建未签名 APK；勾选 `sign_release` 并经维护者在受保护的 `release` 环境中审批后使用正式证书签名，填写 `release_tag`（如 `v1.0.3`）时自动发布至 GitHub Release。
- **iOS IPA**（`.github/workflows/ios-build.yml`）：构建未签名 `.ipa` 供自签安装；填写 `release_tag` 时自动上传至对应 GitHub Release。
- **Web 版**（`.github/workflows/web-pages.yml`）：导出静态网页并部署至 GitHub Pages。

## 技术栈

Expo · React Native · React Native Web · React 19 · React Navigation v7 · expo-secure-store · expo-brightness · react-native-qrcode-svg · crypto-js

## 免责声明

本项目仅用于个人学习与校园活动信息查询，报名、签到与学分认定等操作请以官方渠道为准；所有账号凭据仅保存在用户设备本地，项目不包含任何数据收集或统计上报代码。

## 开源协议

本项目采用 [CC BY-NC-SA 4.0（知识共享 署名-非商业性使用-相同方式共享 4.0 国际许可协议）](./LICENSE)：

- **署名（BY）**：任何二次开发或分发必须注明原项目「简校园 Simple University」、原作者 `xiguac` 及仓库地址 `https://github.com/xiguac/simpleuniversity`，并说明所作修改；
- **非商业性使用（NC）**：禁止将本项目及衍生作品用于任何商业用途；
- **相同方式共享（SA）**：基于本项目修改或二次开发后公开发布的作品，须继续采用相同的许可协议。

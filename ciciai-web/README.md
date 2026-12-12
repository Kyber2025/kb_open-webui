# CICIAI 官网与网关控制台

基于现站前端 4e87b9ea8 的本地独立版本。运行 `npm run demo -- --port 5198` 后，在本机打开 http://127.0.0.1:5198/。示例服务将账号、会话和操作数据保存在进程内存，重新启动会重置。

| 本地演示账号 | 演示密码 | 头像菜单入口 |
| --- | --- | --- |
| user@example.test | CiciDemo-User | My subscription、Subscription usage |
| partner@example.test | CiciDemo-Partner | My subscription、Reseller management |
| admin@example.test | CiciDemo-Admin | My subscription、Admin panel |

正式前端用 `npm run build` 构建为 dist，登录、订阅、接入资料和管理请求沿用现有同源 API。菜单按登录账户的服务端角色和代理资格显示。客户端网关配置及下载包沿用 Kividas 地址。

## 域名切换

生产 Nginx 使用 deploy/ciciai.server.conf。将 dist 发布到 /srv/ciciai/current 指向的版本目录，仅发布网页文件，排除 gateway/。生产下载由同源网关资源 API 鉴权，演示账号只用于本机预览。

用户批准上线、ciciai.ai 的 HTTPS 入口及同源后台就绪后，将 deploy/legacy-redirect.map.conf 引入原 Nginx 的 http 区块，将 deploy/legacy-redirect.server.conf 分别引入 chat.kividas.com 和 proxy.kividas.com 的 server 区块。chat 的管理、订阅、代理及邀请入口临时跳转到新域名，旧聊天与 SSH 页面跳至新首页。proxy 上的 /i/短码，以及带 invite 参数的首页和 /auth 注册入口，携原邀请码临时跳转到新域名。既有 API、资源与 OAuth 路径继续走原处理逻辑。新域名需使用原账号重新登录。

本地回归测试使用 `npm test`。接入资料及安装资源由已有鉴权接口提供。

## 官网入口

- `/`：AI 平台宣传首页，提供推荐的网关模式和 Mac mini 服务入口。
- `/gateway-mode`：原网关配置、下载、用量和接入指南。`/gateway/` 仍保留给下载路径。
- `/mac-mini`：Apple 产品图库、芯片机型和三种服务方案；选齐机型与方案后展示对应组合的价格状态，当前均为价格待定。`model` 与 `plan` 查询参数保留选择。

以上页面无需登录浏览；账号、订阅、管理员及代理商功能沿用现有权限。发布时需包含 `ai-orbit-hero-light.webp` 与 `images/mac-mini/` 产品图片（图片目录与页面路由分开，避免 Nginx 将页面识别为目录）。

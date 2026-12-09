# Screenlife AI Director

从 `/studio` 打开导演台，使用群聊编排 JSONL 剧本、管理项目素材并预览舞台。剧本结构和本机 MP4 导出见 [剧本工程说明](public/stories/README.md)。

## 部署导演台

生产镜像提供前端页面和同源的导演 API。模型设置、流式群聊、搜索和生图由 API 处理。仅上传 `dist/` 的静态部署可以打开模拟桌面、编辑 JSONL 和预览舞台。

### Coolify

1. 打开从 GitHub 部署的应用，选择 `main` 分支。将 **Build Pack** 设为 **Docker Compose**，**Base Directory** 设为 `/`，**Docker Compose Location** 设为 `/docker-compose.coolify.yml`。保持 **Raw mode** 关闭。
2. 在 **Domains** 将原有的 HTTPS 域名分配给 `screenlife-ai-director` 服务，内部端口选 `80`，让该域名接收整个站点的请求。
3. 在 **Environment Variables** 添加 `DIRECTOR_STUDIO_PASSWORD`，设为仅运行时可用。可以运行 `openssl rand -hex 24` 生成密码。
4. 保存并 Deploy。打开原域名下的 `/studio`，用用户名 `studio` 和上一步设置的密码登录，然后到「模型」添加供应商。

Compose 从仓库的 `Dockerfile` 构建，在 `/healthz` 检查容器状态，并通过命名卷保存模型与工具配置。继续使用原域名可以访问当前浏览器已保存的项目和对话。若已有服务端配置卷，重部署前确认它仍挂载到 `/home/node/.config/screenlife-ai-director`。

### Docker Compose

1. 在部署目录的 `.env` 中设置 `DIRECTOR_STUDIO_PASSWORD`。可以运行 `openssl rand -hex 24` 生成密码。更新 Compose 文件以保留模型和工具配置所需的持久卷。
2. 拉取已发布的新版镜像并重建容器。

   ```sh
   docker compose pull
   docker compose up -d
   ```

3. 通过站点的 HTTPS 地址打开 `/studio`，在浏览器登录框输入用户名 `studio` 和上一步设置的密码。默认外部端口为 8080。
4. 从左侧「模型」添加供应商、API Key 和模型。使用搜索或生图时，在「工具」配置服务，然后在「模型 → 角色配置」中授权。

如需直接部署当前源码，可以在同一目录构建本地镜像，再用新版 Compose 启动。

```sh
docker build -t ghcr.io/royians/screenlife-ai-director:latest .
docker compose up -d --pull never
```

如果站点前有反向代理，请把整个站点转发给应用。保留浏览器访问的 `Host`，在 HTTPS 入口设置 `X-Forwarded-Proto: https`。如果代理会改写 `Host`，可在 `.env` 设置 `DIRECTOR_PUBLIC_ORIGIN` 为完整的浏览器地址，例如 `https://director.example.com`。确保 `/api/director/` 不走静态回退或响应缓冲，允许聊天流式返回。

项目、对话、技能和素材保存在当前浏览器。部署后的模型和工具配置及其密钥保存在服务端的 `director-config` 持久卷。一个服务实例共用一套配置，适用于自用或可信协作者。未设置导演台密码时，公开桌面和本地剧本功能可访问，模型和工具 API 返回未启用提示。

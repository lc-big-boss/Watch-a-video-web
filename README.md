# LumaReel 观众 H5

本仓库负责观众首页、刷剧、字幕、购买和个人中心。页面在 `site/`，浏览器直接加载 HTML、CSS 和 JavaScript。

本仓库附有当前页面使用的[观众端接入手册](docs/FRONTEND_AGENT.md)和 [OpenAPI 接口文档](docs/frontend.openapi.json)。联调其他后端版本时，可从该站点的 `/docs/FRONTEND_AGENT.md` 和 `/docs/frontend.openapi.json` 获取对应版本。

语言菜单的国旗图片来自 [Flagpedia](https://flagpedia.net/download/api)，随站点静态资源提供。

## 独立预览

在本目录使用 Python 3.11 或更高版本运行以下命令。

```sh
python -m pip install -r requirements.txt
python web.py
```

默认页面地址为 `http://127.0.0.1:8781/`，可通过 `HOST` 和 `PORT` 修改。单独预览提供页面与静态资源。片库、个人数据和下单需要同源的业务 API。联调时将本仓库与 `server-api`、`backoffice-web` 放在同一父目录，在后端仓库运行 `python run_site.py`。线上由网关把 `/api/`、`/h5/` 和 `/media/` 转给业务服务。

## 验证

```sh
node --test tests/test_viewer_catalog.cjs
npm ci
npx playwright install chromium
npm run test:browser
```

浏览器测试提供桌面和手机尺寸的接口样例。Windows 默认使用 Edge，可通过 `PLAYWRIGHT_CHANNEL` 选择本机安装的浏览器。仓库根目录的 Dockerfile 可单独构建。

# LumaReel 观众 H5

本仓库负责观众首页、刷剧、字幕、购买和个人中心。页面在 `site/`，浏览器直接加载 HTML、CSS 和 JavaScript。

联调时从同域的 `/docs/FRONTEND_AGENT.md` 查看页面流程，从 `/docs/frontend.openapi.json` 查看请求字段和返回值。源码在相邻的 [H5 接入手册](../server-api/docs/FRONTEND_AGENT.md) 和 [观众端 OpenAPI](../server-api/docs/frontend.openapi.json)。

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

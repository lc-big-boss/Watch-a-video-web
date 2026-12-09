# 用现有后端重做观众前端

这份手册给接手新前端的 Agent。可以换页面布局、组件、路由和框架。实现观众端所需的数据都来自 HTTP 接口，无需读旧版 UI 源码。业务标识用本站剧目 `id` 和实际分集 `number`。服务端决定价格、付款状态、观看权限和积分，前端负责把这些状态变成可以操作的页面。

## 给接手 Agent 的任务消息

把下方的地址和界面要求替换成这次的值，连同本手册直接交给 Agent。

> 后端地址是 `<可访问的演示站地址>`。为它制作一套新的观众前端，界面按 `<设计稿、参考站或风格要求>`。先读取本手册和同目录的 `frontend.openapi.json`。从公共片单取真实剧目，跑通首页选分类、切换语言、进入剧目、试看、遇到锁定集及返回原列表。按后端开启的付费方式完成购买流程，并在模拟环境验证购买前后及两个游客之间的权益。提交可运行的前端，附启动方式、已通过的场景和仍需实测的项目。

## 从这里开始

1. 确定后端地址。在这台开发电脑上，当前原型是 `http://127.0.0.1:8794`。从三个相邻仓库用 `python run_site.py` 启动的默认实例是 `http://127.0.0.1:8777`。另一台电脑、手机或云端 Agent 需要能从其所在网络访问的演示地址。那些设备上的 `127.0.0.1` 指向设备自己。
2. 在所选地址打开 `/api/health`，确认返回 `{"ok":true}`，再读 `/api/catalog/summaries` 获取当前可用的剧目和分类。打开同站的 `/docs/frontend.openapi.json` 核对字段，然后照下方流程实现并验收页面。[前端 OpenAPI 契约](frontend.openapi.json)
3. 有后端源码时，在业务 API 仓库根目录运行 `.venv\Scripts\python.exe tests/frontend_contract_smoke.py`，Linux 使用 `python tests/frontend_contract_smoke.py`。脚本通过 `TEST_MYSQL_DSN` 或本机的 `var/mysql/test-dsn` 连接专用 MySQL 测试库，在临时数据库中建立两个游客、验证购买和权益，退出后清理。只有站点地址时，可以从该站点的 `/tests/frontend_contract_smoke.py` 下载样例。用 `--base-url` 测已有本机演示站会留下模拟订单，该参数只接受回环地址。

## 请求、游客身份与页面状态

让浏览器在同一来源访问网页和 API，即协议、域名、端口都相同。前端使用相对路径 `/api/…`。网页单独部署时，由网页域名的网关把 `/api/`、`/media/cos/` 转发给后端，并提供片库中以 `/assets/` 开头的封面及字幕。这样可以在同一个公开地址下更换 UI，已有游客在原浏览器仍能查询权益。

每个正式应用实例配置一个 `PUBLIC_BASE_URL`。后端会核对请求的主机名，主机名不符返回 400 `host_mismatch`。浏览器提交订单等写操作时，来源地址（`Origin`）须与配置的协议、域名和端口匹配，跨站写入返回 403 `origin_mismatch`。Stripe 也用该配置生成回跳地址。要同时在多个域名提供独立前端，每个域名都要对齐网关、后端公开地址和支付回跳。独立域名各自建立游客身份，跨站恢复购买还需要统一账号或权益找回机制。

公共首页摘要可以无 Cookie 读取。第一次需要个人身份时，先等待一个私有请求完成，例如 `GET /api/viewer/access`，再并行加载钱包、互动等个性化数据。服务端会建立游客 Cookie。若在全新浏览器里同时发出多个首次私有请求，它们可能各自生成游客身份。Cookie 由浏览器保管。

### 观众账号

| 方法和路径 | 请求与响应 |
| --- | --- |
| `GET /api/viewer/account` | 游客返回 `{"email":null}`，已登录返回当前邮箱。 |
| `POST /api/viewer/account/register` | JSON 提交 `email`、`password`，密码 8～128 个字符。成功返回 201 和邮箱，当前游客的订单、金币和权益归入新账号。 |
| `POST /api/viewer/account/login` | JSON 提交 `email`、`password`。成功返回 200 和邮箱，浏览器自动接收账号 Cookie；凭据错误返回 401。 |
| `POST /api/viewer/account/logout` | 提交空对象 `{}`，成功返回 200 和 `{"email":null}`。 |

登录已有账号后显示该账号的数据。切换或退出账号后，重新读取钱包、权益和当前剧集详情。H5 结账时发送 `require_account: true`，会话过期返回 401 `viewer_account_required`。注册和登录尝试过于频繁返回 429。

下面这段请求封装可直接用于同源网页。媒体播放另走浏览器播放器。

~~~js
async function api(path, { body, signal } = {}) {
  const publicList = path === '/api/catalog/summaries'
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: publicList ? 'omit' : 'same-origin',
    cache: publicList ? 'default' : 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw Object.assign(new Error(data.error || '请求暂时失败'), {
      status: response.status, code: data.code,
    })
  }
  return data
}
~~~

| 状态放在哪里 | 具体内容 | 更新时机 |
| --- | --- | --- |
| 公共片单 | 首页摘要、分类字典、卡片元数据。该接口返回 ETag，浏览器可在下次请求验证缓存。 | 正常进入首页时加载。运营更新后，以重新验证后的响应为准。 |
| 当前游客的内存 | 权益索引、单剧详情、订单、钱包、个人点赞。私有响应带 `private, no-store`。 | 支付、兑换、签到或切换游客后刷新受影响的数据。详情请求按当前剧目关联，切剧时取消旧请求或丢弃迟到的结果。 |
| 前端的本机存储 | 界面语言、字幕偏好、追剧列表、续看集号和播放秒数。可给新 UI 使用独立的存储键。 | 用户操作时写入。当前后端没有追剧、跨设备同步及读取上次播放时间的接口。 |
| 当前标签页 | 回到哪个剧和集、支付回跳前的位置、同一次充值或送礼的请求编号。 | 新购买意图创建新编号，网络错误重试保留原编号。订单金额和已购记录以服务端答复为准。 |

## 首次打开到付款后的完整流程

| 用户动作 | 接口与读取顺序 | 页面应当显示什么 |
| --- | --- | --- |
| 1. 打开首页 | `GET /api/catalog/summaries`。顶层有 `shows`、`categories`、`payment_mode`、`episode_purchase_enabled` 等。 | 用摘要的 `poster`、标题和 `episode_count` 渲染卡片。`preview_number` 指向可试看的站内视频，可能为 null。首次进入可同时获取公共摘要和一个私有身份请求。 |
| 2. 选择分类或搜索 | 在摘要中建立分类索引。按所选分类 ID 匹配每部剧的 `category_ids`。搜索可匹配 `title`、`title_zh`、`original_title` 和 `tags`。 | “全部”可以由页面自行提供，同一部剧可出现在多个分类。筛选结果为空时保留返回全部的入口。无需为每张卡请求详情。 |
| 3. 打开某部剧 | `GET /api/catalog/shows/{show_id}`，响应包在 `{ "show": … }` 内。路径参数用 `encodeURIComponent(show.id)`。 | 从 `show.episodes` 构建选集，按真实集号跳转，允许缺号。展示价格时使用 `currency`、`price_cents`、`episode_price_cents` 和 `price_points`。 |
| 4. 试看或选集 | 从当前游客的单剧详情选择集，再按下节的 `kind`、`locked`、`url` 处理。 | 封面优先使用 `episode.poster`，缺失时使用 `show.poster` 或 `backdrop`。免费集可播放，即使 `unlocked` 为 false。 |
| 5. 点开本站收费集 | 当前 H5 按详情中的金币价展示单集、整剧解锁，调用 `POST /api/wallet/unlock`。另有会员入口。充值和买会员会创建 `POST /api/orders` 订单。 | 新前端若另做现金购剧，可按 `local_unlock_available` 判断本站能否交付。单集现金订单仅在演示模式且 `episode_purchase_enabled` 为真时可用。 |
| 6. 支付并回站 | 模拟模式确认后调用 `POST /api/demo/pay`。Stripe 模式进入返回的 `checkout_url`。两种模式都可以调用 `GET /api/orders/{id}` 查证状态。 | `pending` 显示等待或继续支付，`paid` 进入重读流程，`cancelled` 允许重选商品。 |
| 7. 刷新权益并恢复播放 | 读 `GET /api/viewer/access`、当前剧的私有详情。涉及积分时再读钱包。 | 整剧 ID 在 `access.unlocked`，单集号在 `access.episodes[showId]`。播放仍使用新详情里的地址。另一个游客看到自己的锁定状态。 |

如果已有广告或分享链接使用 `/h5/pages/video/play?id=…&ep=…`，保留这条路径到后端的转发。后端把来源编号映射到本站剧目，再跳转到 `/?show=<本站ID>&ep=<集号>`。新首页读取这些参数，找不到剧集时显示可返回片库的状态。

### 分类和三种语言

`summaries.categories` 的一个实际条目是 `{"id":"family","labels":{"en":"Family","zh-CN":"家庭","es":"Familia"}}`。把选中的 ID 放在路由或本地状态里，显示名从 `labels` 里读取，切换语言可立即更新分类名称，同一筛选条件继续生效。剧目可属于多个分类，也可返回空的 `category_ids`。分类、标签原文、剧名是不同字段，片库没有提供的译名按前端的回退规则展示。

运营可以随时新增分类或修改三种语言的名称。每次更新摘要时按返回的分类列表生成菜单，包括首次见到的 ID。改名后沿用原 ID，已有筛选和剧目归属继续有效。

片名也可以复用已有翻译。在中文界面优先显示 `show.title_zh`，缺失或为空时显示 `show.title`。当前片单没有独立的西语片名字段，英文和西语界面均可显示 `show.title`。跳转、购买和继续观看始终使用同一个 `show.id`。

~~~js
const visible = categoryId
  ? summaries.shows.filter(show => show.category_ids.includes(categoryId))
  : summaries.shows
const displayName = category.labels[uiLanguage] ?? category.labels.en ?? category.id
~~~

点击国旗可选 EN（英语）、ES（西班牙语）或 ID（印尼语）。简体中文暂时隐藏。刷新和下次访问会沿用仍可选的手动设置，否则按浏览器首选语言匹配，均未命中时显示英语。菜单、提示和支付文案由各套 UI 提供，服务端错误可按 `code` 映射。字幕使用独立设置。

### 播放、封面和字幕

| 当前分集 | 播放器操作 |
| --- | --- |
| `video`、`locked=false`、`url` 有值 | 把接口给出的地址交给 `<video playsinline>`，保留路径和全部签名参数。URL 可能是站内路径、供应商完整地址，或 `/api/playback/cos/…`。后者由服务器按本次 Cookie 验权，再跳到有期限的 COS 地址。刷新鉴权时重取详情并使用站内入口。 |
| `video`、`locked=true` | 保留集名和封面，显示付费面板。`url` 为 null，字幕列表为空。上一次在其他游客会话里获取的地址不可作为该游客的播放凭据。 |
| `external`、`source_locked` | 显示「暂时无法播放」。首页和片库可打开剧集详情，推荐页只展示可在站内播放的分集。 |

观众端的片源播放留在本站。接口可保留原站网页地址供来源记录，观众页面不把它显示为跳转链接。站内播放器可从外部 CDN 请求视频，媒体请求的重定向由播放器处理。播放失败时点「重试」，页面重新获取当前集的地址和权限，能播时尝试恢复进度。

字幕字段是 `subtitles: [{lang,label,url}]` 与 `default_subtitle_lang`。自动模式选后端给出的可用轨道。手选与关闭由前端记录。文件支持 UTF-8 WebVTT 或 SRT，网页播放器可把 SRT 转成 WebVTT 后交给字幕轨。换集时移除上一集轨道并释放临时资源。正式 HTTPS 页面上的外部字幕源需允许浏览器跨域读取。外部媒体的带宽、来源授权、可用性与页面能否取得 JSON 是两项独立的检查。

### 下单、回跳与重试

下方例子中的剧目 ID 和集号应来自当前私有详情。金额单位为分，例如 USD `499` 显示为 $4.99。前端不提交金额。

~~~js
const orderResult = await api('/api/orders', {
  body: { type: 'show', show_id: show.id, episode_number: episode.number },
})
const { order, payment_mode, checkout_url } = orderResult
// 单集模拟购买换成 type: 'episode'，同样传本站剧目与集号。
// 整剧请求可省略 episode_number。若传，后端会校验该集可在本站付费。
~~~

- 模拟模式下，待付订单需要用户确认后发送 `POST /api/demo/pay`，请求体是 `{"order_id":"刚取得的 order.id"}`。返回 `order.status="paid"` 后重新取私有详情。已付订单直接恢复权益。
- Stripe 模式下，将当前标签跳到后端此次返回的 `checkout_url`。收银台完成后回到站点根路径 `/?order=<id>`，用户取消回到 `/?order=<id>&cancelled=1`。新站的根路由要处理这两种地址。回跳参数表达用户操作，到账以同一游客查到的 `order.status` 为准。支付平台的签名通知由后端接收。
- 网络超时，可先通过订单 ID 查询，或用相同剧目和购买范围恢复待付订单。对 `pending` 使用有限次数、逐渐放慢的轮询，超时后保留“刷新订单”入口。切到后台或离开页面时停止轮询。同一游客已买过相同项目时，创建响应也可能直接带回已付订单。
- 处理 `paid` 时丢弃原有锁定详情，再读取权益和单剧。模拟单集只影响那一集，整剧覆盖可交付的本站分集。充值影响钱包余额。个人订单列表从 `GET /api/orders` 获取最近 100 笔。
- 会员页从 `GET /api/membership` 读可购买的套餐和当前到期时间。登录后传 `{"membership_plan_id":"week","request_id":"一次购买的随机UUID"}` 创建订单。确认付款后刷新会员状态和私有剧目详情。若详情带 `membership_expires_at`，缓存最多保留到该时间。已购单集或整部从 `GET /api/viewer/access` 独立读取。
- 当前观众 H5 默认启用 Meta 广告效果衡量，推广落地页自动记录有效来源，页脚、设置和结账页均无广告衡量开关。曾在浏览器保存关闭状态的会话继续按关闭处理。启用时，落地页向 `POST /api/promotion/touch` 发送 `{"consent":true,"stage":"visit","link":"<落地推广码>"}`，可附 `attribution`。随后按实际动作上报 `watch`、`paywall`、`checkout`。下单携带 `promotion_tracked:true`、当前 `consent`、`attribution` 和 `source_url`。服务端按最近有效点击确定归属，公共摘要的 `click_days` 给出有效天数。浏览器只有在 `meta_mode=live` 且配置了像素编号时才会加载 Meta Pixel（浏览器广告事件脚本）。已付订单的 `pixel_enabled` 和 `event_id` 用于两路购买回传去重。

## 观看心跳、互动和钱包

观看心跳指播放时向后端提交当前视频秒数，用来累计观看任务。只为前台可见、正在播放的当前一集发送，例如播放开始发一次，之后约每 4 秒一次，同一时刻保留一个在途请求。

~~~js
const stream = crypto.randomUUID() // 这一段连续播放复用同一个值
const pulse = await api('/api/viewing/pulse', {
  body: { show_id: show.id, episode: episode.number, stream, position: video.currentTime },
})
~~~

首次心跳建立起点。服务器按同一游客或账号、UTC 日期和分集累计有效播放。同一段内有效样本间隔为 2 至 12 秒。跳转进度条、切集、暂停或页面进入后台后停止当前一段，下次开始时换一个 `stream`。累计满 10 秒响应 `{credited:true, day:"…"}`，当天该集的任务采样即可停止。播放器的本机续看位置需要前端另外保存。

| 页面功能 | 调用方式 | 刷新或重试规则 |
| --- | --- | --- |
| 点赞和评论 | `GET /api/shows/{id}/engagement`。同一前缀下 `POST /like` 传 `{liked:true}`，`POST /comments` 传 `{text,request_id}`。 | 响应包含当前游客是否点赞、两项计数和最新 30 条评论。一次评论用一个随机编号，重复提交复用，限制 1–280 字符。 |
| 钱包与奖励 | `GET /api/wallet` 返回余额、明细、充值档、签到与任务。签到 `POST /api/wallet/checkin`，领取 `POST /api/wallet/tasks/{task_id}/claim`，均发送 `{}`。 | 取响应里的 `wallet` 覆盖页面。按服务端 `calendar_today`、`claimable`、`claimed` 渲染，签到按 UTC 日期。 |
| 金币买集或整剧 | 登录后向 `POST /api/wallet/unlock` 提交 `show_id`、`scope`（`episode` 或 `show`）、展示给观众的 `expected_points`；单集附 `episode_number`。 | 单集价读 `episode_price_points`，整剧价读 `price_points`。返回 `price_changed` 时刷新并再次确认。单买不抵扣整剧。余额不足可先充值，再返回原集确认。 |
| 旧版积分兑换整剧 | `POST /api/wallet/unlock` 传 `{show_id}`，也可带购买发起集 `episode_number`。 | 响应有 `wallet`、`charged_points`、`unlocked`，成功后重取该剧详情。 |
| 充值或送礼 | 充值使用 `POST /api/orders`，传 `{type:"topup",package_id,request_id}`，选 `packages[].available` 为真的档位。送礼用 `POST /api/wallet/gifts` 传 `{show_id,points,request_id}`。 | 一次意图复用同一个请求编号，充值付款按相同的订单流程处理。送礼成功只更新钱包，观看权限由购剧和兑换决定。 |

## 错误与验收

JSON 错误通常有 `code` 和 `error`。媒体地址可能返回跳转、视频字节或供应商错误页，交由播放器处理。接口失败时保留用户所在页面及选择。

| 现象 | 界面怎样处理 |
| --- | --- |
| 详情或订单返回 404 `not_found` | 显示剧集已不可用或本浏览器查不到订单。跨游客查询订单也会得到 404。 |
| 403 `episode_locked`，或 409 `already_unlocked`、`already_free` | 重取私有详情和权益，按最新状态显示播放或购买选项。 |
| 409 `source_access_required`、`episode_demo_only`、`episode_not_for_sale`、`demo_content` | 刷新详情和本集可用操作。源站限定集显示「暂时无法播放」。当前模式未提供单集购买时，可展示符合条件的整剧商品。 |
| 409 `insufficient_points`、`checkout_pending`、`topup_disabled` | 分别提示积分不足、已有待付收银台或未开放充值。重新查询钱包、订单后提供可用入口。 |
| 429 `rate_limited`、502/503、断网 | 显示可恢复状态。评论限频稍后再试，交易先查原订单，充值、评论和送礼重试沿用原编号。 |

交付新 UI 时，用两个真正独立的浏览器会话验收。两个普通标签页通常共享 Cookie。

1. 在首页选择一个有内容的分类，记录其 ID 和剧目 ID 集合。中文、英文、西语来回切换，分类名随语言变，筛选出的 ID 集合相同。进剧、切集再返回，原分类仍选中。刷新后仍用手动选择的语言。另用空分类验收空提示和「全部」入口；演示库没有空分类时可用本地测试数据。
2. 用本地测试数据各准备一部有、无中文名的剧。中文界面的卡片、搜索结果、播放器和选集应显示同一个片名，缺译名时回退 `title`。用原名仍可搜到已有中文名的剧。无封面、无字幕或集号不连续时，卡片和选集仍能打开。
3. 用一部同时有免费集和收费集的本站短剧，给分集设置易于辨认的封面。免费集显示播放入口，收费集隐藏地址。切集时封面和字幕跟随，前一集的过期响应不会把播放器换回去。
4. 游客 A 在 demo 模式下完成购买，再刷新或重开同一浏览器，付款和权限仍可查询。游客 B 仍看不到该收费地址，也无法查询 A 的订单。整剧与单集分别验证作用范围。
5. 同一站点根路由能接受 Stripe 的两种回跳，等待中的订单可刷新。真实 Stripe 测试收银台、签名通知和实际视频播放需要在对应测试环境分别验收。拿到源码后，部署步骤见业务 API 仓库根目录的 `README.md`。
6. 实际播放免费集时，后台或暂停状态停止持续采样，累计有效播放达标后停止当日该集心跳。中断一次评论、充值或送礼后重试，同一次意图只计一次。接口脚本验证数据与隔离，手机上再核对起播、拖动、字幕和付费返回。

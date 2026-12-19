# 当たり前カルタ（WORLD KARUTA）

异文化歌牌「当たり前カルタ」的网站。有授業モード、ロボット対戦和みんなで対戦（2〜6 人联机）三种模式，也可以制作自由札。

部署方式：**GitHub 网页上传文件 → Cloudflare Workers Builds 自动部署**。

- 全程不需要 Mac 终端，也不需要在本地安装 Node.js 或 Wrangler。
- 只使用 Cloudflare Workers **免费套餐**：Workers、SQLite 版 Durable Objects、WebSocket Hibernation API。
- 不使用任何付费 API、服务器、数据库或域名。

---

## 一、项目结构

```
atarimae-karuta/
├─ public/                 ← 网站本体（只有这个文件夹会被公开）
│   ├─ index.html
│   ├─ css/style.css
│   ├─ js/app.js, js/data.js
│   └─ img/
│       ├─ front/01〜46.webp   读札正面
│       ├─ back/01〜46.webp    读札背面（说明）
│       ├─ tori/01〜46.webp    取札
│       └─ tori-back.webp, free-*.webp（自由札模板）
├─ worker/
│   ├─ index.js            ← Worker 入口（API + Durable Object「KarutaRoom」）
│   └─ room-core.js        ← 联机房间的全部规则（抢牌判定、得分、进度、自由札）
├─ tests/                  ← 自动测试（不会被公开）
├─ .github/workflows/test.yml  ← GitHub 上传后自动跑测试
├─ wrangler.toml           ← Cloudflare 设置（Worker 名 karuta、静态资源、Durable Object）
├─ package.json
├─ .gitignore
└─ dev-server.mjs          ← 本地预览用（部署不需要）
```

---

## 二、第一次设置（只做一次）

### 1. 把文件上传到 GitHub

1. 打开 https://github.com 并登录。点右上角「＋」→「New repository」。
2. Repository name 填 `atarimae-karuta`。选 Public 或 Private 都可以（Private 也能免费部署）。**不要**勾选「Add a README」。点「Create repository」。
3. 在 Mac 上解压 `atarimae-karuta-github.zip`，里面有两个文件夹：`第1次上传` 和 `第2次上传`。
   - GitHub 网页一次最多上传 100 个文件，本项目共 159 个，所以分两次。
   - 第1次 67 个，第2次 92 个。
4. **先在访达里按 `Command + Shift + .`（句号）显示隐藏文件。** 这样才能看到 `.gitignore` 和 `.github` 这两个以点开头的项目。
5. **第1次上传：**
   1. 在新仓库页面点「**uploading an existing file**」（已有文件时点「Add file → Upload files」）。
   2. 打开 `第1次上传` 文件夹，选中里面的**全部内容**（`public`、`worker`、`tests`、`.github`、`wrangler.toml`、`package.json`、`.gitignore`、`dev-server.mjs`、`README.md`），一起拖进浏览器的上传区域。
      - 不要拖 `第1次上传` 这个文件夹本身。
      - 建议用 Chrome，拖文件夹时会保留里面的结构。
   3. 点「**Commit changes**」。
6. **第2次上传：**
   1. 在 GitHub 仓库里依次点 `public` → `img`，进入 `public/img` 这一页。
   2. 点「Add file → Upload files」，把 `第2次上传` 里的 `back` 和 `tori` 两个文件夹拖进去。
   3. 点「**Commit changes**」。
7. 检查：
   - 仓库首页第一层能看到 `public`、`worker`、`wrangler.toml` 等（不在其他文件夹里面）。
   - `public/img` 里有 `front`、`back`、`tori` 三个文件夹，各 46 张图。
   - 仓库上方「Actions」第一次可能显示红色，因为第1次上传时图片还不全。第2次上传后会重新测试，变成绿色 ✔ 就没问题。

> 如果你的仓库里已经有旧版本文件：旧的根目录 `index.html`、`css`、`js`、`img` 现在都移进了 `public/`。请在 GitHub 上删掉旧的那几项（打开文件夹 → 右上角「…」→ Delete directory），避免混淆。

### 2. 在 Cloudflare 连接 GitHub

1. 打开 https://dash.cloudflare.com 并登录（没有账号就免费注册，不需要绑卡）。
2. 左侧菜单「**Compute (Workers)**」→「**Workers & Pages**」→ 右上「**Create application**」→ 选择「**Import a repository**」（导入仓库）。
3. 点「Connect GitHub」，授权 Cloudflare 访问刚才的仓库（可以只授权 `atarimae-karuta` 这一个）。
4. 选择仓库 `atarimae-karuta`，填写设置：

| 设置项 | 填写内容 |
|---|---|
| Project name（Worker 名） | `karuta`（**必须**和 wrangler.toml 里的 name 一致） |
| Production branch（生产分支） | `main` |
| Root directory（根目录） | 留空（就是 `/`） |
| Build command（构建命令） | **留空** |
| Deploy command（部署命令） | `npx wrangler deploy` |
| Non-production branch deploy command | 保持默认即可（下一步会关掉非生产分支的构建） |
| Environment variables / Build variables（环境变量） | **不需要添加任何变量** |
| API token | 选择让 Cloudflare 自动创建（默认） |

5. 点「**Deploy**」（部署）。第一次大约需要 1〜3 分钟。
6. 完成后会显示网址：`https://karuta.oneyen.workers.dev`。

### 3. 建议的设置

- 打开该 Worker →「Settings」→「Build」→「Branch control」。把「Builds for non-production branches」**关掉**，只在 `main` 更新时部署，可以节省免费额度。
- 在同一个 Worker 的「Settings」→「Domains & Routes」里，确认 `workers.dev` 是 Enabled。

---

## 三、以后怎么更新网站

1. 让 AI 修改后，拿到新的文件。
2. 在 GitHub 仓库里进入对应的文件夹（例如 `public/js`），点「Add file → Upload files」，把新文件拖进去（同名文件会被覆盖）。
3. 点「Commit changes」。
4. Cloudflare 会自动开始部署，1〜3 分钟后网站自动更新。
   - 进度在 Cloudflare 的 Worker 页面 →「Deployments」查看。
   - 测试结果在 GitHub 仓库上方的「Actions」查看（绿色 ✔ = 测试全部通过）。

只改一个文件时，只上传那一个文件就可以。
如果 GitHub 的「Actions」显示红色 ✘，点进去可以看到哪一项测试失败。把那段文字发给 AI 即可。

---

## 四、免费套餐与费用说明

| 使用的功能 | 免费套餐 | 本网站的用法 |
|---|---|---|
| Workers | 每天 10 万次请求 | 只有 API 和联机会调用 Worker；页面和图片作为静态资源发送，不计入 Worker 次数 |
| 静态资源（Assets） | 免费 | `public/` 里的全部文件 |
| Durable Objects（SQLite 版） | 免费套餐可用 | 1 个房间 = 1 个 Durable Object |
| WebSocket Hibernation | 等待时不计费 | 没人操作时房间会休眠，有消息时自动醒来，状态从存储恢复 |
| Alarm | 免费套餐可用 | 用于 25 秒时间到、自动下一张、空房间清理 |

- 不需要绑定信用卡，不会自动开通付费服务。超过免费额度时，当天的请求会被拒绝，不会产生费用。
- 房间里没人以后，约 30 分钟内房间数据会被自动删除，不占存储空间。

---

## 五、联机是怎么实现的（参考）

- 每个房间码对应一个 Durable Object「KarutaRoom」。谁先抢到、得分、进度全部由服务器判定，再发给所有人，所以每个人看到的结果一致。
- 自由札：
  - 每位玩家的文字先发送，照片再一张一张单独发送。这是因为 Cloudflare 的 WebSocket 一条消息最大 1MB。
  - 相同假名的自由札，只使用先进入房间的那位玩家的牌。
  - 服务器为每个连接记录已发送的牌，同一张牌不会重复发送。断线重连的人和后来加入的人都会收到全部的牌。
- 房间状态和自由札（每张牌单独一个键，SQLite 单个值上限 2MB）保存在 Durable Object 的存储里。房间休眠或醒来后可以从断点继续。

---

## 六、本地预览（可选，部署不需要）

如果电脑里有 Node.js：`node dev-server.mjs` → 打开 http://localhost:8787（联机也能用）。
测试：`node tests/config-check.mjs` 和 `node tests/room-test.mjs`（不需要 npm install）。

## 七、英文版・中文版（右上角「English」「中文」）

- 打开网站**默认是日语**；只有点右上角「English」或「中文」才切换，选择会记在这台设备的浏览器里（再点「日本語」即可切回）。
- 相关文件：
  - `public/js/i18n-en.js`：网站界面的英文翻译（左边日语原文，右边英文；想改英文措辞只改右边）。
  - `public/js/data-en.js`：46 组卡牌的英文内容（读句、文化说明、国家、标题、代号 A / KA / SHI…）。
  - `public/img/en/front|back|tori/`：英文卡牌图片（138 张）。
- 联机时，日语玩家和英语玩家可以在同一个房间一起玩（判断对错用的是同一套卡牌编号）。
- 中文版相关文件：
  - `public/js/i18n-zh.js`：网站界面的简体中文翻译（左边日语原文，右边中文；想改措辞只改右边）。
  - `public/js/data-zh.js`：46 组卡牌的中文内容（短韵句、文化说明、国家、标题、角标）。
  - `public/img/zh/front|back|tori/`：中文卡牌图片（138 张，竖排版）。
- 日语、英语、中文玩家可以在同一个房间一起玩。

## 八、玩法说明视频（网页版玩法）
- `public/howto-web-ja.mp4`、`howto-web-en.mp4`、`howto-web-zh.mp4`：「玩法说明」页面的视频，会根据右上角选择的语言显示对应的视频。
- `public/howto-web-ja.jpg` 等：视频播放前显示的封面。
- 以后替换视频时，用同样的文件名覆盖上传，再把 `public/js/app.js` 里的 `VIDEO_V = "1"` 改成 `"2"`，浏览器才会重新下载新视频。
- 视频不是直接从 `public/` 播放，而是经过 `/media/howto-web-xx.mp4`（`worker/media.js`）。原因：iPhone・iPad・Mac 的 Safari 播放视频前会先请求“文件的一小部分”（Range 请求），必须得到 `206 Partial Content` 才会播放；Cloudflare 的静态文件不一定正确回应这种请求，所以由 Worker 自己读取 `public/` 里的视频并按范围返回。Chrome、Firefox 同样适用。
- 新增视频时：把文件放进 `public/`，再在 `worker/media.js` 的 `MEDIA` 里加上文件名（只允许列出的名字，防止被任意读取）。
- 视频格式要求：H.264（MP4）、yuv420p、faststart（播放信息在文件开头）。`npm test` 会自动检查。

## 九、对战中的讨论时间（好友对战）
- 房主在房间设置里打开「話し合いの札」后，可以用滚轮选择 1〜5 分钟（默认 3 分钟）。
- 讨论札每局只出现 1 次，在一半的位置：10 / 20 / 30 / 44 张 → 第 5 / 10 / 15 / 22 张之后。不计入张数和得分。
- 倒计时由服务器（Durable Object）统一管理：所有人看到同样的 MM:SS，刷新或断线重连后也接着同一个倒计时；时间到全员一起进入下一张。房主也可以提前结束。

## 十、抢牌规则（2026-12-07 最新版，人机对战・好友对战通用）
流程：朗读 → 第一次抢牌 30 秒 → 无人答对 → 思考 5 秒 → 再挑战 30 秒（每轮 1 次）→ 答案与文化解说（8 秒，人机对战可按「次の札へ」跳过）。
- 点牌面或放大镜：只放大查看（预览窗口可左右切换、ESC／×／点外侧关闭，可直接「この札を取る」）。只有按「札を取る」才算抢牌（click 事件，即手指离开时才提交）。
- 朗读结束前按「札を取る」＝フライング：不判断对错、不得分，本轮（含再挑战）都不能再抢；只通知本人。全员抢跑时朗读结束后直接公布答案。
- 抢错＝お手つき：不扣分，等待其他玩家；只通知本人，错的牌不变灰、不加标记（服务器也不把选错的牌发给任何人）。
- 好友对战：朗读结束时刻由服务器决定（开局时房主设备把每张牌的预计朗读时间发给服务器），所有人同时开放抢牌；抢跑、抢错、再挑战、倒计时都由服务器判定，重连后恢复。
- 不朗读（「読み上げない」、只房主朗读时的其他人、人机对战关闭自动朗读）：读句按预计朗读速度逐字显示，全部显示完＝朗读结束。
- 人机对战：朗读结束＝声音读完 且 预计朗读时间已过（按「もう一度」不能提前）；机器人同样遵守 30 秒・再挑战规则，也会抢错。得分＝获得的牌数（用提示也是 1 张 1 分）。
- 讨论：好友对战在一半的位置，「を」「ん」两张在同一次讨论时间里连续出现。课堂模式保留「途中（11〜30枚目）／最後」，两张连续出现。
- 「札の表示サイズ」小・標準・大：只影响本机（localStorage「karuta-cardsize」），游戏中也可切换，不改变顺序。
- 开放抢牌时：大号闪现「取って！」＋状态栏「札を取ってください！」＋提示音（浏览器允许时）。

## 十一、2026-12-18 显示调整
- 短文字尽量一行：页面里的短句、标题、说明、提示（日语・中文 40 字以内、英语 70 字以内），放不下一行时自动把字缩小一点（最小为原来的 70%，不小于 11px）；缩小也放不下就照常换行。读句、说明长文、列表（li）不在此范围。个别句子（みんなで対戦的说明、两个房间卡片说明、自动朗读的提示）稍微改短了。
- 游戏中被取走的牌会消失并自动补位（所有设备）。手机竖屏标准大小一行 3 张（小 4 张、大 2 张）。
- 答案与文化解说：移到固定栏外面（滑动时不会挡住下面的牌），宽度变窄，右边有收起／展开按钮（记在本机）。
- 卡牌详情：「札一覧へ」「ホームに戻る」左右等宽并排。窗口里的卡牌图片立即加载，并单独成层（iPhone Safari 显示不完整的对策）。
- 首页以外的页面改为毛玻璃风格（半透明白卡片＋背景模糊＋细白边＋柔和的雾青色阴影），配色沿用首页（纸色、生成り、陶红、雾青、墨色）。不支持毛玻璃的浏览器自动改为较实的白色。
- 抢牌开始的提示不再是盖住画面的弹窗「取って！」，而是读牌下方的「提示行」：左边大字（朗读中「読み上げが終わるまでお待ちください。」→ 陶红色的「札を取ってください！」），右边细分隔线＋大号倒计时「30 秒」（思考时间为雾青色，剩 5 秒时闪烁），下方细进度线；开始的一瞬间文字和数字轻轻弹出，并有提示音。屏幕较高时，顶部状态栏不再重复显示秒数。
- 注：上面的「毛玻璃风格」已被下面「十二」的设计取代。

## 十二、2026-12-19 全站设计调整（首页只改了左右箭头和 Logo）
- 首页：左右箭头改为深炭棕（#3D3935）底＋米白箭头，鼠标悬停变陶红。其他保持原样。
- Logo（所有页面）：「WORLD KARUTA」＋下面的小字「ATARIMAE」，全部英文。
- 首页以外的页面：背景暖瓷白（#F7F4EE）；悬浮板块为纸白底＋1px 炭棕细描边，无阴影、无透明（与首页的平涂风格一致）。文字炭棕，说明和注音为灰棕。
- 页面标题：上方是字距较宽的小英文标签（— ALL CARDS / HOW TO PLAY / FREE CARDS / CLASSROOM / VS. ROBOT / PLAY TOGETHER），下方是贯穿整行的极细线。
- 菜单中当前页：炭棕底白字。页脚：去掉文字，只留炭棕・陶红・雾蓝三条细线拼成的宽条。
- 系统按钮（？・やめる・ヒント・弹窗按钮）：白底・炭棕框・炭棕字（与语言切换相同）。「遊び方」按钮一律只显示圆形「？」（读屏仍读「遊び方」）。「ホームに戻る」在各语言中居中且宽度相同。
- 颜色：陶红（#CF613E）＝主要操作和选中；雾蓝（#8797B3）＝「ルームに参加する」、比分条「あなた」一侧；「ルームを作る」和比分条「ロボット」一侧为陶红；游戏状态条为白底。
- 游戏工具栏排成一行：左边札尺寸的连体切换（小｜標準｜大，注音对齐），右边「？」和「やめる」。「札を取る」按钮的文字按基线对齐。
- 遊び方（页面和弹窗）：
  - 日语时自动给汉字加平假名注音（在 app.js 的 FURI 读音表中，按前后文选择读音）。原文不变，所以英文・中文翻译不受影响。新加文字时，若出现读音表里没有的汉字，请在 FURI 里加上。
  - 标签按钮：手机上为上 3 下 2 的对称两行（英文「Classroom Mode」在这里简写为「Classroom」）。
  - 开头的介绍：左侧陶红竖线、稍大字；之后的补充说明：小号灰棕字＋「※」＋上方虚线。
  - 规则卡片改为一张一张翻页：左右按钮、圆点、页码（01 / 10）、手指左右滑动、键盘 ← →。框的高度随当前卡片内容变化。开启「减少动态效果」时不播放翻页动画。
  - 去掉了邮戳装饰。
- 缓存版本：`?v=20261219a`。

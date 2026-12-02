# 东吴证券金融数据下载台

浏览器通过同域的 POST /api/query 请求宿主机。宿主机按 TuShare Pro 的 JSON 协议，把请求发送到指定中转服务的对应接口路径。Token 从环境变量 TUSHARE_TOKEN 注入（部署机上保存在已被 .gitignore 忽略的 .env.local 中）。上游地址为 `http://min.jiaoch.site`，该段连接使用明文 HTTP。

## 宿主机部署

当前实例运行在宿主机，网页入口为 [东吴证券金融数据下载台](https://tushare.dwzq.top/)。Nginx 按域名接收 HTTPS 请求，并将页面、预览和流式下载转发至本机服务。生产服务监听 `0.0.0.0:8787`，由 systemd 管理并随系统启动。代码位于 `/data/projects/soochow-tushare`，服务使用 `ubuntu` 用户运行。 域名代理配置见 `deploy/tushare.dwzq.top.conf`。Certbot 使用 `/var/www/certbot` 完成域名校验，`/etc/cron.d/soochow-tushare-cert-renew` 定期检查证书续期。

查看服务状态和日志，或重启当前实例：

```sh
systemctl status soochow-tushare
journalctl -u soochow-tushare -n 50 --no-pager
sudo systemctl restart soochow-tushare
```

在另一台主机手动运行时，使用 Node.js 22.13 或以上版本，在项目目录执行：

```sh
npm ci --registry=https://registry.npmjs.org
npm run build
npm start -- --port 8787
```

项目中的 `deploy/soochow-tushare.service` 记录了当前主机使用的工作目录、Node 路径和启动命令。开发模式使用 `npm run dev`，回归测试和类型检查使用 `npm test` 与 `npm run typecheck`。

## 查询与下载

- 目录收录 15 类、279 个只读 HTTP 接口，支持名称或标识搜索、收藏、参数枚举、字段选择和站内参数文档。自定义入口可填写其他只读接口的名称、参数和字段。接口权限由上游逐次判定。
- 股票日线默认打开用户示例，查询平安银行 2018-07-01 至 2018-07-18 的未复权行情。预览可翻页、切换表格或 JSON。界面显示的涨跌色、百分号和千分位仅用于阅读。
- 高级参数支持 JSON 对象、每页大小、起始偏移、总行数上限、单页模式和批量参数。批量参数按输入顺序逐值查询，合并输出为一份文件，预览展示第一组。分钟数据可指定到秒，月度、季度按接口格式填写。
- CSV 使用 UTF-8 BOM，XLSX 保留数值和文本类型。二者支持中文加原始字段名的表头。CSV 对可能被表格软件执行的文本公式添加单引号。JSON 和 JSON Lines 始终使用上游字段名和原始值。
- 默认逐页导出，支持取消。出现重复分页、字段变化或权限错误时停止生成文件。未提供分页游标的接口继续请求到空页。对不支持偏移的接口可缩小日期范围，或显式选择每组仅取一页。
- 公网 HTTP 入口使用浏览器常规下载。通过 HTTPS 或本机回环地址访问时，支持文件系统访问 API 的浏览器还可将 CSV、JSON 和 JSON Lines 直接写入本地文件。普通下载与 Excel 在浏览器内存中生成。Excel 遵循单工作表 1,048,576 行的限制。

## Agent 与文件直链

[下载 Agent Skill](http://111.229.72.145:8787/agent/soochow-data-download.zip) 后，将压缩包内的 `soochow-data-download` 文件夹放入 Agent 的技能目录。Codex 使用 `$CODEX_HOME/skills` 或 `~/.codex/skills`。加载 `$soochow-data-download` 会提供网页入口、分类下载链接和用法。直接提出下载需求时，Agent 会查接口、取数并交付文件。[Skill 使用说明](skills/soochow-data-download/SKILL.md) · [分类样例](skills/soochow-data-download/references/menu.md)

`GET /api/download` 按 URL 参数返回 CSV、XLSX、JSON 或 JSONL 附件。`POST /api/download` 接受相同查询的 JSON 配置，便于较长的批量请求。直链和 Agent 下载在内存中按页编码并流式传输。宿主机不保存导出文件。

## 存储与运行边界

主机仅在当次请求内处理一页数据，所有数据响应和错误响应都带有 no-store。主机不保存行情、导出文件或查询结果。项目内的 catalog.json 只包含公开的接口元数据。收藏和最近 40 次完成的下载参数保存在访问者浏览器的 localStorage，复用条件后将重新请求上游。访问本站的人会共用同一 Token 的权限与频次。

站点使用东吴证券官网的组合标志、品牌蓝及苏州实景图。接口目录按 TuShare 官方文档整理。[东吴证券官网](https://www.dwzq.com.cn/) · [TuShare 接口目录](https://tushare.pro/document/2) · [TuShare HTTP 协议](https://tushare.pro/document/1?doc_id=130)
# tushare_show
# tushare_show

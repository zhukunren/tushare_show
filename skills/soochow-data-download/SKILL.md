---
name: soochow-data-download
description: 根据自然语言从东吴金融数据下载台提取股票、指数、基金、期货、债券或宏观数据，交付实际文件或按条件生成直链。也用于打开下载台、查看分类样例及接口说明。
---

# 东吴金融数据下载

**仅加载、询问入口或使用说明时**，将 [分类下载菜单](references/menu.md) 中的网页入口、分类直链和使用说明作为可点击的 Markdown 直接呈现。网页链接使用「点击打开网页」作为文字。也可运行 `python3 scripts/download.py menu` 获取相同内容。

**收到具体下载需求时**，直接向宿主机取数并交付文件。例如“把东吴证券 2024 年 9 月的日线收盘价和成交量导出 Excel”。用户只要链接时，返回带有该次完整筛选条件的可点击直链。用户同时要多个独立数据集时，逐项提供对应的文件或直链。

## 取数

命令均以本 Skill 目录为基准。在其他工作目录运行时，用本 Skill 内脚本的实际绝对路径。客户端只依赖 Python 3 标准库，连接地址默认为 `http://111.229.72.145:8787`。下载访问使用服务端已配置的权限。

- `catalog 分钟` 按中文名称、类别或接口标识搜索。用 `describe stk_mins` 确认所选接口的参数、枚举与输出字段。A 股简称可用 `symbol 东吴证券` 核实交易所后缀。证券或指标有多种合理解释时，说明所选口径或请用户消除歧义。
- 用 `--param key=value` 传入条件，`--fields a,b,c` 选择字段。日线日期使用 YYYYMMDD，分钟行情使用接口支持的带时分秒时间。月度或季度指标按该接口约定传参。复权、频率、报告期和公告日期应与用户需求相符。
- `fetch` 会自动翻页，将结果保存为 CSV、XLSX、JSON 或 JSONL。给 `--out` 传入用户指定位置或当前 Agent 能交付文件的目录。成功后使用返回的 `path` 交付真实文件，注明查询范围和已验证行数，可附 `download_url` 供再次获取。空结果或权限、限频等错误应如实说明。
- `link` 接受相同的查询选项，输出直接返回文件的 HTTP 链接。`preview` 默认查看 5 行，可用 `--rows` 调整。多证券可用 `--batch-key ts_code` 并重复 `--batch-value`，形成一个合并文件。`--max-rows` 限制整份文件行数，仅在用户要样例或指定上限时使用。

```sh
python3 scripts/download.py symbol 东吴证券
python3 scripts/download.py fetch daily --param ts_code=601555.SH --param start_date=20240901 --param end_date=20240930 --fields ts_code,trade_date,close,vol --format xlsx --out 东吴证券_202409日线.xlsx
python3 scripts/download.py link cn_cpi --param start_m=202401 --param end_m=202412 --format csv
```

在没有 Python、但具备 HTTP 工具的 Agent 内，可从 `/catalog.json` 获取同一份目录，通过 `GET /api/download?api=接口标识&format=csv&参数名=值` 下载附件，对参数值进行 URL 编码。长查询可向同一路径 POST JSON，包括 `api`、`params`、`fields`、`format` 和可选的 `batch_key`、`batch_values`、`max_rows`。只有实际获取并完整写入的文件才作为本地附件交付。

[点击打开网页](http://111.229.72.145:8787/)

**分类数据下载**　点击链接可直接获取 CSV 文件。

| 数据 | 下载样例 |
| --- | --- |
| A 股行情 | [东吴证券日线，2024-09-23 至 09-30](http://111.229.72.145:8787/api/download?api=daily&ts_code=601555.SH&start_date=20240923&end_date=20240930&format=csv) · [平安银行 5 分钟行情，2024-09-30 09:30 至 10:00](http://111.229.72.145:8787/api/download?api=stk_mins&ts_code=000001.SZ&freq=5min&start_date=2024-09-30%2009%3A30%3A00&end_date=2024-09-30%2010%3A00%3A00&format=csv) |
| 股票资料与财报 | [东吴证券基础资料](http://111.229.72.145:8787/api/download?api=stock_basic&name=%E4%B8%9C%E5%90%B4%E8%AF%81%E5%88%B8&format=csv) · [东吴证券 2023 年年报利润表](http://111.229.72.145:8787/api/download?api=income&ts_code=601555.SH&period=20231231&format=csv) |
| 指数 | [沪深 300 日线，2024-09-23 至 09-30](http://111.229.72.145:8787/api/download?api=index_daily&ts_code=000300.SH&start_date=20240923&end_date=20240930&format=csv) |
| ETF 与公募基金 | [沪深 300 ETF 日线，2024-09-23 至 09-30](http://111.229.72.145:8787/api/download?api=fund_daily&ts_code=510300.SH&start_date=20240923&end_date=20240930&format=csv) · [110011.OF 基金净值，同期](http://111.229.72.145:8787/api/download?api=fund_nav&ts_code=110011.OF&start_date=20240923&end_date=20240930&fields=ts_code,nav_date,unit_nav,accum_nav&page_size=10&format=csv) |
| 期货与期权 | [IF2410 股指期货，2024-09-30](http://111.229.72.145:8787/api/download?api=fut_daily&ts_code=IF2410.CFX&trade_date=20240930&format=csv) · [上交所期权合约资料，10 条](http://111.229.72.145:8787/api/download?api=opt_basic&exchange=SSE&max_rows=10&format=csv) |
| 债券 | [可转债日线，2024-09-30，10 条](http://111.229.72.145:8787/api/download?api=cb_daily&trade_date=20240930&max_rows=10&format=csv) |
| 现货与外汇 | [上海黄金交易所日行情，2024-09-30，最多 10 条](http://111.229.72.145:8787/api/download?api=sge_daily&trade_date=20240930&fields=ts_code,trade_date,close&max_rows=10&format=csv) · [外汇日行情，同日，最多 10 条](http://111.229.72.145:8787/api/download?api=fx_daily&trade_date=20240930&max_rows=10&format=csv) |
| 港美股资料 | [腾讯控股证券资料](http://111.229.72.145:8787/api/download?api=hk_basic&ts_code=00700.HK&format=csv) · [苹果公司证券资料](http://111.229.72.145:8787/api/download?api=us_basic&ts_code=AAPL&format=csv) |
| 宏观经济 | [2024 年各月居民消费价格指数](http://111.229.72.145:8787/api/download?api=cn_cpi&start_m=202401&end_m=202412&format=csv) |
| 新闻语料 | [2024-09-30 新闻联播标题，最多 10 条](http://111.229.72.145:8787/api/download?api=cctv_news&date=20240930&fields=date,title&max_rows=10&format=csv) |

**Skill 使用说明**　告诉 Agent 数据类型、证券名称或代码、日期和文件格式。可以说“把东吴证券 2024 年 9 月的日线收盘价和成交量导出成 Excel”，或“给我 2024 年各月 CPI 的 CSV 下载链接”。支持多证券合并、自选字段以及 CSV、Excel、JSON、JSON Lines 格式。可用范围由接口实际权限决定。

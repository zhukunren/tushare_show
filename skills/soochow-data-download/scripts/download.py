#!/usr/bin/env python3
"""东吴金融数据下载客户端。仅使用 Python 标准库。"""
import argparse
import csv
import http.client
import json
import os
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.sax
import zipfile
from pathlib import Path

DEFAULT_BASE = "http://111.229.72.145:8787"
FORMATS = {
    "csv": "text/csv",
    "json": "application/json",
    "jsonl": "application/x-ndjson",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
SKILL_ROOT = Path(__file__).resolve().parent.parent


def open_request(url, body=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode()
    headers = {"Accept": "*/*", "User-Agent": "Soochow-Data-Agent/1"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    for attempt in range(2):
        try:
            return urllib.request.urlopen(req, timeout=180)
        except urllib.error.HTTPError as error:
            try:
                delay = error.headers.get("Retry-After", "")
                try:
                    message = json.loads(error.read(8192)).get("error", "请求失败")
                except (ValueError, AttributeError):
                    message = "请求失败"
                if error.code != 429 or attempt or not delay.isdigit() or not 0 < int(delay) <= 60:
                    raise ValueError("HTTP {} · {}".format(error.code, message)) from error
            finally:
                error.close()
            print("限频，{} 秒后重试一次。".format(delay), file=sys.stderr)
            time.sleep(int(delay))


def json_request(base, path, body=None):
    with open_request(base + path, body) as response:
        return json.load(response)


def query_options(parser):
    parser.add_argument("api", help="接口标识")
    parser.add_argument("--param", action="append", default=[], metavar="KEY=VALUE", help="接口参数，可重复")
    parser.add_argument("--params-json", default="{}", metavar="JSON", help="带类型或复杂值的参数对象")
    parser.add_argument("--fields", default="", help="逗号分隔的输出字段，留空使用接口默认")
    parser.add_argument("--format", choices=FORMATS, default="csv")
    parser.add_argument("--offset", type=int, default=0, help="每组起始偏移")
    parser.add_argument("--page-size", type=int, default=1000, help="每页 1–6000 行")
    parser.add_argument("--max-rows", type=int, help="所有分组总行数上限，留空即下载全部匹配记录")
    parser.add_argument("--single-page", action="store_true", help="每组仅取一页")
    parser.add_argument("--batch-key", default="", help="逐值查询的参数名，例如 ts_code")
    parser.add_argument("--batch-value", default=[], action="append", help="批量参数的一个值，可重复")


def make_spec(args):
    params = json.loads(args.params_json)
    if not isinstance(params, dict):
        raise ValueError("--params-json 必须是 JSON 对象")
    for pair in args.param:
        key, sep, value = pair.partition("=")
        if not sep or not key:
            raise ValueError("--param 格式为 KEY=VALUE")
        params[key] = value
    if bool(args.batch_key) != bool(args.batch_value):
        raise ValueError("批量查询需要 --batch-key 和至少一个 --batch-value")
    if not 1 <= args.page_size <= 6000 or args.offset < 0 or (args.max_rows is not None and args.max_rows < 1):
        raise ValueError("请检查每页行数、偏移和导出上限")
    return {"api": args.api, "params": params, "fields": [k.strip() for k in args.fields.split(",") if k.strip()],
            "format": args.format, "page_size": args.page_size, "offset": args.offset, "max_rows": args.max_rows,
            "single_page": args.single_page, "batch_key": args.batch_key, "batch_values": args.batch_value}


def download_url(base, spec):
    pairs = [("api", spec["api"]), ("format", spec["format"])]
    params = spec["params"]
    reserved = {"api", "params", "fields", "format", "offset", "page_size", "max_rows", "single_page", "batch_key", "batch_value"}
    if any(k in reserved or not isinstance(v, str) for k, v in params.items()):
        pairs.append(("params", json.dumps(params, ensure_ascii=False, separators=(",", ":"))))
    else:
        pairs.extend(params.items())
    if spec["fields"]:
        pairs.append(("fields", ",".join(spec["fields"])))
    for key, default in (("page_size", 1000), ("offset", 0), ("max_rows", None)):
        if spec[key] != default:
            pairs.append((key, spec[key]))
    if spec["single_page"]:
        pairs.append(("single_page", "1"))
    if spec["batch_key"]:
        pairs.append(("batch_key", spec["batch_key"]))
        pairs.extend(("batch_value", v) for v in spec["batch_values"])
    return base + "/api/download?" + urllib.parse.urlencode(pairs, safe=",")


class SheetRows(xml.sax.ContentHandler):
    def __init__(self):
        super().__init__()
        self.count = 0

    def startElement(self, name, attrs):
        if name.rsplit(":", 1)[-1] == "row":
            self.count += 1


def row_count(path, fmt):
    if fmt == "xlsx":
        handler = SheetRows()
        with zipfile.ZipFile(path) as archive, archive.open("xl/worksheets/sheet1.xml") as sheet:
            xml.sax.parse(sheet, handler)
        return max(0, handler.count - 1)
    with path.open(encoding="utf-8-sig", newline="") as data:
        if fmt == "csv":
            csv.field_size_limit(2 ** 31 - 1)
            return max(0, sum(1 for _ in csv.reader(data, strict=True)) - 1)
        if fmt == "jsonl":
            count = 0
            for line in data:
                if not isinstance(json.loads(line), dict):
                    raise ValueError("JSON Lines 记录结构异常")
                count += 1
            return count
        # 下载服务按行输出数组中的对象，字段中的换行已按 JSON 规则转义。
        if data.readline().strip() != "[":
            raise ValueError("JSON 文件缺少数组开头")
        count = 0
        for line in data:
            value = line.strip()
            if value == "]":
                if data.read(1):
                    raise ValueError("JSON 文件结束位置异常")
                return count
            if value.endswith(","):
                value = value[:-1]
            if not isinstance(json.loads(value), dict):
                raise ValueError("JSON 记录结构异常")
            count += 1
        raise ValueError("JSON 文件未完整接收")


def fetch_file(base, spec, filename):
    url = download_url(base, spec)
    short_link = url if len(url) <= 6500 else None
    target = Path(filename).expanduser().resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = None
    try:
        with open_request(short_link or base + "/api/download", None if short_link else spec) as response:
            if response.headers.get_content_type() != FORMATS[spec["format"]] or response.headers.get_content_disposition() != "attachment":
                raise ValueError("服务返回的内容不是请求的下载文件")
            with tempfile.NamedTemporaryFile(dir=target.parent, prefix="."+target.name+".", suffix=".part", delete=False) as output:
                temp = Path(output.name)
                shutil.copyfileobj(response, output, length=128 * 1024)
        rows = row_count(temp, spec["format"])
        if not rows:
            raise ValueError("下载文件没有数据行")
        size = temp.stat().st_size
        os.replace(temp, target)
        return {"path": str(target), "rows": rows, "bytes": size, "format": spec["format"], "download_url": short_link}
    finally:
        if temp is not None and temp.exists():
            temp.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=os.environ.get("SOOCHOW_DATA_URL", DEFAULT_BASE), help="数据下载台地址")
    cmd = parser.add_subparsers(dest="command", required=True)
    cmd.add_parser("menu", help="打印可点击的分类数据直链与使用说明")
    catalog = cmd.add_parser("catalog", help="按中文名称、标识或类别查找接口")
    catalog.add_argument("keyword", nargs="?", default="")
    catalog.add_argument("--limit", type=int, default=30)
    describe = cmd.add_parser("describe", help="查看某接口的输入参数、可选值、字段和分页上限")
    describe.add_argument("api")
    symbol = cmd.add_parser("symbol", help="按中文名称查询 A 股证券代码")
    symbol.add_argument("name")
    for name, help_text in (("preview", "查看第一组参数的前几行"), ("link", "生成可点击的下载链接"), ("fetch", "下载并验证文件后写入 Agent 本地")):
        sub = cmd.add_parser(name, help=help_text)
        query_options(sub)
        if name == "fetch":
            sub.add_argument("--out", required=True, help="文件交付路径")
        if name == "preview":
            sub.add_argument("--rows", type=int, default=5)
    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    if args.command == "menu":
        print((SKILL_ROOT / "references/menu.md").read_text(encoding="utf-8").replace(DEFAULT_BASE, base), end="")
        return
    if args.command in ("catalog", "describe"):
        db = json_request(base, "/catalog.json")
        if args.command == "describe":
            value = next((e for e in db if e["api"] == args.api), None)
            if not value:
                raise ValueError("目录未收录此标识，可使用已知只读接口直接查询")
        else:
            keyword = "".join(args.keyword.casefold().split())
            found, by_field = [], []
            for entry in db:
                names = [entry[k] for k in ("api", "name", "category", "group")]
                if any(keyword in "".join(name.casefold().split()) for name in names):
                    found.append(entry)
                elif any(keyword in (field["key"] + " " + field["label"]).casefold() for field in entry["fields"]):
                    by_field.append(entry)
            found.extend(by_field)
            value = {"total": len(found), "items": [{k: e[k] for k in ("api", "name", "category", "group")} for e in found[:max(0,args.limit)]]}
    elif args.command == "symbol":
        name = args.name.strip()
        if not name:
            raise ValueError("请提供证券简称")
        page = json_request(base, "/api/query", {"api":"stock_basic","params":{"name":name},"fields":["ts_code","name"],"limit":100})
        value = [dict(zip(page["fields"], row)) for row in page["rows"]]
        value = [stock for stock in value if name in stock["name"]]
    else:
        spec = make_spec(args)
        if args.command == "link":
            url = download_url(base, spec)
            if len(url) > 6500:
                raise ValueError("这组参数较长，请使用 fetch 直接通过 POST 下载或拆分链接")
            print(url)
            return
        if args.command == "preview":
            params = dict(spec["params"])
            if spec["batch_key"]:
                params[spec["batch_key"]] = spec["batch_values"][0]
            value = json_request(base,"/api/query",{"api":spec["api"],"params":params,"fields":spec["fields"],"offset":spec["offset"],"limit":min(args.rows,spec["max_rows"] or args.rows)})
        else:
            value = fetch_file(base, spec, args.out)
    print(json.dumps(value, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, http.client.HTTPException, zipfile.BadZipFile, xml.sax.SAXException, csv.Error) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)

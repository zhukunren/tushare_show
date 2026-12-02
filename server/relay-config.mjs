// 仅由服务端的 TuShare 中转处理程序导入。
// 真实凭据从环境变量注入（.env.local，已被 .gitignore 忽略），不提交到仓库。
export const TUSHARE_RELAY =
  process.env.TUSHARE_RELAY ?? "http://min.jiaoch.site";
export const TUSHARE_TOKEN = process.env.TUSHARE_TOKEN ?? "";

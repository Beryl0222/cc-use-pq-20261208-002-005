# 需求响应通知与回函文书核对台

把本地中文通知和场站回函放在同一份资料册里，查看场站与资源、回函承诺、原句及时间边界。普通读者可查已核对的文书包，资料员可查拒绝、疑点、部分覆盖和旧版原文。所有样本均为虚构。本工具不连接设备或发出调节指令。

## 启动与验收

使用 Node.js 22 以及锁文件中的 TypeScript 编译工具。依赖准备完毕后执行：

```sh
npm run build
npm test
npm run acceptance
npm start -- --help
```

验收通过命令行读入资料，发单、收单、生成简报和文书包并回查引文；脚本见 `tests/accept.ts`。编译后的运行只使用 Node 内置功能。

## 从文书到核对决定

```sh
npm start -- analyze book.json --out desk.json
npm start -- ticket desk.json ticket-plan.json --out ticket.json
npm start -- receive desk.json ticket.json answer.json --out reviewed.json
npm start -- brief reviewed.json brief.json --out overview.json
npm start -- archive reviewed.json archive-plan.json --out archive.json
npm start -- verify reviewed.json archive.json
```

资料册包含 `caseId`、`zone`（相对 UTC 的分钟数）、`entities` 和 `documents`。文书含独立的 `id` 和所属系列 `version`，`role` 为 `notice`、`reply` 或 `memo`，另有 `site`、`parent`、`day`、`removed` 和原样 `body`。可参考 `tests/sample.ts` 中的合成资料。

当前解析覆盖明文中同一日的 24 小时时段、明确的增减动作、单一资源和功率。资料日期表示该版文书进入资料册的日期。时段为左闭右开区间，所有原文坐标使用 JavaScript UTF-16 下标。遇到无法唯一确定的时段、转述、多个动作或同一事项的多份实际回函时请查看待办及原句，逐条核对。

发单参数包括 `ticket`，也可用 `entity` 缩小范围。回单复制票据的 `ticket`、`fingerprint`，添加 `reviewer`、UTC 格式的 `at` 和 `answers`。每个回答有 `target`、`action`（`confirm` 或 `hold`）和 `note`。确认仅适用于已有全部覆盖证据的事项。默认简报仅展示已核对事项，使用 `mode: "internal"` 查看编辑材料。

归档请求填 `edition`、UTC 格式的 `issued` 和已确认的决定编号列表 `items`。变更后的资料册可回查历史文档来源，归档校验会标记它对应旧快照。输出路径已有不同内容时命令会退出；相同输出可重放。可省去 `--out` 直接查看 JSON。退出码 2 表示业务或输入校验失败。

| 命令 | 工作内容 |
| --- | --- |
| detail、inbox、questions、workload | 解释覆盖决定和剩余核对事项 |
| search、trace、source-pack、readings | 原文、日期、功率和涉及范围回查 |
| lexicon、ambiguity、entity-changes | 查询资源称呼和各场站候选 |
| import、versions、letter-dates、changes、reassess | 收取修订、对照旧文书以及复查已核签认 |
| intervals、responses、collection、calendar | 查具体时段、回函和场站 |
| score、gate、disagreement、regression | 按人工覆盖查抽取变化 |

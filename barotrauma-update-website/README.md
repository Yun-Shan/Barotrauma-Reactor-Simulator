# 「潜渊症」(Barotrauma) · 1.15.40.0 测试版与免费伙伴更新档案

双击本目录的 [index.html](index.html) 可离线阅读。Steam、GitHub 和 Wiki 链接需要网络。

- [热修 2 测试版](topics/hotfix2.html)对应 Steam `unstable` 构建 27422236。可查 AI 船员穿戴条件、维修范围、加工设备换装和哨站生成点。版本依据见[测试版资源索引](topics/sources.html#hotfix2-resources)。
- [热修 1 详解](topics/hotfix.html)按玩法说明门灯、NPC 接线锁、养护、产物归属、换装和战役变化。
- [完整更新](changelog.html)保留 26 条热修 2、76 条热修 1 和 223 条首发日志的原文行号。测试版用 [hotfix2-L6](changelog.html#hotfix2-L6)，热修 1 用 [hotfix-L6](changelog.html#hotfix-L6) 格式，首发继续用 [L21](changelog.html#L21) 格式。
- [玩法图解](topics/overview.html)按专题导航。[种植与自动监测](topics/farming.html#新版植物参数)可选择作物，查看 1.15.38.1 的生命和水肥参数，直达当前作物的表格行。
- [版本、来源与数据](topics/sources.html#hotfix2-resources)包括从 1.15.38.1 到测试版的 22 个变更文件、从首发到热修 1 的 69 个变更文件、逐项数值和简中译名对照。向下可查 416 个首发变更资源。
- [「港以为家扩展包」(Home & Harbor Expansion)](topics/harbor.html)整理正式发售、启用条件及新增的战役玩法。
- [反应堆信号顺序](topics/power.html#帧内顺序)和[脉冲激光弹药](topics/power.html#pulse-ammo)沿用首发两版的对照方式。[本体义肢](topics/combat.html#prosthetic-items)可查槽位和效果，热修的新配方在该页后部。

网站保留的 20 张截图拍摄于 1.15.33.2。页面以当时画面展示操作，受热修影响的作物面板另标当前数值。原图在 `todo-images/`，页面使用 `assets/screens/` 下的无损 WebP。 [媒体补录清单](media-capture-list.md)

## 本地预览

在本目录启动静态服务后打开 [本地网站](http://127.0.0.1:4173/)。

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

## 更新内容

资料在仓库 `docs/barotrauma-1.15.33.2/`、`docs/barotrauma-1.15.38.1/` 和 `docs/barotrauma-1.15.40.0/`。按[编辑约定](AGENTS.md)修改 Markdown、机读数据或生成脚本后，重新构建站点。

```powershell
npm ci
npm run build
```

首发译文在 `scripts/changelog.zh-CN.tsv`，热修译文从对应版本的 `data/changelog.json` 读取。构建检查版本、计数、日志顺序、截图、页面链接和锚点，并重新生成 HTML 及站点的热修 JSON。

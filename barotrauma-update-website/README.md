# 潜渊症 · 1.15.33.2 更新档案

双击本目录的 `index.html` 即可离线阅读。Steam、GitHub 和 Wiki 的出处链接需要网络。

- [首页](index.html)按玩法提供入口。实机截图可直接跳到对应的作物、矿骡或容器小节。
- [完整更新](changelog.html)按游戏日志原顺序列出全部 223 条中文译文。可用浏览器的页内查找，也可以按原行号分享，例如 [NPC 工作站权限变更](changelog.html#L21)。改名的游戏词条采用“旧译(新译)”。
- [玩法图解](topics/overview.html)按具体变化链接到参数表和演示。专题的页内索引可直达小节，段落旁的编号可跳到页末对应的出处。
- [种植与自动监测](topics/farming.html#新版植物参数)可切换作物查看成熟外观，直达它在生长、水肥光照和产物表里的那一行。浸水后的存活时间按作物、藤格数和起始水位列出。
- [反应堆信号顺序](topics/power.html#帧内顺序)可切换版本，逐步查看裂变率、涡轮、温度与六路接线信号。关闭脚本时，两版的更新顺序均可直接阅读。
- [潜艇种植标注图](topics/vessels.html)包含 17 艘原版艇的选址标注，[版本、来源与数据](topics/sources.html)保存 416 个变更资源文件的可搜索索引。
- [脉冲激光弹药](topics/power.html#pulse-ammo)可切换射击参数、命中效果与消耗对照。[本体义肢](topics/combat.html#prosthetic-items)按槽位、价格和效果列出五种选择。两表的物品图取自 1.15.33.2 原版图集。
- [医疗状态](topics/combat.html#用药状态和烟具)与弹药命中表使用游戏状态图标。图标按 `Afflictions.xml` 指定的图集位置裁切。麻痹和麻痹抗性的旧图取自 1.13.5.0，可与新版并排对照。

命中表按各项攻击的基础强度给图标着色。医疗图例、烟具减量表和正文中的状态名称统一取强度上限的 25%，便于对比。游戏客户端先对强度占上限的比例取平方根，再从该状态的专用色带或界面的增益、减益色带取色。[游戏客户端的取色逻辑](https://github.com/FakeFishGames/Barotrauma/blob/f3a7e789eda4d6ad3e338e68af66b3814732591a/Barotrauma/BarotraumaClient/ClientSource/Characters/Health/CharacterHealth.cs#L1403-L1420)

21 张游戏截图的原始 PNG 在 `todo-images/`，页面从 `assets/screens/` 加载无损 WebP。首页海底潜艇为插画，潜艇图册使用资料中的原版艇标注图。[截图与视频补录清单](media-capture-list.md)列出已收录的画面和仍可补拍的操作。

## 本地预览

在本目录启动静态文件服务后，打开 [本地预览](http://127.0.0.1:4173/)。

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

## 更新内容

资料源在仓库的 `docs/barotrauma-1.15.33.2/`。维护时参照[本站编辑约定](AGENTS.md)，修改资料、正文或图表后在本目录重新生成网页。静态网页和图片随项目保存，浏览网站无需安装 Node.js 或构建依赖。

```powershell
npm ci
npm run build
```

`scripts/changelog.zh-CN.tsv` 按原日志行号保存译文。`scripts/guide-visuals.mjs`、`scripts/visuals.mjs` 和 `scripts/mechanics.mjs` 定义图表，`scripts/screens.mjs` 管理实机截图与小节的对应关系。构建会检查日志行序、章节覆盖、截图文件、站内链接与锚点，再生成 HTML。

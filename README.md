# 龙心守卫 · Dragon TD

手机竖屏的巨龙塔防，和巨龙一起守住龙心。点下方的头像，再点路边的空地放下；敌人沿着蜿蜒的路走向底部的龙心，二十波之内守住就赢，之后可以继续无尽模式。

- **六条龙**：苍临（长枪，快刺）、钟晚晴（火，范围爆炸）、沈凝雪（冰，减速）、云霁（雷，连锁）、芙洛拉（金枪，远程破甲）、杜亚特（暗，持续侵蚀光环）。
- **升级和化龙**：点已经放下的龙可以升级到 3 级；3 级之后可以「化龙」，换成龙形态立绘，能力大幅提升，并播放一段化龙特写。
- 右上角可以暂停、切换 2 倍速、开始下一波。最好成绩存在浏览器里。

## 立绘

所有角色图都来自《龙心之火》（`haodaz/drago`）的 `art/px/ui/` 文本素材：人形用 `portrait_<id>.px`，龙形态用 `dragonart_<id>.px`。`.px` 是「调色板 + 字符网格」的纯文本格式，游戏在浏览器里直接解码（`src/px.js`，和 drago 的 `scripts/px_codec.mjs` 是同一种格式），所以仓库里没有 PNG，也不需要构建步骤。

想加一条龙：把它的 `portrait_<id>.px` 和 `dragonart_<id>.px` 从 drago 复制到 `art/px/`，再在 `src/data.js` 的 `DRAGONS` 里加一项。

## 运行

纯静态网页，没有依赖：

```bash
python3 -m http.server 8000
# 然后打开 http://localhost:8000 （手机和电脑在同一个局域网时，用电脑的局域网 IP 访问）
```

**用 GitHub Pages 在手机上玩**：仓库 Settings → Pages → Build and deployment 选 “Deploy from a branch”，分支选 `main`、目录选 `/ (root)`，保存后过一两分钟打开 `https://haodaz.github.io/dragontd/`。在手机浏览器里「添加到主屏幕」可以全屏玩。

## 代码

| 文件 | 内容 |
|---|---|
| `index.html` | 页面和画布 |
| `src/game.js` | 主循环、地图和路线、塔与敌人、界面和化龙特写 |
| `src/data.js` | 龙的数值、敌人、波次 |
| `src/px.js` | `.px` 文本素材的解码和高质量缩放 |

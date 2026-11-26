---
name: typincat-cat-from-photo
description: 根据用户上传的猫咪照片或卡通猫图片，分析毛色、花纹、眼睛、脸型、尾巴和配饰，生成 TYPINCAT / 敲敲猫可直接导入的 .typincat 自定义猫设定包。当用户说“用 typincat-cat-from-photo skill”“把这张猫图做成 TYPINCAT 桌宠”“按图片捏一只敲敲猫”“生成 typincat 文件”时使用。用户必须提供至少一张参考图片；不要询问实拍还是卡通，默认尽量还原。
---

# TYPINCAT 猫图转设定包

把用户提供的猫咪图片转换成 TYPINCAT / 敲敲猫可导入的 `.typincat` 文件。

TYPINCAT 不使用图片皮肤。它是参数化 2D 猫：`look.json` 控制毛色、花纹、眼睛、脸型、尾巴和配饰，可选的 `paint/*.png` 是叠加在猫身体各部位上的透明手绘层。本 skill 同时生成参数与可选贴图，尽量还原参考图。

## 标准触发语

```text
用 typincat-cat-from-photo skill，把我上传的猫图做成 TYPINCAT 桌宠，生成可导入的 .typincat 文件
```

## 硬要求

- 用户必须提供**至少一张参考图片**；没有图片时只请求补充图片
- 不要询问“实拍还是卡通”；照片、截图、卡通图一视同仁
- 是什么猫就做什么猫，不添加图片中不存在的配饰
- 默认尽量还原，不要只给颜色表；必须产出可导入的 `.typincat`
- TYPINCAT 没有公开 MCP / CLI；Agent 可以生成文件后走 GUI 导入，也可以用脚本直接替换运行时存档

## 工作流程

### 1. 读取格式参考

读取：

```text
references/typincat-schema.md
```

确认 `CatLook` 字段、枚举值、`.typincat` ZIP 结构和 paint 贴图尺寸。

### 2. 分析参考图片

按以下维度分析用户图片：

- 身体主色、头部主色、尾巴主色
- 是否有白色胸口 / 爪子 / 嘴部
- 左右眼虹膜色、左右瞳孔色，是否异瞳
- 脸型：下巴长短、是否圆脸、是否圆耳
- 体型：普通 / 胖
- 尾巴：长尾 / 短尾或麒麟尾
- 花纹：None / Points / Tabby / Tuxedo / Cow / Calico / Mustache
- 图片中是否真的存在蝴蝶结、帽子、眼镜、铃铛、翅膀、光环

不要因为“可爱”自动添加配饰；只有参考图里明显存在时才设置对应布尔值。

### 3. 写分析 JSON

以：

```text
assets/analysis-template.json
```

为模板，写入临时分析文件，例如：

```text
D:\temp\my-cat-analysis.json
```

字段含义见 `references/typincat-schema.md`。

### 4. 生成 .typincat

执行：

```bash
node skills/typincat-cat-from-photo/scripts/build_typincat.mjs <analysis.json> <output.typincat>
```

脚本会：

- 校验颜色、枚举、数值范围
- 生成 `look.json`
- 生成 `name.txt`
- 生成或校验 `thumb.png`
- 校验并打包 `paint/head.png`、`paint/body.png`、`paint/armL.png`、`paint/armR.png`、`paint/tail.png`
- 输出可直接导入的 `.typincat`

### 5. 回读验证

执行：

```bash
node skills/typincat-cat-from-photo/scripts/inspect_typincat.mjs <output.typincat>
```

确认：

- `look.json` 存在
- 猫名正确
- 关键颜色正确
- paint 文件尺寸正确

### 6. 直接安装（可选，绕过界面导入）

`.typincat` 不会被 TYPINCAT 在启动时自动读取；界面导入本质上是把它解包写到 Unity `persistentDataPath`。因此可以直接替换存档文件代替 GUI 导入。

先预览：

```bash
node skills/typincat-cat-from-photo/scripts/install_typincat.mjs <output.typincat> --dry-run
```

确认路径后安装：

```bash
node skills/typincat-cat-from-photo/scripts/install_typincat.mjs <output.typincat>
```

默认目标目录：

```text
Windows: %USERPROFILE%\AppData\LocalLow\TypingWithLove\TypingWithLove
```

可用 `--dir <path>` 覆盖。Windows 上脚本会检测 `TypingWithLove.exe` 是否仍在运行；若在运行，先退出 TYPINCAT，或明确加 `--force`。

安装当前猫时：

- 写入 `look.json`
- 写入 `paint/head.png`、`body.png`、`armL.png`、`armR.png`、`tail.png`
- 缺失 paint 层会写入透明 PNG，模拟导入时的 `clearMissing`
- 旧文件会备份到目标目录下的 `typincat-backup-<timestamp>/`
- 必须重新启动 TYPINCAT 才会生效

如果要写入 5 个存档槽之一：

```bash
node skills/typincat-cat-from-photo/scripts/install_typincat.mjs <output.typincat> --slot 1
```

槽位写入后仍需在界面点“使用”该槽位，不是当前猫的直接替换。

### 7. 交付用户

直接安装后可告诉用户：

```text
已生成并安装：D:\path\to\my-cat.typincat
已替换 TYPINCAT 当前猫存档，请重新启动 TYPINCAT 生效。
```

未直接安装时告诉用户：

```text
已生成：D:\path\to\my-cat.typincat
请在 TYPINCAT 中右键小猫 → 调整小猫 → 导入，选择此文件。
```

只有在脚本写入成功并提示用户重启后，才能声称“已替换存档”；不要在没有执行安装或 GUI 导入时声称已导入。

## 何时使用 paint 图层

程序花纹只有 7 类。遇到以下情况，优先用 `paint/*.png` 补偿：

- 不对称斑点
- 复杂脸花纹
- 特殊胸口白毛形状
- 背部大块花纹
- 图片中独有的斑点、胎记、颜色边界

paint 必须透明背景，只画叠加花纹，不画整只猫：

```text
head.png  512x512
body.png  512x512
armL.png  128x512
armR.png  128x512
tail.png  128x512
```

## 输出检查清单

- [ ] 至少一张参考图片已分析
- [ ] 已生成分析 JSON
- [ ] `build_typincat.mjs` 成功
- [ ] `inspect_typincat.mjs` 成功
- [ ] `.typincat` 文件名正确
- [ ] 若直接安装：`install_typincat.mjs --dry-run` 路径正确
- [ ] 若直接安装：TYPINCAT 已退出后再写入
- [ ] 未向用户谎称已导入或已替换，除非实际操作成功

## 资源

- `scripts/build_typincat.mjs`：分析 JSON → `.typincat`
- `scripts/inspect_typincat.mjs`：回读 `.typincat` 并校验内容
- `scripts/install_typincat.mjs`：直接替换 `persistentDataPath` 存档，绕过界面导入
- `scripts/install_typincat.mjs`：直接替换 `persistentDataPath` 存档，绕过界面导入
- `references/typincat-schema.md`：TYPINCAT 配置格式和字段说明
- `assets/analysis-template.json`：AI 分析输出模板

---
name: My-CAT
description: 根据用户上传的猫咪图片，为 GitHub 作者 FEFKNCQ 的 TYPINGCAT / 敲敲猫生成专属桌宠：从 fork 部署到本机 D 盘，分析图片生成参数与 paint 图层，打包 .typincat，并直接替换运行时存档使其生效。响应用户说“My-CAT skill”“My-Cat 技能”“按我上传的猫图自定义 TYPINGCAT 桌宠”“生成并直接导入 .typincat”。用户必须提供至少一张参考图片；不要询问实拍还是卡通，默认尽量还原。
---

# My-CAT：猫图生成 TYPINGCAT 桌宠

把用户上传的猫图转换成 TYPINCAT 可加载的 `.typincat`，部署到本机 D 盘，并直接替换运行时存档生效。

TYPINCAT 不使用图片皮肤。它是参数化 2D 猫：`look.json` 控制毛色、花纹、眼睛、脸型、尾巴和配饰，`paint/*.png` 是叠加在身体各部位上的透明手绘层。本 skill 只改外观数据，不改 TYPINCAT 原程序，因此原版所有动画效果都会保留：敲键盘、扒鼠标、甩尾巴、眨眼、困倦、好奇、生气、被摸开心、气泡与来信等。

## 标准触发语

```text
帮我把github上作者FEFKNCQ的TYPINGCAT部署到本机D盘，并使用My-Cat技能按照我上传的猫咪图片帮我自定义我的专属桌宠，生成并直接导入
```

## 硬要求

- 用户必须提供**至少一张参考图片**；没有图片时只请求补充，不继续部署或生成
- 不要询问“实拍还是卡通”；照片、截图、卡通图一视同仁
- 按图片里的真实猫还原，不凭空添加配饰
- 默认目标部署目录是 `D:\TYPINGCAT`
- 默认策略是生成 `.typincat` 后**直接替换运行时存档**，并提示重启生效
- 不修改 TYPINCAT 程序代码，只写外观数据与 paint 图层，保留原版所有动画

## 工作流程

### 1. 读取格式参考

读取：

```text
references/typincat-schema.md
```

确认 `CatLook` 字段、枚举值、`.typincat` ZIP 结构、paint 贴图尺寸和运行时存档路径。

### 2. 部署到 D 盘

先检查部署目录：

```bash
node skills/My-CAT/scripts/bootstrap_typincat.mjs --check-only
```

部署或复用 `D:\TYPINGCAT`：

```bash
node skills/My-CAT/scripts/bootstrap_typincat.mjs --dir "D:\TYPINGCAT"
```

如需部署后启动：

```bash
node skills/My-CAT/scripts/bootstrap_typincat.mjs --dir "D:\TYPINGCAT" --start
```

脚本优先从 `FEFKNCQ/TYPINGCAT` 的 Release 下载 Windows 绿色版；若 fork Release 不可用，回退到上游 `alienbai1107-art/TYPINCAT`。GitHub 网络需走代理时，由调用环境设置 `HTTP_PROXY` / `HTTPS_PROXY`。

### 3. 分析参考图片

分析：

- 身体主色、头部主色、尾巴主色
- 白色胸口 / 爪子 / 嘴部
- 左右眼虹膜色与瞳孔色，是否异瞳
- 脸型、下巴、圆耳、体型胖瘦
- 尾巴：长尾或麒麟尾
- 花纹：None / Points / Tabby / Tuxedo / Cow / Calico / Mustache
- 图片中真实存在的配饰

### 4. 写分析 JSON

以：

```text
assets/analysis-template.json
```

为模板写入临时文件，例如 `D:\temp\my-cat-analysis.json`。

### 5. 生成 .typincat

```bash
node skills/My-CAT/scripts/build_typincat.mjs <analysis.json> <output.typincat>
```

### 6. 回读验证

```bash
node skills/My-CAT/scripts/inspect_typincat.mjs <output.typincat>
```

确认 `look.json`、猫名、关键颜色与 paint 尺寸。

### 7. 直接导入生效

先预览：

```bash
node skills/My-CAT/scripts/install_typincat.mjs <output.typincat> --dry-run
```

退出 TYPINCAT 后安装当前猫：

```bash
node skills/My-CAT/scripts/install_typincat.mjs <output.typincat>
```

Windows 默认存档目录：

```text
%USERPROFILE%\AppData\LocalLow\TypingWithLove\TypingWithLove
```

脚本会备份旧文件，并在替换前自动把当前猫保存到第一个空槽位 `cats/slot1` 到 `cats/slot5`，命名为“原版小猫”。这样原来的猫不会消失，用户可在调整小猫界面点“使用”切回。

脚本随后写入 `look.json` 与 5 张 paint PNG，缺失的 paint 用透明 PNG 补齐。若 5 个槽位都已占用，会跳过自动保存并在输出里给出警告；旧文件仍保留在备份目录。

如需跳过自动保存，可加 `--no-preserve`。如需恢复最近一次替换前的状态：

```bash
node skills/My-CAT/scripts/install_typincat.mjs --dir "D:\TYPINGCATAppData" --restore-latest
```

写入后必须重新启动 TYPINCAT：

```bash
node skills/My-CAT/scripts/bootstrap_typincat.mjs --dir "D:\TYPINGCAT" --start
```

只有完成写入并提示重启后，才能说“已生成并直接导入生效”。

如果 Agent 无法结束正在运行的 TYPINCAT，则不要强行写存档；提示用户先退出。

## 何时使用 paint 图层

程序花纹只有 7 类。以下情况优先用 paint：

- 不对称斑点
- 复杂脸花纹
- 特殊白毛形状
- 图片独有斑点、胎记、颜色边界

paint 尺寸：

```text
head.png  512x512
body.png  512x512
armL.png  128x512
armR.png  128x512
tail.png  128x512
```

## 输出检查清单

- [ ] 用户提供了至少一张猫图
- [ ] TYPINCAT 已部署到 `D:\TYPINGCAT` 或已有可用安装
- [ ] 分析 JSON 已生成
- [ ] `build_typincat.mjs` 成功
- [ ] `inspect_typincat.mjs` 成功
- [ ] `install_typincat.mjs --dry-run` 路径正确
- [ ] TYPINCAT 已退出后再写存档
- [ ] 原猫已自动保存到空槽位，或已明确确认槽位已满
- [ ] 安装后已提示用户重启
- [ ] 未修改 TYPINCAT 程序代码，原版动画全部保留

## 资源

- `scripts/bootstrap_typincat.mjs`：从 GitHub 部署 TYPINCAT 到 D 盘
- `scripts/build_typincat.mjs`：分析 JSON → `.typincat`
- `scripts/inspect_typincat.mjs`：回读 `.typincat`
- `scripts/install_typincat.mjs`：替换运行时存档，直接生效
- `references/typincat-schema.md`：TYPINCAT 配置格式与存档路径
- `assets/analysis-template.json`：AI 分析输出模板

# My-CAT / TYPINGCAT Agent 执行约定

当用户说：

```text
帮我把github上作者FEFKNCQ的TYPINGCAT部署到本机D盘，并使用My-Cat技能按照我上传的猫咪图片帮我自定义我的专属桌宠，生成并直接导入
```

按本文件执行。`My-Cat` 指本仓库的 `skills/My-CAT`。

## 硬要求

- 用户必须提供至少一张猫咪参考图片；没有图片时只请求补充，不部署、不生成、不导入
- 不需要询问实拍还是卡通
- 部署目录默认是 `D:\TYPINGCAT`
- 目标是生成 `.typincat` 并直接替换 TYPINCAT 运行时存档
- 只改外观数据，不改 TYPINCAT 程序代码；必须保留原版全部动画效果
- 写入存档前必须退出 TYPINCAT；写入后必须提示用户重启

## 标准流程

1. 读取 `skills/My-CAT/SKILL.md`
2. 检查图片；无图则停止并请求补充
3. 部署或复用 D 盘 TYPINCAT：
   ```bash
   node skills/My-CAT/scripts/bootstrap_typincat.mjs --check-only
   node skills/My-CAT/scripts/bootstrap_typincat.mjs --dir "D:\TYPINGCAT"
   ```
4. 分析猫图，按 `assets/analysis-template.json` 写分析 JSON
5. 生成设定包：
   ```bash
   node skills/My-CAT/scripts/build_typincat.mjs <analysis.json> <output.typincat>
   ```
6. 回读验证：
   ```bash
   node skills/My-CAT/scripts/inspect_typincat.mjs <output.typincat>
   ```
7. 预览安装路径：
   ```bash
   node skills/My-CAT/scripts/install_typincat.mjs <output.typincat> --dry-run
   ```
8. 确认 TYPINCAT 已退出后写入存档：
   ```bash
   node skills/My-CAT/scripts/install_typincat.mjs <output.typincat>
   ```
9. 启动 TYPINCAT 验证：
   ```bash
   node skills/My-CAT/scripts/bootstrap_typincat.mjs --dir "D:\TYPINGCAT" --start
   ```
10. 报告：安装目录、`.typincat` 路径、猫名、是否已替换存档、是否已重启

## 约束

- Agent 不得把 `.typincat` 文件本身当作启动时会读取的存档；必须解包/安装
- 不得在 TYPINCAT 运行时写存档，除非用户明确使用 `--force`
- 不得声称“已导入生效”，除非 `install_typincat.mjs` 实际成功完成
- GitHub 访问需要代理时，调用环境设置 `HTTP_PROXY` / `HTTPS_PROXY`
- 旧存档会被备份到 `typincat-backup-<timestamp>/`，不要主动删除备份
- 替换当前猫前，安装脚本会自动把原猫保存到第一个空槽位 `cats/slot1..5`，命名“原版小猫”；Agent 必须在结果里报告 `preservedTo`
- 若 5 个槽位已满，Agent 必须明确告诉用户原猫只在备份目录中，可用 `--restore-latest` 恢复
- 恢复最近备份：`node skills/My-CAT/scripts/install_typincat.mjs --dir "<persistentDataPath>" --restore-latest`

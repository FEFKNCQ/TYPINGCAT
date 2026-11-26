# TYPINCAT 自定义猫格式参考

TYPINCAT 的自定义猫是参数化 Unity 角色 `.typincat`，不是图片皮肤。

## `.typincat` 文件结构

`.typincat` 本质是 ZIP，内部建议包含：

```text
look.json
name.txt
thumb.png
paint/head.png
paint/body.png
paint/armL.png
paint/armR.png
paint/tail.png
```

`look.json` 必需；`name.txt` 和 `thumb.png` 可选但建议生成；`paint/*.png` 可选。

导入方式：软件内右键小猫 → 调整小猫 → 导入 → 选择 `.typincat`。

## `CatLook` 字段

### 体型

| 字段 | 类型 | 范围 / 说明 |
|---|---|---|
| `chin` | float | 读取时限制到 `0..1`；越小脸越短圆 |
| `width` | float | 读取时限制到 `1..1.4`；越大越胖 |
| `tail` | int | `0 Long`、`1 Bob`、`2 Kirin`；`1` 会被程序转成 `2` |

### 毛色与白区

| 字段 | 类型 | 说明 |
|---|---|---|
| `fur` | Color | 身体主色 |
| `furHead` | Color | 头部毛色 |
| `furTail` | Color | 尾巴毛色 |
| `whiteMarkings` | bool | 是否生成白色胸口 / 爪子 / 嘴部区域 |

Color 是 Unity `JsonUtility` 序列化格式：

```json
{ "r": 0.95, "g": 0.72, "b": 0.45, "a": 1.0 }
```

### 程序花纹

`CatPattern.Make(look)` 生成透明花纹贴图并叠加到 head/body/armL/armR/tail。

| 字段 | 类型 | 说明 |
|---|---|---|
| `pattern` | int | 花纹类型，见下表 |
| `patternColor` | Color | 第一花纹色 |
| `patternColor2` | Color | 第二花纹色 |
| `patternStrength` | float | 花纹强度，建议 `0..1` |
| `patternSeed` | int | 花纹随机种子 |

花纹枚举：

```text
0 None
1 Points
2 Tabby
3 Tuxedo
4 Cow
5 Calico
6 Mustache
```

### 眼睛

| 字段 | 类型 | 说明 |
|---|---|---|
| `eyeLeft` | Color | 左眼虹膜色 |
| `eyeRight` | Color | 右眼虹膜色；可与左眼不同 |
| `pupilLeft` | Color | 左瞳孔色 |
| `pupilRight` | Color | 右瞳孔色 |

### 配饰

| 字段 | 类型 | 说明 |
|---|---|---|
| `roundEars` | bool | 圆耳 |
| `wings` | bool | 翅膀 |
| `halo` | bool | 光环 |
| `bow` | bool | 蝴蝶结 |
| `hat` | bool | 帽子 |
| `bell` | bool | 铃铛 |
| `glasses` | bool | 眼镜 |
| `bowColor` | Color | 蝴蝶结色 |
| `hatColor` | Color | 帽子色 |
| `collarColor` | Color | 项圈 / 铃铛色 |

`ruff` 字段在 `LookStore.FromJson()` 中被强制为 `0`，生成时直接写 `0`。

### 环境配色

这些字段不是猫本身，但会进入 `.typincat`：

```text
keyboardFrame
keycap
keycapAccent
mouse
mousePad
box
tape
```

## 手绘 paint 图层

`CatPaint` 保存 5 张 RGBA PNG。尺寸必须严格匹配：

| 文件 | 尺寸 |
|---|---|
| `paint/head.png` | 512 × 512 |
| `paint/body.png` | 512 × 512 |
| `paint/armL.png` | 128 × 512 |
| `paint/armR.png` | 128 × 512 |
| `paint/tail.png` | 128 × 512 |

paint 图层背景透明，只画需要叠加的花纹、斑点、白毛边界，不画整只猫。

程序化花纹 UV：

```text
HeadMin  = (-0.56, -0.40)
HeadSize = ( 1.12,  1.00)

BodyMin  = (-0.80,  0.00)
BodySize = ( 1.60,  1.70)
```

## AI 图片分析映射建议

| 图片特征 | 映射 |
|---|---|
| 头 / 身 / 尾颜色 | `furHead` / `fur` / `furTail` |
| 白色胸口爪子 | `whiteMarkings = true` |
| 圆脸短嘴 | `chin` 偏低 |
| 胖猫 | `width` 接近 `1.3` |
| 圆耳 | `roundEars = true` |
| 长尾 | `tail = 0` |
| 麒麟尾 / 短尾 | `tail = 2` |
| 暹罗重点色 | `pattern = 1` |
| 虎斑 | `pattern = 2` |
| 黑白燕尾服 | `pattern = 3` |
| 黑白奶牛 | `pattern = 4` |
| 三花 | `pattern = 5` |
| 嘴部重点色 | `pattern = 6` |
| 不对称 / 复杂花纹 | `pattern = 0` 并用 paint 图层补偿 |

不要把图片中不存在项圈、帽子、蝴蝶结强行识别为配饰。

## 直接替换存档（绕过导入按钮）

界面“导入小猫”的最终效果是把 `.typincat` 解包并保存为运行时存档：

```text
<persistentDataPath>/look.json
<persistentDataPath>/paint/head.png
<persistentDataPath>/paint/body.png
<persistentDataPath>/paint/armL.png
<persistentDataPath>/paint/armR.png
<persistentDataPath>/paint/tail.png
```

Windows 绿色版通常对应：

```text
%USERPROFILE%\AppData\LocalLow\TypingWithLove\TypingWithLove
```

槽位目录：

```text
<persistentDataPath>\cats\slot1
<persistentDataPath>\cats\slot2
<persistentDataPath>\cats\slot3
<persistentDataPath>\cats\slot4
<persistentDataPath>\cats\slot5
```

每个槽位内部也是：

```text
look.json
name.txt
thumb.png
paint/*.png
```

注意事项：

- `.typincat` 文件本身不会在启动时自动读取，必须先解包
- 替换当前猫存档前必须退出 TYPINCAT，否则退出时可能把内存中的旧猫保存回去
- 替换后必须重新启动 TYPINCAT 才会生效
- 缺失的 paint 层应写透明 PNG，模拟 `CatPaint.Load(clearMissing: true)`
- 写入槽位仍需用户在界面点“使用”该槽位，不能自动切换当前猫

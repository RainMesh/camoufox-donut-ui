# Camoufox Donut UI

面向 [**Camoufox Profile Manager**](https://github.com/polyackiy/camoufox-profile-manager)（适配 **v0.7.3**）的纯前端 UI 皮肤与交互优化，参考 Donut Browser 的极简风格设计。

> **仅替换静态前端页面（HTML / JS / CSS）**：不修改官方可执行文件、不改动后端逻辑与用户数据，安装前自动备份原版界面，可随时一键还原。

---

## 界面预览

### 深色模式 · 配置列表

![深色模式配置列表](docs/screenshots/dark-overview.png)

### 横向 3 列代理快选弹窗

![横向三列代理快选](docs/screenshots/dark-proxy-grid.png)

### 浅色模式 · 代理库

![浅色模式代理库](docs/screenshots/light-proxies.png)

---

## UI 与交互优化

- **明暗双主题 + 偏好持久化**：支持浅色 / 深色一键切换，并记忆界面语言、主题、分组视图与折叠状态，重启不丢失。
- **分组折叠与自然排序**：顶部快捷分组栏支持按分组折叠 / 展开、一键全折叠与 A–Z 自然排序。
- **彩色标签与正反向筛选**：行内快捷增删彩色标签（支持删除线归档态），顶部支持「已贴 / 未贴」快速筛选。
- **横向 3 列代理快选面板**：点击代理直接平铺多节点，内置离线 SVG 国旗、住宅 / 机房视觉分层与地区筛选。
- **延迟前置 + 去重一键测速**：延迟分级着色展示，批量测速按独立代理节点自动去重。
- **完整兼容上游 v0.7.3**：保留官方全部配置项与三语支持（简体中文 / English / Русский）。

---

## 快速安装（无需 Node.js）

1. 安装官方原版 [**Camoufox Profile Manager v0.7.3**](https://github.com/polyackiy/camoufox-profile-manager/releases)。
2. 从本仓库 [**Releases**](../../releases) 下载最新 `camoufox-donut-ui-*.zip` 并解压。
3. **Windows**：
   - 双击 **`安装Donut界面.bat`**（自动定位安装目录、备份原版 `webui` 并安装；软件开着时按 `F5` / `Ctrl+R` 刷新即可）。
   - 随时可双击 **`还原原版界面.bat`** 恢复原版界面。
   - 不想改动原版文件，可直接双击 **`零侵入启动Donut界面.bat`** 临时体验。
4. **macOS / Linux**：

```bash
CPM_WEBUI_DIR=/path/to/camoufox-donut-ui/dist camoufox-pm
```

---

## 从源码构建

环境要求：Node.js 20+

```powershell
cd web
npm ci
npm test
$env:NEXT_EXPORT="1"; npm run build
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-to-camoufox.ps1
```

自定义安装目录可通过 `-CamoufoxDir` 指定：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-to-camoufox.ps1 -CamoufoxDir "D:\Tools\Camoufox"
```

---

## License & Credits

- **MIT License**（详见 [LICENSE](LICENSE)）。
- 基于 [polyackiy/camoufox-profile-manager](https://github.com/polyackiy/camoufox-profile-manager)（MIT，见 [UPSTREAM-LICENSE](UPSTREAM-LICENSE)）的前端代码进行界面美化。
- 离线国旗图标来自 [lipis/flag-icons](https://github.com/lipis/flag-icons)（MIT）；视觉风格灵感来自 [Donut Browser](https://github.com/donutbrowser/donutbrowser)。

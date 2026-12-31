# PaperForge

[打开工作台](https://eason20050822.github.io/paperforge/) · [下载离线版 ZIP](https://eason20050822.github.io/paperforge/PaperForge.zip) · [构建与验收](https://github.com/eason20050822/paperforge/actions/workflows/deploy-pages.yml)

在浏览器里读 PDF、整理精读笔记、横向比较文献，最后导出 A4 合集、综述草稿或组会周报。无需账号、API 密钥或后端服务。

![PaperForge 双栏精读工作台，左侧显示可选文本的 PDF，右侧是结构化笔记](docs/assets/studio.png)

## 开始阅读

- **离线使用**　解压后双击 `PaperForge.html`，推荐使用近期版本的 Chrome 或 Edge。克隆仓库后也可运行 `.\start_local.ps1`。两种方式都直接打开单文件，无需安装 Node.js。
- **网页使用**　首次联网打开并完成静态资源缓存后，可在原浏览器离线重开。需要从第一次启动就断网时，使用单文件版。
- **导入**　拖入 PDF 或点「导入 PDF」批量选择。点击论文标题可修改题录。在右上角更多菜单中查看首页文本。年份只作初填，正式引用前请核对原文。
- **精读**　选中文字后点「摘录到笔记」，摘录保留页码和高亮位置。点击摘录旁的页码即可回到原文。扫描图像需先做 OCR，受密码保护的文件需先解锁。
- **检索**　按 `Ctrl+K` 或 `⌘K` 搜索标题、作者、标签、精读字段及摘录。空格分隔多个关键词，用方向键选择，回车打开。左右方向键翻页，`Esc` 退出专注阅读。

内置 6 篇原创教学示例，每篇配有 4 页 PDF、书签、笔记和摘录。**题录、作者和实验数据均为虚构练习材料，请勿正式引用。**

## 对比与排版

| 任务 | 操作 |
| --- | --- |
| 横向对比 | 选择 2–12 篇文献。按标签和阅读状态筛选，点击列名排序，进入「设置列」增删或移动列。自定义列可以直接填写。 |
| 复制表格 | 按当前筛选结果和排序复制 Markdown 或 LaTeX。下拉菜单可预览和下载。中文 LaTeX 建议用 XeLaTeX、ctex 和 booktabs。 |
| 精读合集 | 在「导出中心」选择文献，按 `Ctrl+P`，选 A4 纵向、100% 缩放并关闭浏览器页眉页脚。每组最多排三列对比维度，长内容分段续排。 |
| 综述草稿 | 按首个标签或年份组织，引用按首次出现的顺序编号。草稿取自笔记，请补写综合讨论并核对参考文献。 |
| 组会周报 | 可一键选中本周一以来标为「已吃透」的文献，填写下周计划后下载 Markdown。 |
| 单篇笔记 | 使用精读笔记栏右上角的下载按钮，生成含原文摘录与 BibTeX 的 Markdown。 |

## 数据与备份

PDF 原件与笔记分开存入 IndexedDB。浏览器本地存储还保存界面偏好、阅读页码和未完成写入的临时记录。网页只请求自己的静态资源，论文和笔记不会上传。

**网页版、单文件版和不同浏览器的文献库相互独立。** 在「数据与备份」导出整库 JSON，再到目标环境导入。备份包含 PDF 原件、笔记、摘录和高亮、阅读页码、矩阵列与周报计划。导入会先校验整包，再合并文献。遇到相同 ID 时，确认后会用备份记录覆盖本地版本。

备份未加密，请妥善保存。更换设备、移动离线文件或清除浏览器数据前先备份。无痕窗口不适合长期保存，超大文献库的备份与恢复受浏览器可用内存和磁盘配额限制。

## 本地开发

使用 Node.js 24 和 npm。应用基于 Vite、React、TypeScript、Tailwind CSS、PDF.js、idb 与 Lucide。静态部署使用相对资源路径和 Hash 路由。

```sh
npm ci
npx playwright install chromium
npm run dev
```

```sh
npm run check          # 类型检查、Vitest、网页构建、单文件构建和 Playwright
npm run build          # dist/
npm run build:offline  # standalone/PaperForge.html
npm run screenshot     # 使用构建好的离线版重新拍摄截图
```

Windows 也可以运行 `.\start_local.ps1 -Dev` 启动开发服务器。示例 PDF 已随仓库提交。需要重新生成时，安装 Python 的 ReportLab 后运行 `python scripts/examples.py`。

推送到 `main` 后，GitHub Actions 运行完整验收，打包离线 ZIP 并部署到 GitHub Pages。拉取请求只运行验收。

[MIT 许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.txt)

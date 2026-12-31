# PaperForge Pro v3

[打开工作台](https://eason20050822.github.io/paperforge/) · [下载离线 ZIP](https://eason20050822.github.io/paperforge/PaperForge.zip) · [构建与验收](https://github.com/eason20050822/paperforge/actions/workflows/deploy-pages.yml)

在浏览器里从原文查证据、截取公式、对读两篇论文，再把页码和引用放进相关工作。PDF、笔记、图谱、搜索索引和写作稿都保存在本机。无需注册、后端或模型服务。

![精读台中的原文、框选位置、截图说明和文字摘录](docs/assets/snip.png)

## 从示例走一遍

解压后双击 `PaperForge.html`，推荐近期版本的 Chrome 或 Edge。单文件内含 PDF.js、字体、Worker 和示例，首次打开就可以断网。网页版首次联网加载、完成静态资源缓存后，可在同一浏览器离线重开。

网页版更新时会校验首页、脚本、样式和字体。文件齐全后下次打开即可使用新版本。若仍在旧界面，等当前笔记显示「已保存」后联网刷新即可。无需清除浏览器数据。

1. 按 `Ctrl+K` 或 `⌘K`，输入 `"duplicate source"`。从「PDF 正文原句」打开 TrustED 第 2 页，点「摘录本句」。
2. 按住 `Alt` 拖过同页的公式，或点工具栏「框选截图」后拖动。把类型改为「公式」，记下分子和分母的含义。
3. 到文献库清空选择，勾选 TrustED 和 TailLink，点「并排阅读」。在顶部记录两篇论文怎样处理长尾实体，按 `Ctrl+Enter` 写入图谱。
4. 返回文献库，在「对比矩阵 → 研究空白」查看不同方法覆盖的场景，再到「相关工作」选文献、插入带页码的摘录，导出 Markdown 或 LaTeX。

六篇原创教学档案各有四页 PDF，覆盖实体消歧、领域知识图谱和大模型评测。DomainKG、Beyond Accuracy 和 CalibRAG 分别带有图、表和公式摘录。**示例题录、作者和实验数据均为虚构练习材料，请勿正式引用。** 旧库可在「设置与备份」补入新版示例，原档案和笔记会保留。

## 搜到原句，回到原页

导入或打开文献库后，PDF.js 在后台逐页读取文本。正文索引由独立 Web Worker 构建，进度可在侧栏、搜索框或设置中查看。索引期间可以阅读、记笔记和搜索已完成的页面。刷新后从本地分页缓存继续。

![检索 evidence，限定 2024 至 2025 年，左栏显示题录和笔记，右栏显示命中页码与原句](docs/assets/search.png)

- **组合查找**　空格分隔的正文关键词要在同页出现。用双引号匹配连续短语。正文查 `"AI"` 只匹配独立的英文词，查 `ai` 也能找到 `training`。支持中文跨行和英文断词。可按起止年份、阅读状态、标签和完成情况筛选，也可以只看摘录或正文。正文命中数按页统计。
- **回查证据**　按上下键选择结果，回车跳到原文。命中栏可以在同页切换位置、摘录整句，或返回原搜索结果。书签、缩略图、双页和适应页宽都可在工具栏切换。
- **图文摘录**　选中文字后可打四色高亮。框选时在单页内拖动，选区按显示尺寸的两倍从 PDF 重新渲染为 PNG。右栏按颜色过滤，点图放大，点页码返回原位置。描述和手写公式备注也能检索。
- **识别范围**　扫描页可直接框选。正文检索需要可读取的文本层，纯图片需先做 OCR。多栏、复杂公式和断行可能影响文本顺序或句界，引用前请核对原页。设置中的「重建索引」只重建缓存。

<details>
<summary>精读、双页与框选过程</summary>

![左侧为可选中文字的 PDF，右侧为自动保存的精读卡](docs/assets/studio.png)
![双页阅读与精读卡片](docs/assets/spread.png)
![在原始 PDF 画布上框选架构图](docs/assets/region.png)

</details>

## 比较方法与证据

![双篇阅读中的独立页码、对照记录与图谱入口](docs/assets/split.png)

选中两篇有附件的文献，可以独立翻页和缩放，也可以按两篇的页数比例同步翻页。手机上通过左右篇标签切换。「核心差异点」建立无向对比关系。「承接」和「改进」从左篇指向右篇，需要换方向时先交换左右。记录保留两侧页码，可通过图谱、全文搜索或对照历史回到原位置。

普通对比表支持 2–12 篇文献，可按状态或标签筛选、增删列、左右移列、按值排序，复制 Markdown 或 LaTeX `booktabs` 表格。中文表格建议使用 XeLaTeX 和 ctex。

![方法与研究场景的热力矩阵，选中空白格时列出邻近证据](docs/assets/heatmap.png)

「研究空白」按当前选择或全库筛选。行是方法类别，列可切换为数据集、研究场景、评测维度或局限主题。再指定评测维度即可比较相同指标下的覆盖情况。同篇论文在同一格只计一次。

点有数字的格子查看文献与局限，点空白格查看相邻方法和研究线索。**空格只说明当前样本没有记录到该组合。** 先检查「分类待补充」，再据此扩展检索。自动分类来自本地规则、题录和笔记，手动填写的方法、数据集与评测维度优先。矩阵支持导出 Markdown。

<details>
<summary>关系图谱与概念节点</summary>

![力导向图谱与双篇对照记录](docs/assets/graph.png)

共享的标签、数据集或研究主题会形成概念节点。可切换力导向与年份布局、筛选关系、拖动和缩放。单击文献预览方法与局限，双击打开精读台。自动连线只表示共享概念，引用关系需要对照原文确认。

</details>

## 写相关工作

![按主题展开的文献证据、两节正文和带国标参考文献的实时预览](docs/assets/writing.png)

**一页范例《从实体消歧到事实核验》**　[带引用键的原稿](docs/example/source.md) · [Markdown 成稿](docs/example/related_work.md) · [A4 样张](docs/example/related_work.pdf) · [TeX 与 BibTeX 工程](docs/example/related_work.zip)

范例使用六篇虚构教学文献。要复现它，在新建的示例库中打开「相关工作 → 选择文献 → 全选当前结果」，按原稿的三个小节分别粘贴正文，选择 GB/T 7714-2015。已有库补入示例后，若引用键不同，请以证据卡上的键为准。

1. **准备证据**　在「相关工作 → 选择文献」维护本稿的证据清单，按首个研究主题或标签分组。打开真实文献，回看原页后点「标记已核对」。更改方法、局限、摘录、附件或主要题录后需重新核对。示例预先标记，导出时仍注明教学用途。
2. **分节写作**　按主题建节或自定义标题，调整顺序。把光标放到段落中，点证据卡插入方法、局限、带页码的摘录或引用。图表证据带入说明、备注和页码。正文、小节、清单、核对状态和格式自动保存。
3. **检查引用**　支持 `[@chen2025]`、`[@chen2025, p. 4; @wu2023]`、`\cite{chen2025,wu2023}`。文内标出悬空键、重名键和待核对文献。点「检查引用」定位错键，点「未引用」检查遗漏。点卡片上的引用键可校正出版类型、卷期页码、出版者和网址，保留原始 BibTeX。唯一键改名时可以同步改写文内引用。
4. **生成稿件**　切换预览、Markdown、LaTeX。未解析的键会阻止生成正式 TeX 和 BibTeX，仍可下载 Markdown 草稿。`Ctrl+P` 在写作台打印正文和已引文献，在导出中心打印精读合集。

| 输出样式 | 本地处理方式 |
| --- | --- |
| [GB/T 7714-2015](https://lib.tsinghua.edu.cn/wj/GBT7714-2015.pdf) | 顺序编码，按来源区分期刊、会议、图书、学位论文、报告和网络资料等 |
| [IEEE](https://journals.nauss.edu.sa/JISCR/en/libraryFiles/downloadPublic/52) | 顺序编码，按文献类型排作者、出处、卷期和页码 |
| [ACL](https://acl-org.github.io/ACLPUB/formatting.html) | 作者年份制，列作者全名 |
| [APA 7](https://apastyle.apa.org/instructional-aids/reference-examples.pdf) | 作者年份制，姓氏和名字首字母，区分同年作品 |

国标选项固定为 **2015 版**。如院系明确采用 [GB/T 7714-2025](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=C6CE52E55AC09B9C79A20AEA77CEDD14)，请按对应模板调整。格式化依据本机题录，缺失的出版信息需要补齐，姓名拆分、期刊缩写、大小写和特殊文献请在提交前复核。

「LaTeX + BibTeX」下载 `related_work.zip`。解压到同一目录，安装含 ctex、Fandol、geometry 和 hyperref 的 TeX 环境后执行以下命令。

```sh
xelatex related_work.tex
xelatex related_work.tex
```

`related_work.tex` 已包含按所选格式排好的参考文献，可独立编译。`references.bib` 只收录已引条目，可交给学校模板继续排版。正文按普通文本排版，除支持的引用标记外，LaTeX 特殊字符按字面转义。

## 日常阅读与导出

- 拖入多个 PDF 或点「导入 PDF」。加密文件需先解锁。点击标题编辑题录，七栏笔记、状态、标签与星级自动保存。按左右方向键翻页，按 `Esc` 退出专注阅读。
- 单篇 Markdown 直接内嵌 PNG。若编辑器限制内嵌图，选「更多论文操作 → 笔记与图片 ZIP」，解压后保留图片目录。双篇记录会随任一端的单篇笔记导出。
- 在「导出中心」选择文献，打印选 A4 纵向、100% 缩放，关闭浏览器页眉页脚。合集包含封面、目录、笔记、图文摘录、两端都入选的对照记录和分组对比表。
- 综述草稿按标签或年份生成框架。组会周报可选本周一以来标为「已吃透」的文献，填写下周计划后下载 Markdown。

<details>
<summary>题录导入与可选的模型辅助</summary>

## 先收题录，后补原文

| 手头的材料 | 操作 |
| --- | --- |
| BibTeX 文本或文件 | 点「导入题录」粘贴多条记录，或打开 `.bib` 文件。离线解析，按标题、DOI、arXiv 编号去重。核对预览后批量建卡，解析失败的条目会提示行号。 |
| DOI | 在「DOI / arXiv」粘贴编号或链接，如 `10.1038/nature14539`。点击「查询题录」向 [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) 查询。 |
| arXiv 编号 | 例如 `1706.03762`。默认从 [DataCite](https://support.datacite.org/docs/api-get-doi) 读取 arXiv 的 DOI 登记题录。也可选择 [arXiv 原生 Atom 接口](https://info.arxiv.org/help/api/user-manual.html)。若浏览器拦截跨域请求，可改用登记题录或粘贴对应版本的 BibTeX。 |
| 已有题录，刚拿到 PDF | 打开题录，点「关联本地 PDF」。原题录、标签和手写笔记都会保留。 |
| 已有 PDF，题录不齐 | 精读笔记右上角「更多论文操作」→「补全题录」。核对预览再更新当前题录和 BibTeX。 |

机构名中有逗号或 `and` 时，在 BibTeX 中给整个名称套一层花括号，如 `author = {{Centre for Language and Vision} and Li, Qian}`。导入后两位署名会分别保留。常用 TeX 重音写法会显示为 Unicode，如 `M{\"u}ller` 显示为 Müller。

查询只向界面显示的来源提交编号。返回的题名、作者、年份、摘要会填入对应字段，BibTeX 在本地生成。来源未提供摘要时留空，可点击标题手动补录。断网时仍可导入 BibTeX、浏览摘要、写笔记和关联附件。

## 可选的精读辅助

默认关闭。在「设置与备份」开启精读辅助，填写服务地址、实际模型名和读取页数，保存后在精读台点击「AI 提取首稿」。

| 服务 | 地址示例 | 输出约束 |
| --- | --- | --- |
| llama-server | `http://127.0.0.1:8080/v1` | `/chat/completions` 的 `response_format.json_schema` |
| Ollama | `http://127.0.0.1:11434` | `/api/chat` 的 `format` |
| OpenAI 兼容服务 | `https://example.org/v1` 或完整的聊天补全 URL | 需要支持严格 JSON Schema |

每次提取只将当前 PDF 前 1–5 页的纯文本（默认 3 页，最多 18,000 字符）与固定提取指令发送到指定端点。PDF 原件、手写笔记和其他文献均不参与请求。**使用远程端点会将上述文本发往该服务。** 仅在本机处理时请选择可信的本机服务和本地模型。密钥仅存于当前页面内存，刷新后需重填。

「AI 草稿·待核对」会并排保留原笔记与七栏建议。逐栏点击「采纳」或「还原」。采纳后若再手动编辑，可展开查看原内容。结束核对会清除草稿和还原记录，已采纳内容保留。请回到原文核对指标与引用。

服务需允许当前页面来源的跨域请求。本机连接还可能需要浏览器授予本地网络权限。连接失败、超时、输出截断或字段校验失败时，原笔记保持不变。应用不会自动改投其他服务。

</details>

## 备份和旧库升级

**升级、移动单文件、清理浏览器数据或更换电脑前，请先从「设置与备份」导出整库 JSON。** 网页版与本地文件、不同浏览器和不同配置文件的存储相互独立。无痕窗口不适合长期使用。

- v3 沿用 v1、v2 的 `PaperForge` IndexedDB。原文、笔记和图表存入本地库，正文文本存入可再生的 `PaperForge.fulltext`。恢复备份会从原件重建索引。
- 导入兼容 v1、v2、v3 JSON。备份包含题录、PDF、精读笔记、图文摘录、关系与对照页码、模型草稿和还原记录、写作稿、阅读位置和矩阵设置。模型地址与密钥不写入备份。含用户新增的 v3 字段时使用版本 3，只有旧版字段时保留版本 2 的封装。
- 恢复前先校验备份，合并文献时仅同 ID 记录会在确认后被覆盖。备份带写作稿时会恢复该稿。旧备份未带文稿时保留当前正文，受影响的证据需重新核对。
- JSON 含原文和笔记，未加密，请妥善保管。大库导入与导出受浏览器内存、磁盘配额限制。

## 本地开发

使用 Node.js 24 和 npm。应用基于 Vite、React、TypeScript、Tailwind CSS、PDF.js、idb、d3-force 和 Lucide，采用相对资源路径与 Hash 路由。Windows 可用 `.\start_local.ps1` 打开已构建的单文件，或使用 `.\start_local.ps1 -Dev` 开发。

```sh
npm ci
npx playwright install chromium
npm run dev
```

```sh
npm run check           # 类型检查、Vitest、网页、单文件与 ZIP 构建、Playwright
npm run build           # dist/
npm run build:offline   # standalone/PaperForge.html 和 PaperForge.zip
npm run test:migration  # 真实历史发布版的原库升级和 JSON 恢复，需要完整 Git 历史
npm run bench:index     # 中英文合成负载上的索引测试
npm run verify:tex      # 四种文稿实编译，需要本地 Tectonic 和已缓存的依赖
npm run screenshot      # 在断网浏览器中重拍 9 张高清截图
npm run verify:pages    # 部署后核对公网提交号、所有静态文件和离线使用流程
```

示例 PDF 已提交。重建时安装 Python 的 ReportLab，运行 `python scripts/examples.py`。模型协议测试使用临时本机 HTTP 模拟服务，无需密钥。推送 `main` 后，GitHub Actions 运行验收和历史版本迁移，随后把静态站点和离线 ZIP 发布到 Pages。拉取请求只运行验收。

[验收说明](docs/verification.md) · [MIT 许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.txt)

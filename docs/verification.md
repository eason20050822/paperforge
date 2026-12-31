# PaperForge Pro v3 验收

[工作台](https://eason20050822.github.io/paperforge/) · [离线 ZIP](https://eason20050822.github.io/paperforge/PaperForge.zip) · [发布清单](https://eason20050822.github.io/paperforge/release.json) · [Actions](https://github.com/eason20050822/paperforge/actions/workflows/deploy-pages.yml)

## 复现

使用 Node.js 24、npm 和 Chromium。先运行 `npm ci` 与 `npx playwright install chromium`。在 Linux 上可使用 `npx playwright install --with-deps chromium`，另需安装支持中文的字体。

| 命令 | 检查内容 |
| --- | --- |
| `npm run check` | TypeScript、Vitest、静态站点、单文件和 ZIP、发布清单、Playwright、缓存网页与下载版断网验收 |
| `npm run test:migration` | 从 Git 历史取实际发布的 [v1](https://github.com/eason20050822/paperforge/commit/025e89be5400ad73f0e403718bbf041602b1e596) 与 [v2](https://github.com/eason20050822/paperforge/commit/0fb07a09af8b6e2a9e833b9b15eaaa7d3ddc570a)，需要完整历史和已构建的 ZIP |
| `npm run bench:index` | 从 24 页原创示例抽取文本，生成可重复的中英文负载，验证命中数与批量删除 |
| `npm run verify:tex` | 浏览器断网导入合成题录，下载四种样式的工程，使用本机 Tectonic 编译，检查未解析引用、缺字和错误 |
| `npm run screenshot` | 在独立、断网的 Chromium 上拍摄 9 张 3008 × 1920 的 PNG，写入 [assets](assets/) |
| `npm run verify:pages -- --local` | 在临时本地端口提供构建产物，核验 HTTP 响应、文件清单、缓存和解包后的四阶段操作 |
| `npm run verify:pages` | 从 GitHub Pages 获取发布清单，比对本地 HEAD、版本以及线上文件的 SHA-256，再实测网页与 ZIP。此项需要联网 |

`verify:tex` 是可选的开发验收。默认只读本机 TeX 包缓存。首次准备测试环境时，可在联网环境设置环境变量 `TECTONIC_FETCH_PACKAGES=1`，允许 Tectonic 下载缺少的依赖。它处理的内容限于脚本内置的测试文献。用户导出 TeX、Markdown 和浏览器打印均无需安装 Tectonic。

## 回归范围

| 路径 | 断言 |
| --- | --- |
| [正文检索](../tests/fulltext.spec.ts) | 中英文、短语、英文词界、跨字体缩写、年份、状态、标签与完成情况。打开结果直达原页，切换同页命中并摘录原句。返回结果恢复筛选，新检索从空白开始。验证缓存重用、重建、删除和同 ID 附件替换。 |
| [框选](../tests/region.spec.ts) | 按钮与 Alt 反向框选，缩放后锚点、放大图、颜色筛选、图注、公式备注，PNG、Markdown、资源包、打印和 JSON 图像一致性。损坏图片不覆盖原库。 |
| [双篇与矩阵](../tests/comparison.spec.ts) | 独立和同步翻页，交换顺序，写入图谱，编辑、搜索、备份恢复后返回双页记录。核对筛选范围、评测维度、空白格、分类修正和 Markdown。 |
| [写作台](../tests/writing.spec.ts) | 证据核对、分节、光标插入、缺失和重复键、组引修复、机构作者与重音字母、出版项校正、未引用清单、四种样式、Markdown 与 TeX、刷新、打印和备份。 |
| [长文和分页](../tests/resilience.spec.ts) | 在本地生成 160 页 PDF，其中一页没有文字，定位第 149 页。导出 12 篇笔记，逐页读回 A4 PDF，检查 6 张图、超长标题、84 行记录、连续长词和对照末尾。另检查 115 段写作正文与末尾的参考文献。 |
| [离线包](../tests/portable.spec.ts) | 解压到全新目录，仅打开一个 HTML，断网完成正文检索、截图、对照、热力矩阵和带页码写作，重开后导出工程与备份。 |
| [网页版更新](../tests/cache.spec.ts) | 模拟 10 分钟 HTTP 缓存。新版文件都匹配时，从两个入口断网重开。服务端返回旧页面时拒绝切换，原版和同域其他应用的缓存保留。 |

原 v1 和 v2 的测试文件保留。新版浏览器用例会记录脚本异常、控制台错误和预期以外的网络请求，测试与日常文献库隔离。模型和题录接口沿用独立的本地模拟测试。

## 写作与排版范例

在单文件版断网打开六篇教学文献，按[原稿](example/source.md)录入三个小节。重开写作台后导出 [Markdown](example/related_work.md) 和 [TeX 工程](example/related_work.zip)，本机编译得到[一页 A4 样张](example/related_work.pdf)。正文有六个跳转链接。引用页码依次为 TailLink 第 3 页、TrustED 第 3 页、DomainKG 第 2 页、GraphCheck 第 2 页、Beyond Accuracy 第 3 页、CalibRAG 第 2 页。所有数据仅供教学。

## 升级和存储

- 迁移测试用旧版先写入手工笔记，在 v2 另建关系，再在同一浏览器、同一路径换成 v3。比对升级前后的完整文献记录，检索旧原文并补入示例，验证原卡片仍在。
- 另开全新环境恢复旧版 JSON，逐篇比对 PDF 字节、题名、笔记、标签、摘录、图谱边和状态。
- `PaperForge` 继续使用原来的数据表。整库备份不包含可再生成的正文页缓存。`PaperForge.fulltext/pages` 以文献 ID、附件版本和页码定位文本。搜索时在 Worker 的页级倒排表中筛选候选，再核对归一化文本和原始字符位置。

## 性能观察的范围

一次本机测试使用 2,400 页合成文本，共约 298 万字符。内存索引构建约 0.62 秒，保留的堆与缓冲区增量约 26 MiB。查询 `"evidence"`、`graph candidate` 与 `实体消歧`，每组 16 次查询的中位数分别为 2.6、2.2 和 2.3 毫秒。统计只覆盖 Node.js 中的索引和检索逻辑，未计入 PDF 解码、磁盘、Worker 消息和界面渲染。相似文本重复率高，真实论文库的耗时和占用取决于文档、词汇和设备。

打印和引用测试覆盖上述场景。院校模板、特殊出版类型、扫描件、嵌入字体异常和异形页面仍需按原文核查。

# 从实体消歧到事实核验（教学示例）

## 长尾实体的证据来源

实体描述和图邻域为消歧提供了两种线索。TailLink 用实体描述构建类别原型，描述残缺时仍难以区分候选项 [1] (p. 3)。TrustED 利用多条独立路径给候选项加权，孤立节点则只能依靠文本 [2] (p. 3)。要比较两类证据的贡献，可固定候选集，按节点度数分组，分别遮蔽实体描述和邻接关系。

## 可追溯性与独立性

DomainKG 接受了 250 条三元组，其中 240 条能回溯到原句，可追溯率为 96% [3] (p. 2)。但多篇报道可能指向同一来源。如果一份报告被转载七次，GraphCheck 仍只计一条独立证据 [4] (p. 2)。因此，评估证据数量时还需记录原始出处，避免重复计权。

## 核验粒度与拒答

判断生成回答是否可靠，需要说明评测单位和分母。将整段回答拆为断言后，评测与人工判断的一致性 κ 从 0.73 升至 0.81，但跨句指代仍会造成误判 [5] (p. 3)。CalibRAG 在 900 个问题中回答了 720 个，其中 61 个答错，选择性风险为 8.47% [6] (p. 2)。比较允许拒答的系统时，应先固定覆盖率。

## 参考文献

[1] WU M, HE J. TailLink: Few-Shot Entity Linking for Long-Tail Mentions\[R\]. PaperForge · 示例研究 04, 2023. 〔教学示例〕

[2] CHEN L, ZHANG Y, WANG R. TrustED: Trustworthy Entity Disambiguation via Evidence-Aware Graph Reasoning\[R\]. PaperForge · 示例研究 01, 2025. 〔教学示例〕

[3] LIU E, SUN Z. DomainKG: Building Domain Knowledge Graphs from Scientific Literature\[R\]. PaperForge · 示例研究 02, 2024. 〔教学示例〕

[4] TAN S, LUO N. GraphCheck: Auditing Relations in Evolving Knowledge Graphs\[R\]. PaperForge · 示例研究 05, 2024. 〔教学示例〕

[5] ZHOU A, CHEN Y, LI A. Beyond Accuracy: Evaluating Factual Consistency in Large Language Models\[R\]. PaperForge · 示例研究 03, 2025. 〔教学示例〕

[6] XU K, HAN L, BAI J. CalibRAG: Measuring Confidence in Retrieval-Augmented Generation\[R\]. PaperForge · 示例研究 06, 2025. 〔教学示例〕

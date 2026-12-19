# MathPath · 数学推导与复核

数学学习者读到一段模型生成的证明时，需要知道复核者究竟检查了哪一步。MathPath 保存原题、推导、关键假设和复核意见，让读者定位原句、查看上下文，并在适用时用程序独立验算。

**[逐步核对合稿依据](https://zhu-zhiyi.github.io/MathPath/?align=evidence&item=A1r&step=3) · [开题基础与个人贡献](evals/PROJECT.md) · [查看新题实验](evals/revision/README.md)**

**[核对四岗原稿](https://zhu-zhiyi.github.io/MathPath/?align=round) · [试用部分配对](https://zhu-zhiyi.github.io/MathPath/?align=partial) · [使用自己的材料](https://zhu-zhiyi.github.io/MathPath/?align=own) · [复算论文](https://zhu-zhiyi.github.io/MathPath/?align=paper) · [完整功能](USER_GUIDE.md)**

**[下载 Windows 课程预览版 0.6.18](https://github.com/Zhu-Zhiyi/MathPath/releases/tag/v0.6.18-nlp.1)** · [习题与解析](https://zhu-zhiyi.github.io/MathPath/?align=lesson) · [删掉原句再试一次](https://zhu-zhiyi.github.io/MathPath/?align=source&item=T14-4&drop=1)

Windows 用户可下载安装程序或解压便携包，打开侧栏「原句复核」。也可单独下载同一版本的 `MathPath.html`，用浏览器离线打开。两种入口均可复查已存记录。生成新推导才需要配置模型。课程版是独立的预发布版本，程序未做 Windows 代码签名。校验方法见[安装说明](USER_GUIDE.md)。

## 合稿说「相消」，到底消去了什么？

打开[求和题第 3 步](https://zhu-zhiyi.github.io/MathPath/?align=evidence&item=A1r&step=3)，核对有限和末尾两个负项的分母。切换「改动一步」后，最终极限仍相同。读者可以沿分步合稿列出的编号回看两份初稿，再点「逐条查看复核意见」找出复核者核对的是哪一句。若意见只评价全篇，分步定位可能留空。每一步都可以展开完整原文。打开「在本页复算论文的两项结果」还可查看全部变化并逐题追查。

## 从课堂到复核

1. 打开「习题与解析」，看解析 4 和 5。它们都先选了题 3，但一条实际算了向量的像，另一条只谈零空间的维数。选择「对照原题」，看其余解析怎样帮助区分二者，再返回原题练习。
2. 打开「原句缺失」，恢复或移去右陪集的定义，观察首句和提示的不同。在「自己的材料」里输入待查文字时，如原文可能不完整，可以勾选「谨慎提示」。所有候选仍按原来的顺序显示。

## 一分钟读完一条复核记录

打开[四岗原稿](https://zhu-zhiyi.github.io/MathPath/?align=round)看「核查过程 2」。第 4 句给出五个点，第 5 句说明为什么能直接取差。若关注圆周距离是否折返，点「固定第 5 句」，再查看前后文。确认后可下载配对表，或保存含原文的进度文件，之后在「自己的材料」读取。也可以回到[四岗协作](https://zhu-zhiyi.github.io/MathPath/?round=1)查看这次推演中的分工与取舍。

所有定位操作均在浏览器完成。下载仓库后，双击 [docs/index.html](docs/index.html) 也可以离线使用。完整应用生成新推导需要本机的模型连接，见下方启动说明。

## 论文实验与数据

| 读者可以核对的问题 | 数据与结果 |
|---|---|
| [合稿保留了哪些计算？](https://zhu-zhiyi.github.io/MathPath/?align=evidence&item=A1r&step=3) | 18 道新题共享初稿。普通合稿、只要求扩写、分步合稿分别保留 38、36、76 步依据，共 90 步。分步定位在 558 条复核意见中正确处理 440 条，原方法为 393 条。相同留空规则下首选命中比 BM25 少 1 条。[结果、反例和离线复算](evals/revision/README.md) |
| [原句缺失，提示会误指吗？](https://zhu-zhiyi.github.io/MathPath/?align=source&item=V10-8&drop=1) | 留出 24 个主题。删掉原句后，仍突出一句的次数从 208/288 降至 33/288。删掉其他句时，谨慎提示也放弃了一些正确建议。同样提示 230 条，按分差和按逻辑回归得分平均找对 141.7 和 149.6 条，差值的区间包含零。[方案、完整对照与失败案例](evals/source_check/README.md) |
| [哪一步开始出错？](https://zhu-zhiyi.github.io/MathPath/?round=compare) | 同一模型经应用接口运行 48 轮。快速和四岗均命中 24/24 份，平均等待分别为 84.3 秒和 132.6 秒。[逐稿记录与复算](evals/paired/README.md) |
| [两条意见为什么配错了？](https://zhu-zhiyi.github.io/MathPath/?align=priority&item=T19-8) | 在 24 个新主题上，逐条排序找回 211/288 个来源，整轮配对找回 249/288 个。旧提醒之外再看 6 条分歧，可多看到 1 处错配。[材料与等量对照](evals/triage/README.md) |
| [只收到部分意见，怎样找原句？](https://zhu-zhiyi.github.io/MathPath/?align=partial) | 同一批记录保留所有原句，若每轮 12 条意见只留 6 条，在所有选法上逐条命中 73.3%，部分配对命中 77.3%。16 个主题提高，7 个下降，1 个持平。[方法、适用条件与复算](evals/partial/README.md) |

打开随机游走例子，先比较到达概率与吸收时间两句原文。点「对照原关联」再改写分数，页面会重算整轮。也可看[陪集例子](https://zhu-zhiyi.github.io/MathPath/?align=priority&item=T14-4)理解为什么两种方法有分歧时，需要读者来判断。

以下命令只读仓库里的材料。Python 3.10 及以上、Node.js 22 或 24 即可，无需安装额外包或填写密钥。

```sh
python evals/revision/verify.py
node evals/revision/evaluate.cjs --check
node evals/revision/followup.cjs --check
node evals/revision/policy.cjs --check
python evals/revision/verify_policy.py
python evals/paired/score.py
python evals/paired/constructions.py
node evals/triage/evaluate.cjs --check
python evals/triage/verify.py
python evals/triage/audit.py
node evals/triage/diagnostics.cjs
node evals/partial/evaluate.cjs --check
python evals/partial/leave_one.py
node evals/source_check/lessons.cjs
node evals/source_check/train.cjs --check
python evals/source_check/source_data.py
node evals/source_check/evaluate.cjs --check
python evals/source_check/verify.py
```

另有[构造题补充检验](https://zhu-zhiyi.github.io/MathPath/?round=compare&case=construction)，用同样四个请求比较一次四岗和两次快速。点击点集，逐边核对红蓝、旋转与镜像。

## 从一条推导开始

1. 选「四岗协作」，切换主攻和探索，比较两路提交的五个点。合稿选择了更容易手算的一组。点复核可看到它收到的材料。任务和回答来自一次实测，网页只重算十条边。试把末点改成 18，检查哪条边改变了结论。
2. 选「整轮配对」。如果每条论断恰有一条意见，另外几条评语也能帮助定位原句。例子里前两条意见都首选 A，为什么把第一条配给 C 更合适？点击相应的一行，再切换到「四句都改写」看它何时会失败。
3. 在「复算论文」切换打分方法。页面读取本仓库的匿名特征，重新计算 29 份记录的全部配对。点「找一条改错的」可检查整轮方法的失误。完整过程在浏览器里运行，无需登录。下载后双击 [docs/index.html](docs/index.html) 也可离线使用。

### 用自己的材料

在[自己的材料](https://zhu-zhiyi.github.io/MathPath/?align=own)中逐行粘贴推导和意见，或分别读取同一轮的 `record.json` 和 `assessment.json`。已知引用优先。展开「同时查找多条意见」，按实际情况选择。

| 已知条件 | 选项 |
|---|---|
| 多条意见可能在说同一句，或不清楚对应关系 | 逐条查找，允许重复选择同一句 |
| 意见各指向一句且互不重复，有些原句没有意见 | 部分配对，保留没有关联的原句 |
| 已确认每句都有一条意见，且恰好一一对应 | 整轮配对 |

点「换一句」固定所选原文，联合配对只重算其余行。逐条查找与部分配对可手动选择「暂不关联」。点「逐项阅读」看前后文。修改原文或切换查找方式会重置手动选择。

**先查哪些配对**　工作台同时用排序器和字符 TF-IDF 为未固定的原句做联合分配。点击「两法分歧」可并排比较两句原文。「新增提醒」只列出此前没有同分、文字线索不足或改配提示的分歧。两种方法都可能出错，只有读者确认后才会固定。筛选只改变展示范围，配对表仍包含整轮记录。

**保存与导入**　「下载配对表」只记录行号、来源与提示，不能据此恢复原文。「保存进度」保存正文、原始编号和手动选择。可在另一台机器打开同一页面，点「读取推演或进度文件」继续。请妥善保管含正文的文件。工作台不会自动上传材料。

## 从复核意见追到推导依据

[打开逐句实验与核对说明](evals/record_audit/README.md)。48 轮应用输出中，334 条复核意见有对应原句，完整排序器前两句命中至少一个目标 309 次。对照实验另外区分了打分与一一配对的贡献。两路初稿都给出的证明依据，也可能在合稿中被省略。

在仓库根目录运行 `node evals/record_audit/evaluate.cjs --check` 和 `python -B evals/record_audit/verify.py`。前者使用产品代码，后者独立复算数值。单独查看一例可运行 `node evals/record_audit/references.cjs C3vb`。这些是对已公开材料的补充分析，Windows 预览版与离线页面没有改动。

## 复算系统论文中的检索实验

在仓库根目录使用 Node.js 22 或 24。以下命令无需 npm 依赖、登录或网络。均支持 `--json`，不会修改网页或模型文件。

```shell
node evals/check_paper.cjs
node evals/align_reviews.cjs
```

第一条命令重训逐条排序器并核对网页权重，比较相同阅读量下的候选覆盖率。第二条命令保持打分不变，比较逐条首选与整轮匹配。比较概率集的 442 条意见中，按原关联计分，整轮方法改对 78 条、改错 19 条。用 Python 3.10 或更新版本运行 `python evals/verify_alignment.py` 可独立核对主测试和教学题的排序器结果。详见[整轮实验](evals/DEFENSE.md#alignment)。

| 想核对的内容 | 从哪里开始 |
|---|---|
| 四个岗位分别收到哪些材料 | [任务指令和复核输入](research_lab.py) 与[实测记录](evals/DEFENSE.md) |
| 评语怎样找回原句 | [特征与权重训练](evals/claim_ranking/README.md) 与[原始实验设计](evals/claim_ranking/PROTOCOL.md) |
| 同一轮的评语如何互相消除歧义 | [配对条件与预先写定的比较方案](evals/alignment-plan.md)、[浏览器求解器](static/claim_alignment.js) 和[独立复算](evals/verify_alignment.py) |
| 怎样复查论文里从第三升到第一的例子 | 运行 `node evals/trace.cjs transfer 12 5`，见[逐项分差](evals/DEFENSE.md#trace) |
| 只在两句难分时提示备选有何作用 | [相同核对句数下的对照](evals/DEFENSE.md#coverage) 与[计算方法](evals/analysis-protocol.md) |
| 怎样验证课堂视频的两处改动 | [课堂记录入口](static/sidebar_tree.js) 与[连续课时回归测试](tests/test_lecture_sequences.py) |

课堂插件支持选中板书提问，保留问题与课堂条目的关联。见[插件实现](browser-extension/mathpath-canvas/board.js)和[使用说明](USER_GUIDE.md)。

## 先试一个可以验算的案例

1. 点「定位原句」，观察“没有全红组”对应哪一句。切换「查蓝色」看首选是否改变。
2. 点「枚举所有五点组」，看这份染色里的全蓝反例。选一条边可以查看距离，也可以修改规则，复算当前方案。
3. 点「检验所有循环染色」。对均匀排在圆周上的 43 个点，只要等长的边涂同一种颜色，就一定有单色五点组。要避开它，就必须允许等长的边有不同颜色。点圆图上的蓝边可以查看与它等长的边。
4. 「自己的材料」支持逐行粘贴陈述，或选择同一轮的 `record.json`、`assessment.json`。有效引用编号优先，缺少编号时才按文字排序。输入内容不发送给模型。

在线版提供本地检索、独立枚举和自愿反馈。页面没有反馈服务器，填写者可自行选择是否把匿名文件交给项目作者。代码不包含反馈原件或个人研究记录。

参与者可点「试用反馈」生成匿名回执，自主交给邀请者。邀请者下载 [本地整理页](evals/feedback_review.html) 后在浏览器打开，粘贴回执或选择文件，即可归纳完成情况和原话。重复回执会合并，缺少同意的记录会排除。独立人数需另行核实，请勿上传反馈原文。

## 一句话怎样连到验算

在「43 点案例」点「查点集」。工作台将论断 C 排在首位。点「验算意见中提到的五个点」，浏览器会从意见中提取编号，逐边核对。保持默认染色，把下方输入框里最后一个点从 16 改为 18，点「提取并核对这五个点」。这时 3 和 18 的距离为 15，出现一条红边。也可以回到上方，把同一处改成 18 后重新定位。两次都在讨论全蓝五点组，验算结果却不同。

## 运行完整应用

在终端中取得这一分支。以下命令在 Windows PowerShell 和 Python 3.14 环境验证。

```powershell
git clone --single-branch --branch nlp-defense-2026 https://github.com/Zhu-Zhiyi/MathPath.git
cd MathPath
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

打开 [科研页](http://127.0.0.1:8000/research-workbench)，在「研究一个数学问题」选择研究方式。生成新推导需要在本机设置中选择可用的模型连接，会消耗对应额度。已保存记录里的文字回查和引文对照无需再次调用模型。请勿把个人设置、原始研究文件或反馈文件提交到仓库。

- [快速推演](research_lab.py) 是默认方式。先保存草稿和关键前提，再把原题和草稿交给单独的复核请求。中断后可从已保存的草稿继续。
- [四岗协作](research_lab.py) 让主攻和探索并行生成，合稿给出取舍依据，复核只读原题和合稿。新任务共四次生成。可在研究页查看每路的输出或导出 Markdown。见 [真实调用与手算验证](evals/DEFENSE.md)。
- [复核工具](static/review_tools.js) 标明有限检查的范围，按文字定位原句，重复引文支持逐处看原文。点「逐条复核本轮推导」在本机打开本轮材料。也可点「下载本轮复核材料」再通过网页导入。过去的记录仍可读。
- [研究引擎](research_engines.py) 提供可选的本机工具。math-lab 需要 Codex CLI，do-math 还需要 Git 和 Lean。已安装与登录的工具由用户本机提供。两个外部引擎均无需参与浏览器演示。
- 接入 do-math 后，智能体通过共享任务板和消息协调分工，并保留工作报告。内置四岗单独调度，主攻和探索彼此隔离。按岗选模型和申请续研属于独立研究环境的扩展，未打入课程分支的引擎存档。
- 其他功能包括学习地图、课堂回放、笔记和文献工作区。详见 [预览版使用说明](USER_GUIDE.md)，其中列出本次课程版的运行方式与依赖。

## 复测

Node.js 22 或 24 可直接运行以下指令。训练、计分、离线逻辑测试和页面构建不依赖 npm 包或云端服务。浏览器测试另需 Playwright 和 Chromium，可设置 `CHROME_PATH` 使用已安装的 Chrome。

```powershell
python evals/verify_defense.py
python evals/check_circulant.py
node evals/claim_ranking/evaluate.cjs
node evals/review_checks.cjs
node --test tests/review_offline.cjs tests/paper_coverage.cjs tests/alignment.cjs tests/triage.cjs tests/paired_witness.cjs tests/partial.cjs tests/source_check.cjs tests/round_locator.cjs tests/step_notes.cjs
node web/build.cjs --check
.\.venv\Scripts\python.exe -B tests/run_offline.py
```

[实验协议](evals/claim_ranking/PROTOCOL.md) 区分文字回查和数学验证。跨主题测试中，线性排序器把原对应论断列在第一位的次数为 318/442，字符 TF-IDF 为 299/442，BM25 为 285/442。教学题上排序器与 TF-IDF 同为 49/66。标签取自原模型复核记录，不能解释为真人评测或解题正确率。

在安装了 Node.js 和 Chrome 的 Windows 上，可额外验证真实页面和旧进度文件的迁移。以下测试只在临时目录运行。构建单页无需安装浏览器测试包。

```powershell
npm install --no-save --package-lock=false playwright@1.62.1
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$env:MATHPATH_TEST_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
node tests/frontend_evidence.cjs
node tests/frontend_review.cjs
node tests/frontend_alignment.cjs
node tests/frontend_triage.cjs
node tests/frontend_experiments.cjs
node tests/frontend_partial.cjs
node tests/frontend_sources.cjs
node tests/frontend_source_replay.cjs
node tests/frontend_recent_lectures.cjs
node tests/frontend_v03.cjs
node tests/frontend_v04.cjs
```

分步合稿与“最近学习”的联通测试见[新实验说明](evals/revision/README.md)。运行 `python -m pip install -r evals/paired/requirements-trace.txt` 后，可用 `python -B evals/revision/collect.py --replay` 复核模型请求，再运行 `python -B tests/step_bridge.py` 检查应用页面。回放只在本地读取已保存的输出。

如需检验从本机应用打开复核页，请安装[回放依赖](evals/paired/requirements-trace.txt)并在同一虚拟环境运行 `python -B tests/round_bridge.py`。脚本将两份公开记录恢复到临时目录，核对请求摘要，再通过浏览器检查复核、手动修正和导出。详见[流程与命令](evals/partial/README.md)。

## 分工与来源

本分支维护 MathPath v0.6.18 课程预览版。项目实现涵盖工作区、模型调用、结果保存、推导回查、引文上下文、文本排序实验和五点组枚举。已有的独立 do-math 角色实验与应用运行情况分别说明。代码与文案制作有 AI 辅助。模型参与的界面审查、固定题目的四岗实测与用户试用分开记录。

集成包保留上游许可。[do-math](https://github.com/MegasKomnenos/do-math/tree/c8f1c42bd021c1e5330819838dddc44e6b4e9199) 基于 MPL 2.0，包含本地运行修复和中性的数学写作指导。[math-lab](https://github.com/Joe975/math-lab/tree/7a8e964372aa41a133dfa4168cb1f68787d0fdb2) 基于 MIT，固定为该版源代码存档。具体校验值见 [research_engines.py](research_engines.py)。公式展示采用 [KaTeX](static/vendor/katex/LICENSE.txt)。

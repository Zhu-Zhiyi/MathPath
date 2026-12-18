# MathPath · 数学推导与复核

数学学习者读到一段模型生成的证明时，需要知道复核者究竟检查了哪一步。MathPath 保存原题、推导、关键假设和复核意见，让读者定位原句、查看上下文，并在适用时用程序独立验算。

**[打开复核工作台](https://zhu-zhiyi.github.io/MathPath/) · [一分钟试用](https://zhu-zhiyi.github.io/MathPath/?trial=1) · [实验与局限](evals/DEFENSE.md) · [完整功能说明](USER_GUIDE.md)**

## 用一条命令复算论文中的检索实验

在仓库根目录运行 `node evals/check_paper.cjs`。需要 Node.js 22 或 24，无需安装依赖、登录或连接网络。脚本从匿名特征重新训练，核对网页所用权重，交换训练和评估的主题，再比较给读者不同数量的候选句时能覆盖多少条原关联。加上 `--json` 可得到逐项数值。复算不会修改网页或模型文件。

| 想核对的内容 | 从哪里开始 |
|---|---|
| 四个岗位分别收到哪些材料 | [任务指令和复核输入](research_lab.py) 与[实测记录](evals/DEFENSE.md) |
| 评语怎样找回原句 | [特征与权重训练](evals/claim_ranking/README.md) 与[原始实验设计](evals/claim_ranking/PROTOCOL.md) |
| 怎样复查论文里从第三升到第一的例子 | 运行 `node evals/trace.cjs transfer 12 5`，见[逐项分差](evals/DEFENSE.md#trace) |
| 只在两句难分时提示备选有何作用 | [相同核对句数下的对照](evals/DEFENSE.md#coverage) 与[计算方法](evals/analysis-protocol.md) |
| 怎样验证课堂视频的两处改动 | [课堂记录入口](static/sidebar_tree.js) 与[连续课时回归测试](tests/test_lecture_sequences.py) |

课堂插件支持选中板书提问，保留问题与课堂条目的关联。见[插件实现](browser-extension/mathpath-canvas/board.js)和[使用说明](USER_GUIDE.md)。

## 先试一个可以验算的案例

1. 点「定位原句」，观察“没有全红组”对应哪一句。切换「查蓝色」看首选是否改变。
2. 点「枚举所有五点组」，看这份染色里的全蓝反例。选一条边可以查看距离，也可以修改规则，复算当前方案。
3. 点「检验所有循环染色」。对均匀排在圆周上的 43 个点，只要等长的边涂同一种颜色，就一定有单色五点组。要避开它，就必须允许等长的边有不同颜色。点圆图上的蓝边可以查看与它等长的边。
4. 「自己的材料」支持逐行粘贴陈述，或选择同一轮的 `record.json`、`assessment.json`。有效引用编号优先，缺少编号时才按文字排序。输入内容不发送给模型。

在线版提供本地检索、独立枚举和自愿反馈。下载本分支后也可双击 [docs/index.html](docs/index.html) 断网使用，无需登录。页面没有反馈服务器，填写者可自行选择是否把匿名文件交给项目作者。代码不包含反馈原件或个人研究记录。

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
- [复核工具](static/review_tools.js) 标明有限检查的范围，按文字定位原句，重复引文支持逐处看原文。过去的记录仍可读。
- [研究引擎](research_engines.py) 提供可选的本机工具。math-lab 需要 Codex CLI，do-math 还需要 Git 和 Lean。已安装与登录的工具由用户本机提供。两个外部引擎均无需参与浏览器演示。
- 其他功能包括学习地图、课堂回放、笔记和文献工作区。详见 [预览版使用说明](USER_GUIDE.md)，其中历史发行包与本答辩分支的源码分开维护。

## 复测

Node.js 22 或 24 可直接运行以下指令。训练、计分、离线逻辑测试和页面构建不依赖 npm 包或云端服务。浏览器测试另需 Playwright 和 Chromium，可设置 `CHROME_PATH` 使用已安装的 Chrome。

```powershell
python evals/verify_defense.py
python evals/check_circulant.py
node evals/claim_ranking/evaluate.cjs
node evals/review_checks.cjs
node --test tests/review_offline.cjs tests/paper_coverage.cjs
node web/build.cjs --check
.\.venv\Scripts\python.exe -B tests/run_offline.py
```

[实验协议](evals/claim_ranking/PROTOCOL.md) 区分文字回查和数学验证。跨主题测试中，线性排序器把原对应论断列在第一位的次数为 318/442，字符 TF-IDF 为 299/442，BM25 为 285/442。教学题上排序器与 TF-IDF 同为 49/66。标签取自原模型复核记录，不能解释为真人评测或解题正确率。

在安装了 Node.js 和 Chrome 的 Windows 上，可额外验证真实页面和旧进度文件的迁移。以下测试只在临时目录运行。构建单页无需安装浏览器测试包。

```powershell
npm install --no-save --package-lock=false playwright@1.62.1
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$env:MATHPATH_TEST_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
node tests/frontend_review.cjs
node tests/frontend_v03.cjs
node tests/frontend_v04.cjs
```

## 分工与来源

本分支基于 MathPath v0.6.16 整理。项目实现涵盖工作区、模型调用、结果保存、推导回查、引文上下文、文本排序实验和五点组枚举。已有的独立 do-math 角色实验与应用运行情况分别说明。代码与文案制作有 AI 辅助。模型参与的界面审查、固定题目的四岗实测与用户试用分开记录。

集成包保留上游许可。[do-math](https://github.com/MegasKomnenos/do-math/tree/c8f1c42bd021c1e5330819838dddc44e6b4e9199) 基于 MPL 2.0，包含本地运行修复和中性的数学写作指导。[math-lab](https://github.com/Joe975/math-lab/tree/7a8e964372aa41a133dfa4168cb1f68787d0fdb2) 基于 MIT，固定为该版源代码存档。具体校验值见 [research_engines.py](research_engines.py)。公式展示采用 [KaTeX](static/vendor/katex/LICENSE.txt)。

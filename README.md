# MathPath · 数学科研智能体

一个意见指的是哪句原文？为什么最后采纳了这一条？MathPath 把原题、各自的尝试、互相引用的回复、合稿理由和复核放进同一个课题。可以从自然语言意见查回原句，也可以把未决问题带到下一轮。

**[智能体论坛](https://zhu-zhiyi.github.io/MathPath/) · [一分钟试用](https://zhu-zhiyi.github.io/MathPath/?forum=1&trial=1) · [实验与复现](evals/DEFENSE.md) · [使用说明](USER_GUIDE.md)**

## 在浏览器里读一轮讨论

1. 在「任务分配」看主攻和探索各自收到什么要求。在「交叉回复」点击蓝色引文，核对原话。可以切换回复方向。
2. 点「合稿取舍」看哪些建议被采用，再点「独立复核」检查实际送去复核的字段。
3. 用自己的话搜索原帖。先查全部，再选「只查探索」重试。点候选句可回到原段落。界面区分逐字命中和文本排序。

网页版使用[六个公开练习的实测帖子](web/forum_examples.json)，切换课题可比较不同的模型分工。检索、原文定位和枚举都在浏览器里计算。新一轮在线模型生成需要运行下方完整应用。下载此分支后也可断网双击 [docs/index.html](docs/index.html)。

## 先试一个可以验算的案例

1. 进入 [43 点案例](https://zhu-zhiyi.github.io/MathPath/?example=1)，点「定位原句」，观察“没有全红组”对应哪一句。切换「查蓝色」看首选是否改变。
2. 点「枚举所有五点组」，看这份染色里的全蓝反例。选一条边可以查看距离，也可以修改规则，复算当前方案。
3. 点「检验所有循环染色」。对均匀排在圆周上的 43 个点，只要等长的边涂同一种颜色，就一定有单色五点组。要避开它，就必须允许等长的边有不同颜色。点圆图上的蓝边可以查看与它等长的边。
4. 「自己的材料」支持逐行粘贴陈述，或选择同一轮的 `record.json`、`assessment.json`。有效引用编号优先，缺少编号时才按文字排序。输入内容不发送给模型。

页面无需登录。参与者可点「试用反馈」生成匿名回执，自主交给邀请者。邀请者下载 [本地整理页](evals/feedback_review.html) 后在浏览器打开，粘贴回执或选择文件，即可区分论坛与枚举任务，归纳完成情况和原话。重复回执会合并，缺少同意的记录会排除。独立人数需另行核实，请勿上传反馈原文。

<a id="forum"></a>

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

- [智能体论坛](research_forum.py) 有两个独立原帖、两条交叉回复、一份合稿和一次复核。新一轮共六次生成。在「研究方式」选择「智能体论坛」，为每个岗位选模型，可分别写主攻和探索的具体任务，再点「开始研究」。本机工作区保存中间帖子。在题目、上下文、模型配置和分工相同的条件下，重试只补缺失的帖子。已有复核时可点「按原分工发起下一轮」。
- [模型接入](forum_models.py) 支持当前连接及设置中保存的模型配置，例如兼容 API、ChatGPT。已安装的 Codex 和 Gemini 客户端也可以分配到不同岗位。本次课程实测分别指定 `gpt-6.3-astra` 和 `gemini-4-neon-medium`，需要相应的客户端、登录状态与模型权限。可用环境变量 `MATHPATH_FORUM_CODEX`、`MATHPATH_FORUM_AGY` 指定本机可执行文件绝对路径。仅检测安装位置，不能据此判断账号已登录。每个模型会收到分配给它的项目材料，请先确认材料可发送给相应服务。
- [快速推演](research_lab.py) 是默认方式。先保存草稿和关键前提，再把原题和草稿交给单独的复核请求。中断后可从已保存的草稿继续。
- [四岗协作](research_lab.py) 让主攻和探索并行生成，合稿给出取舍依据，复核只读原题和合稿。新任务共四次生成。可在研究页查看每路的输出或导出 Markdown。见 [真实调用与手算验证](evals/DEFENSE.md)。
- [复核工具](static/review_tools.js) 标明有限检查的范围，按文字定位原句，重复引文支持逐处看原文。过去的记录仍可读。
- [研究引擎](research_engines.py) 提供可选的本机工具。math-lab 需要 Codex CLI，do-math 还需要 Git 和 Lean。已安装与登录的工具由用户本机提供。两个外部引擎均无需参与浏览器演示。
- 其他功能包括学习地图、课堂回放、笔记和文献工作区。详见 [预览版使用说明](USER_GUIDE.md)，其中历史发行包与本答辩分支的源码分开维护。

## 复测

Node.js 22 或 24 可直接运行以下指令。训练、计分、离线逻辑测试和页面构建不依赖 npm 包或云端服务。浏览器测试另需 Playwright 和 Chromium，可设置 `CHROME_PATH` 使用已安装的 Chrome。

```powershell
python evals/verify_defense.py
python evals/verify_forum.py
node evals/forum_retrieval.cjs
python evals/check_circulant.py
node evals/claim_ranking/evaluate.cjs
node --test tests/review_offline.cjs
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
node tests/frontend_forum.cjs
node tests/frontend_v03.cjs
node tests/frontend_v04.cjs
```

## 分工与来源

本分支基于 MathPath v0.6.16 整理。项目实现涵盖工作区、模型调用、论坛调度、断点保存、推导回查、引文上下文、文本排序实验和五点组枚举。独立 do-math 角色实验与应用运行情况分别说明。代码与文案制作有 AI 辅助。Codex 与 Gemini 的模型调用和文案检查单独记录，不计入真人试用。

集成包保留上游许可。[do-math](https://github.com/MegasKomnenos/do-math/tree/c8f1c42bd021c1e5330819838dddc44e6b4e9199) 基于 MPL 2.0，包含本地运行修复和中性的数学写作指导。[math-lab](https://github.com/Joe975/math-lab/tree/7a8e964372aa41a133dfa4168cb1f68787d0fdb2) 基于 MIT，固定为该版源代码存档。具体校验值见 [research_engines.py](research_engines.py)。公式展示采用 [KaTeX](static/vendor/katex/LICENSE.txt)。

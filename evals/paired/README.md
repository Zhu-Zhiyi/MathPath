# 快速推演与四岗协作怎样选

[逐题看两份推导](https://zhu-zhiyi.github.io/MathPath/?round=compare) · [检验构造题](https://zhu-zhiyi.github.io/MathPath/?round=compare&case=construction) · [首错实验设计](protocol.md) · [补充实验设计](construction-plan.md)

## 先复算

从仓库根目录运行下列命令，Python 3.10 及以上版本即可。无需模型、账号或第三方库。请保留 Python 默认的断言检查。

```sh
python evals/paired/score.py
python evals/paired/constructions.py
```

第一条从 48 份应用输出中提取步号，核对正确稿误报、错稿定位、各题两稿的判断、复核前后变化、等待和用量。第二条重建六条染色规则，独立枚举每题的解类，再逐边核对 18 份终稿。数值和存档不符会报错。

## 哪一步最先出错

[题库](cases.json)中每题有两份五步推导。r 表示参考稿，v 表示只改动一步的稿件。两份的最终结论相同。两种模式收到相同的稿件，题号、目标、改动位置和参考理由都不传给模型。首错任务形式参考 [ProcessBench](https://aclanthology.org/2025.acl-long.50/)，题目与参考判断由本项目编制。

快速和四岗各命中 24/24 份，成稿与复核的步号一致，均无格式缺失。快速在 23 份上更快。四岗的平均等待约为快速的 1.57 倍，报告词元约为 1.96 倍。这一组题没有区分两种模式的首错命中率，不能据此认定二者等效。

| 模式 | 正确稿误报 | 错稿定位命中 | 平均等待 | 中位等待 | 逻辑请求 | 故障重试 | 报告词元 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 快速 | 0/12 | 12/12 | 84.3 秒 | 82.3 秒 | 48 | 0 | 973,171 |
| 四岗 | 0/12 | 12/12 | 132.6 秒 | 132.2 秒 | 96 | 0 | 1,911,876 |

[模型输出](responses.json)保留实际题面、分工、成稿、复核与逐次请求统计。[逐稿计分](results.json)中的 draft 和 final 分别来自成稿 argument 与复核 finding 开头的“首错=”字段。0 表示五步都能成立，1 至 5 表示第一处错误，无法解析时记为 null 且不算命中。verdict 评价的是候选分析，和原稿步号是两个问题。

- [商空间题 B4](https://zhu-zhiyi.github.io/MathPath/?round=compare&case=B4v) 中，自然映射的核为两个子空间的交。两种模式都指出第一步有误。快速推演称二维反例最小，四岗给出的一维例子已足够。步号正确仍可能伴随额外的错误断言。
- 四岗复核者认为 B1r、B2r、B3r、C2r 四份合稿将前四步压缩成了结论，缺少独立核算。四份均保留了原推导无误的判断。[查看 C2 的合稿与复核](https://zhu-zhiyi.github.io/MathPath/?round=compare&case=C2r)还可读到另一模式对一个二进制串末位的错误描述。网页把查阅提示和原始回答分开，未改写采集结果。

## 同样调用四次能找到多少不同的反例

首错实验中途，前八份稿件两种模式的首行判断全部命中，随后单独提出这项补充检验。[规则与计分](https://github.com/Zhu-Zhiyi/MathPath/tree/fc0f3ad0d2781a6919ee7469b79126d8c896a17c/evals/paired)在构造题首次采集前固定。

每题寻找两组不能通过旋转或镜像重合的全蓝五点组。两次独立快速与一次四岗各用四个逻辑请求。两次快速的并集由程序去重，四岗的候选同样要过十条边的检查。只认最终复核字段开头给出的列表，每题最多计两类。相同调用数不能保证时间或推理量相同。

18 轮终稿共提交 36 组，逐组验算都有效，每份终稿中的两组也确实不同。所有初稿到终稿的有效类别均未增减。无缺失、格式错误或完成轮次内的故障重试。

| 策略 | 总得分 | 每题逻辑请求 | 平均等待 | 六题报告词元 |
|---|---:|---:|---:|---:|
| 单轮快速一 | 12/12 | 2 | 111.3 秒 | 268,999 |
| 单轮快速二 | 12/12 | 2 | 112.4 秒 | 287,714 |
| 两轮快速顺序运行后取并集 | 12/12 | 4 | 223.7 秒 | 556,713 |
| 一轮四岗 | 12/12 | 4 | 153.4 秒 | 547,145 |

六题中，四岗均比顺序执行两轮快速耗时短。单轮快速也能完成这六题。两次快速之间没有并行，不能把等待时间的差异完全归因于合稿。

下表给出去重后的实际类别数，未设两类得分上限。快速并集有两个输出列表，四岗只有一份终稿，提交容量不同。此表只解释返回内容，不能用作另一项公平性排名。

| 规则 | 可行类别 | 快速并集 | 四岗 | 两者共有 | 三轮合计去重 |
|---|---:|---:|---:|---:|---:|
| G1 | 2 | 2 | 2 | 2 | 2 |
| G2 | 10 | 2 | 2 | 1 | 3 |
| G3 | 4 | 2 | 2 | 2 | 2 |
| [G4](https://zhu-zhiyi.github.io/MathPath/?round=compare&case=construction&rule=G4) | 13 | 4 | 2 | 1 | 5 |
| G5 | 4 | 3 | 2 | 2 | 3 |
| G6 | 14 | 3 | 2 | 2 | 3 |

可以逐项对照[规则](rules.json)、[回答](witnesses.json)与[逐项验算](construction-results.json)。网页为每条规则单独分配字母。点击一个点集后，以同一字母标注且高亮的其他候选属于同一类。更换规则后字母重新计算。

实验曾于第 9 轮首个请求期间人工暂停，当时尚无返回。保留前 8 轮，恢复后从第 9 轮开始使用相同设置。统计仅含完整记录，暂停及没有返回的中断请求不进入等待和词元数，实际消耗可能更高。未因回答质量或分数重新采样。

## 用应用重放提示词

在独立虚拟环境中安装应用依赖。采集时使用 CPython 3.14.8。以下两个验证程序只读本地记录，不重新生成内容。

```sh
python -m pip install -r evals/paired/requirements-trace.txt
python evals/paired/verify_trace.py
python evals/paired/constructions.py --replay
```

按记录顺序通过应用的工作区和推演接口重建各岗位的请求。每次核对消息摘要后才返回保存的回答，再比较应用落盘的各字段。首错与构造分别核对 144 和 48 份提示词。该检查可发现误传其他岗位材料、提示变化或应用返回值被改动，无法认证服务端来源或重现网络时延。

## 可选的重新采集

两项实测都使用 agy 1.6.0，型号见 [transport.py](transport.py)。每次请求在新建临时目录中发出，复核只读题目和成稿。词元按成功请求报告的 total_tokens 统计，包含客户端开销。thinking_tokens 属于输出明细，不重复累加。时间从提交一轮推演到接口返回，包含传输和排队。四岗的前两路并行。两次快速的等待按顺序相加。

以下命令需要登录并消耗服务额度。首错需要 144 次、构造需要 48 次模型请求，传输失败可能重试。重新运行请用独立目录保留原数据，把可能含本机诊断内容的工作区放在仓库外。不同次运行的模型回复可能不同。

```sh
python evals/paired/run.py --live --out ../new-proof
python evals/paired/score.py --collect ../new-proof --responses ../proof-answers.json --results ../proof-results.json --blind ../proof-checks.json --write
python evals/paired/constructions.py --live --out ../new-sets
python evals/paired/constructions.py --collect ../new-sets --responses ../set-answers.json --results ../set-results.json --write
```

原始计划见[首次采集前的版本](https://github.com/Zhu-Zhiyi/MathPath/blob/4f9a098a490c59ab17fa2d1d63254011e4e2cb1e/evals/paired/protocol.md)。旧的独立研究引擎比较使用不同的系统与任务，在[实验记录](../DEFENSE.md)中分开报告。

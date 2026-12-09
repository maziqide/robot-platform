# Agent 交接（2026-12-09）

本分支交付机器人工作台的离线基础改进和慧灵 ZARM1832 真机接入。请先阅读 `docs/慧灵ZARM1832接入.md`，不要把模拟测试通过视为现场验收。

## 实机与环境
- 机器人 ZARM1832，控制卡 110，Ethernet IP 192.168.0.110；generation=5，用户确认 Z 行程 180 mm。
- 用户本机 SDK：`E:\DeskTop\GPT\慧灵sdk\PYSDK\Win_x64\Win_Python_x64_2.0.0.29`。SDK DLL 和厂家 PDF 未纳入仓库，需要现场单独配置。三维网格和配准数据已包含。
- Node.js 22，Python 3；`npm ci`、`npm run build`、`npm run desktop`。`启动工作台.cmd` 优先启动已有 dist，修改源码后必须重新构建。

## 已实现
- 慧灵作为主工作台品牌，连接、初始化、按住点动、保存点位、MoveJ/MoveL 积木和反馈信息；无独立实机页面。
- 初始化或显式运动内部解锁；连接/状态轮询不解锁、不启动运动。
- 真机按下开始、松开请求停止，取消松开后执行整步的短按方式。长按单段有界运动，速度直接传递；Z 使用绝对毫米 goal_z。
- 停止优先队列及取消代次，收到停止后排队旧运动失效，读取/解锁后再次检查取消。SDK 仍在单线程串行调用；无法抢占已经阻塞的 DLL。
- STEP 33 个网格按部件联动，纠正约 11 度倾斜，两段臂长 160 mm；无碰撞检测。
- 区分控制器 Z 与底座安装平面到法兰底面的高度。高度偏移仅影响显示，不得用于更改 SDK 目标或已有点位。

## 现场记录与未解决项
- 2026-12-04 用户确认测量后未移动，实测法兰高度 72 mm；读取控制器 Z=-138.096 mm。已在用户本机界面保存约 +210.096 mm 显示偏移，看到法兰高度 72.00 mm。
- 配准存于 localStorage，不随 Git 迁移；不要把上述偏移作为所有机器人默认值。厂家零点物理定义尚未获得明确依据，单点配准不证明全行程方向/比例正确。
- 用户主要投诉松开后不能立刻停止。前端和队列逻辑已修，但尚未在实际运动中测量停止延迟和停止距离。优先验证这一项，不要直接宣称已解决。
- stopDispatchMs 是停止接收到 SDK 调用返回的耗时，不是机械停稳耗时。
- R 绿箭头表示反馈角度；实体法兰机械零向仍需核验。XY 与名义关节链偏差超过 2 mm 时暂停模型联动。
- 本轮仅只读连接和显示配准，未自动操作真机运动。不要因接手或运行测试而自动初始化/解锁/运动。

## 代码入口与验证
- 后端：electron/huiling-control.py、electron/huiling.cjs；前端：src/huiling-session.js、src/main.js。
- 三维：src/huiling-model.js、src/scene.js；模型生成：scripts/import-huiling.mjs、scripts/register-huiling.mjs（需要未提交的源 STEP）。
- `npm test`；`python tests/huiling_control_test.py`；`node tests/huiling-ui.mjs`；`node tests/desktop.mjs`。
- 界面测试使用模拟桥接，控制器测试使用模拟 SDK。Playwright 测试的浏览器路径当前为 Windows Edge，本机没有相同路径时需调整。

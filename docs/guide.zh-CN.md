# Herdr F1 技术指南

[返回首页](../README.zh-CN.md) · [English](guide.md)

## 安装与自定义布局

已在 Herdr Desktop 0.1.21 验证。先启动桌面应用，确认 `herdr-app status` 能连接到窗口。

### 交给 Agent 安装

按 [Herdr Gallery](https://herdr.dev/mods) 的 Mod 方式安装，可将下面这段发给本机 Agent。

> 请按 Herdr Desktop 安装目录中的 AGENTS.md，阅读 https://github.com/kawhicurry/herdr-f1 的 RECIPE.md 和 mods/f1/，检查权限与同名冲突。安装到个人布局，在 Agents 下方加入 192 px 高的 f1 区块，保留原布局和快捷键。执行 herdr-app check，切换到新布局并运行 herdr-app do f1.show 验证。

### 从仓库安装

以下脚本使用 Python 3.8+ 标准库。先检查 [安装脚本](../install.py) 和 [Mod 源码](../mods/f1)，再运行安装。

```sh
git clone https://github.com/kawhicurry/herdr-f1.git
cd herdr-f1
python3 install.py
herdr-app do f1.show
```

脚本将 Mod 放在 `$HERDR_APP_HOME/mods/f1`，默认根目录为 `~/.config/herdr-app`。它用 `layout.clone` 复制默认布局 `main`，在副本 `main-f1` 的 Agents 下方插入赛道并切换到该布局。若插件或布局已存在，首次安装会停止。已有自定义布局时可按下文手动配置。

### 手动配置

只复制 [mods/f1/](../mods/f1/) 到 Herdr 的 `mods/` 下。无需复制预览图、开发脚本或测试，也无需修改 `keys.json`。遇到重名请保留原文件，另取名称并同步调整 Mod 内的资源路径、布局引用和命令名称。

在个人布局中找到 `sidebar-lists.children`，紧接 `agents` 插入以下区块。使用内置布局时，先执行 `herdr-app do layout.clone --name main --as main-f1`，编辑副本 `layouts/main-f1.json`。

```json
{"id":"f1-race","type":"block","size":{"px":192},"min":36,"content":{"mod":"f1"}}
```

```sh
herdr-app check "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/f1"
herdr-app do layout.switch --name main-f1
herdr-app do f1.show
```

折叠按钮依赖区块 ID `f1-race`。使用其他个人布局时，将 `main-f1` 换成自己的布局名。侧栏缩略图负责写入圈速，点击后打开完整标签页。

拖动 Agents 和 F1 之间的分隔线可调整高度。若分隔线不可拖动，请在父级 `sidebar-lists` 上设置 `"resizable": true` 和 `"divider": {"width":1,"color":"border","hover":"accent"}`。运行 `herdr-app do f1.fold` 可收起到 36 px，再次运行会恢复上次展开高度。折叠时继续计时。

## 更新与布局

通过脚本安装的用户可在仓库目录执行以下命令。更新会替换同名 Mod 文件，若有本地改动请先备份。

```sh
git pull --ff-only
python3 install.py --update
```

用 `herdr-app do layout.switch --name main` 切回默认布局，或用 `herdr-app do layout.switch --name main-f1` 恢复赛道侧栏。

卸载时先切回原布局，再移除个人布局里的 `f1-race` 区块和本次安装的 `mods/f1/` 文件夹。若 `main-f1` 仅为本插件创建且没有其他改动，也可以直接移除这个布局副本。

若侧栏未显示，先检查当前布局和插件错误。

```sh
herdr-app status
herdr-app check "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/f1"
```

在每个需要显示 F1 的布局中分别配置侧栏。切换到未配置的布局时，赛道会随侧栏一起消失。

## 赛道与圈速榜

点击顶部站名选择赛道，或运行 `herdr-app do f1.next` 和 `herdr-app do f1.prev` 按 2025 赛历切换。默认上海，侧栏和详情页共用上次选择。

| 24 站选单 | 圈速榜 |
| --- | --- |
| ![赛道预览](circuits.png) | ![分段与个人最佳](standings.png) |

截图使用虚构的 Agent 名称和模拟数据。

## 车手、车队与配色

现役名单按 [F1 官网](https://www.formula1.com/en/drivers) 和 [OpenF1 2026 阿布扎比站正赛](https://api.openf1.org/v1/drivers?session_key=11436) 核对，包含 11 支车队、22 名车手。名单随插件离线分发，赛道和参考遥测仍采用 2025 赛季。

- 按 Herdr 当前 Agent 名单分配，包含等待和休息中的车辆。现役车手使用真实车队和计时屏颜色。车身显示车队简称，同队多辆车追加序号，如 MCL1、MCL2。Red Bull Racing 用 RBR，Racing Bulls 用 RB。
- 22 名现役车手都已分配时，才从 [F1DB](https://github.com/f1db/f1db/releases/tag/v2026.23.0) 的 772 名历史车手里不放回抽取。按最后正赛日期加权，每早 5 年权重减半。历史车手客串当前人数最少的队伍，悬停车号可查最后参赛年份。
- 车手按终端地址保存在本机，切换赛道和排名变化不会重新抽签。现役席位空出后优先由历史车手所在的 Agent 补位。圈速纪录归属终端，换车手后保留。
- 名单和历史日期见 [drivers.js](../mods/f1/drivers.js)，来源及许可见 [drivers-LICENSE.md](../mods/f1/drivers-LICENSE.md)。用 `python3 build_drivers.py` 可联网重建此版本名单。

## 赛道状态

| Herdr | F1 | 表现 |
| --- | --- | --- |
| working | PIT OUT → OUT LAP → ON TRACK | 从自己的车位驶出，经维修通道和出口上赛道，接回当前计时位置 |
| done | BOXING | 完成未读，驶向入口，沿维修通道回到原车位，紫圈保留至已读 |
| idle | BOXING → IN PIT | 已读或直接结束也会跑完回站路线，停车后车标淡化 |
| blocked | STOPPED | 在赛道或维修区原地停车，局部黄旗闪烁，恢复后继续原路线 |

地图用紫点标出入口、绿点标出出口。下方是放大的 P 房示意图，按终端排序分配车位，车位色条与车辆对应。驶入通道时主图保留同色小圆点，放大图中车辆沿 S 形轨迹减速入位，出站时加速并回通道。车位编号和分配随当前终端名单更新。

维修通道按图上路程估算距离，模拟限速为摩纳哥 60 km/h、其他站 80 km/h。出站圈和收车圈按参考圈速度的 90% 行驶，保留弯道减速。进站途中再次开始任务会排队，先到原车位再出站。工作时长照常显示，车辆到达计时线或上次暂停位置后才开始或恢复圈速计时。进出站期间不累计圈速。计时和动画都依赖 Herdr 实际上报的状态。插件启动前的历史、终端直接消失或离线时未观测到的过程无法补播。

## 计时与纪录

Agent 的工作状态和持续时间来自 Herdr。比赛从插件首次观测到带时间戳的 working 状态开始，每个终端地址在每条赛道单独计时。暂停工作或离开赛道会保留未完成圈的进度，恢复工作并回到该站后继续。无时间戳的 Agent 不计时。插件无法还原离线期间未观测到的状态切换。

在「圈速榜」查看本站排名，点击车手展开最近 10 圈。每圈保留 S1、S2、S3 用时，最快整圈显示该圈的实际分段，三项个人分段最佳则可来自不同圈。事故圈会计入圈数和历史，不参加最快圈及个人分段最佳评选。侧栏在有有效圈后显示本站最快成绩。侧栏负责将进度和纪录写入 Herdr 本机共享存储，详情页读取同一份数据。纪录不包含终端正文或任务标题。

## 模拟规则

- 每站每 3 分钟生成一次天气、气温和路面温度。各车按本圈起跑时的天气完成这一圈，所以顶部天气和 TR 旁的本圈天气有时不同。
- 驾驶风格和状态由模拟生成，与真实车手表现无关。激进、均衡、保胎、晚刹影响配速、磨损或事故风险。每圈重算状态，包含专注、稳定、疲劳和巅峰。
- 温度与磨损影响分段用时，每 6 圈重置轮胎磨损。胎温、刹车温度和引擎温度会随参考遥测变化。锁死、冲出赛道、打滑、碰撞会在对应赛段增加耗时。
- TR 从 [F1 Team Radio Dataset](https://huggingface.co/datasets/fluffypotatoes/f1-team-radio) 抽样的 3,000 条转写中选取 65 段，改编成 20 类、67 条英文短句。角色按语境推断，姓名、圈速和事故损失来自模拟。原始记录 ID 见 [radio.js](../mods/f1/radio.js)，授权与改编说明见 [radio-LICENSE.md](../mods/f1/radio-LICENSE.md)。
- 优先播放跟随车辆的进出站、停车和事故消息。正常行驶时，每个赛段按天气、车手风格、胎况及温度加权选择主题，再等概率抽取一句。相同赛段重绘时保留台词。全部在本地运行，不读取 Agent 对话。
- 单圈、分段、车辆和车手状态均为模拟数据，不能据此评价 Agent 的任务质量或进度。

## 参考数据

24 站维修通道来自 [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)，其中 10 站通过 [F1TrackDownloader](https://github.com/mvoof/F1TrackDownloader) 提取。原始路线和 way ID 见 [pit-lanes.json](../mods/f1/pit-lanes.json)，许可见 [pits-LICENSE.md](../mods/f1/pits-LICENSE.md)。生成脚本将两端吸附到主赛道最近点，再按等距离采样。坐标来自公开地图，未核对各站 2025 年比赛周末的临时调整。车位、车库建筑布局和进出站用时为示意。

[Tomislav Bacinger 的 f1-circuits](https://github.com/bacinger/f1-circuits) 提供 GeoJSON。[Miguel Zafra 的 f1-telemetry](https://github.com/mzafram2001/f1-telemetry) 提供 2025 年各站排位赛最快圈。巴库排位数据缺少有效轨迹，改用该站正赛最快圈。两个项目的 MIT 许可文件随 Mod 分发。

每圈使用 100 个样本。将样本视为近似等时，线性插值车速并积分，按整圈归一化距离映射到 1001 个赛道坐标。分段线使用同一距离计算。挡位、油门和制动取最近样本。详情页每 250 毫秒更新工作车辆的遥测，原生动画衔接相邻位置。侧栏每 500 毫秒更新。赛道按比例旋转以适应窗口。起点与分段位置经过拟合，不能用于精确赛车分析。没有可靠的逐弯编号，地图仅保留分段和方格旗。

## 字体

标题与车号用 [Orbitron](https://github.com/google/fonts/tree/main/ofl/orbitron) 和原作者的 [Orbitron Bold](https://github.com/theleagueof/orbitron)，正文和等宽数字用 [Titillium Web](https://github.com/google/fonts/tree/main/ofl/titilliumweb)。中文沿用系统回退字体。字体与 SIL Open Font License 文件随 Mod 放在 `mods/f1/fonts/`，无需系统安装。

## 开发

| 文件 | 用途 |
| --- | --- |
| [main.js](../mods/f1/main.js) | 原生侧栏、详情页、跟随与切换赛道 |
| [race.js](../mods/f1/race.js) | 速度积分、维修通道、停车轨迹和状态映射 |
| [simulation.js](../mods/f1/simulation.js) | 计时、天气、事故、车手参数与 TR 抽选 |
| [radio.js](../mods/f1/radio.js) | 英文台词和原始转写 ID |
| [build_drivers.py](../build_drivers.py) | 生成离线车手名单与最后参赛日期 |
| [build_tracks.py](../build_tracks.py) | 从固定版本的上游数据生成地图和遥测 |
| [tests](../tests) | 赛道几何、车速、状态切换、圈速和无线电测试 |

使用 Node.js 22 或更新版本运行 `node --test`，无需安装 npm 依赖。用 `herdr-app check "$PWD/mods/f1"` 检查插件初始渲染。仅在需要重新生成数据时联网运行 `python3 build_tracks.py`，随后检查 `mods/f1/maps/` 和 `mods/f1/tracks.js` 的变更并重新测试。

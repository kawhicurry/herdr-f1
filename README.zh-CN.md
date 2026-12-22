<h1 align="center">Herdr F1</h1>

<p align="center">在 Herdr 侧栏看 Agent 跑圈，点击赛车回到对应终端。</p>

<p align="center"><a href="README.md">English</a> · <strong>简体中文</strong></p>

Herdr F1 在桌面应用内离线运行。每个 Agent 对应一辆赛车，支持切换 24 条赛道。紫圈表示任务已完成但还没读，闪烁的黄旗表示 Agent 被阻塞。

![摩纳哥站的赛道、维修通道、遥测和 Agent 计时表](preview.png)

Agent 状态和工作时长来自 Herdr，比赛和无线电由插件模拟。界面使用中文，车队无线电保留英文。

## 快速开始

启动 Herdr Desktop，确认终端能运行 `herdr-app`。安装脚本需要 Python 3.8 或更高版本。

```sh
git clone https://github.com/kawhicurry/herdr-f1.git
cd herdr-f1
python3 install.py
herdr-app do f1.show
```

安装脚本会将默认布局复制为 `main-f1`，在 Agents 下方加入赛道并切换到新布局。想沿用自定义布局，请参考[手动配置](docs/guide.zh-CN.md#手动配置)。

## 常用操作

- **侧栏**　拖动分隔线调整赛道高度，点击三角形折叠，点击缩略图打开 F1 Race。
- **计时表**　点击彩色车队标识跟车，点击所在行回到对应终端。
- **赛道与圈速**　点击顶部站名切换赛道。打开「圈速榜」，点击车手查看最近 10 圈。

[安装、更新与技术细节](docs/guide.zh-CN.md) · [Herdr 插件说明](RECIPE.md)

Inspired by [hmu332233/herdr-f1](https://github.com/hmu332233/herdr-f1).

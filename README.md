# 🌙 晚安故事屋 · Goodnight Story Box

[![CI](https://github.com/helloHupc/goodnight-story-box/actions/workflows/ci.yml/badge.svg)](https://github.com/helloHupc/goodnight-story-box/actions/workflows/ci.yml)
[![Docker](https://github.com/helloHupc/goodnight-story-box/actions/workflows/docker.yml/badge.svg)](https://github.com/helloHupc/goodnight-story-box/pkgs/container/goodnight-story-box)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **一个安静、可自部署的家庭专属儿童睡前故事屋。**  
> 专为 3 岁+ 孩子设计，支持**用爸爸/妈妈自己的声音克隆讲故事**、**AI 一键生成绘本封面**、**自定义两级分类与朝代筛选**、**iOS/Android 锁屏无缝连播**，仅依赖 Node.js 原生 SQLite，**30 秒 Docker / NAS 一键部署**。

🔗 **在线静态阅读演示（GitHub Pages）**：https://hellohupc.github.io/goodnight-story-box/  
*(静态演示展示阅读器、60 篇纯公版故事、16 朝代多选与暗夜模式；部署后访问 `/admin` 即可体验完整管理后台、AI 生图与声音克隆。)*

---

## ✨ 为什么做这个项目？

想让孩子每晚在柔和安静的界面里，听着**爸爸或妈妈自己的声音**安心入睡，于是给 3 岁孩子做了这个小站。现在把整套架构和 60 篇温和改编的公版故事完整开源，方便有需要的家庭在自己的电脑、NAS 或轻量服务器上快速搭起专属的故事屋。

### 核心特性

- **📚 开箱即用 60 篇纯公版睡前故事**
  - 内置 **28 篇世界经典童话/寓言/民间故事**（含 32 张原版手绘风格插画）+ **32 篇中国历史故事**（覆盖「上古与三代」至「清朝」全部 **16 个朝代**，每朝 2 篇）。
  - 全部按 3 岁+ 温和睡前口吻改编：弱化惊悚与暴力冲突、口语化好读、结尾平静安宁，并附亲子互动小问题。
- **🗂 后台自由管理两级分类**
  - 在 `/admin` 可自由新增、重命名、排序和删除一级分区（顶部导航）与二级子分类（如 16 个朝代），支持手机端**多选朝代**筛选与连播；调整分类**不破坏已有配音**。
- **🎙 爸爸/妈妈声音讲故事（两种方案任选）**
  - **零成本免费方案**：自带 [Google Colab 一键笔记本](colab/README.md)（开源 `Fun-CosyVoice3`），录 **10 秒**爸妈干声即可免费用 GPU 批量克隆配音并实时回传上线。
  - **省心在线方案**：后台内置 MiniMax（实测自然度极佳）与豆包声音复刻接口，填入自己的 API Key 即可一键逐段生成、自动裁头尾静音、统一 `-16 LUFS` 响度，并精确对齐每段文字高亮时间轴。
- **🎨 AI 一键生成统一画风绘本封面**
  - 后台内置生图配置，支持 **OpenAI 兼容接口**（OpenAI / 豆包方舟 / 硅基流动 / 中转站）、**Gemini 原生接口**（可自动附带参考图保持统一绘本画风）与 **MiniMax `image-01`**；也支持手传本地图片。
- **🎧 专为手机锁屏优化的睡前播放器**
  - 护眼暗夜模式、字体调节、段落实时同步高亮；
  - 顺序循环连播、自定义「今晚播单」、迷你播放条、睡前定时关闭（播完本篇 / 播完本单 / 定时音量渐弱暂停）；
  - **后端无缝连续 MP3 流（`/api/mix.mp3`）+ `AudioSession`**：把整份播单按 HTTP Range 流式拼成单一连续音频，彻底解决 iPhone Safari / 添加到主屏幕锁屏切歌变静音的顽疾。
- **🪶 极简架构，几乎零运维**
  - 零前端构建步骤（原生 HTML/CSS/JS），后端仅 `fflate` 与 `sharp` 两个依赖，数据全部保存在单文件 SQLite `data/library.sqlite`；
  - 支持直接从本机/NAS 播放音频，也支持可选对接腾讯云 COS 托管音频；
  - 支持一键导出纯静态站（`npm run build`）或单文件离线版 `Goodnight.html`（`npm run offline`）。

---

## 🚀 30 秒快速开始

### 方式一：Docker Compose（推荐，支持电脑 / 群晖・飞牛・极空间 NAS / 云服务器）

新建目录并创建 `docker-compose.yml`（或直接下载本仓库根目录的 [docker-compose.yml](docker-compose.yml)）：

```yaml
services:
  goodnight-story-box:
    image: ghcr.io/hellohupc/goodnight-story-box:latest
    container_name: goodnight-story-box
    restart: unless-stopped
    ports:
      - "4317:4317"
    volumes:
      - ./data:/app/data
    environment:
      # 本机访问保持留空，访问 http://localhost:4317
      # 局域网 NAS 访问请填 NAS 地址，例如：http://192.168.1.100:4317
      # 公网 HTTPS 反代访问请填域名，例如：https://story.example.com
      - PUBLIC_ORIGIN=
```

启动服务：

```sh
docker compose up -d
```

打开浏览器：
- **阅读首页**：http://localhost:4317/
- **管理后台**：http://localhost:4317/admin （首次进入需设置管理员账号与至少 10 位密码）

> **NAS / 手机局域网访问提示**：如果部署在 NAS 上并想用手机同 Wi-Fi 打开，把 `PUBLIC_ORIGIN` 改成 `http://<你的NAS内网IP>:4317` 后重启容器即可。

### 方式二：本地 Node.js 运行（免 Docker）

需要 **Node.js >= 22.18**（可选安装 `ffmpeg` 以启用音频静音裁剪与 `-16 LUFS` 响度统一；未安装 `ffmpeg` 时会自动降级为纯 JS 拼接）。

```sh
git clone https://github.com/helloHupc/goodnight-story-box.git
cd goodnight-story-box
npm ci
npm start
```

默认监听 `http://127.0.0.1:4317`，访问 `/admin` 初始化管理员后即可开始使用。

---

## 🎙 进阶配置（全部可选，不配也能直接用）

### 1. 给故事配上爸爸/妈妈的声音
- **免费方案（Google Colab + CosyVoice3）**：只需录 10 秒干声，详见 [colab/README.md](colab/README.md)。
- **API 一键配音**：在管理后台右上角点击 **「配音设置」**，填入 MiniMax（推荐）或豆包 API Key，拉取你克隆好的音色并保存，之后在任意已发布故事旁点击「生成录音」即可。密钥仅保存在 `data/tts-config.json`（权限 `0600`），绝不回传前端。

### 2. AI 一键生成绘本封面
- 在管理后台右上角点击 **「生图设置」**，配置 OpenAI 兼容接口、Gemini 或 MiniMax `image-01`，编辑故事时点 **「生成封面」** 即可按内置绘本风格提示词（见 [封面提示词.md](封面提示词.md)）一键出图。

### 3. 公网 HTTPS 部署与对象存储（可选）
- 参考 [nginx.example.conf](nginx.example.conf) 配置 HTTPS 反向代理（注意保留 `proxy_cache off;` 与 `Range` 透传以确保 iOS 音频流正常）。
- 如果服务器带宽较小，可在后台「配音设置」中填写腾讯云 COS 信息并设 `USE_COS_AUDIO=1`，新生成的配音会自动上传 COS 并走公网高速分发。
- 环境变量完整说明见 [.env.example](.env.example)。

---

## 🛠 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm start` | 本地启动服务（默认 `http://127.0.0.1:4317`） |
| `npm test` | 运行全套隔离单元测试（`node:test`） |
| `npm run backup` | 热备份本地 SQLite 数据库到 `backups/` |
| `npm run build` | 导出纯静态阅读站到 `dist/` |
| `npm run offline` | 导出无网也能打开的单文件离线版 `Goodnight.html` |
| `npm run reset-admin` | 忘记后台密码时重置管理员（故事与图片完整保留） |
| `node scripts/import-history.mjs <file.json> [--publish]` | 批量导入自定义 JSON 故事 |

---

## 📁 目录结构

```text
goodnight-story-box/
├── server/          # Node.js 原生 HTTP 后端、SQLite 数据层、无缝 MP3 流、TTS/生图/COS 模块
├── public/          # 阅读器前端（原生 HTML/CSS/JS，含暗夜模式与锁屏连播引擎）
├── admin/           # 管理后台前端（故事编辑、分类管理、AI 生图与配音配置）
├── stories/         # 空库首次启动自动播种的 60 篇纯公版故事（32 经典 + 28 中国历史）与插画
├── colab/           # Google Colab 免费 GPU 声音克隆一键笔记本与教程
├── scripts/         # 构建、离线导出、备份、批量导入与远程部署脚本
└── test/            # 基于 node:test 的完整自动化测试套件
```

---

## 📄 开源协议

本项目采用 [MIT License](LICENSE) 开源。

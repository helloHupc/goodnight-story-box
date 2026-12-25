# Google Colab 免费 GPU 自动配音方案（CosyVoice3 父母声音克隆）

利用 Google Colab 免费 GPU（优先选择 **A100 → L4**，开不出来再降级用 **T4**）运行开源声音克隆模型 `Fun-CosyVoice3-0.5B-2512`，只需录制 **10 秒爸爸或妈妈的干声（`ref_10s.wav`）**，即可自动拉取你站点中已发布但缺配音的故事，逐篇合成并实时回传上线（如配置了 COS 会自动同步）。

## 工作原理

```text
Google Colab（免费 GPU）
  1. GET  https://story.example.com/api/worker/pending  (Bearer WORKER_TOKEN)
     -> 仅拉取 status='published' 且缺配音的故事（严格排除草稿和回收站）
  2. 加载 Google Drive 缓存的 CosyVoice3 模型 + 你的 10 秒声音样本 ref_10s.wav
     -> 逐段合成、自动裁头尾静音、插入自然停顿、统一 -16 LUFS 响度
  3. 每合成完 1 篇，立刻 POST https://story.example.com/api/worker/upload
     -> 服务端校验正文哈希与时间轴，落盘生效（如开启 COS 自动上传）
```

## 准备工作（仅首次做一次）

1. **在服务端配置 `WORKER_TOKEN`**：
   生成一串随机长密钥写入服务器 `.env` 并重启容器：
   ```sh
   WORKER_TOKEN=$(openssl rand -hex 24)
   ```
2. **录制 10 秒父母声音样本**：
   在安静房间用手机录音，正常讲故事语速念 10 秒左右，转成单声道 WAV（`ref_10s.wav`），同时准备对应的逐字文本。
3. **上传到 Google Drive**：
   在 Google Drive 建立 `MyDrive/goodnight-story-colab/` 目录，放入：
   - `ref_10s.wav`（你的 10 秒声音参考音频）
   - `ref_text.txt`（参考音频对应的准确文字，一行即可）
4. **打开本目录的笔记本**：
   将 [cosyvoice3_online_worker.ipynb](cosyvoice3_online_worker.ipynb) 上传到 Google Colab，按顶部说明修改 `SITE_URL` 为你的站点地址，并在 Colab 左侧「🔑 密钥（Secrets）」中添加 `STORY_WORKER_TOKEN`（值与服务端 `.env` 的 `WORKER_TOKEN` 一致，并打开「笔记本访问权限」开关）。

## 日常一键使用

1. 在站点管理后台（`/admin`）新增或发布故事；
2. 打开 Colab 笔记本 → 菜单栏「代码执行程序 → 更改运行时类型」选择 GPU（A100 / L4 / T4）→ 点击 **「全部运行」**；
3. 笔记本会自动断点续跑，每完成一篇实时上线，无需手动下载或上传文件。

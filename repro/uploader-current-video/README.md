# 微信小程序 Uploader 多视频预览复现

在包含本目录的验证分支中，进入仓库根目录。需要 Node.js 20 或以上版本及 npm。安装只涉及验证目录，组件库本身无需安装依赖。

```sh
cd repro/uploader-current-video
npm ci --ignore-scripts --no-audit --no-fund --workspaces=false
node check.cjs ../..
```

要和上游原版对照，在同一目录将 `../..` 改成指向另一份 VantUI 工作目录的路径。验证使用的原版为 `a5818d35bdf6a0fcd8139c1bfe1c19b54029c267`，修复版为 `a2d000bfaae7d7ca6980953e6c4f32690277e074`。脚本从目标目录读取 Uploader 及相关 TypeScript 源码，因此请只使用你信任的代码。

最小示例的列表依次为 `i.jpg`、`a.mp4`、`note.pdf`、`b.mp4`。点第四项时，微信预览列表里只有两个视频，期望 `current` 为 1。用完整文件列表的下标 3 会越界，省略它则默认从 0 开始。参见 [Taro 预览参数](https://docs.taro.zone/docs/apis/media/image/previewMedia)。

## 验证范围

用 React 18 测试渲染器挂载组件，传入它渲染出的 `data-index`，检查模拟 `wx.previewMedia` 收到的顺序、类型和位置。图片预览、外层点击回调、预览开关、列表重排、重复 URL、无效下标和失败提示各有独立断言。

最后一个用例枚举 1 至 4 个附件的 120 种排列。每个位置可为图片、视频或 PDF，共模拟 142 次视频点击。原版中 52 次起始位置不正确，修复后为 0 次。全部 20 项检查中，原版通过 6 项，修复版通过 20 项。

测试替代了 Taro 平台接口、宿主视图、图标与加载组件。没有启动小程序、播放实际媒体或访问远程文件。真机上的触摸事件和系统播放器仍需另行验证。

本验证由 Codex 辅助编写，独立保留以便复查。

# 阅读椅 · 3D 样品 01

预览入口：`http://localhost:4173/furniture-sample.html`。这是独立家具样品，不改写 Barden 的书房、账号或图书数据，也没有更新已安装的 iPhone App。

- `reading-chair.glb`：完整 glTF 2.0 二进制模型，包含 5 张内嵌纹理，无外部资源请求。
- `reading-chair.png`：重新加载 GLB 后的真实 WebGL 渲染截图。
- `reading-chair.json`：尺寸、面数与文件大小。
- 20 个网格，60,240 个三角面，约 2.08 MiB。椅身、软垫、包边、4 只木脚和条纹靠垫保留独立部件。
- Y 轴朝上，正面 +Z，地面原点；尺寸约 1.66 × 1.70 × 1.50 Barden 场景单位，并非实物米制尺寸。
- PBR 材质包括织物颜色、法线、粗糙度与 sheen，木纹为程序纹理。颜色和靠垫开关会反映到页面下载的 GLB 中。

源模型由 `src/refined-armchair.js` 生成。运行本地服务后，用 `node scripts/export-refined-chair.mjs` 重建默认橘色模型、预览截图并验证：旋转、正背面/细节、换色、移除靠垫、实际下载、内嵌纹理、独立 GLB 加载与渲染、几何数据有效性、尺寸一致、小屋场景、390 px 手机排版。截图与日志在 `qa-chair/`。

使用项目内 Three.js 0.170.0，MIT 许可证见 `vendor/three/LICENSE`。这是第一版实时 3D 样品；未对真机帧率、批量家具预算或多级细节做生产验收，也不是前一张概念图的照片级复刻。

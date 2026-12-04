# 北欧书房 · 20 件 3D 家具素材

制作日期：2026-11-22。适用于Barden的家具摆放原型。

## 文件

- `models/`：20 个独立 GLB 2.0 文件，包含网格、材质和部件层级，无外部贴图依赖。
- `thumbnails/`：20 张 512 × 512 RGBA 透明 PNG，由对应的实际 3D 模型渲染。
- `manifest.json`：名称、分类、模型文件、透明图文件、网格数量、三角面数、包围盒等元数据。`modelFile` 和 `thumbnailFile` 相对本目录，`model` 与 `thumbnail` 用于原型中的路径。

模型原点位于摆放基点附近；Y 为上方，+Z 为正面，与Barden坐标一致。尺寸是原型场景单位，不是现实商品的尺寸规格。GLB 可导入支持 glTF 2.0 的 3D 软件。

## 清单

| 编号 | 名称 | 模型文件 |
| --- | --- | --- |
| 01 | 浅木抽屉书桌 | models/oak-desk.glb |
| 02 | 白桦支架书桌 | models/trestle-desk.glb |
| 03 | 鼠尾草办公椅 | models/swivel-chair.glb |
| 04 | 曲木阅读椅 | models/bentwood-chair.glb |
| 05 | 软垫收纳长凳 | models/reading-bench.glb |
| 06 | 亚麻小脚凳 | models/linen-stool.glb |
| 07 | 四格开放书架 | models/cube-shelf.glb |
| 08 | 五层抽屉柜 | models/drawer-unit.glb |
| 09 | 三层收纳推车 | models/rolling-cart.glb |
| 10 | 玻璃门矮柜 | models/glass-cabinet.glb |
| 11 | 梯形置物架 | models/ladder-shelf.glb |
| 12 | 木质杂志架 | models/magazine-rack.glb |
| 13 | 折臂工作灯 | models/task-lamp.glb |
| 14 | 纸罩落地灯 | models/paper-floor-lamp.glb |
| 15 | 双层壁挂架 | models/wall-shelf.glb |
| 16 | 洞洞收纳板 | models/pegboard.glb |
| 17 | 简约圆挂钟 | models/wall-clock.glb |
| 18 | 编织收纳篮 | models/woven-basket.glb |
| 19 | 桌面文件架 | models/desk-organizer.glb |
| 20 | 木脚花架 | models/plant-stand.glb |

## 设计参考与源码

采用浅木、奶油白、亚麻和鼠尾草绿，参考 [宜家书房](https://www.ikea.cn/cn/zh/rooms/home-office/)、[ALEX 收纳系列](https://www.ikea.cn/cn/zh/cat/alex-a-lai-si-xi-lie-47147/) 和 [书柜与置物架](https://www.ikea.cn/cn/zh/cat/shu-guihe-zhi-wu-jia-st002/) 的简洁实用设计方向。所有模型由本原型独立建模，使用通用名称。

原型源码中的 `src/nordic-models.js` 定义几何与材质；`src/nordic-catalog.js` 定义目录；`scripts/export-furniture.mjs` 导出 GLB 与透明 PNG。模型为静态家具资源，抽屉、灯臂、轮子等部件暂无开合或转动动画。
